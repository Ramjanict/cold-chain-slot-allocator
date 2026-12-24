import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AllocationStatus,
  DisruptionSeverity,
  DisruptionStatus,
  DisruptionType,
  JourneyStatus,
  Prisma,
  ShipmentStatus,
  TruckStatus,
  WebhookStatus,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RescuePlannerService } from '../rescue/rescue-planner.service';
import {
  IotTemperatureWebhookDto,
  TruckingDisruptionWebhookDto,
} from './dto/disruptions.dto';
import { generateRefCode } from '../common/utils/hash.util';
import { isTemperatureExcursion } from '../common/utils/temperature.util';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';

@Injectable()
export class DisruptionsService {
  private readonly logger = new Logger(DisruptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly rescuePlanner: RescuePlannerService,
  ) {}

  /**
   * Deduplicated IoT temperature webhook.
   * Uses UNIQUE(provider, external_event_id) in webhook_events table so retry
   * storms never create duplicate disruptions or duplicate rescue plans.
   */
  async handleIotTemperatureWebhook(dto: IotTemperatureWebhookDto) {
    // 1. Atomic webhook deduplication via INSERT ... ON CONFLICT DO NOTHING
    const existingOrNew = await this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        INSERT INTO webhook_events (id, provider, external_event_id, event_type, payload, status, created_at)
        VALUES (
          gen_random_uuid(),
          ${dto.provider},
          ${dto.externalEventId},
          'IOT_TEMPERATURE',
          ${JSON.stringify(dto)}::jsonb,
          'RECEIVED'::"WebhookStatus",
          NOW()
        )
        ON CONFLICT (provider, external_event_id) DO NOTHING
        RETURNING id
      `);

      if (inserted.length === 0) {
        const existing = await tx.webhookEvent.findUnique({
          where: {
            provider_externalEventId: {
              provider: dto.provider,
              externalEventId: dto.externalEventId,
            },
          },
        });
        return { deduplicated: true, event: existing! };
      }

      return { deduplicated: false, eventId: inserted[0].id };
    }, INTERACTIVE_TX_OPTIONS);

    if (existingOrNew.deduplicated) {
      return {
        deduplicated: true,
        webhookEventId: existingOrNew.event?.id,
        disruptionId: existingOrNew.event?.resultRefId,
        message: 'Duplicate IoT event ignored (already processed).',
      };
    }

    const truck = await this.prisma.truck.findUnique({
      where: { id: dto.truckId },
      include: {
        compartments: true,
        journeys: {
          where: { status: { in: [JourneyStatus.IN_TRANSIT, JourneyStatus.SCHEDULED] } },
          include: {
            bookingAllocations: {
              where: { status: { in: [AllocationStatus.RESERVED, AllocationStatus.IN_TRANSIT] } },
              include: { shipment: true },
            },
          },
        },
      },
    });

    if (!truck) {
      await this.prisma.webhookEvent.update({
        where: { id: existingOrNew.eventId },
        data: { status: WebhookStatus.FAILED, errorMessage: `Truck ${dto.truckId} not found` },
      });
      throw new NotFoundException(`Truck ${dto.truckId} not found`);
    }

    // Determine if reading breaches compartment or carried cargo limits
    const matchedComp = dto.compartment
      ? truck.compartments.find((c) => c.label === dto.compartment)
      : truck.compartments[0];

    const allowedMin = matchedComp?.minTempC ?? 2;
    const allowedMax = matchedComp?.maxTempC ?? 8;
    const isAnomaly = isTemperatureExcursion(dto.temperatureC, allowedMin, allowedMax);

    await this.prisma.temperatureReading.create({
      data: {
        truckId: dto.truckId,
        compartment: dto.compartment ?? matchedComp?.label,
        temperatureC: dto.temperatureC,
        latitude: dto.latitude ?? truck.currentLat,
        longitude: dto.longitude ?? truck.currentLng,
        isAnomaly,
      },
    });

    if (!isAnomaly) {
      await this.prisma.webhookEvent.update({
        where: { id: existingOrNew.eventId },
        data: { status: WebhookStatus.PROCESSED, processedAt: new Date() },
      });
      return {
        deduplicated: false,
        anomalyDetected: false,
        temperatureC: dto.temperatureC,
        allowedRangeC: { min: allowedMin, max: allowedMax },
      };
    }

    // Excursion detected -> register disruption & auto-generate rescue plan
    const created = await this.registerDisruptionInternal({
      truckId: dto.truckId,
      type: DisruptionType.TEMPERATURE_EXCURSION,
      severity:
        Math.abs(dto.temperatureC - allowedMax) > 5
          ? DisruptionSeverity.CRITICAL
          : DisruptionSeverity.HIGH,
      summary: `Temperature excursion detected: ${dto.temperatureC}°C (safe range ${allowedMin}..${allowedMax}°C)`,
      latitude: dto.latitude ?? truck.currentLat ?? undefined,
      longitude: dto.longitude ?? truck.currentLng ?? undefined,
      observedTempC: dto.temperatureC,
      safeWindowMinutes: dto.safeWindowMinutes ?? 90,
      webhookEventId: existingOrNew.eventId,
      actorRef: dto.provider,
    });

    return {
      deduplicated: false,
      anomalyDetected: true,
      disruption: created.disruption,
      rescuePlan: created.rescuePlan,
    };
  }

  /**
   * Deduplicated trucking breakdown / cooling-failure webhook.
   */
  async handleDisruptionWebhook(dto: TruckingDisruptionWebhookDto) {
    const existingOrNew = await this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        INSERT INTO webhook_events (id, provider, external_event_id, event_type, payload, status, created_at)
        VALUES (
          gen_random_uuid(),
          ${dto.provider},
          ${dto.externalEventId},
          'TRUCKING_DISRUPTION',
          ${JSON.stringify(dto)}::jsonb,
          'RECEIVED'::"WebhookStatus",
          NOW()
        )
        ON CONFLICT (provider, external_event_id) DO NOTHING
        RETURNING id
      `);

