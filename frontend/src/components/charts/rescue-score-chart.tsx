'use client';

import React from 'react';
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

export interface RescueScoreChartDatum {
  truck: string;
  'ETA (45%)': number;
  'Capacity (30%)': number;
  'Route (25%)': number;
  Total?: number;
}

interface RescueScoreChartProps {
  data: RescueScoreChartDatum[];
}

/**
 * Shared isolated Client Component rendering the deterministic rescue candidate score breakdown.
 */
export function RescueScoreChart({ data }: RescueScoreChartProps) {
  if (data.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-slate-400">
        No eligible candidates to chart.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ left: 10, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
        <YAxis dataKey="truck" type="category" width={70} tick={{ fontSize: 12 }} />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: '11px' }} />
        <Bar dataKey="ETA (45%)" fill="#0284c7" radius={[0, 2, 2, 0]} />
        <Bar dataKey="Capacity (30%)" fill="#059669" radius={[0, 2, 2, 0]} />
        <Bar dataKey="Route (25%)" fill="#6366f1" radius={[0, 2, 2, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
