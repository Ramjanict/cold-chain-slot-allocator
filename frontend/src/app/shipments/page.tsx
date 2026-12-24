import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/page-header';
import { getServerBookings } from '@/lib/server-api';
import { ShipmentsClient } from '@/components/features/shipments/shipments-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Shipments — ColdChain OS',
};

export default async function ShipmentsPage() {
  const shipments = await getServerBookings();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Shipments"
        description="Track temperature-controlled cargo shipments across corridors and split allocations."
        actions={
          <Button asChild size="sm" className="rounded-xl">
            <Link href="/bookings">
              <Plus className="h-3.5 w-3.5" />
              New Shipment
            </Link>
          </Button>
        }
      />

      <ShipmentsClient initialShipments={shipments} />
    </div>
  );
}
