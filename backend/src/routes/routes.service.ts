import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateHubDto, CreateJourneyDto, CreateRouteDto } from './dto/routes.dto';
import { JourneyStatus } from '@prisma/client';

@Injectable()
export class RoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  createHub(dto: CreateHubDto) {
    return this.prisma.hub.create({ data: dto });
  }

  listHubs() {
    return this.prisma.hub.findMany({ orderBy: { code: 'asc' } });
  }

  async createRoute(dto: CreateRouteDto) {
    if (!dto.segments.length) {
      throw new BadRequestException('Route must include at least one segment');
    }
    const totalDistanceKm = dto.segments.reduce((acc, s) => acc + s.distanceKm, 0);
    return this.prisma.route.create({
      data: {
        code: dto.code,
        name: dto.name,
        originHubId: dto.originHubId,
        destinationHubId: dto.destinationHubId,
        totalDistanceKm,
        segments: {
          create: dto.segments.map((s) => ({
            fromHubId: s.fromHubId,
            toHubId: s.toHubId,
            sequence: s.sequence,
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

  /**
   * Creates a truck journey and automatically initializes segment-level
   * capacity_buckets for every (segment x compartment) pair.
   */
  async createJourney(dto: CreateJourneyDto) {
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

    return this.prisma.$transaction(async (tx) => {
      const journey = await tx.truckJourney.create({
        data: {
          truckId: dto.truckId,
          routeId: dto.routeId,
          status: dto.status ?? JourneyStatus.IN_TRANSIT,
          currentSeq: dto.currentSeq ?? 1,
          departureAt: new Date(dto.departureAt),
          arrivalAt: new Date(dto.arrivalAt),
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
    });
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
