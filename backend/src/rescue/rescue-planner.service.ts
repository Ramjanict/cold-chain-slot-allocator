import { Injectable, NotFoundException } from '@nestjs/common';
import { AllocationStatus, DisruptionStatus, Prisma, RescuePlanStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CandidateFilterService, AffectedCargoSummary } from './candidate-filter.service';
import { CandidateRankingService } from './candidate-ranking.service';
import { generateRefCode } from '../common/utils/hash.util';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';

@Injectable()
export class RescuePlannerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly candidateFilter: CandidateFilterService,
    private readonly candidateRanker: CandidateRankingService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Generates a persisted RescuePlan for a disruption using:
   * 1. Hard deterministic CandidateFilterService
   * 2. Local AI-assisted CandidateRankingService
   * 3. Full audit preservation of BOTH eligible and rejected candidates
   */
  async generatePlanForDisruption(disruptionId: string, actorRef = 'rescue-planner') {
    const disruption = await this.prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        truck: {
          include: {
            journeys: {
              include: {
                route: { include: { originHub: true, destinationHub: true } },
                bookingAllocations: {
                  where: {
                    status: {
                      in: [
                        AllocationStatus.RESERVED,
                        AllocationStatus.IN_TRANSIT,
                        AllocationStatus.AFFECTED,
                      ],
                    },
                  },
                  include: { shipment: true },
                },
              },
            },
          },
        },
      },
    });

    if (!disruption) {
      throw new NotFoundException(`Disruption ${disruptionId} not found`);
    }

    // Gather affected shipments from disrupted truck
    const affectedAllocations = disruption.truck.journeys.flatMap((j) =>
      j.bookingAllocations.map((a) => ({ ...a, route: j.route })),
    );

    // If truck has active shipments, compute strictest temp & total pallets
    const firstShipment = affectedAllocations[0]?.shipment;
    const totalPallets =
      affectedAllocations.reduce((sum, a) => sum + a.palletQuantity, 0) ||
      disruption.affectedPallets ||
      1;
    const originHubId =
      firstShipment?.originHubId ?? disruption.truck.journeys[0]?.route.originHubId;
    const destinationHubId =
      firstShipment?.destinationHubId ?? disruption.truck.journeys[0]?.route.destinationHubId;

    const strictestTempMinC =
      affectedAllocations.length > 0
        ? Math.max(...affectedAllocations.map((a) => a.shipment.tempMinC))
        : 2;
    const strictestTempMaxC =
      affectedAllocations.length > 0
        ? Math.min(...affectedAllocations.map((a) => a.shipment.tempMaxC))
        : 8;

    const cargo: AffectedCargoSummary = {
      shipmentIds: [...new Set(affectedAllocations.map((a) => a.shipmentId))],
      totalPallets,
      originHubId,
      destinationHubId,
      strictestTempMinC,
      strictestTempMaxC,
      safeWindowMinutes: disruption.safeWindowMinutes,
      disruptionLat: disruption.currentLat ?? disruption.truck.currentLat ?? 23.4607,
      disruptionLng: disruption.currentLng ?? disruption.truck.currentLng ?? 91.1809,
      disruptedTruckId: disruption.truckId,
      coveredRouteSegmentsCount: 1,
    };

    // Fetch all potentially relevant candidate journeys
    const candidateJourneys = await this.prisma.truckJourney.findMany({
      where: {
        truckId: { not: disruption.truckId },
        status: { in: ['SCHEDULED', 'IN_TRANSIT'] },
      },
      include: {
        truck: true,
        route: { include: { segments: true } },
        capacityBuckets: { include: { compartment: true, routeSegment: true } },
      },
    });

    // Stage 1: Deterministic filtering
    const evaluated = this.candidateFilter.evaluateCandidates({
      cargo,
      journeys: candidateJourneys,
    });

    // Stage 2: Local AI-assisted ranking
    const ranked = this.candidateRanker.rankCandidates(evaluated);
    const best = ranked.find((c) => c.isEligible) ?? null;

    // Build explanation (local deterministic + optional Ollama)
    const aiExplanation = await this.candidateRanker.buildExplanation({
      disruptionRef: disruption.referenceCode,
      totalPallets,
      ranked,
    });

    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.rescuePlan.create({
        data: {
          disruptionId: disruption.id,
          referenceCode: generateRefCode('RPL'),
          status: RescuePlanStatus.PENDING,
          algorithmVersion: 'local-deterministic-v1',
          aiExplanation,
          recommendedScore: best?.totalScore ?? null,
          totalPallets,
          candidates: {
            create: ranked.map((c) => ({
              truckId: c.truckId,
              compartmentId: c.compartmentId,
              journeyId: c.journeyId,
              isEligible: c.isEligible,
              isSelected:
                best !== null &&
                c.truckId === best.truckId &&
                c.compartmentId === best.compartmentId &&
                c.journeyId === best.journeyId,
              temperatureCompatible: c.temperatureCompatible,
              routeCompatible: c.routeCompatible,
              availablePallets: c.availablePallets,
              requiredPallets: c.requiredPallets,
              distanceKm: c.distanceKm,
              estimatedArrivalMin: c.estimatedArrivalMin,
              safeWindowMin: c.safeWindowMin,
              etaScore: c.etaScore,
              capacityScore: c.capacityScore,
              routeScore: c.routeScore,
              totalScore: c.totalScore,
              rejectionReason: c.rejectionReason,
              rationale: c.rationale,
            })),
          },
          ...(best && affectedAllocations.length > 0
            ? {
                allocations: {
                  create: affectedAllocations.map((a) => ({
                    shipmentId: a.shipmentId,
                    truckId: best.truckId,
                    journeyId: best.journeyId,
                    compartmentId: best.compartmentId,
                    palletQuantity: a.palletQuantity,
                  })),
                },
              }
            : {}),
        },
        include: {
          candidates: {
            include: { truck: true, compartment: { include: { zone: true } } },
            orderBy: [{ isEligible: 'desc' }, { totalScore: 'desc' }],
          },
          allocations: { include: { shipment: true, truck: true, compartment: true } },
        },
      });

      const updatedDisruption = await tx.disruption.update({
        where: { id: disruption.id },
        data: {
          status:
            best !== null ? DisruptionStatus.RESCUE_PROPOSED : DisruptionStatus.TRIAGING,
          affectedPallets: totalPallets,
          version: { increment: 1 },
        },
      });

      await this.auditService.recordAudit(
        {
          actorRef,
          action: 'RESCUE_PLAN_GENERATED',
          entityType: 'RESCUE_PLAN',
          entityId: plan.id,
          metadata: {
            disruptionId: disruption.id,
            eligibleCandidates: ranked.filter((c) => c.isEligible).length,
            rejectedCandidates: ranked.filter((c) => !c.isEligible).length,
            recommendedTruck: best?.truckCode ?? null,
            recommendedScore: best?.totalScore ?? null,
          },
        },
        tx,
      );

      await this.auditService.recordOutbox(
        {
          eventType: 'rescue.plan.generated',
          aggregateId: plan.id,
          payload: {
            rescuePlanId: plan.id,
            disruptionId: disruption.id,
            disruptionVersion: updatedDisruption.version,
            recommendedTruck: best?.truckCode ?? null,
            recommendedScore: best?.totalScore ?? null,
            aiExplanation,
          },
        },
        tx,
      );

      return {
        ...plan,
        disruptionVersion: updatedDisruption.version,
      };
    }, INTERACTIVE_TX_OPTIONS);
  }

  async getPlanById(id: string) {
    const plan = await this.prisma.rescuePlan.findUnique({
      where: { id },
      include: {
        disruption: { include: { truck: true } },
        candidates: {
          include: { truck: true, compartment: { include: { zone: true } } },
          orderBy: [{ isEligible: 'desc' }, { totalScore: 'desc' }],
        },
        allocations: {
          include: {
            shipment: true,
            truck: true,
            compartment: true,
            journey: { include: { route: true } },
          },
        },
        decisions: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!plan) {
      throw new NotFoundException(`RescuePlan ${id} not found`);
    }
    return plan;
  }
}
