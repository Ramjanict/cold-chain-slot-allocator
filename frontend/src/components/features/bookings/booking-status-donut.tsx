'use client';

import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

interface BookingStatusDonutProps {
  data: Array<{ name: string; value: number; color: string }>;
  successRate: number;
}

export function BookingStatusDonut({
  data,
  successRate,
}: BookingStatusDonutProps) {
  return (
    <div className="cold-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-5">
        <div className="relative h-[108px] w-[108px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                innerRadius={35}
                outerRadius={50}
                paddingAngle={2}
                stroke="none"
              >
                {data.map((e) => (
                  <Cell key={e.name} fill={e.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-base font-bold text-slate-900 tabular-nums">
              {successRate}%
            </span>
            <span className="text-[9px] text-slate-500">Success</span>
          </div>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Booking Status Breakdown
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atomic ACID success rate across all ERP requests
          </p>
          <div className="flex flex-wrap gap-4 mt-2 text-xs">
            {data.map((item) => (
              <span
                key={item.name}
                className="inline-flex items-center gap-1.5 text-slate-600"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.name}:{' '}
                <strong className="font-mono text-slate-900">{item.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
