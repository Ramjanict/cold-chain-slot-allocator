import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export interface AuditEntryInput {
  actorRef: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

export interface OutboxEventInput {
  eventType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async recordAudit(
    input: AuditEntryInput,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    return client.auditLog.create({
      data: {
        actorRef: input.actorRef,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async recordOutbox(
    input: OutboxEventInput,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    return client.outboxEvent.create({
      data: {
        eventType: input.eventType,
        aggregateId: input.aggregateId,
        payload: input.payload as Prisma.InputJsonValue,
      },
    });
  }

  async listAuditLogs(params: {
    entityType?: string;
    entityId?: string;
    action?: string;
    limit?: number;
  }) {
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.auditLog.findMany({
      where: {
        ...(params.entityType ? { entityType: params.entityType } : {}),
        ...(params.entityId ? { entityId: params.entityId } : {}),
        ...(params.action ? { action: params.action } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async listOutboxEvents(params: { pendingOnly?: boolean; limit?: number }) {
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.outboxEvent.findMany({
      where: params.pendingOnly ? { publishedAt: null } : undefined,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
