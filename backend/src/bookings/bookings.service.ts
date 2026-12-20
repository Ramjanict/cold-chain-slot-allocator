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
import { CreateBookingDto } from './dto/create-booking.dto';
import { computeRequestHash, generateRefCode } from '../common/utils/hash.util';
import { withPgRetry } from '../common/utils/retry.util';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

export interface BookingExecutionResult {
  statusCode: number;
  replayed: boolean;
  body: Record<string, unknown>;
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

  async createBooking(
    dto: CreateBookingDto,
    idempotencyKey?: string,
  ): Promise<BookingExecutionResult> {
    if (dto.tempMinC > dto.tempMaxC) {
      throw new BadRequestException('tempMinC must be less than or equal to tempMaxC');
    }

    if (dto.explicitAllocations?.length) {
      const sum = dto.explicitAllocations.reduce((acc, a) => acc + a.palletQuantity, 0);
      if (sum !== dto.palletQuantity) {
        throw new BadRequestException(
          `Sum of explicitAllocations (${sum}) must equal palletQuantity (${dto.palletQuantity})`,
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

          // 2. Discover compatible capacity options using the shared Capacity Engine
          const options = await this.capacityEngine.findCompatibleOptions(
            {
              originHubId: dto.originHubId,
              destinationHubId: dto.destinationHubId,
              tempMinC: dto.tempMinC,
              tempMaxC: dto.tempMaxC,
            },
            tx,
          );

          // 3. Build allocation plan (either explicit legs or auto single/split)
          let legs: PlannedAllocationLeg[];
          if (dto.explicitAllocations?.length) {
            legs = dto.explicitAllocations.map((reqLeg) => {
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
              return { option: matched, palletQuantity: reqLeg.palletQuantity };
            });
          } else {
            legs = this.allocationPlanner.planAllocation({
              options,
              requiredPallets: dto.palletQuantity,
              allowSplit: dto.allowSplit ?? true,
            });
          }

          // 4. Atomically lock (sorted UUID order) & reserve ALL buckets across ALL legs
          const bucketRequests: BucketReservationRequest[] = [];
          for (const leg of legs) {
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

          const shipment = await tx.shipment.create({
            data: {
              externalShipmentId: dto.externalShipmentId,
              referenceCode: generateRefCode('SHP'),
              customerName: dto.customerName,
              cargoType: dto.cargoType,
              originHubId: dto.originHubId,
              destinationHubId: dto.destinationHubId,
              tempMinC: dto.tempMinC,
              tempMaxC: dto.tempMaxC,
              palletQuantity: dto.palletQuantity,
              allowSplit: dto.allowSplit ?? true,
              spoilageDeadlineAt: spoilageDeadline,
              status: ShipmentStatus.CONFIRMED,
              metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
            },
          });

          const createdAllocations: Array<any> = [];
          for (const leg of legs) {
            const alloc = await tx.bookingAllocation.create({
              data: {
                shipmentId: shipment.id,
                journeyId: leg.option.journeyId,
                compartmentId: leg.option.compartmentId,
                palletQuantity: leg.palletQuantity,
                status: AllocationStatus.RESERVED,
                isRescue: false,
                segments: {
                  create: leg.option.segmentIds.map((segId, idx) => ({
                    routeSegmentId: segId,
                    capacityBucketId: leg.option.bucketIds[idx],
                    palletQuantity: leg.palletQuantity,
                  })),
                },
              },
              include: {
                compartment: true,
                journey: { include: { truck: true, route: true } },
                segments: true,
              },
            });
            createdAllocations.push(alloc);
          }

          const responsePayload: Record<string, unknown> = {
            id: shipment.id,
            referenceCode: shipment.referenceCode,
            externalShipmentId: shipment.externalShipmentId,
            status: shipment.status,
            isSplitShipment: createdAllocations.length > 1,
            palletQuantity: shipment.palletQuantity,
            tempRangeC: { min: shipment.tempMinC, max: shipment.tempMaxC },
            spoilageDeadlineAt: shipment.spoilageDeadlineAt,
            allocations: createdAllocations.map((a) => ({
              allocationId: a.id,
              truckId: a.journey.truckId,
              truckCode: a.journey.truck.code,
              routeCode: a.journey.route.code,
              journeyId: a.journeyId,
              compartmentId: a.compartmentId,
              compartmentLabel: a.compartment.label,
              palletQuantity: a.palletQuantity,
              segmentCount: a.segments.length,
              status: a.status,
            })),
            createdAt: shipment.createdAt,
          };

          // 6. Write immutable audit log + transactional outbox event
          await this.auditService.recordAudit(
            {
              actorRef: dto.externalShipmentId ?? 'erp-api',
              action: createdAllocations.length > 1 ? 'SPLIT_BOOKING_CONFIRMED' : 'BOOKING_CONFIRMED',
              entityType: 'SHIPMENT',
              entityId: shipment.id,
              metadata: {
                palletQuantity: dto.palletQuantity,
                legs: createdAllocations.length,
                idempotencyKey: idempotencyKey ?? null,
              },
            },
            tx,
          );

          await this.auditService.recordOutbox(
            {
              eventType: 'booking.confirmed',
              aggregateId: shipment.id,
              payload: responsePayload,
            },
            tx,
          );

          await this.auditService.recordOutbox(
            {
              eventType: 'capacity.updated',
              aggregateId: shipment.id,
              payload: {
                reason: 'booking.confirmed',
                shipmentId: shipment.id,
                truckCodes: createdAllocations.map((a) => a.journey.truck.code),
              },
            },
            tx,
          );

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
          maxWait: 5000,
          timeout: 15000,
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
      return this.prisma.$transaction(async (tx) => {
        const shipment = await tx.shipment.findUnique({
          where: { id },
          include: {
            allocations: {
              where: { status: { in: [AllocationStatus.RESERVED, AllocationStatus.IN_TRANSIT, AllocationStatus.AFFECTED] } },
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

        await tx.bookingAllocation.updateMany({
          where: {
            id: { in: shipment.allocations.map((a) => a.id) },
          },
          data: { status: AllocationStatus.CANCELLED },
        });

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

        await this.auditService.recordOutbox(
          {
            eventType: 'booking.cancelled',
            aggregateId: id,
            payload: { shipmentId: id, referenceCode: shipment.referenceCode, reason },
          },
          tx,
        );

        await this.auditService.recordOutbox(
          {
            eventType: 'capacity.updated',
            aggregateId: id,
            payload: { reason: 'booking.cancelled', shipmentId: id },
          },
          tx,
        );

        return updated;
      });
    });
  }
}
