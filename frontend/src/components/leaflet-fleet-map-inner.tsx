'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Check, Crosshair, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Hub, Truck } from '@/lib/types';

export interface LiveFleetMapProps {
  trucks: Truck[];
  hubs?: Hub[];
  heightClass?: string;
  compact?: boolean;
  onSelectTruck?: (truck: Truck) => void;
}

const DEFAULT_HUBS: Array<{ code: string; city: string; lat: number; lng: number }> = [
  { code: 'DHK', city: 'Dhaka', lat: 23.8103, lng: 90.4125 },
  { code: 'CML', city: 'Cumilla', lat: 23.4607, lng: 91.1809 },
  { code: 'CTG', city: 'Chattogram', lat: 22.3569, lng: 91.7832 },
  { code: 'SYL', city: 'Sylhet', lat: 24.8949, lng: 91.8687 },
  { code: 'BGR', city: 'Bogura', lat: 24.8465, lng: 89.3773 },
  { code: 'KHL', city: 'Khulna', lat: 22.8456, lng: 89.5403 },
];

export default function LeafletFleetMapInner({
  trucks,
  hubs = [],
  heightClass = 'h-[340px]',
  compact = false,
  onSelectTruck,
}: LiveFleetMapProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    try {
      if (document.fullscreenElement === wrapper) {
        await document.exitFullscreen();
        return;
      }
      if (!isFullscreen && typeof wrapper.requestFullscreen === 'function') {
        await wrapper.requestFullscreen();
        return;
      }
    } catch {
      // Fallback to CSS fixed fullscreen if native API is blocked
    }

    setIsFullscreen((prev) => !prev);
  }, [isFullscreen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  useEffect(() => {
    const map = mapRef.current;
    if (isFullscreen) {
      document.body.style.overflow = 'hidden';
      map?.scrollWheelZoom.enable();
    } else {
      document.body.style.overflow = '';
      map?.scrollWheelZoom.disable();
    }

    const frame = requestAnimationFrame(() => map?.invalidateSize());
    const timer = setTimeout(() => map?.invalidateSize(), 200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      document.body.style.overflow = '';
    };
  }, [isFullscreen]);

  const hubCoords = useMemo(() => {
    if (hubs.length > 0) {
      return hubs.map((h) => ({
        code: h.code,
        city: h.city,
        lat: h.latitude,
        lng: h.longitude,
      }));
    }
    return DEFAULT_HUBS;
  }, [hubs]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [23.48, 90.75],
      zoom: compact ? 6.5 : 7.2,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
    });

    // Clean pastel topographic basemap (zero API key required — works out of the box in Docker).
    // If you obtain a dedicated CARTO Basemaps key from carto.com/basemaps/apikey,
    // set NEXT_PUBLIC_USE_CARTO_TILES=true and NEXT_PUBLIC_CARTO_API_KEY=<key>.
    const useCarto =
      process.env.NEXT_PUBLIC_USE_CARTO_TILES === 'true' &&
      Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim());
    const cartoKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim();

    if (useCarto && cartoKey) {
      L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`,
        {
          subdomains: 'abcd',
          maxZoom: 18,
        },
      ).addTo(map);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          attribution: 'Tiles &copy; Esri',
        },
      ).addTo(map);
    }

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayRef.current = group;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, [compact]);

  // Render corridors, hubs, and live truck markers whenever API data changes
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const byCode = new Map(hubCoords.map((h) => [h.code, [h.lat, h.lng] as [number, number]]));
    const hasDisruption = trucks.some((t) => t.status === 'DISRUPTED');

    const dhk = byCode.get('DHK') ?? [23.8103, 90.4125];
    const cml = byCode.get('CML') ?? [23.4607, 91.1809];
    const ctg = byCode.get('CTG') ?? [22.3569, 91.7832];
    const syl = byCode.get('SYL') ?? [24.8949, 91.8687];
    const bgr = byCode.get('BGR') ?? [24.8465, 89.3773];
    const khl = byCode.get('KHL') ?? [22.8456, 89.5403];

    // Primary corridor: DHK -> CML -> CTG
    L.polyline([dhk, cml], {
      color: hasDisruption ? '#ef4444' : '#2563eb',
      weight: 3.5,
      dashArray: '8 7',
      opacity: 0.9,
    }).addTo(group);

    L.polyline([cml, ctg], {
      color: '#2563eb',
      weight: 3.5,
      dashArray: '8 7',
      opacity: 0.85,
    }).addTo(group);

    // Secondary corridors
    L.polyline([dhk, syl], {
      color: '#64748b',
      weight: 2.2,
      dashArray: '6 7',
      opacity: 0.55,
    }).addTo(group);

    L.polyline([dhk, bgr, khl], {
      color: '#059669',
      weight: 2.8,
      dashArray: '7 7',
      opacity: 0.72,
    }).addTo(group);

    // Hub markers
    for (const h of hubCoords) {
      const icon = L.divIcon({
        className: 'cc-marker-pin',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%)">
            <div style="width:${h.code === 'DHK' ? 14 : 10}px;height:${h.code === 'DHK' ? 14 : 10}px;border-radius:9999px;background:#fff;border:3px solid #1d4ed8;box-shadow:0 2px 6px rgba(15,23,42,.2)"></div>
            <span style="margin-top:3px;font-size:${h.code === 'DHK' ? 11 : 10}px;font-weight:700;color:#0f172a;text-shadow:0 1px 3px rgba(255,255,255,.95),0 0 6px #fff;white-space:nowrap">${h.city}</span>
          </div>
        `,
        iconSize: [0, 0],
      });
      L.marker([h.lat, h.lng], { icon, interactive: false }).addTo(group);
    }

    // Slight visual spread for nearby Cumilla-corridor trucks so labels never stack
    const jitter: Record<string, [number, number]> = {
      'TRK-001': [0.02, 0.03],
      'TRK-002': [0.16, -0.25],
      'TRK-003': [0.24, -0.58],
      'TRK-004': [-0.18, 0.05],
      'TRK-005': [-0.08, -0.22],
      'TRK-006': [0.0, 0.0],
    };

    for (const t of trucks) {
      const [jLat, jLng] = jitter[t.code] ?? [0, 0];
      const lat = (t.currentLat ?? 23.6) + jLat;
      const lng = (t.currentLng ?? 90.8) + jLng;
      const isDisrupted = t.status === 'DISRUPTED';
      const isMaint = t.status === 'MAINTENANCE';
      const isFrozen = t.compartments?.[0]?.zone?.code === 'FROZEN';

      const buckets = t.journeys?.[0]?.capacityBuckets ?? [];
      const total = buckets.reduce((s, b) => s + b.totalPallets, 0);
      const reserved = buckets.reduce((s, b) => s + b.reservedPallets, 0);
      const avail = Math.max(0, total - reserved);
      const okPct = total > 0 ? Math.round((avail / total) * 100) : 100;
      const c = t.compartments?.[0];
      const tempRange = c ? `${c.minTempC}..${c.maxTempC}°C` : '2..8°C';

      const pinBg = isDisrupted
        ? '#dc2626'
        : isMaint
          ? '#d97706'
          : isFrozen
            ? '#4f46e5'
            : '#2563eb';

      const pillHtml = isDisrupted
        ? `<div style="position:absolute;bottom:34px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#dc2626;color:#fff;font-size:10px;font-weight:700;padding:3px 8px;border-radius:8px;box-shadow:0 4px 12px rgba(220,38,38,.4);border:1px solid #f87171">⚠ ${t.code} Cooling Failure</div>`
        : !compact && (t.code === 'TRK-002' || t.code === 'TRK-003' || t.code === 'TRK-004' || t.code === 'TRK-006')
          ? `<div style="position:absolute;${t.code === 'TRK-004' || t.code === 'TRK-006' ? 'left:34px;top:50%;transform:translateY(-50%)' : 'bottom:34px;left:50%;transform:translateX(-50%)'};white-space:nowrap;background:rgba(255,255,255,0.96);color:#0f172a;font-size:10px;padding:3px 7px;border-radius:8px;box-shadow:0 3px 10px rgba(15,23,42,.12);border:1px solid #e2e8f0">
               <div style="font-weight:700;display:flex;align-items:center;gap:4px">
                 <span style="width:6px;height:6px;border-radius:999px;background:${isMaint ? '#d97706' : '#10b981'}"></span>
                 ${t.code}
               </div>
               <div style="font-family:monospace;font-size:9px;color:#64748b">${tempRange} • ${okPct}% free</div>
             </div>`
          : '';

      const truckSvg = isDisrupted
        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`;

      const icon = L.divIcon({
        className: 'cc-marker-pin',
        html: `
          <div style="position:relative;width:30px;height:30px;transform:translate(-50%,-50%);cursor:pointer">
            ${isDisrupted ? `<div class="cc-pulse-ring" style="position:absolute;inset:0;border-radius:9999px;background:#ef4444"></div>` : ''}
            <div style="position:relative;width:30px;height:30px;border-radius:9999px;background:${pinBg};border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(15,23,42,.26)">
              ${truckSvg}
            </div>
            ${pillHtml}
          </div>
        `,
        iconSize: [0, 0],
      });

      const marker = L.marker([lat, lng], { icon }).addTo(group);
      marker.bindPopup(`
        <div style="min-width:175px;font-size:11px;line-height:1.45">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <strong style="font-family:monospace;font-size:12px;color:#0f172a">${t.code}</strong>
            <span style="font-size:9px;font-weight:700;padding:1px 6px;border-radius:999px;background:${isDisrupted ? '#fee2e2;color:#b91c1c' : '#dcfce7;color:#15803d'}">${t.status}</span>
          </div>
          <div style="color:#475569;margin-bottom:4px">${t.carrierName}</div>
          <div style="font-family:monospace;color:#334155">Temp: <strong>${tempRange}</strong></div>
          <div style="font-family:monospace;color:#334155">Free slots: <strong>${avail}/${total}</strong> (${okPct}%)</div>
        </div>
      `);
      if (onSelectTruck) {
        marker.on('click', () => onSelectTruck(t));
      }
    }
  }, [trucks, hubCoords, compact, onSelectTruck]);

  const showOverlays = !compact || isFullscreen;

  return (
    <div
      ref={wrapperRef}
      className={cn(
        'relative w-full overflow-hidden border border-slate-200/80 bg-[#e6eef6]',
        isFullscreen
          ? 'fixed inset-0 z-[100] h-screen w-screen rounded-none border-0'
          : cn('isolate z-0 rounded-xl', heightClass),
      )}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Legend Pill */}
      {showOverlays && (
        <div className="pointer-events-none absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-xl bg-white/95 backdrop-blur px-3 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm border border-slate-200/70">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-600" /> Chilled
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-indigo-600" /> Frozen
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Maintenance
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" /> Cooling Alert
          </span>
        </div>
      )}

      {/* Corridor Summary Pill */}
      {showOverlays && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-2.5 rounded-xl bg-white/95 backdrop-blur px-3.5 py-2 shadow-sm border border-slate-200/80">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200">
            <Check className="h-3.5 w-3.5" />
          </div>
          <div className="leading-tight">
            <p className="text-[11px] font-semibold text-slate-900">
              Dhaka Hub → Chattogram Port
            </p>
            <p className="text-[10px] font-mono text-slate-500">
              Leaflet Live Map • {trucks.length} units tracked
            </p>
          </div>
        </div>
      )}

      {/* Custom Map Controls */}
      <div className="absolute bottom-3 right-3 z-[400] flex flex-col gap-1">
        <Button
          variant="outline"
          size="icon-xs"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon-xs"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon-xs"
          onClick={() => mapRef.current?.setView([23.48, 90.75], isFullscreen ? 7.5 : compact ? 6.5 : 7.2)}
          aria-label="Reset view"
          title="Reset view"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon-xs"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
    </div>
  );
}
