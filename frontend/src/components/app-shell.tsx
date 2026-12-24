import React from 'react';
import { ChevronDown } from 'lucide-react';
import { API_BASE_URL } from '@/lib/raw-api';
import { SidebarShell } from '@/components/shell/sidebar-shell';
import { HeaderSearch } from '@/components/shell/header-search';
import { HeaderStatusControls } from '@/components/shell/header-status-controls';

/**
 * Server Component application shell.
 * Static header chrome, user badge, and API URL resolution stay on the server;
 * interactive toggle, route-highlighting, search, clock/sync, and live health badges run in small client islands.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const swaggerUrl = API_BASE_URL.replace(/\/api\/v1\/?$/, '/api/docs');

  const userBadge = (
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
  );

  return (
    <SidebarShell
      swaggerUrl={swaggerUrl}
      headerSearch={<HeaderSearch />}
      headerStatus={<HeaderStatusControls />}
      userBadge={userBadge}
    >
      {children}
    </SidebarShell>
  );
}
