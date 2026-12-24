import type { Metadata } from 'next';
import { getServerDisruptions } from '@/lib/server-api';
import { RescuePlannerClient } from '@/components/features/rescue-planner/rescue-planner-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AI Rescue Planner — ColdChain OS',
};

export default async function AiRescuePlannerPage() {
  const disruptions = await getServerDisruptions();
  return <RescuePlannerClient initialDisruptions={disruptions} />;
}
