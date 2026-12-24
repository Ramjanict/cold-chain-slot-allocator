import { Injectable, Logger } from '@nestjs/common';
import { JourneyStatus, Prisma, TruckStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { isTemperatureRangeCompatible } from '../common/utils/temperature.util';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

export interface CompatibleOption {
  journeyId: string;
  truckId: string;
  truckCode: string;
  registrationNumber: string;
  routeId: string;
  routeCode: string;
  compartmentId: string;
  compartmentLabel: string;
  zoneCode?: string;
  minTempC: number;
  maxTempC: number;
  segmentIds: string[];
  bucketIds: string[];
  availablePallets: number;
  totalPallets: number;
  estimatedMinutes: number;
  arrivalAt: Date;
}

export interface BucketReservationRequest {
  bucketId: string;
  palletQuantity: number;
}

/**
 * SINGLE SOURCE OF TRUTH for cold-chain pallet capacity.
 * Used identically by BOTH normal bookings and emergency rescue transfers.
 */
@Injectable()
export class CapacityEngineService {
  private readonly logger = new Logger(CapacityEngineService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Finds all active journeys + compartments that:
   * 1. Are on ACTIVE trucks and SCHEDULED/IN_TRANSIT journeys
   * 2. Cover a contiguous segment sequence from originHubId to destinationHubId
   * 3. Have STRICT temperature containment (comp.min <= cargo.min && comp.max >= cargo.max)
   * 4. Have at least 1 available pallet across every covered segment (bottleneck min)
   */
  async findCompatibleOptions(
    params: {
      originHubId: string;
      destinationHubId: string;
      tempMinC: number;
      tempMaxC: number;
      excludeTruckIds?: string[];
      minAvailablePallets?: number;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<CompatibleOption[]> {
    const [options] = await this.findCompatibleOptionsForRanges(
      {
        originHubId: params.originHubId,
        destinationHubId: params.destinationHubId,
        ranges: [{ tempMinC: params.tempMinC, tempMaxC: params.tempMaxC }],
        excludeTruckIds: params.excludeTruckIds,
        minAvailablePallets: params.minAvailablePallets,
      },
      tx,
    );
    return options;
  }

  /**
   * Loads active journeys & capacity buckets in ONE database query and matches
   * every requested temperature range in memory using strict containment.
   */
  async findCompatibleOptionsForRanges(
    params: {
      originHubId: string;
      destinationHubId: string;
      ranges: Array<{ tempMinC: number; tempMaxC: number }>;
      excludeTruckIds?: string[];
      minAvailablePallets?: number;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<CompatibleOption[][]> {
    const client = tx ?? this.prisma;
    const minPallets = params.minAvailablePallets ?? 1;

    const journeys = await client.truckJourney.findMany({
      where: {
        status: { in: [JourneyStatus.SCHEDULED, JourneyStatus.IN_TRANSIT] },
        truck: {
          status: TruckStatus.ACTIVE,
          ...(params.excludeTruckIds?.length
            ? { id: { notIn: params.excludeTruckIds } }
            : {}),
        },
      },
      include: {
        truck: true,
        route: {
          include: {
            segments: { orderBy: { sequence: 'asc' } },
          },
        },
        capacityBuckets: {
          include: {
            compartment: {
              include: { zone: true },
            },
          },
        },
      },
    });

    const candidates: CompatibleOption[] = [];

    for (const journey of journeys) {
      const segments = journey.route.segments;
      const startIdx = segments.findIndex(
        (s) => s.fromHubId === params.originHubId && s.sequence >= journey.currentSeq,
      );
      if (startIdx === -1) continue;

      const endIdx = segments.findIndex(
        (s, idx) => idx >= startIdx && s.toHubId === params.destinationHubId,
      );
      if (endIdx === -1) continue;

      const coveredSegments = segments.slice(startIdx, endIdx + 1);
      const coveredSegmentIds = coveredSegments.map((s) => s.id);
      const coveredSegmentSet = new Set(coveredSegmentIds);
      const estimatedMinutes = coveredSegments.reduce((sum, s) => sum + s.estimatedMin, 0);

      // Group buckets by compartmentId
      const byComp = new Map<string, typeof journey.capacityBuckets>();
      for (const b of journey.capacityBuckets) {
        if (!coveredSegmentSet.has(b.routeSegmentId)) continue;
        const arr = byComp.get(b.compartmentId) ?? [];
        arr.push(b);
        byComp.set(b.compartmentId, arr);
      }

      for (const [, buckets] of byComp.entries()) {
        if (buckets.length !== coveredSegmentIds.length) continue;
        const comp = buckets[0].compartment;
        const bottleneckAvailable = Math.min(
          ...buckets.map((b) => b.totalPallets - b.reservedPallets),
        );
        if (bottleneckAvailable < minPallets) continue;

        candidates.push({
          journeyId: journey.id,
          truckId: journey.truckId,
          truckCode: journey.truck.code,
          registrationNumber: journey.truck.registrationNumber,
          routeId: journey.routeId,
          routeCode: journey.route.code,
          compartmentId: comp.id,
          compartmentLabel: comp.label,
          zoneCode: comp.zone?.code,
          minTempC: comp.minTempC,
          maxTempC: comp.maxTempC,
          segmentIds: coveredSegmentIds,
          bucketIds: buckets.map((b) => b.id),
          availablePallets: bottleneckAvailable,
          totalPallets: comp.palletCapacity,
          estimatedMinutes,
          arrivalAt: journey.arrivalAt,
        });
      }
    }

    // Prefer options with exact/tighter capacity fit and faster arrival
    candidates.sort((a, b) => {
      if (a.availablePallets !== b.availablePallets) {
        return a.availablePallets - b.availablePallets;
      }
      return a.estimatedMinutes - b.estimatedMinutes;
    });

    return params.ranges.map((range) =>
      candidates.filter((opt) =>
        isTemperatureRangeCompatible(
          opt.minTempC,
          opt.maxTempC,
          range.tempMinC,
          range.tempMaxC,
        ),
      ),
    );
  }

  /**
   * Acquires pessimistic row locks (SELECT ... FOR UPDATE) in DETERMINISTIC
   * sorted UUID order to eliminate circular-wait deadlocks during concurrent
   * multi-truck split bookings.
   */
  async lockBucketsInSortedOrder(
    tx: Prisma.TransactionClient,
    bucketIds: string[],
  ): Promise<Map<string, { id: string; total_pallets: number; reserved_pallets: number }>> {
    const uniqueSorted = [...new Set(bucketIds)].sort((a, b) => a.localeCompare(b));
    if (uniqueSorted.length === 0) {
      return new Map();
    }

    const rows = await tx.$queryRaw<
      Array<{ id: string; total_pallets: number; reserved_pallets: number }>
    >(Prisma.sql`
      SELECT id, total_pallets, reserved_pallets
      FROM capacity_buckets
      WHERE id = ANY(${uniqueSorted}::uuid[])
      ORDER BY id ASC
      FOR UPDATE
    `);

    const map = new Map<string, { id: string; total_pallets: number; reserved_pallets: number }>();
    for (const row of rows) {
      map.set(row.id, row);
    }
    return map;
  }

  /**
   * Atomically reserves pallets across multiple capacity buckets inside an
   * existing PostgreSQL transaction.
   * Combines sorted FOR UPDATE row locking + guarded SQL UPDATE + CHECK constraint.
   * If ANY single bucket cannot satisfy the reservation, throws InsufficientCapacityException
   * so PostgreSQL rolls back ALL previous reservations atomically.
   */
  async reserveBucketsAtomically(
    tx: Prisma.TransactionClient,
    requests: BucketReservationRequest[],
  ): Promise<void> {
    if (requests.length === 0) return;

    // Aggregate quantities per bucketId in case caller references a bucket twice
    const aggregated = new Map<string, number>();
    for (const req of requests) {
      if (req.palletQuantity <= 0) continue;
      aggregated.set(req.bucketId, (aggregated.get(req.bucketId) ?? 0) + req.palletQuantity);
    }

    const sortedBucketIds = [...aggregated.keys()].sort((a, b) => a.localeCompare(b));
    await this.lockBucketsInSortedOrder(tx, sortedBucketIds);

    const valuesSql = Prisma.join(
      sortedBucketIds.map(
        (bucketId) =>
          Prisma.sql`(${bucketId}::uuid, ${aggregated.get(bucketId)!}::int)`,
      ),
    );

    const updated = await tx.$queryRaw<
      Array<{ id: string; total_pallets: number; reserved_pallets: number }>
    >(Prisma.sql`
      UPDATE capacity_buckets AS cb
      SET reserved_pallets = cb.reserved_pallets + v.qty,
          version = cb.version + 1,
          updated_at = NOW()
      FROM (VALUES ${valuesSql}) AS v(id, qty)
      WHERE cb.id = v.id
        AND cb.reserved_pallets + v.qty <= cb.total_pallets
      RETURNING cb.id, cb.total_pallets, cb.reserved_pallets
    `);

    if (updated.length !== sortedBucketIds.length) {
      const updatedIds = new Set(updated.map((r) => r.id));
      const failedBucketId = sortedBucketIds.find((id) => !updatedIds.has(id))!;
      const qty = aggregated.get(failedBucketId)!;
      this.logger.warn(
        `Guarded capacity update rejected for bucket ${failedBucketId} (+${qty} pallets). Rolling back transaction.`,
      );
      throw new InsufficientCapacityException(
        `Insufficient capacity on bucket ${failedBucketId} for ${qty} pallets. Entire transaction rolled back.`,
        { bucketId: failedBucketId, requestedPallets: qty },
      );
    }
  }

  /**
   * Atomically releases previously reserved pallets in deterministic sorted lock order.
   */
  async releaseBucketsAtomically(
    tx: Prisma.TransactionClient,
    requests: BucketReservationRequest[],
  ): Promise<void> {
    if (requests.length === 0) return;

    const aggregated = new Map<string, number>();
    for (const req of requests) {
      if (req.palletQuantity <= 0) continue;
      aggregated.set(req.bucketId, (aggregated.get(req.bucketId) ?? 0) + req.palletQuantity);
    }

    const sortedBucketIds = [...aggregated.keys()].sort((a, b) => a.localeCompare(b));
    await this.lockBucketsInSortedOrder(tx, sortedBucketIds);

    const valuesSql = Prisma.join(
      sortedBucketIds.map(
        (bucketId) =>
          Prisma.sql`(${bucketId}::uuid, ${aggregated.get(bucketId)!}::int)`,
      ),
    );

    await tx.$executeRaw(Prisma.sql`
      UPDATE capacity_buckets AS cb
      SET reserved_pallets = GREATEST(0, cb.reserved_pallets - v.qty),
          version = cb.version + 1,
          updated_at = NOW()
      FROM (VALUES ${valuesSql}) AS v(id, qty)
      WHERE cb.id = v.id
    `);
  }

  async getAvailabilityMatrix(params: {
    originHubId?: string;
    destinationHubId?: string;
    tempMinC?: number;
    tempMaxC?: number;
  }) {
    if (
      params.originHubId &&
      params.destinationHubId &&
      params.tempMinC !== undefined &&
      params.tempMaxC !== undefined
    ) {
      return this.findCompatibleOptions({
        originHubId: params.originHubId,
        destinationHubId: params.destinationHubId,
        tempMinC: params.tempMinC,
        tempMaxC: params.tempMaxC,
      });
    }

    const buckets = await this.prisma.capacityBucket.findMany({
      include: {
        journey: {
          include: {
            truck: true,
            route: { include: { originHub: true, destinationHub: true } },
          },
        },
        routeSegment: { include: { fromHub: true, toHub: true } },
        compartment: { include: { zone: true } },
      },
      orderBy: [
        { journey: { truck: { code: 'asc' } } },
        { journey: { route: { code: 'asc' } } },
        { compartment: { label: 'asc' } },
        { routeSegment: { sequence: 'asc' } },
      ],
    });

    return buckets.map((b) => ({
      bucketId: b.id,
      truckId: b.journey.truckId,
      truckCode: b.journey.truck.code,
      truckStatus: b.journey.truck.status,
      journeyId: b.journeyId,
      journeyStatus: b.journey.status,
      routeCode: b.journey.route.code,
      segmentSeq: b.routeSegment.sequence,
      fromHub: b.routeSegment.fromHub.code,
      toHub: b.routeSegment.toHub.code,
      compartmentId: b.compartmentId,
      compartmentLabel: b.compartment.label,
      zoneCode: b.compartment.zone.code,
      minTempC: b.compartment.minTempC,
      maxTempC: b.compartment.maxTempC,
      totalPallets: b.totalPallets,
      reservedPallets: b.reservedPallets,
      availablePallets: b.totalPallets - b.reservedPallets,
      utilizationPct:
        b.totalPallets > 0
          ? Math.round((b.reservedPallets / b.totalPallets) * 10000) / 100
          : 0,
      version: b.version,
    }));
  }

  async getTruckCapacity(truckId: string) {
    const buckets = await this.prisma.capacityBucket.findMany({
      where: { journey: { truckId } },
      include: {
        journey: { include: { route: true } },
        routeSegment: { include: { fromHub: true, toHub: true } },
        compartment: { include: { zone: true } },
      },
      orderBy: [
        { routeSegment: { sequence: 'asc' } },
        { compartment: { label: 'asc' } },
      ],
    });

    return buckets.map((b) => ({
      bucketId: b.id,
      journeyId: b.journeyId,
      routeCode: b.journey.route.code,
      segment: `${b.routeSegment.fromHub.code}->${b.routeSegment.toHub.code}`,
      sequence: b.routeSegment.sequence,
      compartmentLabel: b.compartment.label,
      zoneCode: b.compartment.zone.code,
      tempRangeC: `${b.compartment.minTempC}..${b.compartment.maxTempC}`,
      totalPallets: b.totalPallets,
      reservedPallets: b.reservedPallets,
      availablePallets: b.totalPallets - b.reservedPallets,
      version: b.version,
    }));
  }
}
