'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Package,
  Plus,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useGetBookingsQuery } from '@/store/api/coldChainApi';
import { cn, formatDateTime, getStatusBadgeClass } from '@/lib/utils';

export default function ShipmentsPage() {
  const { data: bookingsRes } = useGetBookingsQuery(undefined, { pollingInterval: 10000 });
  const shipments = bookingsRes?.data ?? [];
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return shipments;
    return shipments.filter(
      (s) =>
        s.referenceCode.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.cargoType.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q),
    );
  }, [shipments, search]);

  const stats = useMemo(() => {
    const total = shipments.length;
    const inTransit = shipments.filter((s) => s.status === 'IN_TRANSIT' || s.status === 'CONFIRMED').length;
    const rescued = shipments.filter((s) => s.status === 'RESCUED').length;
    const atRisk = shipments.filter((s) => s.status === 'AFFECTED' || s.status === 'FAILED').length;
    const totalPallets = shipments.reduce((sum, s) => sum + s.palletQuantity, 0);
    return { total, inTransit, rescued, atRisk, totalPallets };
  }, [shipments]);

  const cargoChartData = useMemo(() => {
    const map = new Map<string, { cargo: string; Pallets: number; Shipments: number }>();
    for (const s of shipments) {
      const entry = map.get(s.cargoType) ?? { cargo: s.cargoType, Pallets: 0, Shipments: 0 };
      entry.Pallets += s.palletQuantity;
      entry.Shipments += 1;
      map.set(s.cargoType, entry);
    }
    return Array.from(map.values());
  }, [shipments]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
            Shipments
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Track temperature-controlled cargo shipments across corridors and split allocations.
          </p>
        </div>
        <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700 rounded-xl">
          <Link href="/bookings">
            <Plus className="h-3.5 w-3.5" />
            New Shipment
          </Link>
        </Button>
      </div>

      {/* Top 4 Sparkline KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiSparkCard
          label="Total Shipments"
          value={stats.total}
          delta={`${stats.totalPallets}p`}
          tone="blue"
          gradientId="shp-total"
          icon={<Package className="h-5 w-5" />}
          sparkData={[1, 2, 3, 2, 4, Math.max(1, stats.total)]}
        />
        <KpiSparkCard
          label="Active / In Transit"
          value={stats.inTransit}
          tone="teal"
          gradientId="shp-transit"
          icon={<Truck className="h-5 w-5" />}
          sparkData={[1, 1, 2, 2, 3, Math.max(0, stats.inTransit)]}
        />
        <KpiSparkCard
          label="Rescued Safely"
          value={stats.rescued}
          tone="emerald"
          gradientId="shp-resc"
          icon={<CheckCircle2 className="h-5 w-5" />}
          sparkData={[0, 0, 1, 1, 2, stats.rescued]}
        />
        <KpiSparkCard
          label="At Risk / Affected"
          value={stats.atRisk}
          tone={stats.atRisk > 0 ? 'rose' : 'amber'}
          gradientId="shp-risk"
          icon={stats.atRisk > 0 ? <ShieldAlert className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
          sparkData={[0, 1, 0, 1, 0, stats.atRisk]}
        />
      </div>

      {/* Chart + Table */}
      <div className="cold-card p-5">
        <h2 className="text-[15px] font-semibold text-slate-900 mb-3">
          Shipments Overview by Cargo Type
        </h2>
        <div className="h-[220px] w-full">
          {cargoChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              No shipments recorded yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cargoChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="cargo" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Pallets" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Shipments" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="cold-card overflow-hidden">
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100">
          <h2 className="text-[15px] font-semibold text-slate-900">
            Recent Shipments ({filtered.length})
          </h2>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by reference, customer, cargo..."
            className="sm:w-72 h-8 text-xs"
          />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shipment ID</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Corridor</TableHead>
              <TableHead>Pallets</TableHead>
              <TableHead>Temp Range</TableHead>
              <TableHead>Trucks</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Spoilage Deadline</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-mono font-semibold text-slate-900">
                  {s.referenceCode}
                </TableCell>
                <TableCell className="text-slate-700">{s.customerName}</TableCell>
                <TableCell className="font-medium text-slate-700">{s.cargoType}</TableCell>
                <TableCell className="font-mono text-slate-600">
                  {s.originHub?.code} → {s.destinationHub?.code}
                </TableCell>
                <TableCell className="font-mono font-semibold text-slate-900">
                  {s.palletQuantity}
                </TableCell>
                <TableCell className="font-mono text-slate-600">
                  {s.tempMinC}–{s.tempMaxC}°C
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {s.allocations.map((a) => (
                      <span
                        key={a.id}
                        className={cn(
                          'rounded border px-1.5 py-0.5 font-mono text-[10px]',
                          a.isRescue
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-blue-50 border-blue-200 text-blue-700',
                        )}
                      >
                        {a.journey?.truck?.code} ({a.palletQuantity}p)
                      </span>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge className={getStatusBadgeClass(s.status)}>{s.status}</Badge>
                </TableCell>
                <TableCell className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                  {formatDateTime(s.spoilageDeadlineAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
