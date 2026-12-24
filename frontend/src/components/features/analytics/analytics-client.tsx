'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Boxes, CheckCircle2, Gauge, ShieldCheck, Zap } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { Button } from '@/components/ui/button';
import { ExportJsonButton } from '@/components/export-json-button';
import { PageHeader } from '@/components/page-header';
import { InlineSyncBadge } from '@/components/page-skeletons';
import {
  useGetAuditLogsQuery,
  useGetBookingsQuery,
  useGetCapacityAvailabilityQuery,
  useGetDisruptionsQuery,
  useGetTrucksQuery,
} from '@/store/api/coldChainApi';
import {
  computeSegmentUtilization,
  computeZoneDistribution,
} from '@/lib/domain-metrics';
import type {
  AuditLogEntry,
  CapacityMatrixRow,
  Disruption,
  Shipment,
  Truck,
} from '@/lib/types';

interface AnalyticsClientProps {
  initialTrucks: Truck[];
  initialCapacityRows: CapacityMatrixRow[];
  initialBookings: Shipment[];
  initialDisruptions: Disruption[];
  initialAudits: AuditLogEntry[];
}

export function AnalyticsClient({
  initialTrucks,
  initialCapacityRows,
  initialBookings,
  initialDisruptions,
  initialAudits,
}: AnalyticsClientProps) {
  const { data: trucksRes, isFetching: fetchingTrucks } = useGetTrucksQuery();
  const { data: capRes, isFetching: fetchingCap } = useGetCapacityAvailabilityQuery();
  const { data: bookingsRes, isFetching: fetchingBookings } = useGetBookingsQuery();
  const { data: disruptionsRes, isFetching: fetchingDisruptions } = useGetDisruptionsQuery();
  const { data: auditRes, isFetching: fetchingAudit } = useGetAuditLogsQuery({ limit: 200 });
  const isSyncing =
    fetchingTrucks || fetchingCap || fetchingBookings || fetchingDisruptions || fetchingAudit;

  const trucks = trucksRes?.data ?? initialTrucks;
  const capRows = capRes?.data ?? initialCapacityRows;
  const bookings = bookingsRes?.data ?? initialBookings;
  const disruptions = disruptionsRes?.data ?? initialDisruptions;
  const audits = auditRes?.data ?? initialAudits;

  const stats = useMemo(() => {
    const totalPallets = capRows.reduce((s, r) => s + r.totalPallets, 0);
    const reservedPallets = capRows.reduce((s, r) => s + r.reservedPallets, 0);
    const utilPct =
      totalPallets > 0 ? Math.round((reservedPallets / totalPallets) * 100) : 0;
    const activeTrucks = trucks.filter((t) => t.status === 'ACTIVE').length;
    const compliancePct =
      trucks.length > 0
        ? Math.round((activeTrucks / trucks.length) * 1000) / 10
        : 100;
    const zeroSpoilagePct =
      disruptions.length === 0
        ? 100
        : Math.round(
            (disruptions.filter(
              (d) => d.status === 'RESCUE_DISPATCHED' || d.status === 'RESOLVED',
            ).length /
              disruptions.length) *
              100,
          );

    return {
      totalShipments: bookings.length,
      utilPct,
      compliancePct,
      zeroSpoilagePct,
      conflictBlocks: audits.filter((a) => a.action === 'RESCUE_DISPATCH_CONFLICT')
        .length,
    };
  }, [trucks, capRows, bookings, disruptions, audits]);

  const segmentUtilization = useMemo(
    () => computeSegmentUtilization(capRows),
    [capRows],
  );
  const zoneDistribution = useMemo(
    () => computeZoneDistribution(capRows),
    [capRows],
  );
  const totalZoneSlots = zoneDistribution.reduce((s, z) => s + z.value, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics & Reports"
        description="Live capacity utilization, temperature zone distribution, and PostgreSQL concurrency metrics."
        actions={
          <>
            {isSyncing && <InlineSyncBadge label="Syncing" />}
            <Button asChild size="sm" variant="outline" className="bg-white rounded-xl">
              <Link href="/simulator">
                <Zap className="h-3.5 w-3.5 text-amber-500" />
                Open Concurrency Lab
              </Link>
            </Button>
            <ExportJsonButton
              label="Export Report"
              filenamePrefix="coldchain-analytics"
              payload={{
                generatedAt: new Date().toISOString(),
                stats,
                segmentUtilization,
                zoneDistribution,
              }}
              successMessage="Analytics report exported"
            />
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiSparkCard
          label="Total Shipments"
          value={stats.totalShipments}
          tone="blue"
          gradientId="an-shp"
          icon={<Boxes className="h-5 w-5" />}
          sparkData={[1, 2, 2, 3, 4, Math.max(1, stats.totalShipments)]}
        />
        <KpiSparkCard
          label="Fleet Active Health"
          value={`${stats.compliancePct}%`}
          tone="emerald"
          gradientId="an-comp"
          icon={<CheckCircle2 className="h-5 w-5" />}
          sparkData={[95, 97, 98, 99, 100, stats.compliancePct]}
        />
        <KpiSparkCard
          label="Capacity Utilization"
          value={`${stats.utilPct}%`}
          tone="amber"
          gradientId="an-util"
          icon={<Gauge className="h-5 w-5" />}
          sparkData={[12, 18, 22, 20, 26, Math.max(2, stats.utilPct)]}
        />
        <KpiSparkCard
          label="Rescue Resolution Rate"
          value={`${stats.zeroSpoilagePct}%`}
          delta={`${stats.conflictBlocks} blocked`}
          tone="teal"
          gradientId="an-zero"
          icon={<ShieldCheck className="h-5 w-5" />}
          sparkData={[90, 95, 98, 100, 100, stats.zeroSpoilagePct]}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="cold-card p-5 xl:col-span-7">
          <h2 className="text-[15px] font-semibold text-slate-900 mb-1">
            Capacity Utilization by Corridor Segment
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Percentage of reserved pallet slots per active segment
          </p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={segmentUtilization}
                margin={{ top: 8, right: 16, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="utilArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="segment"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  unit="%"
                />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="utilization"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#utilArea)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="cold-card p-5 xl:col-span-5">
          <h2 className="text-[15px] font-semibold text-slate-900 mb-1">
            Temperature Distribution
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Total pallet slot capacity across certified temperature zones
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative h-[200px] w-[200px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={zoneDistribution}
                    dataKey="value"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {zoneDistribution.map((z) => (
                      <Cell key={z.code} fill={z.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {totalZoneSlots}
                </span>
                <span className="text-[10px] text-slate-500">Total Slots</span>
              </div>
            </div>
            <div className="space-y-3 text-xs flex-1 w-full">
              {zoneDistribution.map((z) => {
                const pct = Math.round((z.value / (totalZoneSlots || 1)) * 100);
                return (
                  <div key={z.code} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: z.color }}
                      />
                      {z.name}
                    </span>
                    <span className="font-mono font-bold text-slate-900">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
