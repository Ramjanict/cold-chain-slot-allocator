import type { Metadata } from 'next';
import {
  getServerBookings,
  getServerCapacityAvailability,
  getServerDisruptions,
  getServerHubs,
  getServerTrucks,
} from '@/lib/server-api';
import { DashboardClient } from '@/components/features/dashboard/dashboard-client';
import { RescueHeroBanner } from '@/components/features/dashboard/rescue-hero-banner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Operations Dashboard — ColdChain OS',
};

export default async function OperationsDashboardPage() {
  const [trucks, hubs, capacityRows, bookings, disruptions] = await Promise.all([
    getServerTrucks(),
    getServerHubs(),
    getServerCapacityAvailability(),
    getServerBookings(),
    getServerDisruptions(),
  ]);

  return (
    <DashboardClient
      initialTrucks={trucks}
      initialHubs={hubs}
      initialCapacityRows={capacityRows}
      initialBookings={bookings}
      initialDisruptions={disruptions}
      heroBanner={<RescueHeroBanner />}
    />
  );
}
