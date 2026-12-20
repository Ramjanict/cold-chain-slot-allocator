'use client';

import dynamic from 'next/dynamic';
import type { LiveFleetMapProps } from './leaflet-fleet-map-inner';

export const LiveFleetMap = dynamic<LiveFleetMapProps>(
  () => import('./leaflet-fleet-map-inner'),
  {
    ssr: false,
    loading: () => (
      <div className="h-[340px] w-full rounded-xl border border-slate-200/80 bg-[#e6eef6] flex items-center justify-center text-xs font-medium text-slate-500 animate-pulse">
        Loading interactive Leaflet fleet map...
      </div>
    ),
  },
);
