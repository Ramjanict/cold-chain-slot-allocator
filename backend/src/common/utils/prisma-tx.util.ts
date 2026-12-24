import { Prisma } from '@prisma/client';

/**
 * Shared interactive transaction options for Prisma transactions across the backend.
 * Prevents spurious 5000ms default timeouts on Windows Docker / higher-latency Postgres.
 */
export const INTERACTIVE_TX_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  maxWait: 10000,
  timeout: 30000,
} as const;
