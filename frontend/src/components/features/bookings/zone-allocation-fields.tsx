'use client';

import React from 'react';
import { Check, Snowflake, Thermometer } from 'lucide-react';
import { Input, Label } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { FieldError } from '@/components/ui/field-error';
import { cn, getZoneBadgeClass } from '@/lib/utils';
import type { TemperatureZone } from '@/lib/types';

export interface ZoneAllocationDraft {
  code: string;
  name: string;
  tempMinC: string;
  tempMaxC: string;
  palletQuantity: string;
}

export interface ZoneAllocationError {
  tempMinC?: { message?: string };
  tempMaxC?: { message?: string };
  palletQuantity?: { message?: string };
}

export const FALLBACK_ZONES: Array<
  Pick<TemperatureZone, 'code' | 'name' | 'minTempC' | 'maxTempC'>
> = [
  {
    code: 'CHILLED',
    name: 'Chilled (2°C to 8°C)',
    minTempC: 2,
    maxTempC: 8,
  },
  {
    code: 'FROZEN',
    name: 'Deep Frozen (−25°C to −18°C)',
    minTempC: -25,
    maxTempC: -18,
  },
];

interface ZoneAllocationFieldsProps {
  availableZones: Array<
    Pick<TemperatureZone, 'code' | 'name' | 'minTempC' | 'maxTempC'>
  >;
  allocations: ZoneAllocationDraft[];
  zoneErrors?: Array<ZoneAllocationError | undefined>;
  rootError?: string;
  onToggleZone: (
    zone: Pick<TemperatureZone, 'code' | 'name' | 'minTempC' | 'maxTempC'>,
  ) => void;
  onUpdateZone: (
    code: string,
    patch: Partial<
      Pick<ZoneAllocationDraft, 'tempMinC' | 'tempMaxC' | 'palletQuantity'>
    >,
  ) => void;
}

export function ZoneAllocationFields({
  availableZones,
  allocations,
  zoneErrors,
  rootError,
  onToggleZone,
  onUpdateZone,
}: ZoneAllocationFieldsProps) {
  const totalPallets = allocations.reduce(
    (sum, a) => sum + (Number(a.palletQuantity) || 0),
    0,
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Label>Temperature Zones</Label>
        <span className="text-[11px] text-slate-500">
          Select one or both zones
        </span>
      </div>

      {/* Multi-select zone toggle cards */}
      <div className="grid grid-cols-2 gap-2">
        {availableZones.map((zone) => {
          const isSelected = allocations.some((a) => a.code === zone.code);
          const isFrozen = zone.code.toUpperCase() === 'FROZEN';
          const Icon = isFrozen ? Snowflake : Thermometer;
          const isOnlySelected = isSelected && allocations.length === 1;

          return (
            <button
              key={zone.code}
              type="button"
              disabled={isOnlySelected}
              onClick={() => onToggleZone(zone)}
              title={
                isOnlySelected
                  ? 'At least one temperature zone must remain selected'
                  : isSelected
                    ? `Remove ${zone.code} zone`
                    : `Add ${zone.code} zone`
              }
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-all',
                isSelected
                  ? isFrozen
                    ? 'border-indigo-400 bg-indigo-50/80 text-indigo-900 ring-1 ring-indigo-200'
                    : 'border-sky-400 bg-sky-50/80 text-sky-900 ring-1 ring-sky-200'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                isOnlySelected && 'cursor-default',
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    isSelected
                      ? isFrozen
                        ? 'text-indigo-600'
                        : 'text-sky-600'
                      : 'text-slate-400',
                  )}
                />
                <span className="min-w-0">
                  <span className="block font-semibold leading-tight">
                    {zone.code}
                  </span>
                  <span className="block font-mono text-[10px] opacity-75">
                    {zone.minTempC}..{zone.maxTempC}°C
                  </span>
                </span>
              </span>
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  isSelected
                    ? isFrozen
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-300 bg-white',
                )}
              >
                {isSelected && <Check className="h-3 w-3" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Per-zone temperature & pallet inputs */}
      <div className="space-y-2.5">
        {allocations.map((alloc, idx) => {
          const err = zoneErrors?.[idx];
          return (
            <div
              key={alloc.code}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge className={cn('font-mono text-[10px]', getZoneBadgeClass(alloc.code))}>
                  {alloc.code}
                </Badge>
                <span className="text-[11px] text-slate-500 truncate">
                  {alloc.name}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px]">Temp Min (°C)</Label>
                  <Input
                    type="number"
                    className={cn(
                      'bg-white h-8 text-xs',
                      err?.tempMinC && 'border-rose-400 focus-visible:ring-rose-300',
                    )}
                    value={alloc.tempMinC}
                    onChange={(e) =>
                      onUpdateZone(alloc.code, { tempMinC: e.target.value })
                    }
                  />
                  <FieldError message={err?.tempMinC?.message} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Temp Max (°C)</Label>
                  <Input
                    type="number"
                    className={cn(
                      'bg-white h-8 text-xs',
                      err?.tempMaxC && 'border-rose-400 focus-visible:ring-rose-300',
                    )}
                    value={alloc.tempMaxC}
                    onChange={(e) =>
                      onUpdateZone(alloc.code, { tempMaxC: e.target.value })
                    }
                  />
                  <FieldError message={err?.tempMaxC?.message} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Pallets</Label>
                  <Input
                    type="number"
                    min={1}
                    className={cn(
                      'bg-white h-8 text-xs',
                      err?.palletQuantity && 'border-rose-400 focus-visible:ring-rose-300',
                    )}
                    value={alloc.palletQuantity}
                    onChange={(e) =>
                      onUpdateZone(alloc.code, { palletQuantity: e.target.value })
                    }
                  />
                  <FieldError message={err?.palletQuantity?.message} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <FieldError message={rootError} />

      {allocations.length > 1 && (
        <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-[11px] text-blue-800">
          <span>
            Atomic multi-zone shipment ({allocations.map((a) => a.code).join(' + ')})
          </span>
          <strong className="font-mono tabular-nums">
            Total: {totalPallets} pallets
          </strong>
        </div>
      )}
    </div>
  );
}
