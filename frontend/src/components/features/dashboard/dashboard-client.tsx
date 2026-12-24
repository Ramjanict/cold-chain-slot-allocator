'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Truck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { LiveFleetMap } from '@/components/live-fleet-map';
import { RescueStepper } from '@/components/rescue-stepper';
import { ExportJsonButton } from '@/components/export-json-button';
import { InlineSyncBadge } from '@/components/page-skeletons';
import {
  CapacityDonutChart,
  SegmentBalanceChart,
} from '@/components/features/dashboard/dashboard-charts';
import {
  useGetBookingsQuery,
  useGetCapacityAvailabilityQuery,
  useGetDisruptionsQuery,
  useGetHubsQuery,
  useGetTrucksQuery,
} from '@/store/api/coldChainApi';
import {
  computeAvailableTruckSummaries,
  computeCapacityDonut,
  computeDashboardStats,
  computeSegmentTrendData,
  isActiveDisruption,
} from '@/lib/domain-metrics';
import { cn, formatRelativeTime } from '@/lib/utils';
import type {
  CapacityMatrixRow,
  Disruption,
  Hub,
  Shipment,
  Truck as TruckType,
} from '@/lib/types';

interface DashboardClientProps {
  initialTrucks: TruckType[];
  initialHubs: Hub[];
  initialCapacityRows: CapacityMatrixRow[];
  initialBookings: Shipment[];
  initialDisruptions: Disruption[];
  heroBanner: React.ReactNode;
}

const TIME_RANGES = ['1h', '6h', '24h', '7d'] as const;

