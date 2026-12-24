import { AllocationPlannerService } from './allocation-planner.service';
import type { CompatibleOption } from '../capacity/capacity-engine.service';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

function makeOption(overrides: Partial<CompatibleOption> & Pick<CompatibleOption, 'truckCode' | 'totalPallets' | 'availablePallets'>): CompatibleOption {
  const { truckCode, totalPallets, availablePallets, ...rest } = overrides;
  return {
    journeyId: `j-${truckCode}`,
    truckId: `t-${truckCode}`,
    truckCode,
    registrationNumber: truckCode,
    routeId: 'r-dhk-ctg',
    routeCode: 'DHK-CTG',
    compartmentId: `c-${truckCode}`,
    compartmentLabel: 'CHILLED-A',
    zoneCode: 'CHILLED',
    minTempC: 2,
    maxTempC: 8,
    segmentIds: ['s1', 's2'],
    bucketIds: [`b1-${truckCode}`, `b2-${truckCode}`],
    availablePallets,
    totalPallets,
    estimatedMinutes: 275,
    arrivalAt: new Date(),
    ...rest,
  };
}

describe('AllocationPlannerService (Fill-First)', () => {
  const planner = new AllocationPlannerService();

  it('fills TRK-001 first when all trucks on the route are empty', () => {
    const options = [
      makeOption({ truckCode: 'TRK-003', totalPallets: 18, availablePallets: 18 }),
      makeOption({ truckCode: 'TRK-002', totalPallets: 14, availablePallets: 14 }),
      makeOption({ truckCode: 'TRK-001', totalPallets: 20, availablePallets: 20 }),
    ];

    const legs = planner.planAllocation({ options, requiredPallets: 6, allowSplit: true });
    expect(legs).toHaveLength(1);
    expect(legs[0].option.truckCode).toBe('TRK-001');
    expect(legs[0].palletQuantity).toBe(6);
  });

  it('tops off a partially filled truck before opening empty trucks (prevents 30/30/30 spread)', () => {
    const options = [
      makeOption({ truckCode: 'TRK-001', totalPallets: 20, availablePallets: 20 }), // 0%
      makeOption({ truckCode: 'TRK-002', totalPallets: 14, availablePallets: 10 }), // ~29%
      makeOption({ truckCode: 'TRK-003', totalPallets: 18, availablePallets: 18 }), // 0%
    ];

    const legs = planner.planAllocation({ options, requiredPallets: 6, allowSplit: true });
    expect(legs).toHaveLength(1);
    expect(legs[0].option.truckCode).toBe('TRK-002');
    expect(legs[0].palletQuantity).toBe(6);
  });

  it('fills highest-utilization truck to 100% first, then spills remaining pallets to the next truck', () => {
    const options = [
      makeOption({ truckCode: 'TRK-001', totalPallets: 20, availablePallets: 14 }), // 30% used
      makeOption({ truckCode: 'TRK-002', totalPallets: 10, availablePallets: 4 }),  // 60% used
      makeOption({ truckCode: 'TRK-003', totalPallets: 18, availablePallets: 18 }), // 0% used
    ];

    const legs = planner.planAllocation({ options, requiredPallets: 10, allowSplit: true });
    expect(legs.map((l) => [l.option.truckCode, l.palletQuantity])).toEqual([
      ['TRK-002', 4], // filled 10/10 (100%)
      ['TRK-001', 6], // spilled 6 more -> 12/20 (60%)
    ]);
  });

  it('respects allowSplit = false using Fill-First order and rejects when no single truck fits', () => {
    const options = [
      makeOption({ truckCode: 'TRK-001', totalPallets: 20, availablePallets: 4 }),  // 80% used, too small
      makeOption({ truckCode: 'TRK-002', totalPallets: 14, availablePallets: 8 }),  // 43% used, fits!
      makeOption({ truckCode: 'TRK-003', totalPallets: 18, availablePallets: 18 }), // empty, also fits
    ];

    const legs = planner.planAllocation({ options, requiredPallets: 6, allowSplit: false });
    expect(legs).toHaveLength(1);
    expect(legs[0].option.truckCode).toBe('TRK-002');
    expect(legs[0].palletQuantity).toBe(6);

    expect(() =>
      planner.planAllocation({ options, requiredPallets: 20, allowSplit: false }),
    ).toThrow(InsufficientCapacityException);
  });

  it('throws InsufficientCapacityException when combined route capacity is short', () => {
    const options = [
      makeOption({ truckCode: 'TRK-001', totalPallets: 10, availablePallets: 3 }),
      makeOption({ truckCode: 'TRK-002', totalPallets: 10, availablePallets: 4 }),
    ];

    expect(() =>
      planner.planAllocation({ options, requiredPallets: 8, allowSplit: true }),
    ).toThrow(InsufficientCapacityException);
  });
});
