import type { Metadata } from 'next';
import { getServerDisruptions, getServerTrucks } from '@/lib/server-api';
import { DisruptionsClient } from '@/components/features/disruptions/disruptions-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Emergency Center — ColdChain OS',
};

export default async function DisruptionsPage() {
  const [trucks, disruptions] = await Promise.all([
    getServerTrucks(),
    getServerDisruptions(),
  ]);

  return (
    <DisruptionsClient
      initialTrucks={trucks}
      initialDisruptions={disruptions}
    />
  );
}