export function DashboardClient({
  initialTrucks,
  initialHubs,
  initialCapacityRows,
  initialBookings,
  initialDisruptions,
  heroBanner,
}: DashboardClientProps) {
  const [timeRange, setTimeRange] = useState<(typeof TIME_RANGES)[number]>('6h');

  const { data: trucksRes, isFetching: fetchingTrucks } = useGetTrucksQuery(undefined, {
    pollingInterval: 10000,
  });
  const { data: hubsRes } = useGetHubsQuery();
  const { data: capRes, isFetching: fetchingCap } = useGetCapacityAvailabilityQuery(undefined, {
    pollingInterval: 10000,
  });
  const { data: bookingsRes, isFetching: fetchingBookings } = useGetBookingsQuery(undefined, {
    pollingInterval: 10000,
  });
  const { data: disruptionsRes, isFetching: fetchingDisruptions } = useGetDisruptionsQuery(undefined, {
    pollingInterval: 10000,
  });
  const isSyncing = fetchingTrucks || fetchingCap || fetchingBookings || fetchingDisruptions;

  const trucks = trucksRes?.data ?? initialTrucks;
  const hubs = hubsRes?.data ?? initialHubs;
  const capacityRows = capRes?.data ?? initialCapacityRows;
  const bookings = bookingsRes?.data ?? initialBookings;
  const disruptions = disruptionsRes?.data ?? initialDisruptions;

  const stats = useMemo(
    () => computeDashboardStats(trucks, capacityRows, disruptions),
    [trucks, capacityRows, disruptions],
  );
  const capacityDonut = useMemo(() => computeCapacityDonut(stats), [stats]);
  const segmentTrendData = useMemo(
    () => computeSegmentTrendData(capacityRows),
    [capacityRows],
  );
  const availableTrucks = useMemo(
    () => computeAvailableTruckSummaries(trucks),
    [trucks],
  );

  const zoneHealth = useMemo(() => {
    const zones = [
      {
        code: 'FROZEN',
        label: 'Frozen',
        range: '−20°C',
        bg: 'bg-blue-50/90 border-blue-200/70',
        text: 'text-blue-700',
        icon: Snowflake,
      },
      {
        code: 'CHILLED',
        label: 'Chilled',
        range: '2–8°C',
        bg: 'bg-emerald-50/90 border-emerald-200/70',
        text: 'text-emerald-700',
        icon: Thermometer,
      },
    ];
    return zones.map((z) => {
      const rows = capacityRows.filter((r) => r.zoneCode === z.code);
      const total = rows.reduce((s, r) => s + r.totalPallets, 0);
      const avail = rows.reduce((s, r) => s + r.availablePallets, 0);
      const freePct = total > 0 ? Math.round((avail / total) * 100) : 100;
      return { ...z, total, avail, freePct };
    });
  }, [capacityRows]);

  const activeDisruption =
    disruptions.find(isActiveDisruption) ?? disruptions[0];

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    timeRange,
    kpis: stats,
    trucks: trucks.length,
    bookings: bookings.length,
    disruptions: disruptions.length,
  };

  return (
    <div className="space-y-5">
      {/* Page Title & Interactive Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d] leading-tight">
            Operations Dashboard
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Real-time cold-chain logistics overview
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSyncing && <InlineSyncBadge label="Syncing" />}
          <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200/90 shadow-sm gap-0.5">
            {TIME_RANGES.map((range) => (
              <Button
                key={range}
                variant={timeRange === range ? 'default' : 'ghost'}
                size="xs"
                onClick={() => setTimeRange(range)}
                className={cn(
                  'rounded-lg px-3 font-semibold shadow-none',
                  timeRange === range && 'shadow-sm',
                )}
              >
                {range}
              </Button>
            ))}
          </div>

          <ExportJsonButton
            label="Export Report"
            filenamePrefix="coldchain-snapshot"
            payload={exportPayload}
            successMessage="Operations snapshot exported"
          />
        </div>
      </div>

      {/* Top 4 Sparkline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiSparkCard
          label="Active Trucks"
          value={`${stats.activeTrucks}/${stats.totalTrucks}`}
          delta="Live"
          tone="blue"
          gradientId="spk-trucks"
          icon={<Truck className="h-5 w-5" />}
          sparkData={[4, 5, 4, 6, 5, 6, 6, Math.max(1, stats.activeTrucks)]}
        />
        <KpiSparkCard
          label="Pallet Slots Allocated"
          value={stats.reservedSlots.toLocaleString()}
          delta={`${stats.allocPct}% used`}
          tone="emerald"
          gradientId="spk-slots"
          icon={<Boxes className="h-5 w-5" />}
          sparkData={[10, 14, 12, 18, 16, 22, Math.max(4, stats.reservedSlots)]}
        />
        <KpiSparkCard
          label="Temp Compliance"
          value={`${stats.tempCompliancePct}%`}
          delta={stats.openAlerts === 0 ? 'Optimal' : 'Check alerts'}
          tone="teal"
          gradientId="spk-temp"
          icon={<Thermometer className="h-5 w-5" />}
          sparkData={[98, 99, 97, 99, 100, 99, stats.tempCompliancePct]}
        />
        <KpiSparkCard
          label="Active Alerts"
          value={stats.openAlerts}
          delta={stats.openAlerts > 0 ? 'Action req.' : 'All clear'}
          tone={stats.openAlerts > 0 ? 'rose' : 'emerald'}
          gradientId="spk-alerts"
          icon={<AlertTriangle className="h-5 w-5" />}
          sparkData={
            stats.openAlerts > 0
              ? [1, 0, 2, 1, 3, 2, stats.openAlerts]
              : [1, 1, 0, 0, 0, 0, 0]
          }
        />
      </div>

      {/* Main Middle Row: Live Fleet Map + Recent Alerts + Server-rendered Hero Banner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="cold-card p-4 xl:col-span-8 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15px] font-semibold text-slate-900">
                Live Fleet Map
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Real-Time
              </span>
            </div>
            <Link
              href="/fleet"
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              Capacity Matrix <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <LiveFleetMap trucks={trucks} hubs={hubs} heightClass="h-[340px]" />
        </div>

        <div className="xl:col-span-4 flex flex-col gap-4">
          <div className="cold-card p-4 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-slate-700" />
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Recent Alerts
                </h2>
              </div>
              <Link
                href="/disruptions"
                className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                View All <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="space-y-2.5 flex-1">
              {disruptions.length > 0 ? (
                disruptions.slice(0, 3).map((d) => (
                  <Link
                    key={d.id}
                    href="/disruptions"
                    className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 hover:border-slate-200 transition-colors"
                  >
                    <span
                      className={cn(
                        'mt-1.5 h-2 w-2 rounded-full shrink-0',
                        d.severity === 'CRITICAL'
                          ? 'bg-rose-500'
                          : d.severity === 'HIGH'
                            ? 'bg-amber-500'
                            : 'bg-blue-500',
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {d.type.replace(/_/g, ' ')} — {d.truck?.code}
                        </p>
                        <Badge
                          variant={
                            d.severity === 'CRITICAL'
                              ? 'destructive'
                              : d.severity === 'HIGH'
                                ? 'warning'
                                : 'info'
                          }
                          className="text-[10px] px-1.5 py-0"
                        >
                          {d.severity}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {d.summary}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {formatRelativeTime(d.createdAt)} • v{d.version}
                      </p>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center py-6 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 mb-2">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-semibold text-slate-700">
                    Zero Active Cooling Alerts
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 max-w-[220px]">
                    All refrigerated compartments are within certified temperature ranges.
                  </p>
                </div>
              )}
            </div>
          </div>

          {heroBanner}
        </div>
      </div>

      {/* Real-Time Capacity Donut + Temp Zones + Emergency Console Stepper */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="cold-card p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Real-Time Capacity & Temperature Zones
            </h2>
            <span className="font-mono text-xs text-slate-500">
              {stats.totalSlots.toLocaleString()} total slots •{' '}
              {stats.availableSlots.toLocaleString()} free
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <div className="flex items-center gap-4 shrink-0">
              <CapacityDonutChart data={capacityDonut} allocPct={stats.allocPct} />
              <div className="space-y-1.5 text-xs shrink-0">
                {capacityDonut.map((item) => (
                  <div
                    key={item.name}
                    className="grid grid-cols-[10px_minmax(54px,1fr)_auto] items-center gap-2"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-600 whitespace-nowrap">
                      {item.name}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums text-right">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid flex-1 min-w-[200px] grid-cols-2 gap-3">
              {zoneHealth.map((z) => {
                const Icon = z.icon;
                return (
                  <div
                    key={z.code}
                    className={cn(
                      'rounded-xl border px-2 py-3 text-center transition-colors min-w-0',
                      z.bg,
                    )}
                  >
                    <Icon className={cn('h-4 w-4 mx-auto mb-1', z.text)} />
                    <p
                      className={cn(
                        'text-xs font-bold font-mono whitespace-nowrap',
                        z.text,
                      )}
                    >
                      {z.range}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600 mt-0.5 truncate">
                      {z.label}
                    </p>
                    <p className="text-[13px] font-bold text-slate-900 mt-1 tabular-nums whitespace-nowrap">
                      {z.freePct}% free
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="cold-card p-5 xl:col-span-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle
                className={cn(
                  'h-4 w-4',
                  activeDisruption &&
                    activeDisruption.status !== 'RESCUE_DISPATCHED'
                    ? 'text-rose-500'
                    : 'text-emerald-500',
                )}
              />
              Emergency Console
            </h2>
            <Link
              href="/disruptions"
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {activeDisruption ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-rose-800 truncate">
                  {activeDisruption.truck?.code}:{' '}
                  {activeDisruption.type.replace(/_/g, ' ')}
                </p>
                <p className="text-[11px] text-rose-600 truncate">
                  {activeDisruption.affectedPallets} pallets • Safe window{' '}
                  {activeDisruption.safeWindowMinutes}m
                </p>
              </div>
              <Button
                asChild
                size="sm"
                variant="destructive"
                className="h-7 text-xs shrink-0"
              >
                <Link href="/disruptions">Resolve Now</Link>
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Zero active cooling failures detected
              </div>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-7 text-xs shrink-0 bg-white"
              >
                <Link href="/simulator">Test Race</Link>
              </Button>
            </div>
          )}

          <RescueStepper status={activeDisruption?.status} />
        </div>
      </div>

      {/* Bottom 3-Column Row: Active Bookings · Segment Trends · Available Trucks */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="cold-card p-5 xl:col-span-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Active Bookings
            </h2>
            <Link
              href="/bookings"
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-100">
                  <th className="text-left pb-2 font-medium">Shipment</th>
                  <th className="text-left pb-2 font-medium">Cargo</th>
                  <th className="text-left pb-2 font-medium">Temp</th>
                  <th className="text-right pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.slice(0, 5).map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 font-mono font-semibold text-slate-800">
                      {b.referenceCode.slice(0, 12)}
                    </td>
                    <td className="py-2.5 text-slate-600">{b.cargoType}</td>
                    <td className="py-2.5 font-mono text-slate-600">
                      {b.tempMinC}–{b.tempMaxC}°C
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            b.status === 'CONFIRMED' || b.status === 'RESCUED'
                              ? 'bg-emerald-500'
                              : b.status === 'IN_TRANSIT'
                                ? 'bg-blue-500'
                                : b.status === 'AFFECTED'
                                  ? 'bg-rose-500'
                                  : 'bg-slate-400',
                          )}
                        />
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="cold-card p-5 xl:col-span-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Segment Capacity Balance
            </h2>
            <span className="text-[11px] font-medium text-slate-400">
              Live pallets
            </span>
          </div>
          <SegmentBalanceChart data={segmentTrendData} />
        </div>

        <div className="cold-card p-5 xl:col-span-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Available Trucks
            </h2>
            <Link
              href="/fleet"
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="space-y-2.5">
            {availableTrucks.map(({ truck, total, avail, range }) => (
              <div
                key={truck.id}
                className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-2.5 hover:border-blue-200 transition-colors"
              >
                <div className="h-12 w-16 shrink-0 rounded-lg bg-white border border-slate-200/70 overflow-hidden flex items-center justify-center">
                  <img
                    src="/reefer-truck.jpg"
                    alt={truck.code}
                    className="w-full h-full object-contain p-0.5"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-mono text-xs font-bold text-slate-900">
                    {truck.code}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {range} • {avail}/{total} pallets
                  </p>
                </div>
                <span className="hidden sm:inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Available
                </span>
                <Button
                  asChild
                  size="sm"
                  className="h-7 px-3 text-xs"
                >
                  <Link href="/bookings">Book</Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
