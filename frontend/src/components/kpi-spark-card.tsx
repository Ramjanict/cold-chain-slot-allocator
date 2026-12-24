import React from 'react';
import { cn } from '@/lib/utils';
import { KpiSparkline } from '@/components/kpi-sparkline';

type Tone = 'blue' | 'emerald' | 'teal' | 'rose' | 'amber';

const TONE_MAP: Record<
  Tone,
  {
    iconBg: string;
    iconText: string;
    stroke: string;
    fill: string;
    trendBadge: string;
  }
> = {
  blue: {
    iconBg: 'bg-blue-50 border-blue-100',
    iconText: 'text-blue-600',
    stroke: '#2563eb',
    fill: '#3b82f6',
    trendBadge: 'bg-emerald-50 border-emerald-200/70 text-emerald-700',
  },
  emerald: {
    iconBg: 'bg-emerald-50 border-emerald-100',
    iconText: 'text-emerald-600',
    stroke: '#059669',
    fill: '#10b981',
    trendBadge: 'bg-emerald-50 border-emerald-200/70 text-emerald-700',
  },
  teal: {
    iconBg: 'bg-cyan-50 border-cyan-100',
    iconText: 'text-cyan-600',
    stroke: '#0891b2',
    fill: '#06b6d4',
    trendBadge: 'bg-cyan-50 border-cyan-200/70 text-cyan-700',
  },
  rose: {
    iconBg: 'bg-rose-50 border-rose-100',
    iconText: 'text-rose-600',
    stroke: '#dc2626',
    fill: '#f43f5e',
    trendBadge: 'bg-rose-50 border-rose-200/70 text-rose-700',
  },
  amber: {
    iconBg: 'bg-amber-50 border-amber-100',
    iconText: 'text-amber-600',
    stroke: '#d97706',
    fill: '#f59e0b',
    trendBadge: 'bg-amber-50 border-amber-200/70 text-amber-700',
  },
};

export interface KpiSparkCardProps {
  label: string;
  value: string | number;
  delta?: string;
  icon: React.ReactNode;
  tone: Tone;
  sparkData: number[];
  gradientId: string;
}

/**
 * Server Component card layout that delegates only the interactive Recharts sparkline
 * to the isolated `KpiSparkline` Client Component.
 */
export function KpiSparkCard({
  label,
  value,
  delta,
  icon,
  tone,
  sparkData,
  gradientId,
}: KpiSparkCardProps) {
  const palette = TONE_MAP[tone];

  return (
    <div className="cold-card relative overflow-hidden pt-4 px-5 pb-0 flex flex-col justify-between min-h-[126px] hover:border-slate-300/90 transition-colors">
      <div className="flex items-start gap-3.5 relative z-10 min-w-0">
        <div
          className={cn(
            'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border shadow-sm',
            palette.iconBg,
            palette.iconText,
          )}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-[26px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">
              {value}
            </div>
            {delta && (
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold font-mono whitespace-nowrap shrink-0',
                  palette.trendBadge,
                )}
              >
                {delta}
              </span>
            )}
          </div>
          <p className="text-[12px] font-medium text-slate-500 mt-1.5 leading-snug">
            {label}
          </p>
        </div>
      </div>

      <KpiSparkline
        data={sparkData}
        stroke={palette.stroke}
        fill={palette.fill}
        gradientId={gradientId}
      />
    </div>
  );
}
