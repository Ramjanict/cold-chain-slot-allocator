import { Injectable } from '@nestjs/common';
import { CompatibleOption } from '../capacity/capacity-engine.service';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

export interface PlannedAllocationLeg {
  option: CompatibleOption;
  palletQuantity: number;
}

export function compareFillFirst(a: CompatibleOption, b: CompatibleOption): number {
  const aUsed = Math.max(0, a.totalPallets - a.availablePallets);
  const bUsed = Math.max(0, b.totalPallets - b.availablePallets);
  const aStarted = aUsed > 0 ? 1 : 0;
  const bStarted = bUsed > 0 ? 1 : 0;

  if (aStarted !== bStarted) {
    return bStarted - aStarted;
  }

  if (aStarted === 1) {
    const aUtil = a.totalPallets > 0 ? aUsed / a.totalPallets : 0;
    const bUtil = b.totalPallets > 0 ? bUsed / b.totalPallets : 0;
    if (aUtil !== bUtil) return bUtil - aUtil;
    if (a.availablePallets !== b.availablePallets) {
      return a.availablePallets - b.availablePallets;
    }
  }

  const codeDiff = a.truckCode.localeCompare(b.truckCode, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
  if (codeDiff !== 0) return codeDiff;

  if (a.estimatedMinutes !== b.estimatedMinutes) {
    return a.estimatedMinutes - b.estimatedMinutes;
  }

  return a.compartmentLabel.localeCompare(b.compartmentLabel, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

@Injectable()
export class AllocationPlannerService {

  planAllocation(params: {
    options: CompatibleOption[];
    requiredPallets: number;
    allowSplit: boolean;
  }): PlannedAllocationLeg[] {
    const { options, requiredPallets, allowSplit } = params;

    if (options.length === 0) {
      throw new InsufficientCapacityException(
        'No temperature- and route-compatible trucks available for this shipment.',
        { requiredPallets },
      );
    }

    const ordered = [...options]
      .filter((opt) => opt.availablePallets > 0)
      .sort(compareFillFirst);

    if (ordered.length === 0) {
      throw new InsufficientCapacityException(
        'No temperature- and route-compatible trucks have available pallet capacity for this shipment.',
        { requiredPallets },
      );
    }

    if (!allowSplit) {
      const singleFit = ordered.find((opt) => opt.availablePallets >= requiredPallets);
      if (!singleFit) {
        throw new InsufficientCapacityException(
          `No single truck has ${requiredPallets} compatible pallets available and split booking is disabled.`,
          {
            requiredPallets,
            maxSingleTruckAvailable: Math.max(...ordered.map((o) => o.availablePallets)),
          },
        );
      }
      return [{ option: singleFit, palletQuantity: requiredPallets }];
    }

    const totalAvailable = ordered.reduce((sum, opt) => sum + opt.availablePallets, 0);
    if (totalAvailable < requiredPallets) {
      throw new InsufficientCapacityException(
        `Insufficient combined cold-chain capacity: requested ${requiredPallets} pallets, only ${totalAvailable} available across compatible trucks.`,
        { requiredPallets, totalAvailable },
      );
    }

    const legs: PlannedAllocationLeg[] = [];
    let remaining = requiredPallets;

    for (const opt of ordered) {
      if (remaining <= 0) break;
      const take = Math.min(opt.availablePallets, remaining);
      if (take > 0) {
        legs.push({ option: opt, palletQuantity: take });
        remaining -= take;
      }
    }

    if (remaining > 0) {
      throw new InsufficientCapacityException(
        `Could not fully allocate ${requiredPallets} pallets (${remaining} left unassigned).`,
        { requiredPallets, unassignedPallets: remaining },
      );
    }

    return legs;
  }
}
