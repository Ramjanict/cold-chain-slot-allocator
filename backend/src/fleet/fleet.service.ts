import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateTemperatureZoneDto, CreateTruckDto, UpdateTruckStatusDto } from './dto/fleet.dto';

@Injectable()
export class FleetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createZone(dto: CreateTemperatureZoneDto) {
    if (dto.minTempC > dto.maxTempC) {
      throw new BadRequestException('minTempC must be less than or equal to maxTempC');
    }
    return this.prisma.temperatureZone.create({ data: dto });
  }

  async listZones() {
    return this.prisma.temperatureZone.findMany({ orderBy: { minTempC: 'asc' } });
  }

  async createTruck(dto: CreateTruckDto) {
    for (const c of dto.compartments) {
      if (c.minTempC > c.maxTempC) {
        throw new BadRequestException(
          `Compartment ${c.label}: minTempC must be <= maxTempC`,
        );
      }
    }
    return this.prisma.$transaction(async (tx) => {
      const truck = await tx.truck.create({
        data: {
          registrationNumber: dto.registrationNumber,
          code: dto.code,
          carrierName: dto.carrierName,
          currentLat: dto.currentLat,
          currentLng: dto.currentLng,
          avgSpeedKmh: dto.avgSpeedKmh ?? 55,
          compartments: {
            create: dto.compartments.map((c) => ({
              zoneId: c.zoneId,
              label: c.label,
              minTempC: c.minTempC,
              maxTempC: c.maxTempC,
              palletCapacity: c.palletCapacity,
            })),
          },
        },
        include: {
          compartments: { include: { zone: true } },
        },
      });

      await this.auditService.recordAudit(
        {
          actorRef: 'system',
          action: 'TRUCK_CREATED',
          entityType: 'TRUCK',
          entityId: truck.id,
          metadata: { code: truck.code, compartments: truck.compartments.length },
        },
        tx,
      );

      return truck;
    });
  }

  async listTrucks() {
    return this.prisma.truck.findMany({
      include: {
        compartments: { include: { zone: true } },
        journeys: {
          where: { status: { in: ['SCHEDULED', 'IN_TRANSIT', 'DISRUPTED'] } },
          include: {
            route: {
              include: {
                originHub: true,
                destinationHub: true,
                segments: {
                  orderBy: { sequence: 'asc' },
                  include: { fromHub: true, toHub: true },
                },
              },
            },
            capacityBuckets: {
              include: { routeSegment: true, compartment: true },
            },
          },
        },
        disruptions: {
          where: { status: { in: ['OPEN', 'TRIAGING', 'RESCUE_PROPOSED'] } },
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { code: 'asc' },
    });
  }

  async getTruckById(id: string) {
    const truck = await this.prisma.truck.findUnique({
      where: { id },
      include: {
        compartments: { include: { zone: true } },
        journeys: {
          include: {
            route: {
              include: {
                segments: {
                  orderBy: { sequence: 'asc' },
                  include: { fromHub: true, toHub: true },
                },
              },
            },
            capacityBuckets: {
              include: { routeSegment: true, compartment: true },
            },
          },
        },
        temperatureReadings: {
          orderBy: { recordedAt: 'desc' },
          take: 20,
        },
        disruptions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!truck) {
      throw new NotFoundException(`Truck ${id} not found`);
    }
    return truck;
  }

  async updateTruckStatus(id: string, dto: UpdateTruckStatusDto) {
    const existing = await this.prisma.truck.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Truck ${id} not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.truck.update({
        where: { id },
        data: {
          status: dto.status,
          ...(dto.currentLat !== undefined ? { currentLat: dto.currentLat } : {}),
          ...(dto.currentLng !== undefined ? { currentLng: dto.currentLng } : {}),
        },
      });

      await this.auditService.recordAudit(
        {
          actorRef: 'operator',
          action: 'TRUCK_STATUS_CHANGED',
          entityType: 'TRUCK',
          entityId: id,
          metadata: { from: existing.status, to: dto.status, reason: dto.reason },
        },
        tx,
      );

      await this.auditService.recordOutbox(
        {
          eventType: 'truck.status.changed',
          aggregateId: id,
          payload: {
            truckId: id,
            truckCode: updated.code,
            previousStatus: existing.status,
            status: dto.status,
            reason: dto.reason,
          },
        },
        tx,
      );

      return updated;
    });
  }
}
