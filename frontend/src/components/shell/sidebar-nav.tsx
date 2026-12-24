'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { isActiveDisruption } from '@/lib/domain-metrics';
import { useGetDisruptionsQuery } from '@/store/api/coldChainApi';
import { NAV_ITEMS } from './nav-items';

interface SidebarNavProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

/**
 * Isolated Client Component for sidebar navigation active-state highlighting,
 * collapsed icon-rail tooltips, and the live emergency alert count badge.
 */
export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const { data: disruptionsRes } = useGetDisruptionsQuery(undefined, {
    pollingInterval: 10000,
  });

  const openAlertsCount = (disruptionsRes?.data ?? []).filter(isActiveDisruption).length;

  return (
    <div className="space-y-1.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={cn(
              'group relative flex items-center rounded-xl text-[13px] font-medium transition-all',
              collapsed ? 'justify-center px-0 py-2.5 h-10 w-10 mx-auto' : 'gap-3 px-3.5 py-2.5',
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
            {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
            {item.alertBadge && openAlertsCount > 0 && (
              <span
                className={cn(
                  'inline-flex items-center justify-center rounded-full bg-rose-500 font-bold text-white shadow-sm',
                  collapsed
                    ? 'absolute -top-1 -right-1 h-4 min-w-[16px] px-1 text-[9px] ring-2 ring-[#08172b]'
                    : 'h-5 min-w-[20px] px-1.5 text-[10px]',
                )}
              >
                {openAlertsCount}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
