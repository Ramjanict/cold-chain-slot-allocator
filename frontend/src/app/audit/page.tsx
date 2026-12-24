import type { Metadata } from 'next';
import { getServerAuditLogs, getServerOutboxEvents } from '@/lib/server-api';
import { AuditClient } from '@/components/features/audit/audit-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Audit Logs — ColdChain OS',
};

export default async function AuditPage() {
  const [logs, outbox] = await Promise.all([
    getServerAuditLogs(150),
    getServerOutboxEvents(150),
  ]);

  return <AuditClient initialLogs={logs} initialOutbox={outbox} />;
}
