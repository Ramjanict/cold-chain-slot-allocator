import { Prisma } from '@prisma/client';

export const INTERACTIVE_TX_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  maxWait: 10000,
  timeout: 30000,
} as const;
