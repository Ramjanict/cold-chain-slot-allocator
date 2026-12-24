import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/page-header';
import {
  getServerDisruptions,
  getServerHubs,
  getServerTrucks,
} from '@/lib/server-api';
import { SimulatorClient } from '@/components/features/simulator/simulator-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Concurrency Proof Lab — ColdChain OS',
};

export default async function SimulatorPage() {
  const [trucks, hubs, disruptions] = await Promise.all([
    getServerTrucks(),
    getServerHubs(),
    getServerDisruptions(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Concurrency & Resilience Proof Lab"
        description="One-click live simulations against your real NestJS + PostgreSQL backend proving all 4 business requirements with zero mocked data."
        badge={
          <Badge variant="warning" className="font-mono">
            LIVE BACKEND
          </Badge>
        }
      />

      <SimulatorClient
        initialTrucks={trucks}
        initialHubs={hubs}
        initialDisruptions={disruptions}
      />
    </div>
  );
}
