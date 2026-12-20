import { Injectable } from '@nestjs/common';
import { IdempotencyStatus, Prisma } from '@prisma/client';
import { IdempotencyConflictException } from '../common/exceptions/domain.exceptions';

export type AcquireResult =
  | { kind: 'EXECUTE'; recordId: string }
  | { kind: 'REPLAY'; statusCode: number; body: Record<string, unknown> };

@Injectable()
export class IdempotencyService {
  /**
   * Acquires an atomic idempotency lock inside the caller's PostgreSQL transaction.
   *
   * - First request with (scope, key): inserts PROCESSING row and returns EXECUTE.
   * - Concurrent duplicate request: ON CONFLICT DO NOTHING, then SELECT ... FOR UPDATE
   *   blocks cleanly until the winner commits or rolls back. Once winner commits,
   *   this returns REPLAY with the exact stored response.
   * - Same key with different payload SHA-256 hash: throws 409 Conflict.
   */
  async acquireOrReplay(
    tx: Prisma.TransactionClient,
    params: { scope: string; key: string; requestHash: string },
  ): Promise<AcquireResult> {
    const inserted = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      INSERT INTO idempotency_keys (id, scope, key, request_hash, status, created_at, updated_at)
      VALUES (gen_random_uuid(), ${params.scope}, ${params.key}, ${params.requestHash}, 'PROCESSING'::"IdempotencyStatus", NOW(), NOW())
      ON CONFLICT (scope, key) DO NOTHING
      RETURNING id
    `);

    if (inserted.length > 0) {
      return { kind: 'EXECUTE', recordId: inserted[0].id };
    }

    // Existing row: lock it (waits for concurrent in-flight transaction to finish)
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        request_hash: string;
        status: IdempotencyStatus;
        response_status: number | null;
        response_body: Record<string, unknown> | null;
      }>
    >(Prisma.sql`
      SELECT id, request_hash, status, response_status, response_body
      FROM idempotency_keys
      WHERE scope = ${params.scope} AND key = ${params.key}
      FOR UPDATE
    `);

    const existing = rows[0];
    if (!existing) {
      throw new IdempotencyConflictException(
        'Concurrent idempotency state changed. Please retry.',
        'IDEMPOTENCY_IN_PROGRESS',
      );
    }

    if (existing.request_hash !== params.requestHash) {
      throw new IdempotencyConflictException(
        `Idempotency key '${params.key}' was already used with a different request payload.`,
        'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD',
      );
    }

    if (existing.status === IdempotencyStatus.COMPLETED && existing.response_body) {
      return {
        kind: 'REPLAY',
        statusCode: existing.response_status ?? 201,
        body: existing.response_body,
      };
    }

    throw new IdempotencyConflictException(
      `Request with idempotency key '${params.key}' is currently processing.`,
      'IDEMPOTENCY_IN_PROGRESS',
    );
  }

  async complete(
    tx: Prisma.TransactionClient,
    params: {
      recordId: string;
      statusCode: number;
      body: Record<string, unknown>;
    },
  ): Promise<void> {
    await tx.idempotencyKey.update({
      where: { id: params.recordId },
      data: {
        status: IdempotencyStatus.COMPLETED,
        responseStatus: params.statusCode,
        responseBody: params.body as Prisma.InputJsonValue,
      },
    });
  }
}
