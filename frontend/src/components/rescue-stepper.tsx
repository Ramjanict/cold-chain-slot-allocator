'use client';

import React from 'react';
import { AlertCircle, Check, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface RescueStepperProps {
  status?: string;
}

const STEPS = [
  { key: 'detected', label: 'Issue\nDetected' },
  { key: 'filter', label: 'Find Compatible\nTrucks' },
  { key: 'plan', label: 'Plan Rescue\nRoute' },
  { key: 'approve', label: 'Approve\nPlan' },
];

export function RescueStepper({ status }: RescueStepperProps) {
  let completedUpTo = 0; // index 0..4
  if (status === 'OPEN') completedUpTo = 1;
  else if (status === 'TRIAGING') completedUpTo = 2;
  else if (status === 'RESCUE_PROPOSED') completedUpTo = 3;
  else if (status === 'RESCUE_DISPATCHED' || status === 'RESOLVED') completedUpTo = 4;

  return (
    <div className="flex items-start justify-between relative pt-1">
      {/* Connecting Track */}
      <div className="absolute top-[15px] left-[12%] right-[12%] h-[2px] bg-slate-200">
        <div
          className="h-full bg-blue-600 transition-all duration-500"
          style={{
            width: `${Math.max(0, Math.min(100, ((completedUpTo - 1) / 3) * 100))}%`,
          }}
        />
      </div>

      {STEPS.map((step, idx) => {
        const isFirstError = idx === 0 && completedUpTo > 0;
        const isDone = idx < completedUpTo && !isFirstError;
        const isPending = idx >= completedUpTo;

        return (
          <div key={step.key} className="relative z-10 flex flex-col items-center text-center flex-1">
            <div
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors',
                isFirstError
                  ? 'bg-rose-500 border-rose-500 text-white shadow-sm'
                  : isDone
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                    : 'bg-white border-slate-300 text-slate-400',
              )}
            >
              {isFirstError ? (
                <AlertCircle className="h-3.5 w-3.5" />
              ) : isDone ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Circle className="h-2.5 w-2.5 fill-current opacity-40" />
              )}
            </div>
            <p
              className={cn(
                'text-[10.5px] leading-tight mt-2 whitespace-pre-line font-medium',
                isPending ? 'text-slate-400' : 'text-slate-700',
              )}
            >
              {step.label}
            </p>
          </div>
        );
      })}
    </div>
  );
}
