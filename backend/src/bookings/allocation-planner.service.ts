import { Injectable } from '@nestjs/common';
import { CompatibleOption } from '../capacity/capacity-engine.service';
import { InsufficientCapacityException } from '../common/exceptions/domain.exceptions';

export interface PlannedAllocationLeg {
  option: CompatibleOption;
  palletQuantity: number;
}

@Injectable()
export class AllocationPlannerService {
  /**
   * Builds either a single-truck allocation or a multi-truck atomic split plan.
   * Prefers a single truck that can carry the full shipment first; if none fits
   * and allowSplit is true, greedily packs compatible trucks (largest fit first
   * to minimize splits).
   */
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

    // 1. Prefer single truck that satisfies full shipment with tightest fit
    const singleFit = options.find((opt) => opt.availablePallets >= requiredPallets);
    if (singleFit) {
      return [{ option: singleFit, palletQuantity: requiredPallets }];
    }

    if (!allowSplit) {
      throw new InsufficientCapacityException(
        `No single truck has ${requiredPallets} compatible pallets available and split booking is disabled.`,
        {
          requiredPallets,
          maxSingleTruckAvailable: Math.max(...options.map((o) => o.availablePallets)),
        },
      );
    }

    // 2. Multi-truck split allocation (largest available first to reduce fragmentation)
    const totalAvailable = options.reduce((sum, opt) => sum + opt.availablePallets, 0);
    if (totalAvailable < requiredPallets) {
      throw new InsufficientCapacityException(
        `Insufficient combined cold-chain capacity: requested ${requiredPallets} pallets, only ${totalAvailable} available across compatible trucks.`,
        { requiredPallets, totalAvailable },
      );
    }

    const descending = [...options].sort(
      (a, b) => b.availablePallets - a.availablePallets || a.estimatedMinutes - b.estimatedMinutes,
    );

    const legs: PlannedAllocationLeg[] = [];
    let remaining = requiredPallets;

    for (const opt of descending) {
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
