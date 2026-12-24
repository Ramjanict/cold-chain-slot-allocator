import type { Metadata } from 'next';
import Link from 'next/link';
import { Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getServerAuditLogs,
  getServerBookings,
  getServerCapacityAvailability,
  getServerDisruptions,
  getServerTrucks,
} from '@/lib/server-api';
import { AnalyticsClient } from '@/components/features/analytics/analytics-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Analytics & Reports — ColdChain OS',
};

export default async function AnalyticsPage() {
  const [trucks, capacityRows, bookings, disruptions, audits] = await Promise.all([
    getServerTrucks(),
    getServerCapacityAvailability(),
    getServerBookings(),
    getServerDisruptions(),
    getServerAuditLogs(200),
  ]);

  return (
    <div className="space-y-5">
      <AnalyticsClient
        initialTrucks={trucks}
        initialCapacityRows={capacityRows}
        initialBookings={bookings}
        initialDisruptions={disruptions}
        initialAudits={audits}
      />

      {/* Evaluator Stress Lab Banner (Server Component) */}
      <div className="rescue-banner-gradient rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-300 fill-amber-300" />
            Live Concurrency &amp; Resilience Verification
          </h3>
          <p className="text-xs text-blue-100/90 mt-1 max-w-xl">
            Run real 50-request flash surges, split-shipment atomic rollbacks, 5x idempotency retry storms, IoT webhook deduplication, and competing dispatcher override races directly against PostgreSQL.
          </p>
        </div>
        <Button asChild variant="inverse" className="shrink-0 rounded-xl">
          <Link href="/simulator">Launch Stress Simulator</Link>
        </Button>
      </div>
    </div>
  );
}
