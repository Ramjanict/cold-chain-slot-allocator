import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { PrismaService } from '../database/prisma.service';
import { EVENTS_CHANNEL } from '../notifications/notifications.gateway';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';

export const OUTBOX_QUEUE_NAME = 'coldchain-outbox-events';

/**
 * Transactional Outbox Poller + BullMQ Queue Processor.
 * Runs in the dedicated worker container (`node dist/worker.main.js`).
 *
 * 1. Polls `outbox_events` with `FOR UPDATE SKIP LOCKED` so multiple workers
 *    never double-publish the same event.
 * 2. Enqueues event into BullMQ (Redis).
 * 3. BullMQ processor broadcasts event on Redis Pub/Sub channel `coldchain:events`
 *    so all Socket.IO API instances emit it in real time.
 */
@Injectable()
export class OutboxWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxWorkerService.name);
  private pollTimer: NodeJS.Timeout | null = null;
  private isPolling = false;
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private publisher: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const host = this.configService.get<string>('redis.host') ?? 'localhost';
    const port = this.configService.get<number>('redis.port') ?? 6379;
    const password = this.configService.get<string>('redis.password');
    const connection = { host, port, password: password || undefined, maxRetriesPerRequest: null };

    this.publisher = new Redis({ host, port, password: password || undefined });
    this.publisher.on('error', (err) => this.logger.warn(`Redis publisher error: ${err.message}`));

    this.queue = new Queue(OUTBOX_QUEUE_NAME, { connection });

    this.worker = new Worker(
      OUTBOX_QUEUE_NAME,
      async (job) => {
        const message = JSON.stringify({
          id: job.data.outboxId,
          eventType: job.data.eventType,
          aggregateId: job.data.aggregateId,
          payload: job.data.payload,
          publishedAt: new Date().toISOString(),
        });
        await this.publisher!.publish(EVENTS_CHANNEL, message);
        this.logger.log(`Broadcast event ${job.data.eventType} (${job.data.outboxId})`);
      },
      { connection, concurrency: 10 },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(`BullMQ job ${job?.id} failed: ${err.message}`);
    });

    const intervalMs = this.configService.get<number>('outboxPollIntervalMs') ?? 1500;
    this.pollTimer = setInterval(() => {
      void this.pollAndEnqueue();
    }, intervalMs);

    this.logger.log(`Outbox BullMQ worker started (poll interval ${intervalMs}ms)`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.worker) await this.worker.close().catch(() => undefined);
    if (this.queue) await this.queue.close().catch(() => undefined);
    if (this.publisher) await this.publisher.quit().catch(() => undefined);
  }

  async pollAndEnqueue(): Promise<number> {
    if (this.isPolling || !this.queue) return 0;
    this.isPolling = true;
    let processedCount = 0;

    try {
      const batch = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            event_type: string;
            aggregate_id: string;
            payload: Record<string, unknown>;
            attempts: number;
          }>
        >(Prisma.sql`
          SELECT id, event_type, aggregate_id, payload, attempts
          FROM outbox_events
          WHERE published_at IS NULL
            AND attempts < 10
          ORDER BY created_at ASC
          LIMIT 50
          FOR UPDATE SKIP LOCKED
        `);

        if (rows.length === 0) return [];

        for (const row of rows) {
          await this.queue!.add(
            row.event_type,
            {
              outboxId: row.id,
              eventType: row.event_type,
              aggregateId: row.aggregate_id,
              payload: row.payload,
            },
            {
              jobId: row.id,
              attempts: 3,
              backoff: { type: 'exponential', delay: 500 },
              removeOnComplete: 500,
              removeOnFail: 500,
            },
          );
        }

        const ids = rows.map((r) => r.id);
        await tx.$executeRaw(Prisma.sql`
          UPDATE outbox_events
          SET published_at = NOW(),
              attempts = attempts + 1
          WHERE id = ANY(${ids}::uuid[])
        `);

        return rows;
      }, INTERACTIVE_TX_OPTIONS);

      processedCount = batch.length;
    } catch (err) {
      this.logger.warn(`Outbox poll cycle failed: ${err}`);
    } finally {
      this.isPolling = false;
    }

    return processedCount;
  }
}
