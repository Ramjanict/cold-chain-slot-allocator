import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isTemperatureRangeCompatible } from '../common/utils/temperature.util';
import { estimateEtaMinutes, haversineDistanceKm } from '../common/utils/geo.util';

export interface AffectedCargoSummary {
  shipmentIds: string[];
  totalPallets: number;
  originHubId: string;
  destinationHubId: string;
  strictestTempMinC: number;
  strictestTempMaxC: number;
  safeWindowMinutes: number;
  disruptionLat: number;
  disruptionLng: number;
  disruptedTruckId: string;
  coveredRouteSegmentsCount: number;
}

export interface EvaluatedCandidate {
  truckId: string;
  truckCode: string;
  registrationNumber: string;
  compartmentId: string;
  compartmentLabel: string;
  journeyId: string;
  routeCode: string;
  minTempC: number;
  maxTempC: number;
  temperatureCompatible: boolean;
  routeCompatible: boolean;
  availablePallets: number;
  requiredPallets: number;
  distanceKm: number;
  estimatedArrivalMin: number;
  safeWindowMin: number;
  bucketIds: string[];
  segmentIds: string[];
  isEligible: boolean;
  rejectionReason: string | null;
}

/**
 * STAGE 1 OF RESCUE PLANNER: Hard Deterministic Candidate Filter.
 * Rejects any candidate truck/compartment violating temperature range containment,
 * route coverage, truck status, capacity, or cargo spoilage deadline.
 */
@Injectable()
export class CandidateFilterService {
  evaluateCandidates(params: {
    cargo: AffectedCargoSummary;
    journeys: Array<
      Prisma.TruckJourneyGetPayload<{
        include: {
          truck: true;
          route: { include: { segments: true } };
          capacityBuckets: { include: { compartment: true; routeSegment: true } };
        };
      }>
    >;
  }): EvaluatedCandidate[] {
    const { cargo, journeys } = params;
    const results: EvaluatedCandidate[] = [];

    for (const journey of journeys) {
      if (journey.truckId === cargo.disruptedTruckId) continue;

      const truckLat = journey.truck.currentLat ?? cargo.disruptionLat;
      const truckLng = journey.truck.currentLng ?? cargo.disruptionLng;
      const distanceKm = haversineDistanceKm(
        cargo.disruptionLat,
        cargo.disruptionLng,
        truckLat,
        truckLng,
      );
      const estimatedArrivalMin = estimateEtaMinutes(
        distanceKm,
        journey.truck.avgSpeedKmh,
      );

      // Check route coverage (must cover origin -> destination)
      const orderedSegments = [...journey.route.segments].sort(
        (a, b) => a.sequence - b.sequence,
      );
      const startIdx = orderedSegments.findIndex(
        (s) => s.fromHubId === cargo.originHubId && s.sequence >= journey.currentSeq,
      );
      const endIdx =
        startIdx === -1
          ? -1
          : orderedSegments.findIndex(
              (s, idx) => idx >= startIdx && s.toHubId === cargo.destinationHubId,
            );
      const routeCompatible = startIdx !== -1 && endIdx !== -1;
      const coveredSegments = routeCompatible
        ? orderedSegments.slice(startIdx, endIdx + 1)
        : [];
      const coveredSegmentIds = coveredSegments.map((s) => s.id);

      // Group capacity buckets by compartment
      const byComp = new Map<string, typeof journey.capacityBuckets>();
      for (const b of journey.capacityBuckets) {
        const list = byComp.get(b.compartmentId) ?? [];
        list.push(b);
        byComp.set(b.compartmentId, list);
      }

      for (const [, buckets] of byComp.entries()) {
        const comp = buckets[0].compartment;
        const temperatureCompatible = isTemperatureRangeCompatible(
          comp.minTempC,
          comp.maxTempC,
          cargo.strictestTempMinC,
          cargo.strictestTempMaxC,
        );

        const relevantBuckets = routeCompatible
          ? buckets.filter((b) => coveredSegmentIds.includes(b.routeSegmentId))
          : buckets;

        const availablePallets =
          relevantBuckets.length > 0
            ? Math.min(...relevantBuckets.map((b) => b.totalPallets - b.reservedPallets))
            : 0;

        const reasons: string[] = [];
        if (journey.truck.status !== 'ACTIVE') {
          reasons.push(`Truck status is ${journey.truck.status} (must be ACTIVE)`);
        }
        if (!temperatureCompatible) {
          reasons.push(
            `Incompatible temp range: compartment [${comp.minTempC}..${comp.maxTempC}°C] does not contain cargo [${cargo.strictestTempMinC}..${cargo.strictestTempMaxC}°C]`,
          );
        }
        if (!routeCompatible) {
          reasons.push(`Route ${journey.route.code} does not cover affected corridor`);
        }
        if (availablePallets < cargo.totalPallets) {
          reasons.push(
            `Insufficient capacity: ${availablePallets} available < ${cargo.totalPallets} required pallets`,
          );
        }
        if (estimatedArrivalMin > cargo.safeWindowMinutes) {
          reasons.push(
            `ETA ${estimatedArrivalMin} min exceeds cargo safe window (${cargo.safeWindowMinutes} min)`,
          );
        }

        results.push({
          truckId: journey.truckId,
          truckCode: journey.truck.code,
          registrationNumber: journey.truck.registrationNumber,
          compartmentId: comp.id,
          compartmentLabel: comp.label,
          journeyId: journey.id,
          routeCode: journey.route.code,
          minTempC: comp.minTempC,
          maxTempC: comp.maxTempC,
          temperatureCompatible,
          routeCompatible,
          availablePallets,
          requiredPallets: cargo.totalPallets,
          distanceKm,
          estimatedArrivalMin,
          safeWindowMin: cargo.safeWindowMinutes,
          bucketIds: routeCompatible ? relevantBuckets.map((b) => b.id) : [],
          segmentIds: coveredSegmentIds,
          isEligible: reasons.length === 0,
          rejectionReason: reasons.length > 0 ? reasons.join('; ') : null,
        });
      }
    }

    return results;
  }
}
