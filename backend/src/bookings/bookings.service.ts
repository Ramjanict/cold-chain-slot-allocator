import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AllocationStatus, Prisma, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  BucketReservationRequest,
  CapacityEngineService,
} from '../capacity/capacity-engine.service';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { AuditService } from '../audit/audit.service';
import { AllocationPlannerService, PlannedAllocationLeg } from './allocation-planner.service';
import { BookingZoneRequestDto, CreateBookingDto } from './dto/create-booking.dto';
import { computeRequestHash, generateRefCode } from '../common/utils/hash.util';
import { withPgRetry } from '../common/utils/retry.util';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

export interface BookingExecutionResult {
  statusCode: number;
  replayed: boolean;
  body: Record<string, unknown>;
}

interface NormalizedZoneRequest {
  zoneCode?: string;
  tempMinC: number;
  tempMaxC: number;
  palletQuantity: number;
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly capacityEngine: CapacityEngineService,
    private readonly allocationPlanner: AllocationPlannerService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
  ) {}

  private normalizeZoneRequests(dto: CreateBookingDto): NormalizedZoneRequest[] {
    if (dto.zoneRequests?.length) {
      if (dto.explicitAllocations?.length) {
        throw new BadRequestException(
          'Cannot combine zoneRequests with explicitAllocations in the same booking request.',
        );
      }
      return dto.zoneRequests.map((z: BookingZoneRequestDto) => {
        if (z.tempMinC > z.tempMaxC) {
          throw new BadRequestException(
            `Zone ${z.zoneCode ?? 'custom'}: tempMinC (${z.tempMinC}) must be less than or equal to tempMaxC (${z.tempMaxC})`,
          );
        }
        return {
          zoneCode: z.zoneCode?.trim().toUpperCase() || undefined,
          tempMinC: z.tempMinC,
          tempMaxC: z.tempMaxC,
          palletQuantity: z.palletQuantity,
        };
      });
    }

    if (
      dto.tempMinC === undefined ||
      dto.tempMaxC === undefined ||
      dto.palletQuantity === undefined
    ) {
      throw new BadRequestException(
        'Provide either zoneRequests or tempMinC, tempMaxC, and palletQuantity.',
      );
    }

    if (dto.tempMinC > dto.tempMaxC) {
      throw new BadRequestException('tempMinC must be less than or equal to tempMaxC');
    }

    return [
      {
        tempMinC: dto.tempMinC,
        tempMaxC: dto.tempMaxC,
        palletQuantity: dto.palletQuantity,
      },
    ];
  }

  async createBooking(
    dto: CreateBookingDto,
    idempotencyKey?: string,
  ): Promise<BookingExecutionResult> {
    const zoneRequests = this.normalizeZoneRequests(dto);
    const totalPallets = zoneRequests.reduce((sum, z) => sum + z.palletQuantity, 0);
    const summaryTempMinC = Math.min(...zoneRequests.map((z) => z.tempMinC));
    const summaryTempMaxC = Math.max(...zoneRequests.map((z) => z.tempMaxC));

    if (dto.explicitAllocations?.length) {
      const sum = dto.explicitAllocations.reduce((acc, a) => acc + a.palletQuantity, 0);
      if (sum !== totalPallets) {
        throw new BadRequestException(
          `Sum of explicitAllocations (${sum}) must equal palletQuantity (${totalPallets})`,
        );
      }
    }

    const requestHash = computeRequestHash(dto);
    const scope = 'POST:/api/v1/bookings';

    return withPgRetry(async () => {
      return this.prisma.$transaction(
        async (tx) => {
          let idemRecordId: string | null = null;

          // 1. Atomic idempotency check (runs inside the SAME DB transaction!)
          if (idempotencyKey) {
            const acq = await this.idempotencyService.acquireOrReplay(tx, {
              scope,
              key: idempotencyKey,
              requestHash,
            });
            if (acq.kind === 'REPLAY') {
              return {
                statusCode: acq.statusCode,
                replayed: true,
                body: acq.body,
              };
            }
            idemRecordId = acq.recordId;
          }

          // 2. Discover compatible capacity options & build allocation plan
          const legs: PlannedAllocationLeg[] = [];
          const allowSplit = dto.allowSplit ?? true;

          if (dto.explicitAllocations?.length) {
            const options = await this.capacityEngine.findCompatibleOptions(
              {
                originHubId: dto.originHubId,
                destinationHubId: dto.destinationHubId,
                tempMinC: summaryTempMinC,
                tempMaxC: summaryTempMaxC,
              },
              tx,
            );

            for (const reqLeg of dto.explicitAllocations) {
              const matched = options.find(
                (o) =>
                  o.journeyId === reqLeg.journeyId &&
                  o.compartmentId === reqLeg.compartmentId,
              );
              if (!matched) {
                throw new InsufficientCapacityException(
                  `Explicit leg (journey=${reqLeg.journeyId}, compartment=${reqLeg.compartmentId}) is not compatible or unavailable. Entire split shipment rolled back.`,
                  { reqLeg },
                );
              }
              legs.push({ option: matched, palletQuantity: reqLeg.palletQuantity });
            }
          } else {
            // Track already-planned pallets per (journey, compartment) so multiple
            // zone requests with overlapping ranges can never double-allocate capacity.
            // Load active journeys & buckets ONCE inside the transaction.
            const optionsByZone = await this.capacityEngine.findCompatibleOptionsForRanges(
              {
                originHubId: dto.originHubId,
                destinationHubId: dto.destinationHubId,
                ranges: zoneRequests.map((z) => ({
                  tempMinC: z.tempMinC,
                  tempMaxC: z.tempMaxC,
                })),
              },
              tx,
            );

            const plannedByKey = new Map<string, number>();

            for (let i = 0; i < zoneRequests.length; i++) {
              const req = zoneRequests[i];
              const rawOptions = optionsByZone[i];

              const adjustedOptions = rawOptions
                .map((opt) => {
                  const key = `${opt.journeyId}:${opt.compartmentId}`;
                  const used = plannedByKey.get(key) ?? 0;
                  return {
                    ...opt,
                    availablePallets: Math.max(0, opt.availablePallets - used),
                  };
                })
                .filter((opt) => opt.availablePallets > 0);

              let zoneLegs: PlannedAllocationLeg[];
              try {
                zoneLegs = this.allocationPlanner.planAllocation({
                  options: adjustedOptions,
                  requiredPallets: req.palletQuantity,
                  allowSplit,
                });
              } catch (err) {
                if (zoneRequests.length > 1 && err instanceof InsufficientCapacityException) {
                  const zoneLabel =
                    req.zoneCode ?? `${req.tempMinC}..${req.tempMaxC}°C`;
                  throw new InsufficientCapacityException(
                    `[${zoneLabel}] ${err.message} Entire multi-zone booking rolled back.`,
                    {
                      zone: zoneLabel,
                      tempMinC: req.tempMinC,
                      tempMaxC: req.tempMaxC,
                      requestedPallets: req.palletQuantity,
                    },
                  );
                }
                throw err;
              }

              for (const leg of zoneLegs) {
                const key = `${leg.option.journeyId}:${leg.option.compartmentId}`;
                plannedByKey.set(key, (plannedByKey.get(key) ?? 0) + leg.palletQuantity);
                legs.push(leg);
              }
            }
          }

          // 3. Merge duplicate (journeyId, compartmentId) legs before persisting
          // while keeping segment bucket reservation totals exact.
          const mergedLegsMap = new Map<string, PlannedAllocationLeg>();
          for (const leg of legs) {
            const key = `${leg.option.journeyId}:${leg.option.compartmentId}`;
            const existing = mergedLegsMap.get(key);
            if (existing) {
              existing.palletQuantity += leg.palletQuantity;
            } else {
              mergedLegsMap.set(key, {
                option: leg.option,
                palletQuantity: leg.palletQuantity,
              });
            }
          }
          const finalLegs = Array.from(mergedLegsMap.values());

          // 4. Atomically lock (sorted UUID order) & reserve ALL buckets across ALL legs & zones
          const bucketRequests: BucketReservationRequest[] = [];
          for (const leg of finalLegs) {
            for (const bucketId of leg.option.bucketIds) {
              bucketRequests.push({
                bucketId,
                palletQuantity: leg.palletQuantity,
              });
            }
          }

          await this.capacityEngine.reserveBucketsAtomically(tx, bucketRequests);

          // 5. Persist Shipment + BookingAllocations + AllocationSegments
          const spoilageDeadline = dto.spoilageDeadlineAt
            ? new Date(dto.spoilageDeadlineAt)
            : new Date(Date.now() + 6 * 60 * 60 * 1000);

          const metadataPayload: Record<string, unknown> = {
            ...(dto.metadata ?? {}),
            ...(zoneRequests.length > 1 || dto.zoneRequests?.length
              ? { zoneRequests }
              : {}),
          };

          const shipment = await tx.shipment.create({
            data: {
              externalShipmentId: dto.externalShipmentId,
              referenceCode: generateRefCode('SHP'),
              customerName: dto.customerName,
              cargoType: dto.cargoType,
              originHubId: dto.originHubId,
              destinationHubId: dto.destinationHubId,
              tempMinC: summaryTempMinC,
              tempMaxC: summaryTempMaxC,
              palletQuantity: totalPallets,
              allowSplit,
              spoilageDeadlineAt: spoilageDeadline,
              status: ShipmentStatus.CONFIRMED,
              metadata: metadataPayload as Prisma.InputJsonValue,
            },
          });

          // Bulk-insert allocations and segments in 2 flat SQL statements instead of
          // N nested Prisma create + include round-trips per leg.
          const allocationRows = finalLegs.map((leg) => ({
            id: randomUUID(),
            shipmentId: shipment.id,
            journeyId: leg.option.journeyId,
            compartmentId: leg.option.compartmentId,
            palletQuantity: leg.palletQuantity,
            status: AllocationStatus.RESERVED,
            isRescue: false,
            leg,
          }));

          await tx.bookingAllocation.createMany({
            data: allocationRows.map((row) => ({
              id: row.id,
              shipmentId: row.shipmentId,
              journeyId: row.journeyId,
              compartmentId: row.compartmentId,
              palletQuantity: row.palletQuantity,
              status: row.status,
              isRescue: row.isRescue,
            })),
          });

          const segmentRows = allocationRows.flatMap((row) =>
            row.leg.option.segmentIds.map((segId, idx) => ({
              allocationId: row.id,
              routeSegmentId: segId,
              capacityBucketId: row.leg.option.bucketIds[idx],
              palletQuantity: row.palletQuantity,
            })),
          );

          await tx.bookingAllocationSegment.createMany({
            data: segmentRows,
          });

          const isMultiZone = zoneRequests.length > 1;
          const responsePayload: Record<string, unknown> = {
            id: shipment.id,
            referenceCode: shipment.referenceCode,
            externalShipmentId: shipment.externalShipmentId,
            status: shipment.status,
            isSplitShipment: allocationRows.length > 1,
            isMultiZone,
            palletQuantity: shipment.palletQuantity,
            tempRangeC: { min: shipment.tempMinC, max: shipment.tempMaxC },
            zoneRequests,
            spoilageDeadlineAt: shipment.spoilageDeadlineAt,
            allocations: allocationRows.map((row) => ({
              allocationId: row.id,
              truckId: row.leg.option.truckId,
              truckCode: row.leg.option.truckCode,
              routeCode: row.leg.option.routeCode,
              journeyId: row.journeyId,
              compartmentId: row.compartmentId,
              compartmentLabel: row.leg.option.compartmentLabel,
              zoneCode: row.leg.option.zoneCode,
              tempRangeC: {
                min: row.leg.option.minTempC,
                max: row.leg.option.maxTempC,
              },
              palletQuantity: row.palletQuantity,
              segmentCount: row.leg.option.segmentIds.length,
              status: row.status,
            })),
            createdAt: shipment.createdAt,
          };

          // 6. Write immutable audit log + transactional outbox events (batched)
          await this.auditService.recordAudit(
            {
              actorRef: dto.externalShipmentId ?? 'erp-api',
              action:
                allocationRows.length > 1
                  ? 'SPLIT_BOOKING_CONFIRMED'
                  : 'BOOKING_CONFIRMED',
              entityType: 'SHIPMENT',
              entityId: shipment.id,
              metadata: {
                palletQuantity: totalPallets,
                legs: allocationRows.length,
                zones: zoneRequests.map((z) => z.zoneCode ?? `${z.tempMinC}..${z.tempMaxC}`),
                isMultiZone,
                idempotencyKey: idempotencyKey ?? null,
              },
            },
            tx,
          );

          await tx.outboxEvent.createMany({
            data: [
              {
                eventType: 'booking.confirmed',
                aggregateId: shipment.id,
                payload: responsePayload as Prisma.InputJsonValue,
              },
              {
                eventType: 'capacity.updated',
                aggregateId: shipment.id,
                payload: {
                  reason: 'booking.confirmed',
                  shipmentId: shipment.id,
                  truckCodes: allocationRows.map((row) => row.leg.option.truckCode),
                } as Prisma.InputJsonValue,
              },
            ],
          });

          // 7. Save idempotency result atomically inside the same transaction
          if (idemRecordId) {
            await this.idempotencyService.complete(tx, {
              recordId: idemRecordId,
              statusCode: 201,
              body: responsePayload,
            });
          }

          return {
            statusCode: 201,
            replayed: false,
            body: responsePayload,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 10000,
          timeout: 30000,
        },
      );
    });
  }

  async listBookings() {
    return this.prisma.shipment.findMany({
      include: {
        originHub: true,
        destinationHub: true,
        allocations: {
          include: {
            compartment: { include: { zone: true } },
            journey: { include: { truck: true, route: true } },
            segments: { include: { routeSegment: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getBookingById(id: string) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      include: {
        originHub: true,
        destinationHub: true,
        allocations: {
          include: {
            compartment: { include: { zone: true } },
            journey: { include: { truck: true, route: true } },
            segments: {
              include: {
                routeSegment: { include: { fromHub: true, toHub: true } },
                capacityBucket: true,
              },
            },
          },
        },
      },
    });
    if (!shipment) {
      throw new NotFoundException(`Booking/Shipment ${id} not found`);
    }
    return shipment;
  }

  async cancelBooking(id: string, reason = 'Cancelled by operator') {
    return withPgRetry(async () => {
      return this.prisma.$transaction(
        async (tx) => {
          const shipment = await tx.shipment.findUnique({
            where: { id },
            include: {
              allocations: {
                where: {
                  status: {
                    in: [
                      AllocationStatus.RESERVED,
                      AllocationStatus.IN_TRANSIT,
                      AllocationStatus.AFFECTED,
                    ],
                  },
                },
                include: { segments: true },
              },
            },
          });

          if (!shipment) {
            throw new NotFoundException(`Shipment ${id} not found`);
          }
          if (shipment.status === ShipmentStatus.CANCELLED) {
            throw new ConflictException(`Shipment ${id} is already cancelled`);
          }

          const releaseRequests: BucketReservationRequest[] = [];
          for (const alloc of shipment.allocations) {
            for (const seg of alloc.segments) {
              releaseRequests.push({
                bucketId: seg.capacityBucketId,
                palletQuantity: seg.palletQuantity,
              });
            }
          }

          await this.capacityEngine.releaseBucketsAtomically(tx, releaseRequests);

          if (shipment.allocations.length > 0) {
            await tx.bookingAllocation.updateMany({
              where: {
                id: { in: shipment.allocations.map((a) => a.id) },
              },
              data: { status: AllocationStatus.CANCELLED },
            });
          }

          const updated = await tx.shipment.update({
            where: { id },
            data: { status: ShipmentStatus.CANCELLED },
          });

          await this.auditService.recordAudit(
            {
              actorRef: 'operator',
              action: 'BOOKING_CANCELLED',
              entityType: 'SHIPMENT',
              entityId: id,
              metadata: { reason, releasedBucketCount: releaseRequests.length },
            },
            tx,
          );

          await tx.outboxEvent.createMany({
            data: [
              {
                eventType: 'booking.cancelled',
                aggregateId: id,
                payload: {
                  shipmentId: id,
                  referenceCode: shipment.referenceCode,
                  reason,
                } as Prisma.InputJsonValue,
              },
              {
                eventType: 'capacity.updated',
                aggregateId: id,
                payload: {
                  reason: 'booking.cancelled',
                  shipmentId: id,
                } as Prisma.InputJsonValue,
              },
            ],
          });

          return updated;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 10000,
          timeout: 30000,
        },
      );
    });
  }
}
