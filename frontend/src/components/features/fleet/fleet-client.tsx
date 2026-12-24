'use client';

import React, { useMemo, useState } from 'react';
import {
  MapPin,
  Snowflake,
  Thermometer,
  Trash2,
  Truck as TruckIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import CommonSelect from '@/components/common-select';
import { PageHeader } from '@/components/page-header';
import { InlineSyncBadge } from '@/components/page-skeletons';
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
  useDeleteRouteMutation,
  useDeleteTruckMutation,
  useGetCapacityAvailabilityQuery,
  useGetHubsQuery,
  useGetRoutesQuery,
  useGetTrucksQuery,
  useGetZonesQuery,
  useUpdateTruckStatusMutation,
} from '@/store/api/coldChainApi';
import { KpiSparkCard } from '@/components/kpi-spark-card';
import { LiveFleetMap } from '@/components/live-fleet-map';
import { DataTablePagination } from '@/components/data-table-pagination';
import { getStatusBadgeClass } from '@/lib/utils';
import type {
  CapacityMatrixRow,
  Hub,
  Route,
  TemperatureZone,
  Truck,
} from '@/lib/types';
import { TRUCK_PAGE_SIZE, TRUCK_STATUS_OPTIONS } from './constants';
import { AssignJourneyDialog } from './assign-journey-dialog';
import { CreateRouteDialog } from './create-route-dialog';
import { CreateHubDialog } from './create-hub-dialog';
import { RegisterTruckDialog } from './register-truck-dialog';
import { DeleteRouteDialog } from './delete-route-dialog';
import { DeleteTruckDialog } from './delete-truck-dialog';
import { CapacityMatrixTab } from './capacity-matrix-tab';

interface FleetClientProps {
  initialTrucks: Truck[];
  initialZones: TemperatureZone[];
  initialHubs: Hub[];
  initialRoutes: Route[];
  initialCapacityRows: CapacityMatrixRow[];
}

