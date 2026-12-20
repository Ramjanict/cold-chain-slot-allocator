'use client';

import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Plus,
  Route as RouteIcon,
  Snowflake,
  Thermometer,
  Truck as TruckIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useCreateJourneyMutation,
  useCreateTruckMutation,
  useGetCapacityAvailabilityQuery,
  useGetHubsQuery,
  useGetRoutesQuery,
  useGetTrucksQuery,
  useGetZonesQuery,
  useUpdateTruckStatusMutation,
} from '@/store/api/coldChainApi';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { LiveFleetMap } from '@/components/live-fleet-map';
import { cn, getStatusBadgeClass, getZoneBadgeClass } from '@/lib/utils';
import type { Truck } from '@/lib/types';

export default function FleetPage() {
  const { data: trucksRes } = useGetTrucksQuery();
  const { data: zonesRes } = useGetZonesQuery();
  const { data: hubsRes } = useGetHubsQuery();
  const { data: routesRes } = useGetRoutesQuery();
  const { data: capRes } = useGetCapacityAvailabilityQuery();

  const [createTruck, { isLoading: creatingTruck }] = useCreateTruckMutation();
  const [createJourney, { isLoading: creatingJourney }] = useCreateJourneyMutation();
  const [updateStatus] = useUpdateTruckStatusMutation();

  const trucks = trucksRes?.data ?? [];
  const zones = zonesRes?.data ?? [];
  const hubs = hubsRes?.data ?? [];
  const routes = routesRes?.data ?? [];
  const capacityRows = capRes?.data ?? [];

  // Filters
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [truckFilter, setTruckFilter] = useState('ALL');
  const [routeFilter, setRouteFilter] = useState('ALL');

  // Create Truck dialog
  const [truckOpen, setTruckOpen] = useState(false);
  const [newCode, setNewCode] = useState('TRK-007');
  const [newReg, setNewReg] = useState('DM-TA-11-2007');
  const [newCarrier, setNewCarrier] = useState('Jamuna Cold Logistics');
  const [newCompLabel, setNewCompLabel] = useState('CHILLED-A');
  const [newCompZoneId, setNewCompZoneId] = useState('');
  const [newCompMin, setNewCompMin] = useState('2');
  const [newCompMax, setNewCompMax] = useState('8');
  const [newCompCap, setNewCompCap] = useState('16');

  // Create Journey dialog
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [journeyTruckId, setJourneyTruckId] = useState('');
  const [journeyRouteId, setJourneyRouteId] = useState('');

  const filteredCapacity = useMemo(() => {
    return capacityRows.filter((row) => {
      if (zoneFilter !== 'ALL' && row.zoneCode !== zoneFilter) return false;
      if (truckFilter !== 'ALL' && row.truckCode !== truckFilter) return false;
      if (routeFilter !== 'ALL' && row.routeCode !== routeFilter) return false;
      return true;
    });
  }, [capacityRows, zoneFilter, truckFilter, routeFilter]);

  const handleCreateTruck = async (e: React.FormEvent) => {
    e.preventDefault();
    const zoneId = newCompZoneId || zones.find((z) => z.code === 'CHILLED')?.id || zones[0]?.id;
    if (!zoneId) return;
    try {
      const res = await createTruck({
        code: newCode,
        registrationNumber: newReg,
        carrierName: newCarrier,
        currentLat: 23.8103,
        currentLng: 90.4125,
        avgSpeedKmh: 55,
        compartments: [
          {
            zoneId,
            label: newCompLabel,
            minTempC: Number(newCompMin),
            maxTempC: Number(newCompMax),
            palletCapacity: Number(newCompCap),
          },
        ],
      }).unwrap();
      toast.success(res.message);
      setTruckOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to register truck');
    }
  };

  const handleCreateJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    const tId = journeyTruckId || trucks[0]?.id;
    const rId = journeyRouteId || routes[0]?.id;
    if (!tId || !rId) return;
    try {
      const now = new Date();
      const arrival = new Date(now.getTime() + 6 * 3600 * 1000);
      const res = await createJourney({
        truckId: tId,
        routeId: rId,
        departureAt: now.toISOString(),
        arrivalAt: arrival.toISOString(),
        status: 'IN_TRANSIT',
      }).unwrap();
      toast.success(res.message);
      setJourneyOpen(false);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to create journey');
    }
  };

  const handleStatusChange = async (truck: Truck, status: Truck['status']) => {
    try {
      const res = await updateStatus({
        id: truck.id,
        status,
        reason: `Manual status update from Fleet console`,
      }).unwrap();
      toast.success(`${truck.code}: ${res.message}`);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to update status');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Fleet & Segment Capacity Matrix
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live bucket-level visibility across trucks, temperature compartments, hubs, and corridors.
          </p>
        </div>

        <div className="flex gap-2">
          <Dialog open={journeyOpen} onOpenChange={setJourneyOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <RouteIcon className="h-3.5 w-3.5" />
                Assign Journey
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Create Active Truck Journey</DialogTitle>
                <DialogDescription>
                  Automatically generates PostgreSQL capacity_buckets for every segment × compartment pair.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateJourney} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Truck</Label>
                  <Select
                    value={journeyTruckId || trucks[0]?.id || ''}
                    onChange={(e) => setJourneyTruckId(e.target.value)}
                  >
                    {trucks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code} — {t.carrierName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Route Corridor</Label>
                  <Select
                    value={journeyRouteId || routes[0]?.id || ''}
                    onChange={(e) => setJourneyRouteId(e.target.value)}
                  >
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} — {r.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button type="submit" className="w-full" disabled={creatingJourney}>
                  {creatingJourney ? 'Initializing buckets...' : 'Launch Journey'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={truckOpen} onOpenChange={setTruckOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                Register Truck
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Register Refrigerated Truck</DialogTitle>
                <DialogDescription>
                  Add a new cold-chain vehicle with certified operating temperature range.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateTruck} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Truck Code</Label>
                    <Input value={newCode} onChange={(e) => setNewCode(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Registration</Label>
                    <Input value={newReg} onChange={(e) => setNewReg(e.target.value)} required />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Carrier Name</Label>
                  <Input
                    value={newCarrier}
                    onChange={(e) => setNewCarrier(e.target.value)}
                    required
                  />
                </div>
                <div className="rounded-lg border border-slate-200 p-3 space-y-3 bg-slate-50/70">
                  <p className="text-xs font-semibold text-slate-700">Primary Compartment</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Label</Label>
                      <Input
                        value={newCompLabel}
                        onChange={(e) => setNewCompLabel(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Temperature Zone</Label>
                      <Select
                        value={newCompZoneId || zones[1]?.id || zones[0]?.id || ''}
                        onChange={(e) => setNewCompZoneId(e.target.value)}
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.code} ({z.minTempC}..{z.maxTempC}°C)
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label>Min °C</Label>
                      <Input
                        type="number"
                        value={newCompMin}
                        onChange={(e) => setNewCompMin(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Max °C</Label>
                      <Input
                        type="number"
                        value={newCompMax}
                        onChange={(e) => setNewCompMax(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Pallets</Label>
                      <Input
                        type="number"
                        min={1}
                        value={newCompCap}
                        onChange={(e) => setNewCompCap(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={creatingTruck}>
                  {creatingTruck ? 'Saving...' : 'Save Truck'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiSparkCard
          label="Total Trucks"
          value={trucks.length}
          tone="blue"
          gradientId="flt-total"
          icon={<TruckIcon className="h-5 w-5" />}
          sparkData={[3, 4, 5, 5, 6, Math.max(1, trucks.length)]}
        />
        <KpiSparkCard
          label="Active Fleet"
          value={trucks.filter((t) => t.status === 'ACTIVE').length}
          tone="emerald"
          gradientId="flt-active"
          icon={<Snowflake className="h-5 w-5" />}
          sparkData={[3, 4, 4, 5, 5, Math.max(1, trucks.filter((t) => t.status === 'ACTIVE').length)]}
        />
        <KpiSparkCard
          label="In Maintenance"
          value={trucks.filter((t) => t.status === 'MAINTENANCE').length}
          tone="amber"
          gradientId="flt-maint"
          icon={<Thermometer className="h-5 w-5" />}
          sparkData={[0, 1, 0, 1, 0, trucks.filter((t) => t.status === 'MAINTENANCE').length]}
        />
        <KpiSparkCard
          label="Disrupted Units"
          value={trucks.filter((t) => t.status === 'DISRUPTED').length}
          tone="rose"
          gradientId="flt-disr"
          icon={<MapPin className="h-5 w-5" />}
          sparkData={[0, 0, 1, 0, 1, trucks.filter((t) => t.status === 'DISRUPTED').length]}
        />
      </div>

      {/* Map + Live Truck Status Split (matching RajTech Fleet & Trucks mockup) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="cold-card p-4 xl:col-span-7">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-[15px] font-semibold text-slate-900">Fleet Map</h2>
            <Badge variant="success" className="font-mono text-[10px]">
              Real-Time GPS
            </Badge>
          </div>
          <LiveFleetMap trucks={trucks} hubs={hubs} heightClass="h-[270px]" compact />
        </div>

        <div className="cold-card p-4 xl:col-span-5 overflow-hidden">
          <h2 className="text-[15px] font-semibold text-slate-900 mb-2.5">Truck Status</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Truck ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Range</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trucks.map((t) => {
                const c = t.compartments?.[0];
                return (
                  <TableRow key={t.id}>
                    <TableCell className="font-mono font-semibold text-slate-900">
                      {t.code}
                    </TableCell>
                    <TableCell>
                      <Badge className={getStatusBadgeClass(t.status)}>{t.status}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-600">
                      {c ? `${c.minTempC}..${c.maxTempC}°C` : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Select
                        className="h-7 text-[11px] w-28 ml-auto"
                        value={t.status}
                        onChange={(e) =>
                          handleStatusChange(t, e.target.value as Truck['status'])
                        }
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="DISRUPTED">DISRUPTED</option>
                        <option value="MAINTENANCE">MAINTENANCE</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </Select>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>

      <Tabs defaultValue="capacity">
        <TabsList>
          <TabsTrigger value="capacity">Capacity Bucket Matrix</TabsTrigger>
          <TabsTrigger value="trucks">Fleet Units ({trucks.length})</TabsTrigger>
          <TabsTrigger value="routes">Routes & Hubs ({routes.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="capacity">
          <Card>
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
              <div>
                <CardTitle>PostgreSQL capacity_buckets (Single Source of Truth)</CardTitle>
                <CardDescription>
                  Every cell is protected by UNIQUE(journey, segment, compartment), CHECK bounds, and optimistic version counter.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  className="w-32 h-8 text-xs"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                >
                  <option value="ALL">All Zones</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.code}>
                      {z.code}
                    </option>
                  ))}
                </Select>
                <Select
                  className="w-32 h-8 text-xs"
                  value={truckFilter}
                  onChange={(e) => setTruckFilter(e.target.value)}
                >
                  <option value="ALL">All Trucks</option>
                  {trucks.map((t) => (
                    <option key={t.id} value={t.code}>
                      {t.code}
                    </option>
                  ))}
                </Select>
                <Select
                  className="w-36 h-8 text-xs"
                  value={routeFilter}
                  onChange={(e) => setRouteFilter(e.target.value)}
                >
                  <option value="ALL">All Routes</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.code}>
                      {r.code}
                    </option>
                  ))}
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Truck</TableHead>
                    <TableHead>Corridor Segment</TableHead>
                    <TableHead>Compartment</TableHead>
                    <TableHead>Zone / Range</TableHead>
                    <TableHead>Capacity Usage</TableHead>
                    <TableHead className="text-right">Avail</TableHead>
                    <TableHead className="text-right">Ver</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCapacity.map((row) => (
                    <TableRow key={row.bucketId}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900">
                            {row.truckCode}
                          </span>
                          <Badge className={getStatusBadgeClass(row.truckStatus)}>
                            {row.truckStatus}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono">
                        <span className="text-slate-500 mr-1.5">#{row.segmentSeq}</span>
                        <span className="font-medium text-slate-800">
                          {row.fromHub} → {row.toHub}
                        </span>
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          ({row.routeCode})
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-slate-700">
                        {row.compartmentLabel}
                      </TableCell>
                      <TableCell>
                        <Badge className={cn('font-mono', getZoneBadgeClass(row.zoneCode))}>
                          {row.zoneCode} {row.minTempC}..{row.maxTempC}°C
                        </Badge>
                      </TableCell>
                      <TableCell className="min-w-[160px]">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                row.utilizationPct >= 90
                                  ? 'bg-rose-500'
                                  : row.utilizationPct >= 60
                                    ? 'bg-amber-500'
                                    : 'bg-sky-600',
                              )}
                              style={{ width: `${row.utilizationPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-slate-600 w-16 text-right">
                            {row.reservedPallets}/{row.totalPallets}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-emerald-700">
                        {row.availablePallets}
                      </TableCell>
                      <TableCell className="text-right font-mono text-slate-400">
                        v{row.version}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trucks">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {trucks.map((truck) => (
              <Card key={truck.id}>
                <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2 font-mono text-base">
                      <TruckIcon className="h-4 w-4 text-sky-600" />
                      {truck.code}
                    </CardTitle>
                    <CardDescription>
                      {truck.carrierName} · {truck.registrationNumber}
                    </CardDescription>
                  </div>
                  <Badge className={getStatusBadgeClass(truck.status)}>
                    {truck.status}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    {truck.compartments.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 text-xs bg-slate-50/60"
                      >
                        <span className="font-mono font-medium flex items-center gap-1.5">
                          <Thermometer className="h-3.5 w-3.5 text-slate-400" />
                          {c.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600">
                          {c.minTempC}..{c.maxTempC}°C · {c.palletCapacity} pallets
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">Operational Status</span>
                    <Select
                      className="h-7 text-xs w-36"
                      value={truck.status}
                      onChange={(e) =>
                        handleStatusChange(truck, e.target.value as Truck['status'])
                      }
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="DISRUPTED">DISRUPTED</option>
                      <option value="MAINTENANCE">MAINTENANCE</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="routes">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Active Corridors & Segments</CardTitle>
                <CardDescription>
                  Multi-segment topology enables mid-route capacity reuse
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {routes.map((route) => (
                  <div
                    key={route.id}
                    className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono font-semibold text-sm text-slate-900">
                        {route.code}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {route.totalDistanceKm} km
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mb-2">{route.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {route.segments.map((seg) => (
                        <span
                          key={seg.id}
                          className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-700"
                        >
                          #{seg.sequence} {seg.fromHub?.code}→{seg.toHub?.code} ({seg.distanceKm}km / {seg.estimatedMin}m)
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Regional Cold-Chain Hubs</CardTitle>
                <CardDescription>
                  WGS84 coordinates used for Haversine rescue ETA scoring
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {hubs.map((hub) => (
                    <div
                      key={hub.id}
                      className="rounded-md border border-slate-200 p-3 flex items-start gap-2.5"
                    >
                      <MapPin className="h-4 w-4 text-sky-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {hub.code} · {hub.city}
                        </p>
                        <p className="text-[11px] text-slate-500">{hub.name}</p>
                        <p className="font-mono text-[10px] text-slate-400 mt-0.5">
                          {hub.latitude.toFixed(4)}, {hub.longitude.toFixed(4)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
