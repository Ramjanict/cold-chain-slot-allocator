import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isTemperatureRangeCompatible } from '../common/utils/temperature.util';
import { DeterministicValidationException } from '../common/exceptions/domain.exceptions';

export interface RescueValidationResult {
  valid: boolean;
  violations: string[];
  bucketIds: string[];
  segmentIds: string[];
}

/**
 * STAGE 3 OF RESCUE PLANNER: Non-Bypassable Deterministic Rescue Validator.
 * AI ranking can NEVER bypass this gate. Runs BOTH during plan creation AND
 * again inside the final dispatcher approval transaction (after row locking).
 */
@Injectable()
export class RescueValidatorService {
  async validateCandidateInTransaction(
    tx: Prisma.TransactionClient,
    params: {
      disruptedTruckId: string;
      candidateTruckId: string;
      candidateCompartmentId: string;
      candidateJourneyId: string;
      originHubId: string;
      destinationHubId: string;
      requiredPallets: number;
      cargoTempMinC: number;
      cargoTempMaxC: number;
      estimatedArrivalMin: number;
      safeWindowMin: number;
    },
  ): Promise<RescueValidationResult> {
    const violations: string[] = [];

    if (params.candidateTruckId === params.disruptedTruckId) {
      violations.push('Cannot rescue cargo onto the same disrupted truck');
    }

    const journey = await tx.truckJourney.findUnique({
      where: { id: params.candidateJourneyId },
      include: {
        truck: true,
        route: { include: { segments: { orderBy: { sequence: 'asc' } } } },
        capacityBuckets: { include: { compartment: true } },
      },
    });

    if (!journey) {
      return {
        valid: false,
        violations: [`Candidate journey ${params.candidateJourneyId} not found`],
        bucketIds: [],
        segmentIds: [],
      };
    }

    if (journey.truck.status !== 'ACTIVE') {
      violations.push(`Truck ${journey.truck.code} status is ${journey.truck.status}, not ACTIVE`);
    }

    if (journey.status !== 'SCHEDULED' && journey.status !== 'IN_TRANSIT') {
      violations.push(`Journey status is ${journey.status}, not eligible for rescue`);
    }

    const startIdx = journey.route.segments.findIndex(
      (s) => s.fromHubId === params.originHubId && s.sequence >= journey.currentSeq,
    );
    const endIdx =
      startIdx === -1
        ? -1
        : journey.route.segments.findIndex(
            (s, idx) => idx >= startIdx && s.toHubId === params.destinationHubId,
          );

    if (startIdx === -1 || endIdx === -1) {
      violations.push(`Candidate route ${journey.route.code} does not cover affected corridor`);
    }

    const coveredSegments =
      startIdx !== -1 && endIdx !== -1
        ? journey.route.segments.slice(startIdx, endIdx + 1)
        : [];
    const segmentIds = coveredSegments.map((s) => s.id);

    const compBuckets = journey.capacityBuckets.filter(
      (b) =>
        b.compartmentId === params.candidateCompartmentId &&
        segmentIds.includes(b.routeSegmentId),
    );

    if (compBuckets.length === 0) {
      violations.push('No matching capacity buckets for candidate compartment on affected segments');
    } else {
      const comp = compBuckets[0].compartment;
      if (
        !isTemperatureRangeCompatible(
          comp.minTempC,
          comp.maxTempC,
          params.cargoTempMinC,
          params.cargoTempMaxC,
        )
      ) {
        violations.push(
          `Temperature mismatch: compartment [${comp.minTempC}..${comp.maxTempC}°C] cannot guarantee cargo [${params.cargoTempMinC}..${params.cargoTempMaxC}°C]`,
        );
      }

      const bottleneck = Math.min(...compBuckets.map((b) => b.totalPallets - b.reservedPallets));
      if (bottleneck < params.requiredPallets) {
        violations.push(
          `Capacity revalidation failed: only ${bottleneck} pallets remain, ${params.requiredPallets} required`,
        );
      }
    }

    if (params.estimatedArrivalMin > params.safeWindowMin) {
      violations.push(
        `ETA ${params.estimatedArrivalMin} min exceeds cargo spoilage window (${params.safeWindowMin} min)`,
      );
    }

    return {
      valid: violations.length === 0,
      violations,
      bucketIds: compBuckets.map((b) => b.id),
      segmentIds,
    };
  }

  assertValid(result: RescueValidationResult): void {
    if (!result.valid) {
      throw new DeterministicValidationException(
        'Rescue plan failed deterministic cold-chain safety validation.',
        result.violations,
      );
    }
  }
}
