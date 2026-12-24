import React from 'react';
import { Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Pure Server Component collection of polished loading skeletons used both by
 * Next.js App Router `loading.tsx` boundaries and inline RTK Query fetching states.
 */

export function KpiGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="cold-card p-5 flex flex-col justify-between min-h-[126px]"
        >
          <div className="flex items-start gap-3.5">
            <Skeleton className="h-12 w-12 rounded-2xl shrink-0" />
            <div className="flex-1 space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-4 w-12 rounded-full" />
              </div>
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton className="h-7 w-full mt-4 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function PageHeaderSkeleton() {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-28 rounded-xl" />
        <Skeleton className="h-9 w-32 rounded-xl" />
      </div>
    </div>
  );
}

export function ChartCardSkeleton({ heightClass = 'h-[240px]' }: { heightClass?: string }) {
  return (
    <div className="cold-card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className={cn('w-full rounded-xl', heightClass)} />
    </div>
  );
}

export function TableCardSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="cold-card overflow-hidden">
      <div className="p-5 flex items-center justify-between gap-3 border-b border-slate-100">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-36 rounded-lg" />
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="grid gap-4 px-5 py-3.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: columns }).map((__, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn(
                  'h-4 rounded-md',
                  colIdx === 0 ? 'w-4/5' : colIdx === columns - 1 ? 'w-1/2 ml-auto' : 'w-2/3',
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading operations dashboard">
      <PageHeaderSkeleton />
      <KpiGridSkeleton />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <ChartCardSkeleton heightClass="h-[340px]" />
        </div>
        <div className="xl:col-span-4 space-y-4">
          <ChartCardSkeleton heightClass="h-[190px]" />
          <Skeleton className="h-[138px] w-full rounded-2xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <ChartCardSkeleton heightClass="h-[140px]" />
        </div>
        <div className="xl:col-span-5">
          <ChartCardSkeleton heightClass="h-[140px]" />
        </div>
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading analytics">
      <PageHeaderSkeleton />
      <KpiGridSkeleton />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <ChartCardSkeleton heightClass="h-[260px]" />
        </div>
        <div className="xl:col-span-5">
          <ChartCardSkeleton heightClass="h-[260px]" />
        </div>
      </div>
      <Skeleton className="h-24 w-full rounded-2xl" />
    </div>
  );
}

export function FleetSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading fleet matrix">
      <PageHeaderSkeleton />
      <KpiGridSkeleton />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <ChartCardSkeleton heightClass="h-[340px]" />
        </div>
        <div className="xl:col-span-5">
          <TableCardSkeleton rows={5} columns={3} />
        </div>
      </div>
      <TableCardSkeleton rows={5} columns={5} />
    </div>
  );
}

export function BookingsSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading bookings">
      <PageHeaderSkeleton />
      <KpiGridSkeleton />
      <div className="cold-card p-5 flex items-center gap-5">
        <Skeleton className="h-[108px] w-[108px] rounded-full shrink-0" />
        <div className="space-y-2 flex-1">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-72 max-w-full" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5">
          <ChartCardSkeleton heightClass="h-[360px]" />
        </div>
        <div className="xl:col-span-7">
          <ChartCardSkeleton heightClass="h-[360px]" />
        </div>
      </div>
      <TableCardSkeleton rows={5} columns={6} />
    </div>
  );
}

export function SplitPanelSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading view">
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-4">
          <TableCardSkeleton rows={5} columns={2} />
        </div>
        <div className="xl:col-span-8 space-y-4">
          <ChartCardSkeleton heightClass="h-[180px]" />
          <ChartCardSkeleton heightClass="h-[240px]" />
        </div>
      </div>
    </div>
  );
}

export function ShipmentsSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading shipments">
      <PageHeaderSkeleton />
      <KpiGridSkeleton />
      <ChartCardSkeleton heightClass="h-[220px]" />
      <TableCardSkeleton rows={6} columns={6} />
    </div>
  );
}

export function SimulatorSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading simulator">
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="xl:col-span-2">
          <ChartCardSkeleton heightClass="h-[140px]" />
        </div>
        <ChartCardSkeleton heightClass="h-[120px]" />
        <ChartCardSkeleton heightClass="h-[120px]" />
        <ChartCardSkeleton heightClass="h-[120px]" />
        <ChartCardSkeleton heightClass="h-[120px]" />
      </div>
    </div>
  );
}

export function InlineSyncBadge({ label = 'Syncing...' }: { label?: string }) {
  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700"
    >
      <Loader2 className="h-3 w-3 animate-spin" />
      {label}
    </span>
  );
}
