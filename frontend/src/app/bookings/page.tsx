import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import {
  getServerBookings,
  getServerHubs,
  getServerZones,
} from '@/lib/server-api';
import { BookingsClient } from '@/components/features/bookings/bookings-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Bookings — ColdChain OS',
};

export default async function BookingsPage() {
  const [hubs, bookings, zones] = await Promise.all([
    getServerHubs(),
    getServerBookings(),
    getServerZones(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookings"
        description="Manage atomic cargo bookings across chilled & frozen zones, multi-truck split allocations, and SHA-256 idempotency replay."
      />
      <BookingsClient
        initialHubs={hubs}
        initialBookings={bookings}
        initialZones={zones}
      />
    </div>
  );
}
