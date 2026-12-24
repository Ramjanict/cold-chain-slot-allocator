'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isActiveDisruption } from '@/lib/domain-metrics';
import { ServiceLinksDialog } from '@/components/shell/service-links-dialog';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  coldChainApi,
  useGetDisruptionsQuery,
  useGetHealthQuery,
} from '@/store/api/coldChainApi';

/**
 * Isolated Client Component for live sync trigger, real-time clock, socket indicator,
 * and emergency notification bell.
 */
export function HeaderStatusControls() {
  const dispatch = useAppDispatch();
  const socketState = useAppSelector((s) => s.realtime.connectionState);
  const [clockText, setClockText] = useState('');

  const { data: healthRes, isFetching } = useGetHealthQuery(undefined, {
    pollingInterval: 15000,
  });
  const { data: disruptionsRes } = useGetDisruptionsQuery(undefined, {
    pollingInterval: 10000,
  });

  const openAlertsCount = (disruptionsRes?.data ?? []).filter(isActiveDisruption).length;
  const pgOk = healthRes?.data?.dependencies?.postgresql === 'ok';

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSync = () => {
    dispatch(
      coldChainApi.util.invalidateTags([
        'Health',
        'Trucks',
        'Zones',
        'Hubs',
        'Routes',
        'Journeys',
        'Capacity',
        'Bookings',
        'Disruptions',
        'RescuePlans',
        'Audit',
        'Outbox',
      ]),
    );
  };

  return (
    <>
      <ServiceLinksDialog />

      <Button
        variant="ghost"
        size="sm"
        onClick={handleSync}
        title="Sync live backend state"
        className="hidden sm:inline-flex h-auto px-2.5 py-1.5 text-xs text-slate-500 font-normal"
      >
        <RefreshCw
          className={cn('h-3.5 w-3.5', isFetching && 'animate-spin text-blue-600')}
        />
        <div className="text-left leading-tight">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700 text-[11px]">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                pgOk ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500',
              )}
            />
            {socketState === 'connected' ? 'Live Socket' : pgOk ? 'Live' : 'Offline'}
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            {clockText || '—'}
          </div>
        </div>
      </Button>

      <Link
        href="/disruptions"
        className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
      >
        <Bell className="h-[18px] w-[18px]" />
        {openAlertsCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {openAlertsCount}
          </span>
        )}
      </Link>
    </>
  );
}
