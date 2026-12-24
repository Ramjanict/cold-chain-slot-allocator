'use client';

import React, { useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Plus, Trash2, Truck as TruckIcon } from 'lucide-react';
import { ModalHeader } from '@/components/modal-header';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field-error';
import CommonSelect from '@/components/common-select';
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useCreateTruckMutation } from '@/store/api/coldChainApi';
import {
  registerTruckSchema,
  type RegisterTruckValues,
} from '@/lib/validation-schemas';
import { cn } from '@/lib/utils';
import type { TemperatureZone, Truck } from '@/lib/types';

function getNextTruckDefaults(trucks: Truck[]) {
  let maxNum = 0;
  for (const t of trucks) {
    const match = t.code.match(/(\d+)$/);
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  const next = maxNum + 1;
  const padded = String(next).padStart(3, '0');
  const regSuffix = String(2000 + next).padStart(4, '0');
  return {
    code: `TRK-${padded}`,
    registrationNumber: `DM-TA-11-${regSuffix}`,
  };
}

interface RegisterTruckDialogProps {
  zones: TemperatureZone[];
  trucks: Truck[];
}

export function RegisterTruckDialog({ zones, trucks }: RegisterTruckDialogProps) {
  const [createTruck, { isLoading: creatingTruck }] = useCreateTruckMutation();
  const [truckOpen, setTruckOpen] = useState(false);

  const defaultChilledZone =
    zones.find((z) => z.code === 'CHILLED') ?? zones[0];

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<RegisterTruckValues>({
    resolver: zodResolver(registerTruckSchema),
    mode: 'onTouched',
    defaultValues: {
      code: '',
      registrationNumber: '',
      carrierName: '',
      compartments: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'compartments',
  });

  const watchedCompartments = watch('compartments') ?? [];

  const handleOpenChange = (open: boolean) => {
    setTruckOpen(open);
    if (open) {
      const defaults = getNextTruckDefaults(trucks);
      reset({
        code: defaults.code,
        registrationNumber: defaults.registrationNumber,
        carrierName: '',
        compartments: [
          {
            label: 'CHILLED-A',
            zoneId: defaultChilledZone?.id ?? '',
            minTempC: defaultChilledZone ? defaultChilledZone.minTempC : 2,
            maxTempC: defaultChilledZone ? defaultChilledZone.maxTempC : 8,
            palletCapacity: 16,
          },
        ],
      });
    }
  };

  const nextCompartmentLabel = (zoneCode: string, labels: string[]) => {
    const used = new Set(labels.map((l) => l.trim().toUpperCase()));
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const ch of letters) {
      const candidate = `${zoneCode}-${ch}`;
      if (!used.has(candidate)) return candidate;
    }
    return `${zoneCode}-${labels.length + 1}`;
  };

  const handleAddCompartment = () => {
    const usedZoneCodes = new Set(
      watchedCompartments.map((d) => zones.find((z) => z.id === d.zoneId)?.code ?? ''),
    );
    const preferredZone =
      zones.find((z) => !usedZoneCodes.has(z.code)) ??
      zones.find((z) => z.code === 'FROZEN') ??
      zones[0];

    const zoneCode = preferredZone?.code ?? 'FROZEN';
    append({
      label: nextCompartmentLabel(
        zoneCode,
        watchedCompartments.map((c) => c.label),
      ),
      zoneId: preferredZone?.id ?? '',
      minTempC: preferredZone ? preferredZone.minTempC : -25,
      maxTempC: preferredZone ? preferredZone.maxTempC : -18,
      palletCapacity: zoneCode === 'FROZEN' ? 12 : 16,
    });
  };

  const onSubmit = async (values: RegisterTruckValues) => {
    const codeMatch = trucks.find(
      (t) => t.code.trim().toLowerCase() === values.code.toLowerCase(),
    );
    const regMatch = trucks.find(
      (t) =>
        t.registrationNumber.trim().toLowerCase() ===
        values.registrationNumber.toLowerCase(),
    );
    const nameMatch = trucks.find(
      (t) =>
        t.carrierName.trim().toLowerCase() === values.carrierName.toLowerCase(),
    );

    let hasConflict = false;
    if (codeMatch) {
      setError('code', {
        type: 'manual',
        message: `Truck code "${values.code}" is already registered`,
      });
      hasConflict = true;
    }
    if (regMatch) {
      setError('registrationNumber', {
        type: 'manual',
        message: `Registration "${values.registrationNumber}" is already used by ${regMatch.code}`,
      });
      hasConflict = true;
    }
    if (nameMatch) {
      setError('carrierName', {
        type: 'manual',
        message: `Truck name "${values.carrierName}" is already used by ${nameMatch.code}. Choose a unique name.`,
      });
      hasConflict = true;
    }
    if (hasConflict) return;

    try {
      const res = await createTruck({
        code: values.code,
        registrationNumber: values.registrationNumber,
        carrierName: values.carrierName,
        currentLat: 23.8103,
        currentLng: 90.4125,
        avgSpeedKmh: 55,
        compartments: values.compartments,
      }).unwrap();
      toast.success(res.message);
      setTruckOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to register truck');
    }
  };

  return (
    <Dialog open={truckOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-3.5 w-3.5" />
          Register Truck
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <ModalHeader
          icon={<TruckIcon className="h-5 w-5" />}
          title="Register Refrigerated Truck"
          subtitle="Add a new cold-chain vehicle with a unique name, code, registration, and one or more compartments."
        />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="trk-code">Truck Code</Label>
              <Input
                id="trk-code"
                {...register('code')}
                className={cn(
                  errors.code && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.code?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trk-reg">Registration</Label>
              <Input
                id="trk-reg"
                {...register('registrationNumber')}
                className={cn(
                  errors.registrationNumber &&
                    'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.registrationNumber?.message} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trk-carrier">Unique Truck / Carrier Name</Label>
            <Input
              id="trk-carrier"
              {...register('carrierName')}
              placeholder="e.g. Surma Cold Express"
              className={cn(
                errors.carrierName &&
                  'border-rose-400 focus-visible:ring-rose-300',
              )}
            />
            <FieldError message={errors.carrierName?.message} />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">
                Compartments ({fields.length})
              </p>
              <Button variant="outline" size="xs" onClick={handleAddCompartment}>
                <Plus className="h-3.5 w-3.5" />
                Add Compartment
              </Button>
            </div>

            {fields.map((fieldItem, idx) => {
              const compErr = errors.compartments?.[idx];
              return (
                <div
                  key={fieldItem.id}
                  className="rounded-lg border border-slate-200 p-3 space-y-3 bg-slate-50/70"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700">
                      Compartment {idx + 1}
                    </p>
                    {fields.length > 1 && (
                      <Button
                        variant="destructive-ghost"
                        size="xs"
                        onClick={() => remove(idx)}
                        aria-label={`Remove compartment ${idx + 1}`}
                        className="h-6 px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Label</Label>
                      <Input
                        {...register(`compartments.${idx}.label`)}
                        className={cn(
                          'bg-white',
                          compErr?.label && 'border-rose-400',
                        )}
                      />
                      <FieldError message={compErr?.label?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Temperature Zone</Label>
                      <Controller
                        control={control}
                        name={`compartments.${idx}.zoneId`}
                        render={({ field }) => (
                          <CommonSelect
                            value={field.value}
                            onValueChange={(zoneId) => {
                              field.onChange(zoneId);
                              const zone = zones.find((z) => z.id === zoneId);
                              if (!zone) return;
                              setValue(`compartments.${idx}.minTempC`, zone.minTempC, {
                                shouldValidate: true,
                              });
                              setValue(`compartments.${idx}.maxTempC`, zone.maxTempC, {
                                shouldValidate: true,
                              });
                              const currentLabel = watchedCompartments[idx]?.label ?? '';
                              if (/^(CHILLED|FROZEN)-[A-Z0-9]+$/i.test(currentLabel.trim())) {
                                const otherLabels = watchedCompartments
                                  .filter((_, i) => i !== idx)
                                  .map((c) => c.label);
                                setValue(
                                  `compartments.${idx}.label`,
                                  nextCompartmentLabel(zone.code, otherLabels),
                                  { shouldValidate: true },
                                );
                              }
                            }}
                            item={zones.map((z) => ({
                              value: z.id,
                              label: `${z.code} (${z.minTempC}..${z.maxTempC}°C)`,
                            }))}
                            placeholder="Select temperature zone"
                            aria-label={`Temperature Zone for compartment ${idx + 1}`}
                            className={cn(
                              'bg-white',
                              compErr?.zoneId && 'border-rose-400',
                            )}
                          />
                        )}
                      />
                      <FieldError message={compErr?.zoneId?.message} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label>Min °C</Label>
                      <Input
                        type="number"
                        {...register(`compartments.${idx}.minTempC`, { valueAsNumber: true })}
                        className={cn(
                          'bg-white',
                          compErr?.minTempC && 'border-rose-400',
                        )}
                      />
                      <FieldError message={compErr?.minTempC?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Max °C</Label>
                      <Input
                        type="number"
                        {...register(`compartments.${idx}.maxTempC`, { valueAsNumber: true })}
                        className={cn(
                          'bg-white',
                          compErr?.maxTempC && 'border-rose-400',
                        )}
                      />
                      <FieldError message={compErr?.maxTempC?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Pallets</Label>
                      <Input
                        type="number"
                        {...register(`compartments.${idx}.palletCapacity`, { valueAsNumber: true })}
                        className={cn(
                          'bg-white',
                          compErr?.palletCapacity && 'border-rose-400',
                        )}
                      />
                      <FieldError message={compErr?.palletCapacity?.message} />
                    </div>
                  </div>
                </div>
              );
            })}
            <FieldError message={errors.compartments?.message as string | undefined} />
          </div>

          <Button type="submit" className="w-full" disabled={creatingTruck}>
            {creatingTruck && <Loader2 className="h-4 w-4 animate-spin" />}
            {creatingTruck ? 'Saving...' : 'Save Truck'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
