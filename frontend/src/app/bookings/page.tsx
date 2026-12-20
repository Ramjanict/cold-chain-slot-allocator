'use client';

import React, { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  useCancelBookingMutation,
  useGetBookingsQuery,
  useGetHubsQuery,
  coldChainApi,
} from '@/store/api/coldChainApi';
import { useAppDispatch } from '@/store/hooks';
import { rawApiRequest, RawApiResult } from '@/lib/raw-api';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { cn, formatDateTime, getStatusBadgeClass } from '@/lib/utils';

function makeKey() {
  return `erp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function BookingsPage() {
  const dispatch = useAppDispatch();
  const { data: hubsRes } = useGetHubsQuery();
  const { data: bookingsRes } = useGetBookingsQuery();
  const [cancelBooking] = useCancelBookingMutation();

  const hubs = hubsRes?.data ?? [];
  const bookings = bookingsRes?.data ?? [];

  const [customerName, setCustomerName] = useState('Incepta Biologics Cold');
  const [cargoType, setCargoType] = useState('VACCINES');
  const [originHubId, setOriginHubId] = useState('');
  const [destinationHubId, setDestinationHubId] = useState('');
  const [tempMinC, setTempMinC] = useState('2');
  const [tempMaxC, setTempMaxC] = useState('8');
  const [palletQuantity, setPalletQuantity] = useState('6');
  const [allowSplit, setAllowSplit] = useState(true);
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<RawApiResult | null>(null);

  const dhkId = hubs.find((h) => h.code === 'DHK')?.id ?? hubs[0]?.id ?? '';
  const ctgId = hubs.find((h) => h.code === 'CTG')?.id ?? hubs[1]?.id ?? '';

  const bookingStats = useMemo(() => {
    const total = bookings.length;
    const confirmed = bookings.filter((b) => b.status === 'CONFIRMED' || b.status === 'IN_TRANSIT').length;
    const rescued = bookings.filter((b) => b.status === 'RESCUED').length;
    const cancelled = bookings.filter((b) => b.status === 'CANCELLED' || b.status === 'FAILED').length;
    const affected = bookings.filter((b) => b.status === 'AFFECTED').length;
    const rate = total > 0 ? Math.round(((confirmed + rescued) / total) * 100) : 100;
    return { total, confirmed, rescued, cancelled, affected, rate };
  }, [bookings]);

  const statusDonut = useMemo(
    () => [
      { name: 'Confirmed', value: bookingStats.confirmed + bookingStats.rescued, color: '#2563eb' },
      { name: 'Affected', value: bookingStats.affected, color: '#f59e0b' },
      { name: 'Cancelled', value: bookingStats.cancelled, color: '#ef4444' },
    ],
    [bookingStats],
  );

  const submitBooking = async (overridePalletQty?: number) => {
    setSubmitting(true);
    try {
      const payload = {
        customerName,
        cargoType,
        originHubId: originHubId || dhkId,
        destinationHubId: destinationHubId || ctgId,
        tempMinC: Number(tempMinC),
        tempMaxC: Number(tempMaxC),
        palletQuantity: overridePalletQty ?? Number(palletQuantity),
        allowSplit,
      };

      const res = await rawApiRequest('/bookings', {
        method: 'POST',
        body: payload,
        headers: idempotencyKey.trim()
          ? { 'Idempotency-Key': idempotencyKey.trim() }
          : {},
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

  const handleCancel = async (id: string, ref: string) => {
    try {
      const res = await cancelBooking({ id, reason: 'Released from Bookings console' }).unwrap();
      toast.success(`${ref}: ${res.message}`);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Cancel failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
          Bookings
        </h1>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Manage atomic cargo bookings, multi-truck split allocations, and SHA-256 idempotency replay.
        </p>
      </div>

      {/* Top 4 Sparkline KPI Cards */}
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

      {/* Booking Status Donut */}
      <div className="cold-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <div className="relative h-[108px] w-[108px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusDonut} dataKey="value" innerRadius={35} outerRadius={50} paddingAngle={2} stroke="none">
                  {statusDonut.map((e) => (
                    <Cell key={e.name} fill={e.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-base font-bold text-slate-900 tabular-nums">{bookingStats.rate}%</span>
              <span className="text-[9px] text-slate-500">Success</span>
            </div>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Booking Status Breakdown</h2>
            <p className="text-xs text-slate-500 mt-0.5">Atomic ACID success rate across all ERP requests</p>
            <div className="flex flex-wrap gap-4 mt-2 text-xs">
              {statusDonut.map((item) => (
                <span key={item.name} className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}: <strong className="font-mono text-slate-900">{item.value}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Create Booking Form */}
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
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Customer</Label>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cargo Type</Label>
                <Select value={cargoType} onChange={(e) => setCargoType(e.target.value)}>
                  <option value="VACCINES">VACCINES</option>
                  <option value="INSULIN">INSULIN</option>
                  <option value="SEAFOOD">SEAFOOD</option>
                  <option value="DAIRY">DAIRY</option>
                  <option value="PRODUCE">PRODUCE</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Origin Hub</Label>
                <Select
                  value={originHubId || dhkId}
                  onChange={(e) => setOriginHubId(e.target.value)}
                >
                  {hubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code} — {h.city}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Destination Hub</Label>
                <Select
                  value={destinationHubId || ctgId}
                  onChange={(e) => setDestinationHubId(e.target.value)}
                >
                  {hubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code} — {h.city}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Temp Min (°C)</Label>
                <Input
                  type="number"
                  value={tempMinC}
                  onChange={(e) => setTempMinC(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Temp Max (°C)</Label>
                <Input
                  type="number"
                  value={tempMaxC}
                  onChange={(e) => setTempMaxC(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Pallets</Label>
                <Input
                  type="number"
                  min={1}
                  value={palletQuantity}
                  onChange={(e) => setPalletQuantity(e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowSplit}
                onChange={(e) => setAllowSplit(e.target.checked)}
                className="rounded border-slate-300"
              />
              Allow atomic multi-truck split allocation
            </label>

            {/* Idempotency Key Controls */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                  Idempotency-Key Header
                </Label>
                <button
                  type="button"
                  onClick={() => setIdempotencyKey(makeKey())}
                  className="text-[11px] text-sky-600 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" /> New Key
                </button>
              </div>
              <Input
                className="font-mono text-xs bg-white"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">
                Keep the same key to verify exact replay (<code className="font-mono">X-Idempotency-Replay: true</code>) or mutate payload to trigger <code className="font-mono">409 Conflict</code>.
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <Button
                onClick={() => submitBooking()}
                disabled={submitting}
                className="w-full"
              >
                {submitting ? 'Executing Transaction...' : 'Submit Atomic Booking'}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => submitBooking()}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Replay Same Key
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => submitBooking(Number(palletQuantity) + 1)}
                  className="text-rose-700 hover:text-rose-800 border-rose-200 hover:bg-rose-50"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Mutate (+1 pallet)
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live API Response Inspector */}
        <Card className="xl:col-span-7 flex flex-col">
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Live Transaction & Idempotency Inspector</CardTitle>
              <CardDescription>
                Shows raw HTTP status, latency, replay header, and backend JSON envelope
              </CardDescription>
            </div>
            {lastResult && (
              <div className="flex items-center gap-1.5">
                {lastResult.replayed && (
                  <Badge variant="warning">X-Idempotency-Replay: true</Badge>
                )}
                <Badge variant={lastResult.ok ? 'success' : 'destructive'} className="font-mono">
                  HTTP {lastResult.status} · {lastResult.latencyMs}ms
                </Badge>
              </div>
            )}
          </CardHeader>
          <CardContent className="flex-1">
            {!lastResult ? (
              <div className="h-72 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center px-6">
                <CheckCircle2 className="h-8 w-8 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-600">
                  Submit a booking to inspect the exact API envelope
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Try booking 22 chilled pallets to trigger an automatic multi-truck atomic split across TRK-002 and TRK-003.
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

      {/* Bookings Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Confirmed & Historical Shipments ({bookings.length})</CardTitle>
          <CardDescription>
            Every booking lists its assigned truck compartments; cancelling atomically releases all occupied segment buckets.
          </CardDescription>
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
                      {shp.allocations.map((a) => (
                        <span
                          key={a.id}
                          className={cn(
                            'rounded border px-1.5 py-0.5 font-mono text-[10px]',
                            a.isRescue
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : a.status === 'RELEASED' || a.status === 'CANCELLED'
                                ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                                : 'bg-sky-50 border-sky-200 text-sky-700',
                          )}
                        >
                          {a.journey?.truck?.code} ({a.palletQuantity}p){a.isRescue ? ' RESCUE' : ''}
                        </span>
                      ))}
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
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                        onClick={() => handleCancel(shp.id, shp.referenceCode)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
