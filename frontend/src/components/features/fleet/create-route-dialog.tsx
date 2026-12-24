'use client';

import React, { useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Loader2, Plus, Route as RouteIcon, Trash2 } from 'lucide-react';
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
import { useCreateRouteMutation } from '@/store/api/coldChainApi';
import {
  createRouteSchema,
  type CreateRouteValues,
} from '@/lib/validation-schemas';
import { cn } from '@/lib/utils';
import type { Hub, Route } from '@/lib/types';

interface CreateRouteDialogProps {
  hubs: Hub[];
  routes: Route[];
  triggerLabel?: string;
  triggerVariant?: 'default' | 'outline';
  triggerClassName?: string;
}

export function CreateRouteDialog({
  hubs,
  routes,
  triggerLabel = 'Create Route',
  triggerVariant = 'outline',
  triggerClassName,
}: CreateRouteDialogProps) {
  const [createRoute, { isLoading }] = useCreateRouteMutation();
  const [open, setOpen] = useState(false);
  const [codeEdited, setCodeEdited] = useState(false);
  const [nameEdited, setNameEdited] = useState(false);

  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs]);
  const hubOptions = useMemo(
    () =>
      hubs.map((h) => ({
        value: h.id,
        label: `${h.code} — ${h.city}`,
      })),
    [hubs],
  );

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<CreateRouteValues>({
    resolver: zodResolver(createRouteSchema),
    mode: 'onTouched',
    defaultValues: {
      code: '',
      name: '',
      segments: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'segments',
  });

  const watchedSegments = watch('segments') ?? [];

  const suggestFromSegments = (
    drafts: CreateRouteValues['segments'],
    codeChangedManually = codeEdited,
    nameChangedManually = nameEdited,
  ) => {
    if (drafts.length === 0) return;
    const firstHub = hubById.get(drafts[0].fromHubId);
    const lastHub = hubById.get(drafts[drafts.length - 1].toHubId);
    if (firstHub && lastHub && !codeChangedManually) {
      setValue('code', `${firstHub.code}-${lastHub.code}`, { shouldValidate: true });
    }
    const cityChain: string[] = [];
    for (let i = 0; i < drafts.length; i++) {
      const fromCity = hubById.get(drafts[i].fromHubId)?.city;
      const toCity = hubById.get(drafts[i].toHubId)?.city;
      if (i === 0 && fromCity) cityChain.push(fromCity);
      if (toCity) cityChain.push(toCity);
    }
    if (cityChain.length >= 2 && !nameChangedManually) {
      setValue('name', `${cityChain.join(' → ')} Corridor`, { shouldValidate: true });
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      const firstHub = hubs[0];
      const secondHub = hubs[1] ?? firstHub;
      setCodeEdited(false);
      setNameEdited(false);
      reset({
        code: firstHub && secondHub ? `${firstHub.code}-${secondHub.code}` : '',
        name:
          firstHub && secondHub
            ? `${firstHub.city} → ${secondHub.city} Corridor`
            : '',
        segments: [
          {
            fromHubId: firstHub?.id ?? '',
            toHubId: secondHub?.id ?? '',
            distanceKm: 120,
            estimatedMin: 140,
          },
        ],
      });
    }
  };

  const handleAddSegment = () => {
    const last = watchedSegments[watchedSegments.length - 1];
    const fromHubId = last?.toHubId ?? hubs[0]?.id ?? '';
    const usedIds = new Set(
      watchedSegments.flatMap((s) => [s.fromHubId, s.toHubId]),
    );
    const nextHub =
      hubs.find((h) => !usedIds.has(h.id)) ??
      hubs.find((h) => h.id !== fromHubId) ??
      hubs[0];
    const newSeg = {
      fromHubId,
      toHubId: nextHub?.id ?? '',
      distanceKm: 120,
      estimatedMin: 140,
    };
    append(newSeg);
    suggestFromSegments([...watchedSegments, newSeg]);
  };

  const handleRemoveSegment = (idx: number) => {
    if (watchedSegments.length <= 1) return;
    const nextList = watchedSegments.filter((_, i) => i !== idx);
    if (idx > 0 && idx < nextList.length) {
      nextList[idx] = { ...nextList[idx], fromHubId: nextList[idx - 1].toHubId };
      setValue(`segments.${idx + 1}.fromHubId`, nextList[idx - 1].toHubId);
    }
    remove(idx);
    suggestFromSegments(nextList);
  };

  const totalDistance = watchedSegments.reduce(
    (sum, s) => sum + (Number(s?.distanceKm) || 0),
    0,
  );
  const totalMinutes = watchedSegments.reduce(
    (sum, s) => sum + (Number(s?.estimatedMin) || 0),
    0,
  );

  const onSubmit = async (values: CreateRouteValues) => {
    const cleanCode = values.code.toUpperCase();
    if (routes.some((r) => r.code.toUpperCase() === cleanCode)) {
      setError('code', {
        type: 'manual',
        message: `Route corridor "${cleanCode}" already exists`,
      });
      return;
    }

    try {
      const res = await createRoute({
        code: cleanCode,
        name: values.name,
        originHubId: values.segments[0].fromHubId,
        destinationHubId: values.segments[values.segments.length - 1].toHubId,
        segments: values.segments.map((seg, idx) => ({
          fromHubId: seg.fromHubId,
          toHubId: seg.toHubId,
          sequence: idx + 1,
          distanceKm: seg.distanceKm,
          estimatedMin: seg.estimatedMin,
        })),
      }).unwrap();
      toast.success(res.message);
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to create route corridor');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size="sm" className={triggerClassName}>
          <RouteIcon className="h-3.5 w-3.5" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <ModalHeader
          icon={<RouteIcon className="h-5 w-5" />}
          title="Create Route Corridor"
          subtitle="Define an ordered chain of hub segments. Once saved, it immediately becomes available in Assign Journey."
        />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="route-code">Route Code</Label>
              <Input
                id="route-code"
                {...register('code', {
                  onChange: (e) => {
                    setCodeEdited(true);
                    e.target.value = e.target.value.toUpperCase();
                  },
                })}
                placeholder="e.g. SYL-BGR"
                className={cn(
                  'font-mono uppercase',
                  errors.code && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.code?.message} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="route-name">Corridor Name</Label>
              <Input
                id="route-name"
                {...register('name', {
                  onChange: () => setNameEdited(true),
                })}
                placeholder="e.g. Sylhet → Dhaka → Bogura Corridor"
                className={cn(
                  errors.name && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.name?.message} />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                Ordered Segments ({fields.length})
              </p>
              <Button
                variant="outline"
                size="xs"
                onClick={handleAddSegment}
                disabled={hubs.length < 2}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Stop / Segment
              </Button>
            </div>

            <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5">
              {fields.map((fieldItem, idx) => {
                const segErrors = errors.segments?.[idx];
                return (
                  <div
                    key={fieldItem.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5">
                        Segment #{idx + 1}
                        {idx > 0 && (
                          <span className="text-[10px] font-normal text-slate-500">
                            (chained from #{idx})
                          </span>
                        )}
                      </span>
                      {fields.length > 1 && (
                        <Button
                          variant="destructive-ghost"
                          size="xs"
                          onClick={() => handleRemoveSegment(idx)}
                          aria-label={`Remove segment ${idx + 1}`}
                          className="h-6 px-2"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px]">From Hub</Label>
                        <Controller
                          control={control}
                          name={`segments.${idx}.fromHubId`}
                          render={({ field }) => (
                            <CommonSelect
                              value={field.value}
                              onValueChange={(val) => {
                                field.onChange(val);
                                const next = watchedSegments.map((s, i) =>
                                  i === idx ? { ...s, fromHubId: val } : s,
                                );
                                suggestFromSegments(next);
                              }}
                              item={hubOptions}
                              disabled={idx > 0}
                              className={cn(
                                'h-8 text-xs bg-white',
                                segErrors?.fromHubId && 'border-rose-400',
                              )}
                              aria-label={`Segment ${idx + 1} origin hub`}
                            />
                          )}
                        />
                        <FieldError message={segErrors?.fromHubId?.message} />
                      </div>
                      <ArrowRight className="h-4 w-4 text-slate-400 mt-7 shrink-0" />
                      <div className="space-y-1">
                        <Label className="text-[11px]">To Hub</Label>
                        <Controller
                          control={control}
                          name={`segments.${idx}.toHubId`}
                          render={({ field }) => (
                            <CommonSelect
                              value={field.value}
                              onValueChange={(val) => {
                                field.onChange(val);
                                const next = watchedSegments.map((s, i) => {
                                  if (i === idx) return { ...s, toHubId: val };
                                  if (i === idx + 1) return { ...s, fromHubId: val };
                                  return s;
                                });
                                if (idx + 1 < watchedSegments.length) {
                                  setValue(`segments.${idx + 1}.fromHubId`, val, {
                                    shouldValidate: true,
                                  });
                                }
                                suggestFromSegments(next);
                              }}
                              item={hubOptions}
                              className={cn(
                                'h-8 text-xs bg-white',
                                segErrors?.toHubId && 'border-rose-400',
                              )}
                              aria-label={`Segment ${idx + 1} destination hub`}
                            />
                          )}
                        />
                        <FieldError message={segErrors?.toHubId?.message} />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Distance (km)</Label>
                        <Input
                          type="number"
                          className={cn(
                            'h-8 text-xs bg-white',
                            segErrors?.distanceKm && 'border-rose-400',
                          )}
                          {...register(`segments.${idx}.distanceKm`, { valueAsNumber: true })}
                        />
                        <FieldError message={segErrors?.distanceKm?.message} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px]">Est. Time (min)</Label>
                        <Input
                          type="number"
                          className={cn(
                            'h-8 text-xs bg-white',
                            segErrors?.estimatedMin && 'border-rose-400',
                          )}
                          {...register(`segments.${idx}.estimatedMin`, { valueAsNumber: true })}
                        />
                        <FieldError message={segErrors?.estimatedMin?.message} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <FieldError message={errors.segments?.message as string | undefined} />

            <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-[11px] text-blue-800">
              <span>Total Corridor Summary</span>
              <span className="font-mono font-semibold tabular-nums">
                {totalDistance} km · {totalMinutes} min
              </span>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isLoading || hubs.length < 2}
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLoading ? 'Saving Corridor...' : 'Save Route Corridor'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
