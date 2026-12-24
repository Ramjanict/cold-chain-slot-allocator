'use client';

import React from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';

interface KpiSparklineProps {
  data: number[];
  stroke: string;
  fill: string;
  gradientId: string;
}

/**
 * Isolated Client Component for the Recharts KPI sparkline so KpiSparkCard itself
 * remains a pure Server Component.
 */
export function KpiSparkline({ data, stroke, fill, gradientId }: KpiSparklineProps) {
  const chartData = data.map((v, i) => ({ i, v }));

  return (
    <div className="-mx-5 h-[42px] mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={fill} stopOpacity={0.28} />
              <stop offset="95%" stopColor={fill} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={stroke}
            strokeWidth={1.8}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
