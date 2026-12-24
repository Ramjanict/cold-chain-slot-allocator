'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Boxes,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field-error';
import CommonSelect from '@/components/common-select';
import { InlineSyncBadge } from '@/components/page-skeletons';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  coldChainApi,
  useCancelBookingMutation,
  useGetBookingsQuery,
  useGetHubsQuery,
  useGetZonesQuery,
} from '@/store/api/coldChainApi';
import { useAppDispatch } from '@/store/hooks';
import { rawApiRequest, type RawApiResult } from '@/lib/raw-api';
import { computeBookingStats } from '@/lib/domain-metrics';
import {
  bookingFormSchema,
  type BookingFormValues,
} from '@/lib/validation-schemas';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { BookingStatusDonut } from '@/components/features/bookings/booking-status-donut';
import {
  FALLBACK_ZONES,
  ZoneAllocationFields,
  type ZoneAllocationDraft,
  type ZoneAllocationError,
} from '@/components/features/bookings/zone-allocation-fields';
import { cn, formatDateTime, getStatusBadgeClass } from '@/lib/utils';
import type { Hub, Shipment, TemperatureZone } from '@/lib/types';

const CARGO_TYPE_OPTIONS = [
  { value: 'VACCINES', label: 'VACCINES' },
  { value: 'INSULIN', label: 'INSULIN' },
  { value: 'SEAFOOD', label: 'SEAFOOD' },
  { value: 'DAIRY', label: 'DAIRY' },
  { value: 'PRODUCE', label: 'PRODUCE' },
] as const;

const CARGO_DEFAULT_ZONE: Record<string, string> = {
  VACCINES: 'CHILLED',
  INSULIN: 'CHILLED',
  DAIRY: 'CHILLED',
  PRODUCE: 'CHILLED',
  SEAFOOD: 'FROZEN',
};

