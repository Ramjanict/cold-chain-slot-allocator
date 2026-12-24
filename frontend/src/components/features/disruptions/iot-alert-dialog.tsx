'use client';

import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Thermometer } from 'lucide-react';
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
import { ModalHeader } from '@/components/modal-header';
import { rawApiRequest } from '@/lib/raw-api';
import {
  iotAlertSchema,
  type IotAlertValues,
} from '@/lib/validation-schemas';
import { cn } from '@/lib/utils';
import type { Truck } from '@/lib/types';

interface IotAlertDialogProps {
  trucks: Truck[];
  onDisruptionCreated: (id: string) => void;
  onSync: () => void;
}

export function IotAlertDialog({
  trucks,
  onDisruptionCreated,
  onSync,
}: IotAlertDialogProps) {
  const [alertOpen, setAlertOpen] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<IotAlertValues>({
    resolver: zodResolver(iotAlertSchema),
    mode: 'onTouched',
    defaultValues: {
      truckId: '',
      temperatureC: 16.4,
      safeWindowMinutes: 120,
      provider: 'sensitech-iot',
      externalEventId: '',
    },
  });

  const handleOpenChange = (open: boolean) => {
    setAlertOpen(open);
    if (open) {
      reset({
        truckId: trucks.find((t) => t.code === 'TRK-001')?.id ?? trucks[0]?.id ?? '',
        temperatureC: 16.4,
        safeWindowMinutes: 120,
        provider: 'sensitech-iot',
        externalEventId: `evt-temp-${Date.now().toString(36)}`,
      });
    }
  };

  const onSubmit = async (values: IotAlertValues) => {
    const res = await rawApiRequest('/webhooks/iot/temperature', {
      method: 'POST',
      body: {
        provider: values.provider,
        externalEventId: values.externalEventId,
        truckId: values.truckId,
        compartment: 'CHILLED-A',
        temperatureC: values.temperatureC,
        safeWindowMinutes: values.safeWindowMinutes,
      },
    });
    if (res.ok) {
      if (res.body.data?.deduplicated) {
        toast.info('Duplicate IoT alert ignored', {
          description: res.body.message,
        });
      } else {
        toast.warning(res.body.message);
        if (res.body.data?.disruption?.id) {
          onDisruptionCreated(res.body.data.disruption.id);
        }
        setAlertOpen(false);
      }
      onSync();
    } else {
      toast.error(res.body.message || 'Alert failed');
    }
  };

  return (
    <Dialog open={alertOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          <Thermometer className="h-3.5 w-3.5" />
          Simulate Cooling Alert
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <ModalHeader
          tone="destructive"
          icon={<Thermometer className="h-5 w-5" />}
          title="Send IoT Temperature Excursion Webhook"
          subtitle={
            <>
              Calls <code className="font-mono">POST /webhooks/iot/temperature</code> (deduplicated by provider + externalEventId).
            </>
          }
        />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="iot-truck">Target Truck</Label>
            <Controller
              control={control}
              name="truckId"
              render={({ field }) => (
                <CommonSelect
                  id="iot-truck"
                  value={field.value}
                  onValueChange={field.onChange}
                  item={trucks.map((t) => ({
                    value: t.id,
                    label: `${t.code} (${t.status}) — ${t.carrierName}`,
                  }))}
                  placeholder="Select target truck"
                  aria-label="Target Truck"
                  className={cn(errors.truckId && 'border-rose-400')}
                />
              )}
            />
            <FieldError message={errors.truckId?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="iot-temp">Observed Temp (°C)</Label>
              <Input
                id="iot-temp"
                type="number"
                step="0.1"
                {...register('temperatureC', { valueAsNumber: true })}
                className={cn(errors.temperatureC && 'border-rose-400')}
              />
              <FieldError message={errors.temperatureC?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iot-window">Safe Window (min)</Label>
              <Input
                id="iot-window"
                type="number"
                {...register('safeWindowMinutes', { valueAsNumber: true })}
                className={cn(errors.safeWindowMinutes && 'border-rose-400')}
              />
              <FieldError message={errors.safeWindowMinutes?.message} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="iot-provider">IoT Provider</Label>
              <Input
                id="iot-provider"
                {...register('provider')}
                className={cn(errors.provider && 'border-rose-400')}
              />
              <FieldError message={errors.provider?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="iot-event">External Event ID</Label>
              <Input
                id="iot-event"
                {...register('externalEventId')}
                className={cn('font-mono text-xs', errors.externalEventId && 'border-rose-400')}
              />
              <FieldError message={errors.externalEventId?.message} />
            </div>
          </div>

          <Button
            type="submit"
            variant="destructive"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting ? 'Sending Alert...' : 'Fire Temperature Alert'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
