'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { useGetHealthQuery } from '@/store/api/coldChainApi';

interface SystemStatusFooterProps {
  collapsed?: boolean;
}

/**
 * Isolated Client Component for the live PostgreSQL + Redis connectivity indicator.
 */
export function SystemStatusFooter({ collapsed = false }: SystemStatusFooterProps) {
  const { data: healthRes } = useGetHealthQuery(undefined, {
    pollingInterval: 15000,
  });

  const pgOk = healthRes?.data?.dependencies?.postgresql === 'ok';
  const redisOk = healthRes?.data?.dependencies?.redis === 'ok';
  const statusText = `${pgOk ? 'System Online' : 'DB Offline'}${redisOk ? ' + MQ' : ''} · v1.0.0`;

  if (collapsed) {
    return (
      <div className="flex items-center justify-center py-1" title={statusText} aria-label={statusText}>
        <span
          className={cn(
            'h-2.5 w-2.5 rounded-full',
            pgOk ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-rose-400',
          )}
        />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between px-1.5 text-[11px]">
      <span className="inline-flex items-center gap-1.5 text-slate-300">
        <span
          className={cn(
            'h-2 w-2 rounded-full',
            pgOk ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-rose-400',
          )}
        />
        {pgOk ? 'System Online' : 'DB Offline'}
        {redisOk && <span className="text-emerald-400/80 text-[10px]">+ MQ</span>}
      </span>
      <span className="font-mono text-[10px] text-slate-500">v1.0.0</span>
    </div>
  );
}
