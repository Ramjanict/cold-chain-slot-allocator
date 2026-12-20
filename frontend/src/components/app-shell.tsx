'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  BrainCircuit,
  ClipboardList,
  ExternalLink,
  Home,
  Package,
  Search,
  ShieldCheck,
  Snowflake,
  Truck,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  coldChainApi,
  useGetDisruptionsQuery,
  useGetHealthQuery,
} from '@/store/api/coldChainApi';
import { API_BASE_URL } from '@/lib/raw-api';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  alertBadge?: boolean;
}> = [
  { href: '/', label: 'Operations Dashboard', icon: Home },
  { href: '/bookings', label: 'Bookings', icon: Boxes },
  { href: '/fleet', label: 'Fleet & Trucks', icon: Truck },
  { href: '/shipments', label: 'Shipments', icon: Package },
  { href: '/disruptions', label: 'Emergency Center', icon: AlertTriangle, alertBadge: true },
  { href: '/rescue-planner', label: 'AI Rescue Planner', icon: BrainCircuit },
  { href: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { href: '/audit', label: 'Audit Logs', icon: ClipboardList },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const socketState = useAppSelector((s) => s.realtime.connectionState);
  const [searchQuery, setSearchQuery] = useState('');
  const [clockText, setClockText] = useState('');

  const { data: healthRes, isFetching } = useGetHealthQuery(undefined, {
    pollingInterval: 15000,
  });
  const { data: disruptionsRes } = useGetDisruptionsQuery(undefined, {
    pollingInterval: 10000,
  });

  const openAlertsCount = (disruptionsRes?.data ?? []).filter(
    (d) =>
      d.status === 'OPEN' ||
      d.status === 'TRIAGING' ||
      d.status === 'RESCUE_PROPOSED',
  ).length;

  const pgOk = healthRes?.data?.dependencies?.postgresql === 'ok';
  const redisOk = healthRes?.data?.dependencies?.redis === 'ok';
  const swaggerUrl = API_BASE_URL.replace(/\/api\/v1\/?$/, '/api/docs');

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

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    if (q.startsWith('trk')) router.push('/fleet');
    else if (q.startsWith('shp') || q.startsWith('erp')) router.push('/bookings');
    else if (q.startsWith('dsr') || q.includes('alert') || q.includes('fail'))
      router.push('/disruptions');
    else router.push('/audit');
  };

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
    <div className="flex min-h-screen bg-[#eef3f9]">
      {/* Deep Navy Gradient Sidebar (matching ColdChain Pro mockups) */}
      <aside className="hidden lg:flex w-[252px] shrink-0 flex-col sidebar-gradient text-slate-200 sticky top-0 h-screen select-none">
        {/* Brand Header */}
        <Link
          href="/"
          className="flex items-center gap-3 px-5 h-[72px] border-b border-white/[0.07]"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-sky-300 border border-sky-400/30 shadow-inner">
            <Snowflake className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-white leading-tight tracking-tight">
              ColdChain Pro
            </p>
            <p className="text-[11px] text-sky-200/70 truncate">
              Real-Time Logistics
            </p>
          </div>
        </Link>

        {/* Primary Nav */}
        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-all',
                  active
                    ? 'bg-blue-600 text-white shadow-[0_6px_16px_rgba(37,99,235,0.38)]'
                    : 'text-slate-300/85 hover:bg-white/[0.06] hover:text-white',
                )}
              >
                <Icon
                  className={cn(
                    'h-[17px] w-[17px] shrink-0',
                    active ? 'text-white' : 'text-slate-400 group-hover:text-sky-300',
                  )}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.alertBadge && openAlertsCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white shadow-sm">
                    {openAlertsCount}
                  </span>
                )}
              </Link>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/[0.07] px-1">
            <a
              href={swaggerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-xl px-3 py-2 text-[12px] font-medium text-slate-400 hover:bg-white/[0.05] hover:text-sky-200 transition-colors"
            >
              <span>Swagger OpenAPI</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </nav>

        {/* Zero Spoilage Guarantee Glass Card */}
        <div className="p-3.5 space-y-3">
          <div className="rounded-2xl border border-white/[0.1] bg-gradient-to-br from-slate-800/70 to-blue-950/60 p-4 backdrop-blur-sm relative overflow-hidden">
            <div className="absolute -right-4 -bottom-4 h-20 w-20 rounded-full bg-emerald-500/10 blur-xl" />
            <div className="flex items-start gap-2.5 relative">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[12px] font-semibold text-white leading-tight">
                  Zero Spoilage
                  <br />
                  Guarantee
                </p>
                <p className="text-[10px] text-slate-400 mt-1.5 leading-snug">
                  Powered by Smart
                  <br />
                  Allocation Engine
                </p>
              </div>
            </div>
          </div>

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
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Crisp White Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 lg:px-7">
          {/* Global Search Input */}
          <form onSubmit={handleSearch} className="flex-1 max-w-md relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shipments, trucks, or routes..."
              className="w-full h-10 rounded-xl bg-slate-100/90 border border-slate-200/70 pl-10 pr-4 text-[13px] text-slate-700 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
            />
          </form>

          {/* Right Status Cluster */}
          <div className="flex items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={handleSync}
              title="Sync live backend state"
              className="hidden sm:inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-100 transition-colors"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin text-blue-600')} />
              <div className="text-left leading-tight">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700 text-[11px]">
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      pgOk
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-rose-500',
                    )}
                  />
                  {socketState === 'connected' ? 'Live Socket' : pgOk ? 'Live' : 'Offline'}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  {clockText || '—'}
                </div>
              </div>
            </button>

            {/* Alert Bell */}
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

            {/* Operations Control Center Badge (No-Auth) */}
            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0f2544] text-xs font-bold text-white shadow-sm">
                OP
              </div>
              <div className="hidden md:block leading-tight">
                <p className="text-xs font-semibold text-slate-800">Operations</p>
                <p className="text-[11px] text-slate-500">Control Center</p>
              </div>
              <ChevronDown className="hidden md:block h-3.5 w-3.5 text-slate-400" />
            </div>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="flex lg:hidden overflow-x-auto gap-1.5 px-4 py-2 bg-[#0b1d36] text-slate-200">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium',
                  active ? 'bg-blue-600 text-white' : 'text-slate-300',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <main className="flex-1 p-4 lg:p-6 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
