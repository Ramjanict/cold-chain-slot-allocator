import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { INTERACTIVE_TX_OPTIONS } from '../common/utils/prisma-tx.util';
import {
  ALLOWED_TEMPERATURE_ZONES,
  CreateTemperatureZoneDto,
  CreateTruckDto,
  UpdateTruckStatusDto,
} from './dto/fleet.dto';

@Injectable()
export class FleetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createZone(dto: CreateTemperatureZoneDto) {
    const code = dto.code.toUpperCase();
    if (!ALLOWED_TEMPERATURE_ZONES.includes(code as (typeof ALLOWED_TEMPERATURE_ZONES)[number])) {
      throw new BadRequestException('Only FROZEN and CHILLED temperature zones are allowed');
    }
    if (dto.minTempC > dto.maxTempC) {
      throw new BadRequestException('minTempC must be less than or equal to maxTempC');
    }
    return this.prisma.temperatureZone.create({ data: { ...dto, code } });
  }

  async listZones() {
    return this.prisma.temperatureZone.findMany({
      where: { code: { in: [...ALLOWED_TEMPERATURE_ZONES] } },
      orderBy: { minTempC: 'asc' },
    });
  }

  async createTruck(dto: CreateTruckDto) {
    const code = dto.code.trim();
    const registrationNumber = dto.registrationNumber.trim();
    const carrierName = dto.carrierName.trim();

    if (!code) {
      throw new BadRequestException('Truck code is required');
    }
    if (!registrationNumber) {
      throw new BadRequestException('Registration number is required');
    }
    if (!carrierName) {
      throw new BadRequestException('Truck / carrier name is required');
    }

    const seenLabels = new Set<string>();
    for (const c of dto.compartments) {
      const normalizedLabel = c.label.trim().toUpperCase();
      if (seenLabels.has(normalizedLabel)) {
        throw new BadRequestException(
          `Duplicate compartment label "${c.label}" on truck ${code}. Each compartment on a truck must have a unique label.`,
        );
      }
      seenLabels.add(normalizedLabel);
      if (c.minTempC > c.maxTempC) {
        throw new BadRequestException(
          `Compartment ${c.label}: minTempC must be <= maxTempC`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const [existingCode, existingReg, existingName] = await Promise.all([
        tx.truck.findFirst({
          where: { code: { equals: code, mode: 'insensitive' } },
          select: { id: true, code: true },
        }),
        tx.truck.findFirst({
          where: { registrationNumber: { equals: registrationNumber, mode: 'insensitive' } },
          select: { id: true, code: true, registrationNumber: true },
        }),
        tx.truck.findFirst({
          where: { carrierName: { equals: carrierName, mode: 'insensitive' } },
          select: { id: true, code: true, carrierName: true },
        }),
      ]);

      if (existingCode) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUCK_CODE_DUPLICATE',
          message: `Truck code "${code}" is already registered.`,
        });
      }

      if (existingReg) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUCK_REGISTRATION_DUPLICATE',
          message: `Registration "${registrationNumber}" is already assigned to ${existingReg.code}.`,
        });
      }

      if (existingName) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUCK_NAME_DUPLICATE',
          message: `Truck name "${carrierName}" is already used by ${existingName.code}. Each truck name must be unique.`,
        });
      }

      const truck = await tx.truck.create({
        data: {
          registrationNumber,
          code,
          carrierName,
          currentLat: dto.currentLat,
          currentLng: dto.currentLng,
          avgSpeedKmh: dto.avgSpeedKmh ?? 55,
          compartments: {
            create: dto.compartments.map((c) => ({
              zoneId: c.zoneId,
              label: c.label.trim(),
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
          metadata: {
            code: truck.code,
            carrierName: truck.carrierName,
            compartments: truck.compartments.length,
          },
        },
        tx,
      );

      return truck;
    }, INTERACTIVE_TX_OPTIONS);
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
    }, INTERACTIVE_TX_OPTIONS);
  }

  async deleteTruck(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM trucks WHERE id = ${id}::uuid FOR UPDATE`;

      const existing = await tx.truck.findUnique({
        where: { id },
        include: {
          compartments: { select: { id: true } },
          journeys: { select: { id: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException(`Truck ${id} not found`);
      }

      const journeyIds = existing.journeys.map((j) => j.id);
      const compartmentIds = existing.compartments.map((c) => c.id);

      const [allocationCount, disruptionCount, rescueCandidateCount, rescueAllocationCount] =
        await Promise.all([
          journeyIds.length > 0 || compartmentIds.length > 0
            ? tx.bookingAllocation.count({
                where: {
                  OR: [
                    ...(journeyIds.length > 0 ? [{ journeyId: { in: journeyIds } }] : []),
                    ...(compartmentIds.length > 0
                      ? [{ compartmentId: { in: compartmentIds } }]
                      : []),
                  ],
                },
              })
            : 0,
          tx.disruption.count({ where: { truckId: id } }),
          tx.rescueCandidate.count({ where: { truckId: id } }),
          tx.rescueAllocation.count({ where: { truckId: id } }),
        ]);

      if (
        allocationCount > 0 ||
        disruptionCount > 0 ||
        rescueCandidateCount > 0 ||
        rescueAllocationCount > 0
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUCK_HAS_HISTORY',
          message: `Cannot delete ${existing.code} because it is referenced by ${allocationCount} booking allocation(s), ${disruptionCount} disruption(s), and ${rescueCandidateCount + rescueAllocationCount} rescue record(s). Set its status to INACTIVE instead.`,
          details: {
            truckId: id,
            truckCode: existing.code,
            allocationCount,
            disruptionCount,
            rescueCandidateCount,
            rescueAllocationCount,
          },
        });
      }

      await tx.temperatureReading.deleteMany({ where: { truckId: id } });
      await tx.truckJourney.deleteMany({ where: { truckId: id } });
      await tx.truck.delete({ where: { id } });

      await this.auditService.recordAudit(
        {
          actorRef: 'operator',
          action: 'TRUCK_DELETED',
          entityType: 'TRUCK',
          entityId: id,
          metadata: {
            code: existing.code,
            registrationNumber: existing.registrationNumber,
            journeysRemoved: journeyIds.length,
            compartmentsRemoved: compartmentIds.length,
          },
        },
        tx,
      );

      await this.auditService.recordOutbox(
        {
          eventType: 'truck.deleted',
          aggregateId: id,
          payload: {
            truckId: id,
            truckCode: existing.code,
          },
        },
        tx,
      );

      return { id, code: existing.code, deleted: true };
    }, INTERACTIVE_TX_OPTIONS);
  }
}