      if (inserted.length === 0) {
        const existing = await tx.webhookEvent.findUnique({
          where: {
            provider_externalEventId: {
              provider: dto.provider,
              externalEventId: dto.externalEventId,
            },
          },
        });
        return { deduplicated: true, event: existing! };
      }

      return { deduplicated: false, eventId: inserted[0].id };
    }, INTERACTIVE_TX_OPTIONS);

    if (existingOrNew.deduplicated) {
      return {
        deduplicated: true,
        webhookEventId: existingOrNew.event?.id,
        disruptionId: existingOrNew.event?.resultRefId,
        message: 'Duplicate disruption webhook ignored (already processed).',
      };
    }

    const created = await this.registerDisruptionInternal({
      truckId: dto.truckId,
      type: dto.type,
      severity: dto.severity,
      summary: dto.summary,
      latitude: dto.latitude,
      longitude: dto.longitude,
      observedTempC: dto.observedTempC,
      safeWindowMinutes: dto.safeWindowMinutes ?? 90,
      webhookEventId: existingOrNew.eventId,
      actorRef: dto.provider,
    });

    return {
      deduplicated: false,
      disruption: created.disruption,
      rescuePlan: created.rescuePlan,
    };
  }

  private async registerDisruptionInternal(params: {
    truckId: string;
    type: DisruptionType;
    severity: DisruptionSeverity;
    summary: string;
    latitude?: number;
    longitude?: number;
    observedTempC?: number;
    safeWindowMinutes: number;
    webhookEventId?: string;
    actorRef: string;
  }) {
    const disruption = await this.prisma.$transaction(async (tx) => {
      const truck = await tx.truck.findUnique({
        where: { id: params.truckId },
        include: {
          journeys: {
            where: { status: { in: [JourneyStatus.IN_TRANSIT, JourneyStatus.SCHEDULED] } },
            include: {
              bookingAllocations: {
                where: { status: { in: [AllocationStatus.RESERVED, AllocationStatus.IN_TRANSIT] } },
              },
            },
          },
        },
      });

      if (!truck) {
        throw new NotFoundException(`Truck ${params.truckId} not found`);
      }

      const activeAllocations = truck.journeys.flatMap((j) => j.bookingAllocations);
      const affectedShipmentIds = [...new Set(activeAllocations.map((a) => a.shipmentId))];
      const affectedPallets = activeAllocations.reduce((sum, a) => sum + a.palletQuantity, 0);

      // Mark truck & journeys disrupted, flag affected allocations & shipments
      await tx.truck.update({
        where: { id: params.truckId },
        data: {
          status: TruckStatus.DISRUPTED,
          ...(params.latitude !== undefined ? { currentLat: params.latitude } : {}),
          ...(params.longitude !== undefined ? { currentLng: params.longitude } : {}),
        },
      });

      if (truck.journeys.length > 0) {
        await tx.truckJourney.updateMany({
          where: { id: { in: truck.journeys.map((j) => j.id) } },
          data: { status: JourneyStatus.DISRUPTED },
        });
      }

      if (activeAllocations.length > 0) {
        await tx.bookingAllocation.updateMany({
          where: { id: { in: activeAllocations.map((a) => a.id) } },
          data: { status: AllocationStatus.AFFECTED },
        });
        await tx.shipment.updateMany({
          where: { id: { in: affectedShipmentIds } },
          data: { status: ShipmentStatus.AFFECTED },
        });
      }

      const createdDisruption = await tx.disruption.create({
        data: {
          referenceCode: generateRefCode('DSR'),
          truckId: params.truckId,
          type: params.type,
          severity: params.severity,
          status: DisruptionStatus.OPEN,
          summary: params.summary,
          currentLat: params.latitude ?? truck.currentLat,
          currentLng: params.longitude ?? truck.currentLng,
          observedTempC: params.observedTempC,
          safeWindowMinutes: params.safeWindowMinutes,
          affectedPallets,
          version: 1,
        },
      });

      if (params.webhookEventId) {
        await tx.webhookEvent.update({
          where: { id: params.webhookEventId },
          data: {
            status: WebhookStatus.PROCESSED,
            resultRefId: createdDisruption.id,
            processedAt: new Date(),
          },
        });
      }

      await this.auditService.recordAudit(
        {
          actorRef: params.actorRef,
          action: 'DISRUPTION_CREATED',
          entityType: 'DISRUPTION',
          entityId: createdDisruption.id,
          metadata: {
            truckCode: truck.code,
            type: params.type,
            severity: params.severity,
            affectedPallets,
            affectedShipments: affectedShipmentIds.length,
          },
        },
        tx,
      );

      await this.auditService.recordOutbox(
        {
          eventType: 'disruption.created',
          aggregateId: createdDisruption.id,
          payload: {
            disruptionId: createdDisruption.id,
            referenceCode: createdDisruption.referenceCode,
            truckId: truck.id,
            truckCode: truck.code,
            type: params.type,
            severity: params.severity,
            affectedPallets,
            observedTempC: params.observedTempC,
            summary: params.summary,
          },
        },
        tx,
      );

      return createdDisruption;
    }, INTERACTIVE_TX_OPTIONS);

    // Automatically run deterministic filter + local AI ranking rescue planner
    let rescuePlan: unknown = null;
    try {
      rescuePlan = await this.rescuePlanner.generatePlanForDisruption(
        disruption.id,
        'auto-triage',
      );
    } catch (err) {
      this.logger.warn(`Auto rescue plan generation failed for ${disruption.id}: ${err}`);
    }

    return { disruption, rescuePlan };
  }

  async listDisruptions() {
    return this.prisma.disruption.findMany({
      include: {
        truck: true,
        rescuePlans: {
          include: {
            candidates: {
              include: { truck: true, compartment: true },
              orderBy: [{ isEligible: 'desc' }, { totalScore: 'desc' }],
            },
            decisions: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDisruptionById(id: string) {
    const disruption = await this.prisma.disruption.findUnique({
      where: { id },
      include: {
        truck: {
          include: {
            journeys: {
              include: {
                route: { include: { originHub: true, destinationHub: true } },
                bookingAllocations: {
                  include: { shipment: true, compartment: true },
                },
              },
            },
            temperatureReadings: { orderBy: { recordedAt: 'desc' }, take: 10 },
          },
        },
        rescuePlans: {
          include: {
            candidates: {
              include: { truck: true, compartment: { include: { zone: true } } },
              orderBy: [{ isEligible: 'desc' }, { totalScore: 'desc' }],
            },
            allocations: { include: { shipment: true, truck: true, compartment: true } },
            decisions: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!disruption) {
      throw new NotFoundException(`Disruption ${id} not found`);
    }
    return disruption;
  }
}
