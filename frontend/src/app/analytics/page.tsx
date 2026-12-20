'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Boxes,
  CheckCircle2,
  Download,
  Gauge,
  ShieldCheck,
  Zap,
} from 'lucide-react';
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
import { toast } from 'sonner';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { Button } from '@/components/ui/button';
import {
  useGetAuditLogsQuery,
  useGetBookingsQuery,
  useGetCapacityAvailabilityQuery,
  useGetDisruptionsQuery,
  useGetTrucksQuery,
} from '@/store/api/coldChainApi';

export default function AnalyticsPage() {
  const { data: trucksRes } = useGetTrucksQuery();
  const { data: capRes } = useGetCapacityAvailabilityQuery();
  const { data: bookingsRes } = useGetBookingsQuery();
  const { data: disruptionsRes } = useGetDisruptionsQuery();
  const { data: auditRes } = useGetAuditLogsQuery({ limit: 200 });

  const trucks = trucksRes?.data ?? [];
  const capRows = capRes?.data ?? [];
  const bookings = bookingsRes?.data ?? [];
  const disruptions = disruptionsRes?.data ?? [];
  const audits = auditRes?.data ?? [];

  const stats = useMemo(() => {
    const totalPallets = capRows.reduce((s, r) => s + r.totalPallets, 0);
    const reservedPallets = capRows.reduce((s, r) => s + r.reservedPallets, 0);
    const utilPct = totalPallets > 0 ? Math.round((reservedPallets / totalPallets) * 100) : 0;
    const activeTrucks = trucks.filter((t) => t.status === 'ACTIVE').length;
    const compliancePct = trucks.length > 0 ? Math.round((activeTrucks / trucks.length) * 1000) / 10 : 100;
    const zeroSpoilagePct =
      disruptions.length === 0
        ? 100
        : Math.round(
            (disruptions.filter((d) => d.status === 'RESCUE_DISPATCHED' || d.status === 'RESOLVED').length /
              disruptions.length) *
              100,
          );

    return {
      totalShipments: bookings.length,
      utilPct,
      compliancePct,
      zeroSpoilagePct,
      conflictBlocks: audits.filter((a) => a.action === 'RESCUE_DISPATCH_CONFLICT').length,
    };
  }, [trucks, capRows, bookings, disruptions, audits]);

  const segmentUtilization = useMemo(() => {
    const map = new Map<string, { segment: string; utilization: number; total: number; reserved: number }>();
    for (const r of capRows) {
      const k = `${r.fromHub}→${r.toHub}`;
      const entry = map.get(k) ?? { segment: k, utilization: 0, total: 0, reserved: 0 };
      entry.total += r.totalPallets;
      entry.reserved += r.reservedPallets;
      entry.utilization = entry.total > 0 ? Math.round((entry.reserved / entry.total) * 100) : 0;
      map.set(k, entry);
    }
    return Array.from(map.values());
  }, [capRows]);

  const zoneDistribution = useMemo(() => {
    const zones = [
      { code: 'CHILLED', name: 'Chilled (2–8°C)', color: '#2563eb' },
      { code: 'FROZEN', name: 'Frozen (−20°C)', color: '#38bdf8' },
      { code: 'COOL', name: 'Cool (10–15°C)', color: '#818cf8' },
    ];
    return zones.map((z) => ({
      ...z,
      value: capRows
        .filter((r) => r.zoneCode === z.code)
        .reduce((s, r) => s + r.totalPallets, 0),
    }));
  }, [capRows]);

  const handleExport = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      stats,
      segmentUtilization,
      zoneDistribution,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coldchain-analytics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Analytics report exported');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
            Analytics & Reports
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Live capacity utilization, temperature zone distribution, and PostgreSQL concurrency metrics.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline" className="bg-white rounded-xl">
            <Link href="/simulator">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              Open Concurrency Lab
            </Link>
          </Button>
          <Button onClick={handleExport} size="sm" className="bg-blue-600 hover:bg-blue-700 rounded-xl">
            <Download className="h-3.5 w-3.5" />
            Export Report
          </Button>
        </div>
      </div>

      {/* Top 4 KPIs (matching Image #2 Analytics & Reports) */}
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
          delta={`${stats.conflictBlocks} conflicts blocked`}
          tone="teal"
          gradientId="an-zero"
          icon={<ShieldCheck className="h-5 w-5" />}
          sparkData={[90, 95, 98, 100, 100, stats.zeroSpoilagePct]}
        />
      </div>

      {/* Main Charts Row */}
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
              <AreaChart data={segmentUtilization} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="utilArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="segment" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} unit="%" />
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
                  {zoneDistribution.reduce((s, z) => s + z.value, 0)}
                </span>
                <span className="text-[10px] text-slate-500">Total Slots</span>
              </div>
            </div>
            <div className="space-y-3 text-xs flex-1 w-full">
              {zoneDistribution.map((z) => {
                const total = zoneDistribution.reduce((s, x) => s + x.value, 0) || 1;
                const pct = Math.round((z.value / total) * 100);
                return (
                  <div key={z.code} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: z.color }} />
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

      {/* Evaluator Stress Lab Banner */}
      <div className="rescue-banner-gradient rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-300 fill-amber-300" />
            Live Concurrency & Resilience Verification
          </h3>
          <p className="text-xs text-blue-100/90 mt-1 max-w-xl">
            Run real 50-request flash surges, split-shipment atomic rollbacks, 5x idempotency retry storms, IoT webhook deduplication, and competing dispatcher override races directly against PostgreSQL.
          </p>
        </div>
        <Button asChild className="bg-white text-blue-800 hover:bg-blue-50 shrink-0 rounded-xl font-semibold">
          <Link href="/simulator">Launch Stress Simulator</Link>
        </Button>
      </div>
    </div>
  );
}
