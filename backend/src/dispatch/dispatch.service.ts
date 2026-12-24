import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AllocationStatus,
  DispatchDecisionType,
  DisruptionStatus,
  Prisma,
  RescuePlanStatus,
  ShipmentStatus,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  BucketReservationRequest,
  CapacityEngineService,
} from '../capacity/capacity-engine.service';
import { RescueValidatorService } from '../rescue/rescue-validator.service';
import {
  ApproveRescuePlanDto,
  OverrideRescuePlanDto,
  RejectRescuePlanDto,
} from './dto/dispatch.dto';
import { RescuePlanConflictException } from '../common/exceptions/domain.exceptions';
import { withPgRetry } from '../common/utils/retry.util';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';

@Injectable()
export class DispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly capacityEngine: CapacityEngineService,
    private readonly rescueValidator: RescueValidatorService,
  ) {}

  async approvePlan(rescuePlanId: string, dto: ApproveRescuePlanDto) {
    return this.executeApprovalOrOverride(rescuePlanId, {
      expectedVersion: dto.expectedVersion,
      dispatcherRef: dto.dispatcherRef,
      reason: dto.reason,
      decisionType: DispatchDecisionType.APPROVE,
    });
  }

  async overridePlan(rescuePlanId: string, dto: OverrideRescuePlanDto) {
    return this.executeApprovalOrOverride(rescuePlanId, {
      expectedVersion: dto.expectedVersion,
      dispatcherRef: dto.dispatcherRef,
      reason: dto.reason,
      overrideCandidateId: dto.overrideCandidateId,
      decisionType: DispatchDecisionType.OVERRIDE,
    });
  }

  async rejectPlan(rescuePlanId: string, dto: RejectRescuePlanDto) {
    return withPgRetry(async () => {
      return this.prisma.$transaction(
        async (tx) => {
          const plan = await tx.rescuePlan.findUnique({ where: { id: rescuePlanId } });
        if (!plan) {
          throw new NotFoundException(`RescuePlan ${rescuePlanId} not found`);
        }

        const locked = await tx.$queryRaw<
          Array<{ id: string; version: number; status: DisruptionStatus }>
        >(Prisma.sql`
          SELECT id, version, status
          FROM disruptions
          WHERE id = ${plan.disruptionId}::uuid
          FOR UPDATE
        `);

        const disruption = locked[0];
        if (!disruption || disruption.version !== dto.expectedVersion) {
          throw new RescuePlanConflictException(
            'This disruption has already been resolved or modified by another dispatcher.',
            {
              expectedVersion: dto.expectedVersion,
              currentVersion: disruption?.version,
              currentStatus: disruption?.status,
            },
          );
        }

        if (plan.status !== RescuePlanStatus.PENDING) {
          throw new RescuePlanConflictException(
            `Rescue plan is already ${plan.status} and cannot be rejected.`,
            { currentPlanStatus: plan.status },
          );
        }

        const updatedDisruption = await tx.disruption.update({
          where: { id: disruption.id },
          data: { version: { increment: 1 } },
        });

        await tx.rescuePlan.update({
          where: { id: rescuePlanId },
          data: { status: RescuePlanStatus.REJECTED },
        });

        const decision = await tx.dispatchDecision.create({
          data: {
            rescuePlanId,
            disruptionId: disruption.id,
            dispatcherRef: dto.dispatcherRef,
            decision: DispatchDecisionType.REJECT,
            expectedVersion: dto.expectedVersion,
            resultingVersion: updatedDisruption.version,
            overrideReason: dto.reason,
          },
        });

        await this.auditService.recordAudit(
          {
            actorRef: dto.dispatcherRef,
            action: 'RESCUE_PLAN_REJECTED',
            entityType: 'RESCUE_PLAN',
            entityId: rescuePlanId,
            metadata: {
              disruptionId: disruption.id,
              reason: dto.reason,
              expectedVersion: dto.expectedVersion,
              resultingVersion: updatedDisruption.version,
            },
          },
          tx,
        );

        await this.auditService.recordOutbox(
          {
            eventType: 'rescue.plan.rejected',
            aggregateId: rescuePlanId,
            payload: {
              rescuePlanId,
              disruptionId: disruption.id,
              dispatcherRef: dto.dispatcherRef,
              disruptionVersion: updatedDisruption.version,
              reason: dto.reason,
            },
          },
          tx,
        );

        return {
          status: 'REJECTED',
          rescuePlanId,
          disruptionVersion: updatedDisruption.version,
          decision,
        };
      },
      INTERACTIVE_TX_OPTIONS);
    });
  }

  /**
   * Core conflict-free atomic dispatcher approval/override transaction:
   * 1. SELECT ... FOR UPDATE on disruption row (serializes concurrent dispatchers)
   * 2. Verify optimistic version (expectedVersion === disruption.version)
   * 3. Verify plan is still PENDING & disruption is not already dispatched/resolved
   * 4. Re-validate candidate via non-bypassable deterministic RescueValidatorService
   * 5. Atomically reserve rescue capacity using shared CapacityEngineService
   * 6. Atomically release disrupted truck capacity buckets
   * 7. Mark winning plan DISPATCHED (backed by partial unique index!) & supersede peers
   * 8. Increment disruption.version & persist immutable DispatchDecision + Audit + Outbox
   */
  private async executeApprovalOrOverride(
    rescuePlanId: string,
    params: {
      expectedVersion: number;
      dispatcherRef: string;
      reason?: string;
      overrideCandidateId?: string;
      decisionType: DispatchDecisionType;
    },
  ) {
    try {
      return await withPgRetry(async () => {
        return this.prisma.$transaction(
          async (tx) => {
            const plan = await tx.rescuePlan.findUnique({
            where: { id: rescuePlanId },
            include: {
              candidates: {
                include: { truck: true, compartment: true },
              },
            },
          });

          if (!plan) {
            throw new NotFoundException(`RescuePlan ${rescuePlanId} not found`);
          }

          // 1. Pessimistic lock on parent disruption row
          const lockedRows = await tx.$queryRaw<
            Array<{
              id: string;
              version: number;
              status: DisruptionStatus;
              truck_id: string;
            }>
          >(Prisma.sql`
            SELECT id, version, status, truck_id
            FROM disruptions
            WHERE id = ${plan.disruptionId}::uuid
            FOR UPDATE
          `);

          const disruption = lockedRows[0];
          if (!disruption) {
            throw new NotFoundException(`Disruption ${plan.disruptionId} not found`);
          }

          // 2. Optimistic concurrency version check
          if (disruption.version !== params.expectedVersion) {
            throw new RescuePlanConflictException(
              'This disruption has already been resolved or modified by another dispatcher.',
              {
                expectedVersion: params.expectedVersion,
                currentVersion: disruption.version,
                currentStatus: disruption.status,
              },
            );
          }

          // 3. State guard
          if (
            disruption.status === DisruptionStatus.RESCUE_DISPATCHED ||
            disruption.status === DisruptionStatus.RESOLVED
          ) {
            throw new RescuePlanConflictException(
              `Disruption is already ${disruption.status}.`,
              { currentStatus: disruption.status, currentVersion: disruption.version },
            );
          }

          if (plan.status !== RescuePlanStatus.PENDING) {
            throw new RescuePlanConflictException(
              `Rescue plan is ${plan.status}, not PENDING.`,
              { currentPlanStatus: plan.status },
            );
          }

          const originalSelected = plan.candidates.find((c) => c.isSelected);
          const targetCandidate = params.overrideCandidateId
            ? plan.candidates.find((c) => c.id === params.overrideCandidateId)
            : originalSelected;

          if (!targetCandidate || !targetCandidate.journeyId) {
            throw new RescuePlanConflictException(
              'No valid eligible rescue candidate selected for dispatch.',
            );
          }

          // Load affected allocations on disrupted truck
          const affectedAllocations = await tx.bookingAllocation.findMany({
            where: {
              journey: { truckId: disruption.truck_id },
              status: {
                in: [
                  AllocationStatus.AFFECTED,
                  AllocationStatus.RESERVED,
                  AllocationStatus.IN_TRANSIT,
                ],
              },
            },
            include: { shipment: true, segments: true },
          });

          const totalPallets =
            affectedAllocations.reduce((sum, a) => sum + a.palletQuantity, 0) ||
            plan.totalPallets;
          const firstShipment = affectedAllocations[0]?.shipment;

          // 4. Hard deterministic revalidation inside the transaction
          if (firstShipment) {
            const strictestMin = Math.max(
              ...affectedAllocations.map((a) => a.shipment.tempMinC),
            );
            const strictestMax = Math.min(
              ...affectedAllocations.map((a) => a.shipment.tempMaxC),
            );
            const validation = await this.rescueValidator.validateCandidateInTransaction(tx, {
              disruptedTruckId: disruption.truck_id,
              candidateTruckId: targetCandidate.truckId,
              candidateCompartmentId: targetCandidate.compartmentId,
              candidateJourneyId: targetCandidate.journeyId,
              originHubId: firstShipment.originHubId,
              destinationHubId: firstShipment.destinationHubId,
              requiredPallets: totalPallets,
              cargoTempMinC: strictestMin,
              cargoTempMaxC: strictestMax,
              estimatedArrivalMin: targetCandidate.estimatedArrivalMin,
              safeWindowMin: targetCandidate.safeWindowMin,
            });
            this.rescueValidator.assertValid(validation);

            // 5. Reserve rescue capacity using shared CapacityEngineService (sorted FOR UPDATE)
            const reserveReqs: BucketReservationRequest[] = validation.bucketIds.map(
              (bucketId) => ({
                bucketId,
                palletQuantity: totalPallets,
              }),
            );
            await this.capacityEngine.reserveBucketsAtomically(tx, reserveReqs);

            // 6. Release disrupted truck's reserved buckets atomically
            const releaseReqs: BucketReservationRequest[] = [];
            for (const alloc of affectedAllocations) {
              for (const seg of alloc.segments) {
                releaseReqs.push({
                  bucketId: seg.capacityBucketId,
                  palletQuantity: seg.palletQuantity,
                });
              }
            }
            await this.capacityEngine.releaseBucketsAtomically(tx, releaseReqs);

            // Mark old allocations released and create rescue allocations
            await tx.bookingAllocation.updateMany({
              where: { id: { in: affectedAllocations.map((a) => a.id) } },
              data: { status: AllocationStatus.RELEASED },
            });

            for (const oldAlloc of affectedAllocations) {
              await tx.bookingAllocation.create({
                data: {
                  shipmentId: oldAlloc.shipmentId,
                  journeyId: targetCandidate.journeyId,
                  compartmentId: targetCandidate.compartmentId,
                  palletQuantity: oldAlloc.palletQuantity,
                  status: AllocationStatus.RESERVED,
                  isRescue: true,
                  segments: {
                    create: validation.segmentIds.map((segId, idx) => ({
                      routeSegmentId: segId,
                      capacityBucketId: validation.bucketIds[idx],
                      palletQuantity: oldAlloc.palletQuantity,
                    })),
                  },
                },
              });
            }

            const affectedShipmentIds = [...new Set(affectedAllocations.map((a) => a.shipmentId))];
            await tx.shipment.updateMany({
              where: { id: { in: affectedShipmentIds } },
              data: { status: ShipmentStatus.RESCUED },
            });
          }

          // Update selected candidate marker if overridden
          if (params.overrideCandidateId && params.overrideCandidateId !== originalSelected?.id) {
            await tx.rescueCandidate.updateMany({
              where: { rescuePlanId },
              data: { isSelected: false },
            });
            await tx.rescueCandidate.update({
              where: { id: targetCandidate.id },
              data: { isSelected: true },
            });
          }

          // 7. Mark winning plan DISPATCHED (enforced by partial unique index!) & supersede others
          await tx.rescuePlan.update({
            where: { id: rescuePlanId },
            data: { status: RescuePlanStatus.DISPATCHED },
          });

          await tx.rescuePlan.updateMany({
            where: {
              disruptionId: disruption.id,
              id: { not: rescuePlanId },
              status: RescuePlanStatus.PENDING,
            },
            data: { status: RescuePlanStatus.SUPERSEDED },
          });

          // 8. Increment disruption version & record immutable decision + audit + outbox
          const updatedDisruption = await tx.disruption.update({
            where: { id: disruption.id },
            data: {
              status: DisruptionStatus.RESCUE_DISPATCHED,
              version: { increment: 1 },
            },
          });

          const decision = await tx.dispatchDecision.create({
            data: {
              rescuePlanId,
              disruptionId: disruption.id,
              dispatcherRef: params.dispatcherRef,
              decision: params.decisionType,
              expectedVersion: params.expectedVersion,
              resultingVersion: updatedDisruption.version,
              overrideReason: params.reason,
              previousCandidateId: originalSelected?.id,
              selectedCandidateId: targetCandidate.id,
            },
          });

          await this.auditService.recordAudit(
            {
              actorRef: params.dispatcherRef,
              action:
                params.decisionType === DispatchDecisionType.OVERRIDE
                  ? 'RESCUE_PLAN_OVERRIDDEN'
                  : 'RESCUE_PLAN_APPROVED',
              entityType: 'RESCUE_PLAN',
              entityId: rescuePlanId,
              metadata: {
                disruptionId: disruption.id,
                rescueTruckCode: targetCandidate.truck.code,
                compartmentLabel: targetCandidate.compartment.label,
                rescuedPallets: totalPallets,
                expectedVersion: params.expectedVersion,
                resultingVersion: updatedDisruption.version,
                reason: params.reason,
              },
            },
            tx,
          );

          await tx.outboxEvent.createMany({
            data: [
              {
                eventType: 'rescue.dispatched',
                aggregateId: rescuePlanId,
                payload: {
                  rescuePlanId,
                  disruptionId: disruption.id,
                  disruptionVersion: updatedDisruption.version,
                  dispatcherRef: params.dispatcherRef,
                  decision: params.decisionType,
                  rescueTruckCode: targetCandidate.truck.code,
                  compartmentLabel: targetCandidate.compartment.label,
                  rescuedPallets: totalPallets,
                } as Prisma.InputJsonValue,
              },
              {
                eventType: 'capacity.updated',
                aggregateId: rescuePlanId,
                payload: {
                  reason: 'rescue.dispatched',
                  rescueTruckCode: targetCandidate.truck.code,
                } as Prisma.InputJsonValue,
              },
            ],
          });

          return {
            status: 'DISPATCHED',
            decision: params.decisionType,
            rescuePlanId,
            disruptionId: disruption.id,
            disruptionVersion: updatedDisruption.version,
            rescueTruckCode: targetCandidate.truck.code,
            compartmentLabel: targetCandidate.compartment.label,
            rescuedPallets: totalPallets,
            dispatchDecision: decision,
          };
        },
        INTERACTIVE_TX_OPTIONS);
      });
    } catch (err) {
      // Log conflicted attempts outside rolled-back transaction for full audit trail
      if (err instanceof RescuePlanConflictException) {
        await this.auditService
          .recordAudit({
            actorRef: params.dispatcherRef,
            action: 'RESCUE_DISPATCH_CONFLICT',
            entityType: 'RESCUE_PLAN',
            entityId: rescuePlanId,
            metadata: {
              expectedVersion: params.expectedVersion,
              decisionAttempted: params.decisionType,
              message: err.message,
            },
          })
          .catch(() => undefined);
      }
      throw err;
    }
  }
}
