'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, MapPin, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field-error';
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ModalHeader } from '@/components/modal-header';
import { useCreateHubMutation } from '@/store/api/coldChainApi';
import {
  createHubSchema,
  type CreateHubValues,
} from '@/lib/validation-schemas';
import { cn } from '@/lib/utils';
import type { Hub } from '@/lib/types';

interface CreateHubDialogProps {
  hubs: Hub[];
}

export function CreateHubDialog({ hubs }: CreateHubDialogProps) {
  const [createHub, { isLoading }] = useCreateHubMutation();
  const [open, setOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateHubValues>({
    resolver: zodResolver(createHubSchema),
    mode: 'onTouched',
    defaultValues: {
      code: '',
      city: '',
      name: '',
      latitude: 23.8103,
      longitude: 90.4125,
    },
  });

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      reset({
        code: '',
        city: '',
        name: '',
        latitude: 23.8103,
        longitude: 90.4125,
      });
    }
  };

  const onSubmit = async (values: CreateHubValues) => {
    const cleanCode = values.code.toUpperCase();
    if (hubs.some((h) => h.code.toUpperCase() === cleanCode)) {
      setError('code', {
        type: 'manual',
        message: `Hub code "${cleanCode}" already exists`,
      });
      return;
    }

    try {
      const res = await createHub({
        code: cleanCode,
        name: values.name,
        city: values.city,
        latitude: values.latitude,
        longitude: values.longitude,
      }).unwrap();
      toast.success(res.message);
      setOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to create hub');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <Plus className="h-3.5 w-3.5" />
          Add Hub
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <ModalHeader
          icon={<MapPin className="h-5 w-5" />}
          title="Add Regional Cold-Chain Hub"
          subtitle="Register a new hub city with WGS84 coordinates so it can be used in route corridors and ETA scoring."
        />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="hub-code">Hub Code</Label>
              <Input
                id="hub-code"
                {...register('code', {
                  onChange: (e) => {
                    e.target.value = e.target.value.toUpperCase();
                  },
                })}
                placeholder="e.g. RJS"
                maxLength={8}
                className={cn(
                  'font-mono uppercase',
                  errors.code && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.code?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hub-city">City</Label>
              <Input
                id="hub-city"
                {...register('city')}
                placeholder="e.g. Rajshahi"
                className={cn(
                  errors.city && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.city?.message} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="hub-name">Hub Name</Label>
            <Input
              id="hub-name"
              {...register('name')}
              placeholder="e.g. Rajshahi Cold Transit Hub"
              className={cn(
                errors.name && 'border-rose-400 focus-visible:ring-rose-300',
              )}
            />
            <FieldError message={errors.name?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="hub-lat">Latitude</Label>
              <Input
                id="hub-lat"
                type="number"
                step="any"
                {...register('latitude', { valueAsNumber: true })}
                className={cn(
                  errors.latitude && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.latitude?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hub-lng">Longitude</Label>
              <Input
                id="hub-lng"
                type="number"
                step="any"
                {...register('longitude', { valueAsNumber: true })}
                className={cn(
                  errors.longitude && 'border-rose-400 focus-visible:ring-rose-300',
                )}
              />
              <FieldError message={errors.longitude?.message} />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLoading ? 'Creating Hub...' : 'Create Hub'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
