'use client';

import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Route as RouteIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field-error';
import CommonSelect from '@/components/common-select';
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ModalHeader } from '@/components/modal-header';
import { useCreateJourneyMutation } from '@/store/api/coldChainApi';
import {
  assignJourneySchema,
  type AssignJourneyValues,
} from '@/lib/validation-schemas';
import { cn } from '@/lib/utils';
import type { Route, Truck } from '@/lib/types';

interface AssignJourneyDialogProps {
  trucks: Truck[];
  routes: Route[];
}

export function AssignJourneyDialog({
  trucks,
  routes,
}: AssignJourneyDialogProps) {
  const [createJourney, { isLoading: creatingJourney }] =
    useCreateJourneyMutation();
  const [journeyOpen, setJourneyOpen] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AssignJourneyValues>({
    resolver: zodResolver(assignJourneySchema),
    mode: 'onTouched',
    defaultValues: {
      truckId: '',
      routeId: '',
    },
  });

  const handleOpenChange = (open: boolean) => {
    setJourneyOpen(open);
    if (open) {
      reset({
        truckId: trucks[0]?.id ?? '',
        routeId: routes[0]?.id ?? '',
      });
    }
  };

  const onSubmit = async (values: AssignJourneyValues) => {
    try {
      const now = new Date();
      const arrival = new Date(now.getTime() + 6 * 3600 * 1000);
      const res = await createJourney({
        truckId: values.truckId,
        routeId: values.routeId,
        departureAt: now.toISOString(),
        arrivalAt: arrival.toISOString(),
        status: 'IN_TRANSIT',
      }).unwrap();
      toast.success(res.message);
      setJourneyOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to create journey');
    }
  };

  return (
    <Dialog open={journeyOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <RouteIcon className="h-3.5 w-3.5" />
          Assign Journey
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <ModalHeader
          icon={<RouteIcon className="h-5 w-5" />}
          title="Create Active Truck Journey"
          subtitle="Automatically generates PostgreSQL capacity_buckets for every segment × compartment pair."
        />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="journey-truck">Truck</Label>
            <Controller
              control={control}
              name="truckId"
              render={({ field }) => (
                <CommonSelect
                  id="journey-truck"
                  value={field.value}
                  onValueChange={field.onChange}
                  item={trucks.map((t) => ({
                    value: t.id,
                    label: `${t.code} — ${t.carrierName}`,
                  }))}
                  placeholder="Select truck"
                  aria-label="Truck"
                  className={cn(errors.truckId && 'border-rose-400 focus:ring-rose-300')}
                />
              )}
            />
            <FieldError message={errors.truckId?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="journey-route">Route Corridor</Label>
            <Controller
              control={control}
              name="routeId"
              render={({ field }) => (
                <CommonSelect
                  id="journey-route"
                  value={field.value}
                  onValueChange={field.onChange}
                  item={routes.map((r) => ({
                    value: r.id,
                    label: `${r.code} — ${r.name}`,
                  }))}
                  placeholder="Select route corridor"
                  aria-label="Route Corridor"
                  className={cn(errors.routeId && 'border-rose-400 focus:ring-rose-300')}
                />
              )}
            />
            <FieldError message={errors.routeId?.message} />
          </div>

          <Button type="submit" className="w-full" disabled={creatingJourney}>
            {creatingJourney && <Loader2 className="h-4 w-4 animate-spin" />}
            {creatingJourney ? 'Initializing buckets...' : 'Launch Journey'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
