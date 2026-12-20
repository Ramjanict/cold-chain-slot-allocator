import { isTemperatureExcursion, isTemperatureRangeCompatible } from './common/utils/temperature.util';
import { computeRequestHash } from './common/utils/hash.util';
import { CandidateFilterService } from './rescue/candidate-filter.service';
import { CandidateRankingService } from './rescue/candidate-ranking.service';
import { ConfigService } from '@nestjs/config';

describe('Cold-Chain Core Domain Logic (Unit Tests)', () => {
  describe('Temperature range containment (never string label matching)', () => {
    it('accepts compartment fully encompassing cargo range', () => {
      expect(isTemperatureRangeCompatible(1, 8, 2, 8)).toBe(true);
      expect(isTemperatureRangeCompatible(2, 8, 2, 8)).toBe(true);
      expect(isTemperatureRangeCompatible(-25, -18, -20, -18)).toBe(true);
    });

    it('rejects overlapping-but-insufficient or mismatched temperature zones', () => {
      expect(isTemperatureRangeCompatible(-25, -18, 2, 8)).toBe(false);
      expect(isTemperatureRangeCompatible(4, 8, 2, 8)).toBe(false);
      expect(isTemperatureRangeCompatible(2, 6, 2, 8)).toBe(false);
    });

    it('detects live temperature excursions outside tolerance', () => {
      expect(isTemperatureExcursion(12.5, 2, 8)).toBe(true);
      expect(isTemperatureExcursion(5.0, 2, 8)).toBe(false);
    });
  });

  describe('Canonical idempotency request hash', () => {
    it('produces identical SHA-256 hash regardless of key order', () => {
      const h1 = computeRequestHash({ b: 2, a: 1, nested: { y: true, x: 'ok' } });
      const h2 = computeRequestHash({ nested: { x: 'ok', y: true }, a: 1, b: 2 });
      expect(h1).toBe(h2);
    });

    it('produces different hash when payload differs', () => {
      const h1 = computeRequestHash({ palletQuantity: 6 });
      const h2 = computeRequestHash({ palletQuantity: 7 });
      expect(h1).not.toBe(h2);
    });
  });

  describe('Rescue Candidate Filter + Local AI Ranking', () => {
    const filter = new CandidateFilterService();
    const ranker = new CandidateRankingService({
      get: () => false,
    } as unknown as ConfigService);

    it('rejects incompatible temp and insufficient capacity while ranking eligible trucks', () => {
      const baseJourney = (overrides: any) => ({
        id: overrides.id,
        truckId: overrides.truckId,
        routeId: 'r1',
        status: 'IN_TRANSIT',
        currentSeq: 1,
        departureAt: new Date(),
        arrivalAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        truck: {
          id: overrides.truckId,
          code: overrides.code,
          registrationNumber: overrides.code,
          carrierName: 'Test',
          status: 'ACTIVE',
          currentLat: 23.5,
          currentLng: 91.1,
          avgSpeedKmh: 60,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        route: {
          id: 'r1',
          code: 'DHK-CTG',
          name: 'DHK-CTG',
          originHubId: 'h1',
          destinationHubId: 'h3',
          totalDistanceKm: 248,
          createdAt: new Date(),
          segments: [
            { id: 's1', routeId: 'r1', fromHubId: 'h1', toHubId: 'h2', sequence: 1, distanceKm: 98, estimatedMin: 110, createdAt: new Date() },
            { id: 's2', routeId: 'r1', fromHubId: 'h2', toHubId: 'h3', sequence: 2, distanceKm: 150, estimatedMin: 165, createdAt: new Date() },
          ],
        },
        capacityBuckets: [
          {
            id: `${overrides.code}-b1`,
            journeyId: overrides.id,
            routeSegmentId: 's1',
            compartmentId: `${overrides.code}-c1`,
            totalPallets: overrides.total,
            reservedPallets: overrides.reserved,
            version: 1,
            updatedAt: new Date(),
            compartment: {
              id: `${overrides.code}-c1`,
              truckId: overrides.truckId,
              zoneId: 'z1',
              label: 'COMP-A',
              minTempC: overrides.minTemp,
              maxTempC: overrides.maxTemp,
              palletCapacity: overrides.total,
              createdAt: new Date(),
            },
            routeSegment: { id: 's1' },
          },
          {
            id: `${overrides.code}-b2`,
            journeyId: overrides.id,
            routeSegmentId: 's2',
            compartmentId: `${overrides.code}-c1`,
            totalPallets: overrides.total,
            reservedPallets: overrides.reserved,
            version: 1,
            updatedAt: new Date(),
            compartment: {
              id: `${overrides.code}-c1`,
              truckId: overrides.truckId,
              zoneId: 'z1',
              label: 'COMP-A',
              minTempC: overrides.minTemp,
              maxTempC: overrides.maxTemp,
              palletCapacity: overrides.total,
              createdAt: new Date(),
            },
            routeSegment: { id: 's2' },
          },
        ],
      });

      const evaluated = filter.evaluateCandidates({
        cargo: {
          shipmentIds: ['shp-1'],
          totalPallets: 10,
          originHubId: 'h1',
          destinationHubId: 'h3',
          strictestTempMinC: 2,
          strictestTempMaxC: 8,
          safeWindowMinutes: 120,
          disruptionLat: 23.48,
          disruptionLng: 91.15,
          disruptedTruckId: 'trk-failed',
          coveredRouteSegmentsCount: 2,
        },
        journeys: [
          baseJourney({ id: 'j2', truckId: 't2', code: 'TRK-OK', minTemp: 1, maxTemp: 8, total: 14, reserved: 0 }),
          baseJourney({ id: 'j3', truckId: 't3', code: 'TRK-FROZEN', minTemp: -25, maxTemp: -18, total: 20, reserved: 0 }),
          baseJourney({ id: 'j4', truckId: 't4', code: 'TRK-SMALL', minTemp: 2, maxTemp: 8, total: 6, reserved: 0 }),
        ] as any,
      });

      const ranked = ranker.rankCandidates(evaluated);
      expect(ranked[0].truckCode).toBe('TRK-OK');
      expect(ranked[0].isEligible).toBe(true);
      expect(ranked[0].totalScore).toBeGreaterThan(0);

      const frozen = ranked.find((r) => r.truckCode === 'TRK-FROZEN')!;
      expect(frozen.isEligible).toBe(false);
      expect(frozen.rejectionReason).toContain('Incompatible temp range');

      const small = ranked.find((r) => r.truckCode === 'TRK-SMALL')!;
      expect(small.isEligible).toBe(false);
      expect(small.rejectionReason).toContain('Insufficient capacity');
    });
  });
});
