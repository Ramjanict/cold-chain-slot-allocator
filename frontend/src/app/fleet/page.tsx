import type { Metadata } from 'next';
import {
  getServerCapacityAvailability,
  getServerHubs,
  getServerRoutes,
  getServerTrucks,
  getServerZones,
} from '@/lib/server-api';
import { FleetClient } from '@/components/features/fleet/fleet-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fleet & Capacity Matrix — ColdChain OS',
};

export default async function FleetPage() {
  const [trucks, zones, hubs, routes, capacityRows] = await Promise.all([
    getServerTrucks(),
    getServerZones(),
    getServerHubs(),
    getServerRoutes(),
    getServerCapacityAvailability(),
  ]);

  return (
    <FleetClient
      initialTrucks={trucks}
      initialZones={zones}
      initialHubs={hubs}
      initialRoutes={routes}
      initialCapacityRows={capacityRows}
    />
  );
}
