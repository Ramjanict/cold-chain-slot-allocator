import React from 'react';
import Link from 'next/link';
import { ArrowRight, Zap } from 'lucide-react';

/**
 * Pure Server Component hero banner for the Operations Dashboard.
 * Passed as a slot to avoid bundling static markup and copy in client JS.
 */
export function RescueHeroBanner() {
  return (
    <div className="rescue-banner-gradient rounded-2xl p-5 text-white relative overflow-hidden shadow-md min-h-[138px] flex flex-col justify-between">
      <div className="absolute -right-2 -bottom-2 w-44 h-28 pointer-events-none">
        <img
          src="/reefer-truck.jpg"
          alt="Refrigerated rescue truck"
          className="w-full h-full object-contain rounded-lg opacity-95 mix-blend-lighten"
        />
      </div>
      <div className="relative z-10 max-w-[65%]">
        <div className="flex items-center gap-1.5">
          <Zap className="h-4 w-4 text-amber-300 fill-amber-300" />
          <h3 className="text-[14px] font-bold leading-tight">
            Emergency Rescue Planner
          </h3>
        </div>
        <p className="text-[11px] text-blue-100/90 mt-1">
          Find deterministic & AI-ranked rescue options for distressed cargo.
        </p>
      </div>
      <div className="relative z-10 mt-3 flex gap-2">
        <Link
          href="/disruptions"
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-blue-800 shadow-sm hover:bg-blue-50 transition-colors"
        >
          Launch Triage <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
