'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Snowflake,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SidebarNav } from '@/components/shell/sidebar-nav';
import { SystemStatusFooter } from '@/components/shell/system-status-footer';

const STORAGE_KEY = 'coldchain.sidebarCollapsed';

interface SidebarShellProps {
  swaggerUrl: string;
  headerSearch: React.ReactNode;
  headerStatus: React.ReactNode;
  userBadge: React.ReactNode;
  children: React.ReactNode;
}

interface SidebarContentProps {
  swaggerUrl: string;
  collapsed: boolean;
  mobileCloseButton?: React.ReactNode;
  onNavigate?: () => void;
}

function SidebarContent({
  swaggerUrl,
  collapsed,
  mobileCloseButton,
  onNavigate,
}: SidebarContentProps) {
  return (
    <>
      {/* Brand Header */}
      <div
        className={cn(
          'flex items-center h-[72px] border-b border-white/[0.07] shrink-0',
          collapsed ? 'justify-center px-2' : 'justify-between px-5',
        )}
      >
        <Link
          href="/"
          onClick={onNavigate}
          title={collapsed ? 'ColdChain Pro' : undefined}
          className={cn('flex items-center gap-3 min-w-0', collapsed && 'justify-center')}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-sky-300 border border-sky-400/30 shadow-inner">
            <Snowflake className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-white leading-tight tracking-tight truncate">
                ColdChain Pro
              </p>
              <p className="text-[11px] text-sky-200/70 truncate">
                Real-Time Logistics
              </p>
            </div>
          )}
        </Link>
        {mobileCloseButton}
      </div>

      {/* Primary Nav */}
      <nav className={cn('flex-1 py-5 overflow-y-auto overflow-x-hidden', collapsed ? 'px-2' : 'px-3')}>
        <SidebarNav collapsed={collapsed} onNavigate={onNavigate} />

        <div className={cn('pt-4 mt-4 border-t border-white/[0.07]', collapsed ? 'px-0' : 'px-1')}>
          <a
            href={swaggerUrl}
            target="_blank"
            rel="noreferrer"
            title={collapsed ? 'Swagger OpenAPI' : undefined}
            aria-label={collapsed ? 'Swagger OpenAPI' : undefined}
            className={cn(
              'flex items-center rounded-xl text-[12px] font-medium text-slate-400 hover:bg-white/[0.05] hover:text-sky-200 transition-colors',
              collapsed ? 'justify-center h-10 w-10 mx-auto' : 'justify-between px-3 py-2',
            )}
          >
            {!collapsed && <span className="truncate">Swagger OpenAPI</span>}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
        </div>
      </nav>

      {/* Zero Spoilage Guarantee Card + Live Status Footer */}
      <div className={cn('p-3.5 space-y-3 shrink-0', collapsed && 'px-2')}>
        {collapsed ? (
          <div
            title="Zero Spoilage Guarantee — Powered by Smart Allocation Engine"
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-400"
          >
            <ShieldCheck className="h-[18px] w-[18px]" />
          </div>
        ) : (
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
        )}

        <SystemStatusFooter collapsed={collapsed} />
      </div>
    </>
  );
}

/**
 * Thin Client Component wrapper that handles:
 * - Desktop sidebar collapse/expand with localStorage persistence & Ctrl/Cmd+B shortcut
 * - Mobile slide-over navigation drawer with backdrop, Escape close, and route auto-close
 * Static header/badge/page content stays server-rendered via ReactNode slots.
 */
export function SidebarShell({
  swaggerUrl,
  headerSearch,
  headerStatus,
  userBadge,
  children,
}: SidebarShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Restore saved desktop sidebar preference after hydration
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'true') setCollapsed(true);
    } catch {
      // Ignore storage errors (e.g. restricted browser contexts)
    }
  }, []);

  const toggleDesktop = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleToggleClick = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileOpen((prev) => !prev);
    } else {
      toggleDesktop();
    }
  }, [toggleDesktop]);

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Keyboard shortcuts: Ctrl/Cmd+B toggles sidebar, Escape closes mobile drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileOpen) {
        setMobileOpen(false);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
          return;
        }
        e.preventDefault();
        handleToggleClick();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, handleToggleClick]);

  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const toggleLabel = collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)';

  return (
    <div className="flex min-h-screen bg-[#eef3f9]">
      {/* Desktop Deep Navy Gradient Sidebar */}
      <aside
        aria-label="Primary Sidebar"
        className={cn(
          'hidden lg:flex shrink-0 flex-col sidebar-gradient text-slate-200 sticky top-0 h-screen select-none transition-[width] duration-200 ease-in-out',
          collapsed ? 'w-[78px]' : 'w-[252px]',
        )}
      >
        <SidebarContent swaggerUrl={swaggerUrl} collapsed={collapsed} />
      </aside>

      {/* Mobile Slide-Over Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden transition-opacity"
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile Slide-Over Sidebar Drawer */}
      <aside
        aria-label="Mobile Navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] max-w-[82vw] flex-col sidebar-gradient text-slate-200 shadow-2xl lg:hidden transition-transform duration-200 ease-in-out',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <SidebarContent
          swaggerUrl={swaggerUrl}
          collapsed={false}
          onNavigate={() => setMobileOpen(false)}
          mobileCloseButton={
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </Button>
          }
        />
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Crisp White Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 sm:gap-4 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 lg:px-7">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Button
              variant="outline"
              size="icon"
              onClick={handleToggleClick}
              title={toggleLabel}
              aria-label={toggleLabel}
              aria-expanded={mobileOpen || !collapsed}
              className="h-10 w-10 shrink-0 rounded-xl hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700"
            >
              {/* Show open icon when collapsed on desktop or closed on mobile */}
              <span className="hidden lg:inline-flex">
                {collapsed ? (
                  <PanelLeftOpen className="h-[18px] w-[18px]" />
                ) : (
                  <PanelLeftClose className="h-[18px] w-[18px]" />
                )}
              </span>
              <span className="inline-flex lg:hidden">
                {mobileOpen ? (
                  <PanelLeftClose className="h-[18px] w-[18px]" />
                ) : (
                  <PanelLeftOpen className="h-[18px] w-[18px]" />
                )}
              </span>
            </Button>

            {headerSearch}
          </div>

          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            {headerStatus}
            {userBadge}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
