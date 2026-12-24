import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { JourneyOverlapException } from '../common/exceptions/domain.exceptions';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';
import { CreateHubDto, CreateJourneyDto, CreateRouteDto } from './dto/routes.dto';
import { JourneyStatus } from '@prisma/client';

const ACTIVE_JOURNEY_STATUSES: JourneyStatus[] = [
  JourneyStatus.SCHEDULED,
  JourneyStatus.IN_TRANSIT,
  JourneyStatus.DISRUPTED,
];

@Injectable()
export class RoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createHub(dto: CreateHubDto) {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    const city = dto.city.trim();

    if (!code || !name || !city) {
      throw new BadRequestException('Hub code, name, and city are required');
    }

    const existing = await this.prisma.hub.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
      select: { id: true, code: true },
    });
    if (existing) {
      throw new ConflictException({
        statusCode: 409,
        code: 'HUB_CODE_DUPLICATE',
        message: `Hub code "${code}" already exists.`,
      });
    }

    return this.prisma.hub.create({
      data: {
        code,
        name,
        city,
        latitude: dto.latitude,
        longitude: dto.longitude,
      },
    });
  }

  listHubs() {
    return this.prisma.hub.findMany({ orderBy: { code: 'asc' } });
  }

  async createRoute(dto: CreateRouteDto) {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();

    if (!code || !name) {
      throw new BadRequestException('Route code and name are required');
    }
    if (!dto.segments.length) {
      throw new BadRequestException('Route must include at least one segment');
    }

    const sortedSegments = [...dto.segments].sort((a, b) => a.sequence - b.sequence);
    for (let i = 0; i < sortedSegments.length; i++) {
      const seg = sortedSegments[i];
      if (seg.fromHubId === seg.toHubId) {
        throw new BadRequestException(
          `Segment #${seg.sequence} cannot start and end at the same hub`,
        );
      }
      if (i > 0 && sortedSegments[i - 1].toHubId !== seg.fromHubId) {
        throw new BadRequestException(
          `Segments must form a contiguous chain (segment #${seg.sequence} must start at the previous segment's destination hub)`,
        );
      }
    }

    if (sortedSegments[0].fromHubId !== dto.originHubId) {
      throw new BadRequestException(
        'First segment origin hub must match route originHubId',
      );
    }
    if (sortedSegments[sortedSegments.length - 1].toHubId !== dto.destinationHubId) {
      throw new BadRequestException(
        'Last segment destination hub must match route destinationHubId',
      );
    }

    const existing = await this.prisma.route.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
      select: { id: true, code: true },
    });
    if (existing) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ROUTE_CODE_DUPLICATE',
        message: `Route corridor "${code}" already exists.`,
      });
    }

    const totalDistanceKm = sortedSegments.reduce((acc, s) => acc + s.distanceKm, 0);
    return this.prisma.route.create({
      data: {
        code,
        name,
        originHubId: dto.originHubId,
        destinationHubId: dto.destinationHubId,
        totalDistanceKm,
        segments: {
          create: sortedSegments.map((s, idx) => ({
            fromHubId: s.fromHubId,
            toHubId: s.toHubId,
            sequence: idx + 1,
            distanceKm: s.distanceKm,
            estimatedMin: s.estimatedMin,
          })),
        },
      },
      include: {
        originHub: true,
        destinationHub: true,
        segments: { orderBy: { sequence: 'asc' }, include: { fromHub: true, toHub: true } },
      },
    });
  }

  listRoutes() {
    return this.prisma.route.findMany({
      include: {
        originHub: true,
        destinationHub: true,
        segments: { orderBy: { sequence: 'asc' }, include: { fromHub: true, toHub: true } },
      },
      orderBy: { code: 'asc' },
    });
  }

  async deleteRoute(id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT id FROM routes WHERE id = ${id}::uuid FOR UPDATE`;

        const existing = await tx.route.findUnique({
          where: { id },
          include: {
            segments: { select: { id: true } },
          },
        });
        if (!existing) {
          throw new NotFoundException(`Route ${id} not found`);
        }

        const journeyCount = await tx.truckJourney.count({
          where: { routeId: id },
        });
        if (journeyCount > 0) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ROUTE_HAS_JOURNEYS',
            message: `Cannot delete route ${existing.code} because it is referenced by ${journeyCount} truck journey(s). Only unused routes can be deleted.`,
            details: {
              routeId: id,
              routeCode: existing.code,
              journeyCount,
            },
          });
        }

        await tx.route.delete({ where: { id } });

        await this.auditService.recordAudit(
          {
            actorRef: 'operator',
            action: 'ROUTE_DELETED',
            entityType: 'ROUTE',
            entityId: id,
            metadata: {
              code: existing.code,
              name: existing.name,
              segmentsRemoved: existing.segments.length,
            },
          },
          tx,
        );

        await tx.outboxEvent.create({
          data: {
            eventType: 'route.deleted',
            aggregateId: id,
            payload: {
              routeId: id,
              routeCode: existing.code,
            },
          },
        });

        return { id, code: existing.code, deleted: true };
      },
      { maxWait: 10000, timeout: 30000 },
    );
  }

  /**
   * Creates a truck journey and automatically initializes segment-level
   * capacity_buckets for every (segment x compartment) pair.
   */
  async createJourney(dto: CreateJourneyDto) {
    const departureAt = new Date(dto.departureAt);
    const arrivalAt = new Date(dto.arrivalAt);
    if (Number.isNaN(departureAt.getTime()) || Number.isNaN(arrivalAt.getTime())) {
      throw new BadRequestException('Invalid departureAt or arrivalAt timestamp');
    }
    if (arrivalAt <= departureAt) {
      throw new BadRequestException('arrivalAt must be after departureAt');
    }

    const truck = await this.prisma.truck.findUnique({
      where: { id: dto.truckId },
      include: { compartments: true },
    });
    if (!truck) {
      throw new NotFoundException(`Truck ${dto.truckId} not found`);
    }
    if (!truck.compartments.length) {
      throw new BadRequestException('Truck has no compartments configured');
    }

    const route = await this.prisma.route.findUnique({
      where: { id: dto.routeId },
      include: { segments: { orderBy: { sequence: 'asc' } } },
    });
    if (!route) {
      throw new NotFoundException(`Route ${dto.routeId} not found`);
    }

    const status = dto.status ?? JourneyStatus.IN_TRANSIT;

    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent journey assignments per truck to prevent race-condition overlaps
      await tx.$executeRaw`SELECT id FROM trucks WHERE id = ${dto.truckId}::uuid FOR UPDATE`;

      if (ACTIVE_JOURNEY_STATUSES.includes(status)) {
        const overlapping = await tx.truckJourney.findFirst({
          where: {
            truckId: dto.truckId,
            status: { in: ACTIVE_JOURNEY_STATUSES },
            departureAt: { lt: arrivalAt },
            arrivalAt: { gt: departureAt },
          },
          include: { route: { select: { code: true, name: true } } },
          orderBy: { departureAt: 'asc' },
        });

        if (overlapping) {
          throw new JourneyOverlapException(
            `Truck ${truck.code} already has an active journey on route ${overlapping.route.code} (${overlapping.status}) from ${overlapping.departureAt.toISOString()} to ${overlapping.arrivalAt.toISOString()} that overlaps with the requested window.`,
            {
              truckId: truck.id,
              truckCode: truck.code,
              conflictingJourneyId: overlapping.id,
              conflictingRouteCode: overlapping.route.code,
              conflictingStatus: overlapping.status,
              conflictingDepartureAt: overlapping.departureAt.toISOString(),
              conflictingArrivalAt: overlapping.arrivalAt.toISOString(),
              requestedDepartureAt: departureAt.toISOString(),
              requestedArrivalAt: arrivalAt.toISOString(),
            },
          );
        }
      }

      const journey = await tx.truckJourney.create({
        data: {
          truckId: dto.truckId,
          routeId: dto.routeId,
          status,
          currentSeq: dto.currentSeq ?? 1,
          departureAt,
          arrivalAt,
        },
      });

      const bucketsData: Array<{
        journeyId: string;
        routeSegmentId: string;
        compartmentId: string;
        totalPallets: number;
        reservedPallets: number;
      }> = [];
      for (const segment of route.segments) {
        for (const comp of truck.compartments) {
          bucketsData.push({
            journeyId: journey.id,
            routeSegmentId: segment.id,
            compartmentId: comp.id,
            totalPallets: comp.palletCapacity,
            reservedPallets: 0,
          });
        }
      }

      await tx.capacityBucket.createMany({ data: bucketsData });

      await this.auditService.recordAudit(
        {
          actorRef: 'system',
          action: 'JOURNEY_CREATED',
          entityType: 'JOURNEY',
          entityId: journey.id,
          metadata: {
            truckCode: truck.code,
            routeCode: route.code,
            bucketsCreated: bucketsData.length,
          },
        },
        tx,
      );

      return tx.truckJourney.findUnique({
        where: { id: journey.id },
        include: {
          truck: true,
          route: { include: { segments: { orderBy: { sequence: 'asc' } } } },
          capacityBuckets: { include: { routeSegment: true, compartment: true } },
        },
      });
    }, INTERACTIVE_TX_OPTIONS);
  }

  listJourneys() {
    return this.prisma.truckJourney.findMany({
      include: {
        truck: true,
        route: {
          include: {
            originHub: true,
            destinationHub: true,
            segments: { orderBy: { sequence: 'asc' }, include: { fromHub: true, toHub: true } },
          },
        },
        capacityBuckets: {
          include: { routeSegment: true, compartment: true },
        },
      },
      orderBy: { departureAt: 'asc' },
    });
  }
}
