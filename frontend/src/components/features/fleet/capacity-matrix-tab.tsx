'use client';

import React, { useMemo, useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import CommonSelect from '@/components/common-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DataTablePagination } from '@/components/data-table-pagination';
import { cn, getStatusBadgeClass, getZoneBadgeClass } from '@/lib/utils';
import type {
  CapacityMatrixRow,
  Route,
  TemperatureZone,
  Truck,
} from '@/lib/types';

interface CapacityMatrixTabProps {
  capacityRows: CapacityMatrixRow[];
  zones: TemperatureZone[];
  trucks: Truck[];
  routes: Route[];
}

const MATRIX_PAGE_SIZE_OPTIONS = [5, 10, 20] as const;

export function CapacityMatrixTab({
  capacityRows,
  zones,
  trucks,
  routes,
}: CapacityMatrixTabProps) {
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [truckFilter, setTruckFilter] = useState('ALL');
  const [routeFilter, setRouteFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(5);

  const filteredCapacity = useMemo(() => {
    return capacityRows.filter((row) => {
      if (zoneFilter !== 'ALL' && row.zoneCode !== zoneFilter) return false;
      if (truckFilter !== 'ALL' && row.truckCode !== truckFilter) return false;
      if (routeFilter !== 'ALL' && row.routeCode !== routeFilter) return false;
      return true;
    });
  }, [capacityRows, zoneFilter, truckFilter, routeFilter]);

  const groupedCapacity = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        truckCode: string;
        truckStatus: string;
        routeCode: string;
        compartmentLabel: string;
        zoneCode: string;
        minTempC: number;
        maxTempC: number;
        segments: CapacityMatrixRow[];
      }
    >();

    for (const row of filteredCapacity) {
      const key = `${row.journeyId}:${row.compartmentId}`;
      const existing = map.get(key);
      if (existing) {
        existing.segments.push(row);
      } else {
        map.set(key, {
          key,
          truckCode: row.truckCode,
          truckStatus: row.truckStatus,
          routeCode: row.routeCode,
          compartmentLabel: row.compartmentLabel,
          zoneCode: row.zoneCode,
          minTempC: row.minTempC,
          maxTempC: row.maxTempC,
          segments: [row],
        });
      }
    }

    return Array.from(map.values())
      .map((group) => {
        const segments = [...group.segments].sort(
          (a, b) => a.segmentSeq - b.segmentSeq,
        );
        return {
          ...group,
          segments,
          minAvailable: Math.min(...segments.map((s) => s.availablePallets)),
        };
      })
      .sort(
        (a, b) =>
          a.truckCode.localeCompare(b.truckCode) ||
          a.routeCode.localeCompare(b.routeCode) ||
          a.compartmentLabel.localeCompare(b.compartmentLabel),
      );
  }, [filteredCapacity]);

  const totalPages = Math.max(1, Math.ceil(groupedCapacity.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedCapacity = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return groupedCapacity.slice(start, start + pageSize);
  }, [groupedCapacity, currentPage, pageSize]);

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle>
            PostgreSQL capacity_buckets (Single Source of Truth)
          </CardTitle>
          <CardDescription>
            Every cell is protected by UNIQUE(journey, segment, compartment), CHECK bounds, and optimistic version counter.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <CommonSelect
            className="w-32 h-8 text-xs"
            value={zoneFilter}
            onValueChange={(value) => {
              setZoneFilter(value);
              setPage(1);
            }}
            item={[
              { value: 'ALL', label: 'All Zones' },
              ...zones.map((z) => ({ value: z.code, label: z.code })),
            ]}
            aria-label="Filter by zone"
          />
          <CommonSelect
            className="w-32 h-8 text-xs"
            value={truckFilter}
            onValueChange={(value) => {
              setTruckFilter(value);
              setPage(1);
            }}
            item={[
              { value: 'ALL', label: 'All Trucks' },
              ...trucks.map((t) => ({ value: t.code, label: t.code })),
            ]}
            aria-label="Filter by truck"
          />
          <CommonSelect
            className="w-36 h-8 text-xs"
            value={routeFilter}
            onValueChange={(value) => {
              setRouteFilter(value);
              setPage(1);
            }}
            item={[
              { value: 'ALL', label: 'All Routes' },
              ...routes.map((r) => ({ value: r.code, label: r.code })),
            ]}
            aria-label="Filter by route"
          />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Truck</TableHead>
              <TableHead>Compartment</TableHead>
              <TableHead>Zone / Range</TableHead>
              <TableHead>Corridor Segments & Capacity Usage</TableHead>
              <TableHead className="text-right">Min Avail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedCapacity.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-center py-10 text-xs text-slate-400"
                >
                  No capacity buckets match the selected filters.
                </TableCell>
              </TableRow>
            ) : (
              pagedCapacity.map((group) => (
              <TableRow key={group.key}>
                <TableCell className="align-top">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {group.truckCode}
                    </span>
                    <Badge className={getStatusBadgeClass(group.truckStatus)}>
                      {group.truckStatus}
                    </Badge>
                  </div>
                  <p className="font-mono text-[10px] text-slate-400 mt-1">
                    {group.routeCode}
                  </p>
                </TableCell>
                <TableCell className="align-top font-mono font-medium text-slate-800">
                  {group.compartmentLabel}
                </TableCell>
                <TableCell className="align-top">
                  <Badge className={cn('font-mono', getZoneBadgeClass(group.zoneCode))}>
                    {group.zoneCode} {group.minTempC}..{group.maxTempC}°C
                  </Badge>
                </TableCell>
                <TableCell className="min-w-[300px]">
                  <div className="space-y-2">
                    {group.segments.map((seg) => (
                      <div
                        key={seg.bucketId}
                        className="grid grid-cols-[120px_minmax(60px,1fr)_48px_54px_28px] items-center gap-2.5 text-xs"
                      >
                        <span className="font-mono text-slate-700 whitespace-nowrap">
                          <span className="text-slate-400 mr-1">
                            #{seg.segmentSeq}
                          </span>
                          {seg.fromHub} → {seg.toHub}
                        </span>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              seg.utilizationPct >= 90
                                ? 'bg-rose-500'
                                : seg.utilizationPct >= 60
                                  ? 'bg-amber-500'
                                  : 'bg-sky-600',
                            )}
                            style={{ width: `${seg.utilizationPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 text-right whitespace-nowrap">
                          {seg.reservedPallets}/{seg.totalPallets}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-emerald-700 text-right whitespace-nowrap">
                          {seg.availablePallets} free
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 text-right whitespace-nowrap">
                          v{seg.version}
                        </span>
                      </div>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="align-top text-right font-mono font-semibold text-emerald-700">
                  {group.minAvailable}
                </TableCell>
              </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <DataTablePagination
          currentPage={currentPage}
          totalItems={groupedCapacity.length}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={MATRIX_PAGE_SIZE_OPTIONS}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          itemLabel="compartments"
        />
      </CardContent>
    </Card>
  );
}