export function FleetClient({
  initialTrucks,
  initialZones,
  initialHubs,
  initialRoutes,
  initialCapacityRows,
}: FleetClientProps) {
  const { data: trucksRes, isFetching: fetchingTrucks } = useGetTrucksQuery();
  const { data: zonesRes } = useGetZonesQuery();
  const { data: hubsRes } = useGetHubsQuery();
  const { data: routesRes } = useGetRoutesQuery();
  const { data: capRes, isFetching: fetchingCap } = useGetCapacityAvailabilityQuery();
  const isSyncing = fetchingTrucks || fetchingCap;

  const [updateStatus] = useUpdateTruckStatusMutation();
  const [deleteTruck, { isLoading: deletingTruck }] = useDeleteTruckMutation();
  const [deleteRoute, { isLoading: deletingRoute }] = useDeleteRouteMutation();

  const [truckPage, setTruckPage] = useState(1);
  const [truckToDelete, setTruckToDelete] = useState<Truck | null>(null);
  const [routeToDelete, setRouteToDelete] = useState<Route | null>(null);

  const trucks = trucksRes?.data ?? initialTrucks;
  const zones = zonesRes?.data ?? initialZones;
  const hubs = hubsRes?.data ?? initialHubs;
  const routes = routesRes?.data ?? initialRoutes;
  const capacityRows = capRes?.data ?? initialCapacityRows;

  const totalTruckPages = Math.max(1, Math.ceil(trucks.length / TRUCK_PAGE_SIZE));
  const currentTruckPage = Math.min(truckPage, totalTruckPages);
  const pagedTrucks = useMemo(() => {
    const start = (currentTruckPage - 1) * TRUCK_PAGE_SIZE;
    return trucks.slice(start, start + TRUCK_PAGE_SIZE);
  }, [trucks, currentTruckPage]);

  const handleStatusChange = async (truck: Truck, status: Truck['status']) => {
    try {
      const res = await updateStatus({
        id: truck.id,
        status,
        reason: 'Manual status update from Fleet console',
      }).unwrap();
      toast.success(`${truck.code}: ${res.message}`);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to update status');
    }
  };

  const handleDeleteTruck = async () => {
    if (!truckToDelete) return;
    try {
      const res = await deleteTruck(truckToDelete.id).unwrap();
      toast.success(`${truckToDelete.code}: ${res.message}`);
      setTruckToDelete(null);
      if (pagedTrucks.length === 1 && currentTruckPage > 1) {
        setTruckPage(currentTruckPage - 1);
      }
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to delete truck');
    }
  };

  const handleDeleteRoute = async () => {
    if (!routeToDelete) return;
    try {
      const res = await deleteRoute(routeToDelete.id).unwrap();
      toast.success(`${routeToDelete.code}: ${res.message}`);
      setRouteToDelete(null);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to delete route corridor');
    }
  };

  const activeCount = trucks.filter((t) => t.status === 'ACTIVE').length;
  const maintCount = trucks.filter((t) => t.status === 'MAINTENANCE').length;
  const disruptedCount = trucks.filter((t) => t.status === 'DISRUPTED').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fleet & Segment Capacity Matrix"
        description="Live bucket-level visibility across trucks, temperature compartments, hubs, and corridors."
        titleClassName="text-2xl font-semibold text-slate-900"
        descriptionClassName="text-sm"
        actions={
          <>
            {isSyncing && <InlineSyncBadge label="Syncing" />}
            <CreateRouteDialog hubs={hubs} routes={routes} />
            <AssignJourneyDialog trucks={trucks} routes={routes} />
            <RegisterTruckDialog zones={zones} trucks={trucks} />
          </>
        }
      />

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
          value={activeCount}
          tone="emerald"
          gradientId="flt-active"
          icon={<Snowflake className="h-5 w-5" />}
          sparkData={[3, 4, 4, 5, 5, Math.max(1, activeCount)]}
        />
        <KpiSparkCard
          label="In Maintenance"
          value={maintCount}
          tone="amber"
          gradientId="flt-maint"
          icon={<Thermometer className="h-5 w-5" />}
          sparkData={[0, 1, 0, 1, 0, maintCount]}
        />
        <KpiSparkCard
          label="Disrupted Units"
          value={disruptedCount}
          tone="rose"
          gradientId="flt-disr"
          icon={<MapPin className="h-5 w-5" />}
          sparkData={[0, 0, 1, 0, 1, disruptedCount]}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="cold-card p-4 xl:col-span-7 flex flex-col xl:h-[420px]">
          <div className="flex items-center justify-between mb-2.5 shrink-0">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Fleet Map
            </h2>
            <Badge variant="success" className="font-mono text-[10px]">
              Real-Time GPS
            </Badge>
          </div>
          <div className="flex-1 min-h-[300px]">
            <LiveFleetMap
              trucks={trucks}
              hubs={hubs}
              heightClass="h-full min-h-[300px]"
              compact
            />
          </div>
        </div>

        <div className="cold-card p-4 xl:col-span-5 flex flex-col xl:h-[420px] overflow-hidden">
          <div className="flex items-center justify-between mb-2.5 shrink-0">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Truck Status
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              {trucks.length} total
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Truck ID</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Range</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedTrucks.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-center py-8 text-xs text-slate-400"
                    >
                      No trucks registered yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedTrucks.map((t) => {
                    const c = t.compartments?.[0];
                    return (
                      <TableRow key={t.id}>
                        <TableCell className="py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {t.code}
                        </TableCell>
                        <TableCell className="py-2">
                          <Badge className={getStatusBadgeClass(t.status)}>
                            {t.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {c ? `${c.minTempC}..${c.maxTempC}°C` : '—'}
                        </TableCell>
                        <TableCell className="py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <CommonSelect<Truck['status']>
                              className="h-7 text-[11px] w-[118px]"
                              value={t.status}
                              onValueChange={(status) =>
                                handleStatusChange(t, status)
                              }
                              item={TRUCK_STATUS_OPTIONS}
                              aria-label={`Status for ${t.code}`}
                            />
                            <Button
                              variant="destructive-ghost"
                              size="icon-xs"
                              className="text-slate-400 shrink-0"
                              onClick={() => setTruckToDelete(t)}
                              aria-label={`Delete ${t.code}`}
                              title={`Delete ${t.code}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          <DataTablePagination
            currentPage={currentTruckPage}
            totalItems={trucks.length}
            pageSize={TRUCK_PAGE_SIZE}
            onPageChange={setTruckPage}
            itemLabel="trucks"
            compact
            className="mt-2 -mx-4 -mb-4 rounded-b-xl shrink-0"
          />
        </div>
      </div>

      <Tabs defaultValue="capacity">
        <TabsList>
          <TabsTrigger value="capacity">Capacity Bucket Matrix</TabsTrigger>
          <TabsTrigger value="trucks">Fleet Units ({trucks.length})</TabsTrigger>
          <TabsTrigger value="routes">Routes & Hubs ({routes.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="capacity">
          <CapacityMatrixTab
            capacityRows={capacityRows}
            zones={zones}
            trucks={trucks}
            routes={routes}
          />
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
                    <Button
                      variant="destructive-ghost"
                      size="xs"
                      onClick={() => setTruckToDelete(truck)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                    <CommonSelect<Truck['status']>
                      className="h-7 text-xs w-36"
                      value={truck.status}
                      onValueChange={(status) => handleStatusChange(truck, status)}
                      item={TRUCK_STATUS_OPTIONS}
                      aria-label={`Operational status for ${truck.code}`}
                    />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="routes">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2 space-y-0">
                <div>
                  <CardTitle>Active Corridors & Segments</CardTitle>
                  <CardDescription>
                    Multi-segment topology enables mid-route capacity reuse
                  </CardDescription>
                </div>
                <CreateRouteDialog
                  hubs={hubs}
                  routes={routes}
                  triggerLabel="New Corridor"
                  triggerClassName="h-8 text-xs shrink-0"
                />
              </CardHeader>
              <CardContent className="space-y-3">
                {routes.map((route) => (
                  <div
                    key={route.id}
                    className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono font-semibold text-sm text-slate-900">
                        {route.code}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-500">
                          {route.totalDistanceKm} km
                        </span>
                        <Button
                          variant="destructive-ghost"
                          size="xs"
                          onClick={() => setRouteToDelete(route)}
                          aria-label={`Delete route ${route.code}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 mb-2">{route.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {route.segments.map((seg) => (
                        <span
                          key={seg.id}
                          className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-700"
                        >
                          #{seg.sequence} {seg.fromHub?.code}→{seg.toHub?.code} (
                          {seg.distanceKm}km / {seg.estimatedMin}m)
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2 space-y-0">
                <div>
                  <CardTitle>Regional Cold-Chain Hubs</CardTitle>
                  <CardDescription>
                    WGS84 coordinates used for Haversine rescue ETA scoring
                  </CardDescription>
                </div>
                <CreateHubDialog hubs={hubs} />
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

      <DeleteTruckDialog
        truck={truckToDelete}
        deleting={deletingTruck}
        onClose={() => setTruckToDelete(null)}
        onConfirm={handleDeleteTruck}
      />
      <DeleteRouteDialog
        route={routeToDelete}
        deleting={deletingRoute}
        onClose={() => setRouteToDelete(null)}
        onConfirm={handleDeleteRoute}
      />
    </div>
  );
}
