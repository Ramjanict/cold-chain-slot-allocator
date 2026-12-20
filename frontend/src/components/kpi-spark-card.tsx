'use client';

import React from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/utils';

type Tone = 'blue' | 'emerald' | 'teal' | 'rose' | 'amber';

const TONE_MAP: Record<
  Tone,
  { iconBg: string; iconText: string; stroke: string; fill: string; trend: string }
> = {
  blue: {
    iconBg: 'bg-blue-50 border-blue-100',
    iconText: 'text-blue-600',
    stroke: '#2563eb',
    fill: '#3b82f6',
    trend: 'text-emerald-600',
  },
  emerald: {
    iconBg: 'bg-emerald-50 border-emerald-100',
    iconText: 'text-emerald-600',
    stroke: '#059669',
    fill: '#10b981',
    trend: 'text-emerald-600',
  },
  teal: {
    iconBg: 'bg-cyan-50 border-cyan-100',
    iconText: 'text-cyan-600',
    stroke: '#0891b2',
    fill: '#06b6d4',
    trend: 'text-emerald-600',
  },
  rose: {
    iconBg: 'bg-rose-50 border-rose-100',
    iconText: 'text-rose-600',
    stroke: '#dc2626',
    fill: '#f43f5e',
    trend: 'text-rose-600',
  },
  amber: {
    iconBg: 'bg-amber-50 border-amber-100',
    iconText: 'text-amber-600',
    stroke: '#d97706',
    fill: '#f59e0b',
    trend: 'text-amber-600',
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
  const chartData = sparkData.map((v, i) => ({ i, v }));

  return (
    <div className="cold-card relative overflow-hidden pt-4 px-5 pb-0 flex flex-col justify-between min-h-[126px] hover:border-slate-300/90 transition-colors">
      <div className="flex items-start justify-between gap-3 relative z-10">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border shadow-sm',
              palette.iconBg,
              palette.iconText,
            )}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="text-[26px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">
              {value}
            </div>
            <p className="text-[12px] font-medium text-slate-500 mt-1.5 truncate">
              {label}
            </p>
          </div>
        </div>
        {delta && (
          <span
            className={cn(
              'text-[11px] font-semibold font-mono whitespace-nowrap mt-1',
              palette.trend,
            )}
          >
            {delta}
          </span>
        )}
      </div>

      {/* Subtle Bottom Sparkline */}
      <div className="-mx-5 h-[42px] mt-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={palette.fill} stopOpacity={0.28} />
                <stop offset="95%" stopColor={palette.fill} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="v"
              stroke={palette.stroke}
              strokeWidth={1.8}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
