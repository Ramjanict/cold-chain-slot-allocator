import type {
  CapacityMatrixRow,
  Disruption,
  Shipment,
  Truck,
} from '@/lib/types';

export interface DashboardStats {
  activeTrucks: number;
  totalTrucks: number;
  totalSlots: number;
  reservedSlots: number;
  availableSlots: number;
  openAlerts: number;
  tempCompliancePct: number;
  allocPct: number;
}

export function isActiveDisruption(d: Disruption): boolean {
  return (
    d.status === 'OPEN' ||
    d.status === 'TRIAGING' ||
    d.status === 'RESCUE_PROPOSED'
  );
}

export function computeDashboardStats(
  trucks: Truck[],
  capacityRows: CapacityMatrixRow[],
  disruptions: Disruption[],
): DashboardStats {
  const activeTrucks = trucks.filter((t) => t.status === 'ACTIVE').length;
  const totalSlots = capacityRows.reduce((s, r) => s + r.totalPallets, 0);
  const reservedSlots = capacityRows.reduce((s, r) => s + r.reservedPallets, 0);
  const availableSlots = Math.max(0, totalSlots - reservedSlots);
  const openAlerts = disruptions.filter(isActiveDisruption).length;
  const compliantTrucks = trucks.filter((t) => t.status !== 'DISRUPTED').length;
  const tempCompliancePct =
    trucks.length > 0
      ? Math.round((compliantTrucks / trucks.length) * 1000) / 10
      : 100;
  const allocPct =
    totalSlots > 0 ? Math.round((reservedSlots / totalSlots) * 100) : 0;

  return {
    activeTrucks,
    totalTrucks: trucks.length,
    totalSlots,
    reservedSlots,
    availableSlots,
    openAlerts,
    tempCompliancePct,
    allocPct,
  };
}

export function computeCapacityDonut(stats: DashboardStats) {
  const rescueBuffer = Math.round(stats.totalSlots * 0.08);
  const freeNet = Math.max(0, stats.availableSlots - rescueBuffer);
  return [
    { name: 'Allocated', value: stats.reservedSlots, color: '#2563eb' },
    { name: 'Available', value: freeNet, color: '#cbd5e1' },
    {
      name: 'Buffer',
      value: Math.min(rescueBuffer, stats.availableSlots),
      color: '#8b5cf6',
    },
  ];
}

export function computeSegmentTrendData(capacityRows: CapacityMatrixRow[]) {
  const grouped = new Map<
    string,
    { label: string; Utilization: number; Available: number }
  >();
  for (const r of capacityRows) {
    const k = `${r.fromHub}→${r.toHub}`;
    const existing = grouped.get(k) ?? {
      label: k,
      Utilization: 0,
      Available: 0,
    };
    existing.Utilization += r.reservedPallets;
    existing.Available += r.availablePallets;
    grouped.set(k, existing);
  }
  return Array.from(grouped.values());
}

export function computeAvailableTruckSummaries(trucks: Truck[]) {
  return trucks
    .filter((t) => t.status === 'ACTIVE')
    .map((t) => {
      const buckets = t.journeys?.[0]?.capacityBuckets ?? [];
      const total = buckets.reduce((s, b) => s + b.totalPallets, 0);
      const avail = buckets.reduce(
        (s, b) => s + (b.totalPallets - b.reservedPallets),
        0,
      );
      const comp = t.compartments?.[0];
      return {
        truck: t,
        total,
        avail,
        range: comp ? `${comp.minTempC}–${comp.maxTempC}°C` : '2–8°C',
      };
    })
    .filter((x) => x.avail > 0)
    .slice(0, 3);
}

export function computeBookingStats(bookings: Shipment[]) {
  const total = bookings.length;
  const confirmed = bookings.filter(
    (b) => b.status === 'CONFIRMED' || b.status === 'IN_TRANSIT',
  ).length;
  const rescued = bookings.filter((b) => b.status === 'RESCUED').length;
  const cancelled = bookings.filter(
    (b) => b.status === 'CANCELLED' || b.status === 'FAILED',
  ).length;
  const affected = bookings.filter((b) => b.status === 'AFFECTED').length;
  const rate =
    total > 0 ? Math.round(((confirmed + rescued) / total) * 100) : 100;
  return { total, confirmed, rescued, cancelled, affected, rate };
}

export function computeShipmentStats(shipments: Shipment[]) {
  const total = shipments.length;
  const inTransit = shipments.filter(
    (s) => s.status === 'IN_TRANSIT' || s.status === 'CONFIRMED',
  ).length;
  const rescued = shipments.filter((s) => s.status === 'RESCUED').length;
  const atRisk = shipments.filter(
    (s) => s.status === 'AFFECTED' || s.status === 'FAILED',
  ).length;
  const totalPallets = shipments.reduce((sum, s) => sum + s.palletQuantity, 0);
  return { total, inTransit, rescued, atRisk, totalPallets };
}

export function computeCargoChartData(shipments: Shipment[]) {
  const map = new Map<string, { cargo: string; Pallets: number; Shipments: number }>();
  for (const s of shipments) {
    const entry = map.get(s.cargoType) ?? { cargo: s.cargoType, Pallets: 0, Shipments: 0 };
    entry.Pallets += s.palletQuantity;
    entry.Shipments += 1;
    map.set(s.cargoType, entry);
  }
  return Array.from(map.values());
}

export function computeSegmentUtilization(capRows: CapacityMatrixRow[]) {
  const map = new Map<
    string,
    { segment: string; utilization: number; total: number; reserved: number }
  >();
  for (const r of capRows) {
    const k = `${r.fromHub}→${r.toHub}`;
    const entry = map.get(k) ?? { segment: k, utilization: 0, total: 0, reserved: 0 };
    entry.total += r.totalPallets;
    entry.reserved += r.reservedPallets;
    entry.utilization =
      entry.total > 0 ? Math.round((entry.reserved / entry.total) * 100) : 0;
    map.set(k, entry);
  }
  return Array.from(map.values());
}

export function computeZoneDistribution(capRows: CapacityMatrixRow[]) {
  const zones = [
    { code: 'CHILLED', name: 'Chilled (2–8°C)', color: '#2563eb' },
    { code: 'FROZEN', name: 'Frozen (−20°C)', color: '#38bdf8' },
  ];
  return zones.map((z) => ({
    ...z,
    value: capRows
      .filter((r) => r.zoneCode === z.code)
      .reduce((s, r) => s + r.totalPallets, 0),
  }));
}