function makeKey() {
  return `erp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface BookingsClientProps {
  initialHubs: Hub[];
  initialBookings: Shipment[];
  initialZones: TemperatureZone[];
}

export function BookingsClient({
  initialHubs,
  initialBookings,
  initialZones,
}: BookingsClientProps) {
  const dispatch = useAppDispatch();
  const { data: hubsRes } = useGetHubsQuery();
  const { data: bookingsRes, isFetching: fetchingBookings } = useGetBookingsQuery();
  const { data: zonesRes } = useGetZonesQuery();
  const [cancelBooking] = useCancelBookingMutation();

  const hubs = hubsRes?.data ?? initialHubs;
  const bookings = bookingsRes?.data ?? initialBookings;
  const rawZones = zonesRes?.data ?? initialZones;

  const availableZones = useMemo(() => {
    const source = rawZones.length > 0 ? rawZones : FALLBACK_ZONES;
    return [...source].sort((a, b) => {
      const order = (code: string) =>
        code.toUpperCase() === 'CHILLED' ? 0 : code.toUpperCase() === 'FROZEN' ? 1 : 2;
      return order(a.code) - order(b.code);
    });
  }, [rawZones]);

  const dhkId = hubs.find((h) => h.code === 'DHK')?.id ?? hubs[0]?.id ?? '';
  const ctgId = hubs.find((h) => h.code === 'CTG')?.id ?? hubs[1]?.id ?? '';

  const [zoneEditedManually, setZoneEditedManually] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<RawApiResult | null>(null);

  const {
    control,
    register,
    watch,
    setValue,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingFormSchema),
    mode: 'onTouched',
    defaultValues: {
      customerName: 'Incepta Biologics Cold',
      cargoType: 'VACCINES',
      originHubId: dhkId,
      destinationHubId: ctgId,
      zoneAllocations: [
        {
          code: 'CHILLED',
          name: 'Chilled (2°C to 8°C)',
          tempMinC: 2,
          tempMaxC: 8,
          palletQuantity: 6,
        },
      ],
      allowSplit: true,
      idempotencyKey: '',
    },
  });

  useEffect(() => {
    if (!getValues('idempotencyKey')) {
      setValue('idempotencyKey', makeKey());
    }
  }, [getValues, setValue]);

  useEffect(() => {
    if (!getValues('originHubId') && dhkId) {
      setValue('originHubId', dhkId);
    }
    if (!getValues('destinationHubId') && ctgId) {
      setValue('destinationHubId', ctgId);
    }
  }, [dhkId, ctgId, getValues, setValue]);

  const watchedZones = watch('zoneAllocations') ?? [];
  const zoneDrafts: ZoneAllocationDraft[] = watchedZones.map((z) => ({
    code: z.code,
    name: z.name,
    tempMinC: Number.isFinite(z.tempMinC) ? String(z.tempMinC) : '',
    tempMaxC: Number.isFinite(z.tempMaxC) ? String(z.tempMaxC) : '',
    palletQuantity: Number.isFinite(z.palletQuantity) ? String(z.palletQuantity) : '',
  }));

  const zoneFieldErrors = Array.isArray(errors.zoneAllocations)
    ? (errors.zoneAllocations as Array<ZoneAllocationError | undefined>)
    : undefined;

  const bookingStats = useMemo(() => computeBookingStats(bookings), [bookings]);

  const statusDonut = useMemo(
    () => [
      {
        name: 'Confirmed',
        value: bookingStats.confirmed + bookingStats.rescued,
        color: '#2563eb',
      },
      { name: 'Affected', value: bookingStats.affected, color: '#f59e0b' },
      { name: 'Cancelled', value: bookingStats.cancelled, color: '#ef4444' },
    ],
    [bookingStats],
  );

  const handleCargoTypeChange = (nextCargo: string) => {
    setValue('cargoType', nextCargo, { shouldValidate: true });
    if (zoneEditedManually || watchedZones.length > 1) return;

    const preferredCode = CARGO_DEFAULT_ZONE[nextCargo] ?? 'CHILLED';
    const matchedZone = availableZones.find(
      (z) => z.code.toUpperCase() === preferredCode,
    );
    if (!matchedZone) return;

    setValue(
      'zoneAllocations',
      [
        {
          code: matchedZone.code,
          name: matchedZone.name,
          tempMinC: matchedZone.minTempC,
          tempMaxC: matchedZone.maxTempC,
          palletQuantity: Number(watchedZones[0]?.palletQuantity) || 6,
        },
      ],
      { shouldValidate: true },
    );
  };

  const handleToggleZone = (
    zone: Pick<TemperatureZone, 'code' | 'name' | 'minTempC' | 'maxTempC'>,
  ) => {
    setZoneEditedManually(true);
    const exists = watchedZones.some((a) => a.code === zone.code);
    if (exists) {
      if (watchedZones.length === 1) return;
      setValue(
        'zoneAllocations',
        watchedZones.filter((a) => a.code !== zone.code),
        { shouldValidate: true },
      );
      return;
    }
    setValue(
      'zoneAllocations',
      [
        ...watchedZones,
        {
          code: zone.code,
          name: zone.name,
          tempMinC: zone.minTempC,
          tempMaxC: zone.maxTempC,
          palletQuantity: 4,
        },
      ],
      { shouldValidate: true },
    );
  };

  const handleUpdateZone = (
    code: string,
    patch: Partial<Pick<ZoneAllocationDraft, 'tempMinC' | 'tempMaxC' | 'palletQuantity'>>,
  ) => {
    setZoneEditedManually(true);
    setValue(
      'zoneAllocations',
      watchedZones.map((a) => {
        if (a.code !== code) return a;
        return {
          ...a,
          ...(patch.tempMinC !== undefined
            ? { tempMinC: patch.tempMinC === '' ? Number.NaN : Number(patch.tempMinC) }
            : {}),
          ...(patch.tempMaxC !== undefined
            ? { tempMaxC: patch.tempMaxC === '' ? Number.NaN : Number(patch.tempMaxC) }
            : {}),
          ...(patch.palletQuantity !== undefined
            ? {
                palletQuantity:
                  patch.palletQuantity === '' ? Number.NaN : Number(patch.palletQuantity),
              }
            : {}),
        };
      }),
      { shouldValidate: true },
    );
  };

  const executeBooking = async (values: BookingFormValues, mutateLastZoneBy = 0) => {
    const normalizedZones = values.zoneAllocations.map((z, idx) => {
      const isLast = idx === values.zoneAllocations.length - 1;
      return {
        zoneCode: z.code,
        tempMinC: z.tempMinC,
        tempMaxC: z.tempMaxC,
        palletQuantity: isLast ? z.palletQuantity + mutateLastZoneBy : z.palletQuantity,
      };
    });

    const totalPallets = normalizedZones.reduce(
      (sum, z) => sum + z.palletQuantity,
      0,
    );
    const summaryTempMinC = Math.min(...normalizedZones.map((z) => z.tempMinC));
    const summaryTempMaxC = Math.max(...normalizedZones.map((z) => z.tempMaxC));

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        customerName: values.customerName,
        cargoType: values.cargoType,
        originHubId: values.originHubId,
        destinationHubId: values.destinationHubId,
        tempMinC: summaryTempMinC,
        tempMaxC: summaryTempMaxC,
        palletQuantity: totalPallets,
        allowSplit: values.allowSplit,
      };

      if (normalizedZones.length > 1) {
        payload.zoneRequests = normalizedZones;
      }

      const key = values.idempotencyKey?.trim();
      const res = await rawApiRequest('/bookings', {
        method: 'POST',
        body: payload,
        headers: key ? { 'Idempotency-Key': key } : {},
      });

      setLastResult(res);
      if (res.ok) {
        if (res.replayed) {
          toast.info(`Idempotent Replay (${res.status})`, {
            description: res.body.message,
          });
        } else {
          toast.success(`${res.body.message} (${res.latencyMs} ms)`);
        }
        dispatch(
          coldChainApi.util.invalidateTags([
            'Bookings',
            'Capacity',
            'Trucks',
            'Audit',
            'Outbox',
          ]),
        );
      } else {
        toast.error(`${res.status} — ${res.body.code || 'Error'}`, {
          description: res.body.message,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleActionWithValidation = async (mutateLastZoneBy = 0) => {
    const ok = await trigger();
    if (!ok) return;
    await handleSubmit((values) => executeBooking(values, mutateLastZoneBy))();
  };

  const handleCancel = async (id: string, ref: string) => {
    setCancellingId(id);
    try {
      const res = await cancelBooking({
        id,
        reason: 'Released from Bookings console',
      }).unwrap();
      toast.success(`${ref}: ${res.message}`);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Cancel failed');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiSparkCard
          label="Total Bookings"
          value={bookingStats.total}
          tone="blue"
          gradientId="bk-total"
          icon={<Boxes className="h-5 w-5" />}
          sparkData={[1, 2, 2, 4, 3, Math.max(1, bookingStats.total)]}
        />
        <KpiSparkCard
          label="Confirmed / Active"
          value={bookingStats.confirmed}
          tone="emerald"
          gradientId="bk-conf"
          icon={<CheckCircle2 className="h-5 w-5" />}
          sparkData={[1, 1, 2, 3, 2, Math.max(1, bookingStats.confirmed)]}
        />
        <KpiSparkCard
          label="Rescued Transfers"
          value={bookingStats.rescued}
          tone="teal"
          gradientId="bk-resc"
          icon={<KeyRound className="h-5 w-5" />}
          sparkData={[0, 0, 1, 1, 1, bookingStats.rescued]}
        />
        <KpiSparkCard
          label="Cancelled"
          value={bookingStats.cancelled}
          tone="rose"
          gradientId="bk-canc"
          icon={<Trash2 className="h-5 w-5" />}
          sparkData={[0, 0, 0, 1, 0, bookingStats.cancelled]}
        />
      </div>

      <BookingStatusDonut data={statusDonut} successRate={bookingStats.rate} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-sky-600" />
              Create Cold-Chain Booking
            </CardTitle>
            <CardDescription>
              Calls <code className="font-mono">POST /api/v1/bookings</code> inside an ACID PostgreSQL transaction
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmit((values) => executeBooking(values, 0))}
              noValidate
              className="space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bk-customer">Customer</Label>
                  <Input
                    id="bk-customer"
                    {...register('customerName')}
                    className={cn(
                      errors.customerName && 'border-rose-400 focus-visible:ring-rose-300',
                    )}
                  />
                  <FieldError message={errors.customerName?.message} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bk-cargo">Cargo Type</Label>
                  <Controller
                    control={control}
                    name="cargoType"
                    render={({ field }) => (
                      <CommonSelect
                        id="bk-cargo"
                        value={field.value}
                        onValueChange={handleCargoTypeChange}
                        item={CARGO_TYPE_OPTIONS}
                        placeholder="Select cargo type"
                        aria-label="Cargo Type"
                        className={cn(errors.cargoType && 'border-rose-400')}
                      />
                    )}
                  />
                  <FieldError message={errors.cargoType?.message} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bk-origin">Origin Hub</Label>
                  <Controller
                    control={control}
                    name="originHubId"
                    render={({ field }) => (
                      <CommonSelect
                        id="bk-origin"
                        value={field.value}
                        onValueChange={field.onChange}
                        item={hubs.map((h) => ({
                          value: h.id,
                          label: `${h.code} — ${h.city}`,
                        }))}
                        placeholder="Select origin hub"
                        aria-label="Origin Hub"
                        className={cn(errors.originHubId && 'border-rose-400')}
                      />
                    )}
                  />
                  <FieldError message={errors.originHubId?.message} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bk-dest">Destination Hub</Label>
                  <Controller
                    control={control}
                    name="destinationHubId"
                    render={({ field }) => (
                      <CommonSelect
                        id="bk-dest"
                        value={field.value}
                        onValueChange={field.onChange}
                        item={hubs.map((h) => ({
                          value: h.id,
                          label: `${h.code} — ${h.city}`,
                        }))}
                        placeholder="Select destination hub"
                        aria-label="Destination Hub"
                        className={cn(errors.destinationHubId && 'border-rose-400')}
                      />
                    )}
                  />
                  <FieldError message={errors.destinationHubId?.message} />
                </div>
              </div>

              <ZoneAllocationFields
                availableZones={availableZones}
                allocations={zoneDrafts}
                zoneErrors={zoneFieldErrors}
                rootError={
                  typeof errors.zoneAllocations?.message === 'string'
                    ? errors.zoneAllocations.message
                    : undefined
                }
                onToggleZone={handleToggleZone}
                onUpdateZone={handleUpdateZone}
              />

              <Controller
                control={control}
                name="allowSplit"
                render={({ field }) => (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Fill-first across same-route trucks (auto-split &amp; atomic rollback)
                  </label>
                )}
              />

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bk-idem" className="flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                    Idempotency-Key Header
                  </Label>
                  <Button
                    variant="link"
                    size="xs"
                    onClick={() => setValue('idempotencyKey', makeKey(), { shouldValidate: true })}
                    className="gap-1 text-[11px]"
                  >
                    <RefreshCw className="h-3 w-3" /> New Key
                  </Button>
                </div>
                <Input
                  id="bk-idem"
                  className={cn(
                    'font-mono text-xs bg-white',
                    errors.idempotencyKey && 'border-rose-400',
                  )}
                  {...register('idempotencyKey')}
                />
                <FieldError message={errors.idempotencyKey?.message} />
                <p className="text-[11px] text-slate-500">
                  Keep the same key to verify exact replay (<code className="font-mono">X-Idempotency-Replay: true</code>) or mutate payload to trigger <code className="font-mono">409 Conflict</code>.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting
                    ? 'Executing Transaction...'
                    : watchedZones.length > 1
                      ? 'Submit Multi-Zone Atomic Booking'
                      : 'Submit Atomic Booking'}
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleActionWithValidation(0)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Replay Same Key
                  </Button>
                  <Button
                    variant="destructive-outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleActionWithValidation(1)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Mutate (+1 pallet)
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-7 flex flex-col">
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Live Transaction &amp; Idempotency Inspector</CardTitle>
              <CardDescription>
                Shows raw HTTP status, latency, replay header, and backend JSON envelope
              </CardDescription>
            </div>
            {lastResult && (
              <div className="flex items-center gap-1.5">
                {lastResult.replayed && (
                  <Badge variant="warning">X-Idempotency-Replay: true</Badge>
                )}
                <Badge
                  variant={lastResult.ok ? 'success' : 'destructive'}
                  className="font-mono"
                >
                  HTTP {lastResult.status} · {lastResult.latencyMs}ms
                </Badge>
              </div>
            )}
          </CardHeader>
          <CardContent className="flex-1">
            {submitting ? (
              <div className="h-72 rounded-lg border border-blue-200/70 bg-blue-50/40 flex flex-col items-center justify-center text-center px-6">
                <Loader2 className="h-8 w-8 text-blue-600 animate-spin mb-2" />
                <p className="text-xs font-semibold text-blue-900">
                  Executing ACID PostgreSQL Transaction...
                </p>
                <p className="text-[11px] text-blue-700/80 mt-1">
                  Locking capacity buckets in sorted order and validating temperature bounds.
                </p>
              </div>
            ) : !lastResult ? (
              <div className="h-72 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center px-6">
                <CheckCircle2 className="h-8 w-8 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-600">
                  Submit a booking to inspect the exact API envelope
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Select both <strong>CHILLED</strong> and <strong>FROZEN</strong> on DHK → CTG to allocate dual-zone compartments atomically in one transaction.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className={cn(
                    'rounded-md border px-3 py-2 text-xs flex items-center justify-between gap-2',
                    lastResult.replayed
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : lastResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800',
                  )}
                >
                  <span className="font-medium">{lastResult.body.message}</span>
                  {lastResult.body.code && (
                    <code className="font-mono text-[10px] font-semibold">
                      {lastResult.body.code}
                    </code>
                  )}
                </div>
                <pre className="rounded-lg bg-slate-950 text-slate-100 p-4 text-[11px] font-mono overflow-auto max-h-[340px]">
                  {JSON.stringify(lastResult.body, null, 2)}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2 space-y-0">
          <div>
            <CardTitle>Confirmed &amp; Historical Shipments ({bookings.length})</CardTitle>
            <CardDescription>
              Every booking lists its assigned truck compartments and temperature zones; cancelling atomically releases all occupied segment buckets.
            </CardDescription>
          </div>
          {fetchingBookings && <InlineSyncBadge label="Refreshing" />}
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Customer / Cargo</TableHead>
                <TableHead>Corridor</TableHead>
                <TableHead>Temp Range</TableHead>
                <TableHead>Allocated Trucks</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bookings.map((shp) => (
                <TableRow key={shp.id}>
                  <TableCell>
                    <p className="font-mono font-semibold text-slate-900">
                      {shp.referenceCode}
                    </p>
                    <p className="font-mono text-[10px] text-slate-400">
                      {shp.palletQuantity} pallets
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-slate-800">{shp.customerName}</p>
                    <p className="text-[11px] text-slate-500">{shp.cargoType}</p>
                  </TableCell>
                  <TableCell className="font-mono text-slate-700">
                    {shp.originHub?.code} → {shp.destinationHub?.code}
                  </TableCell>
                  <TableCell className="font-mono text-slate-700">
                    {shp.tempMinC}..{shp.tempMaxC}°C
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {shp.allocations.map((a) => {
                        const zoneCode = a.compartment?.zone?.code;
                        return (
                          <span
                            key={a.id}
                            className={cn(
                              'rounded border px-1.5 py-0.5 font-mono text-[10px]',
                              a.isRescue
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : a.status === 'RELEASED' || a.status === 'CANCELLED'
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                                  : zoneCode === 'FROZEN'
                                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                    : 'bg-sky-50 border-sky-200 text-sky-700',
                            )}
                          >
                            {a.journey?.truck?.code}
                            {zoneCode ? ` · ${zoneCode}` : ''} ({a.palletQuantity}p)
                            {a.isRescue ? ' RESCUE' : ''}
                          </span>
                        );
                      })}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className={getStatusBadgeClass(shp.status)}>
                      {shp.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-slate-500 whitespace-nowrap">
                    {formatDateTime(shp.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {shp.status !== 'CANCELLED' && (
                      <Button
                        variant="destructive-ghost"
                        size="xs"
                        disabled={cancellingId === shp.id}
                        onClick={() => handleCancel(shp.id, shp.referenceCode)}
                      >
                        {cancellingId === shp.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        {cancellingId === shp.id ? 'Cancelling...' : 'Cancel'}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
