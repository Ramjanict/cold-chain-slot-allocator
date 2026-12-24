import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { createHash } from 'crypto';
import {
  AllocationStatus,
  DispatchDecisionType,
  DisruptionSeverity,
  DisruptionStatus,
  DisruptionType,
  IdempotencyStatus,
  JourneyStatus,
  PrismaClient,
  RescuePlanStatus,
  ShipmentStatus,
  TruckStatus,
  WebhookStatus,
} from '@prisma/client';

// Load local .env if present (safe no-op inside Docker where env vars are injected)
const envPath = resolve(process.cwd(), '.env');
if (!process.env.DATABASE_URL && existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i === -1) continue;
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

const prisma = new PrismaClient();

function sha256(obj: unknown): string {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function minutesAgo(min: number): Date {
  return new Date(Date.now() - min * 60 * 1000);
}

function hoursFromNow(hr: number): Date {
  return new Date(Date.now() + hr * 60 * 60 * 1000);
}

async function ensureCompartment(
  truckId: string,
  spec: { zoneId: string; label: string; minTempC: number; maxTempC: number; palletCapacity: number },
) {
  return prisma.truckCompartment.upsert({
    where: { truckId_label: { truckId, label: spec.label } },
    update: {},
    create: {
      truckId,
      zoneId: spec.zoneId,
      label: spec.label,
      minTempC: spec.minTempC,
      maxTempC: spec.maxTempC,
      palletCapacity: spec.palletCapacity,
    },
  });
}

async function ensureBucketsForJourney(journeyId: string, routeId: string, truckId: string) {
  const [segments, compartments] = await Promise.all([
    prisma.routeSegment.findMany({ where: { routeId }, orderBy: { sequence: 'asc' } }),
    prisma.truckCompartment.findMany({ where: { truckId } }),
  ]);

  const data = [];
  for (const seg of segments) {
    for (const comp of compartments) {
      data.push({
        journeyId,
        routeSegmentId: seg.id,
        compartmentId: comp.id,
        totalPallets: comp.palletCapacity,
        reservedPallets: 0,
      });
    }
  }
  await prisma.capacityBucket.createMany({ data, skipDuplicates: true });
}

/**
 * Recalculates reserved_pallets strictly from active BookingAllocations for a journey+compartment.
 * Guarantees 100% consistency with CHECK (0 <= reserved_pallets <= total_pallets).
 */
async function syncBucketReservations() {
  const allBuckets = await prisma.capacityBucket.findMany({
    include: {
      allocationSegments: {
        include: { allocation: true },
      },
    },
  });

  for (const b of allBuckets) {
    const activeSum = b.allocationSegments
      .filter(
        (seg) =>
          seg.allocation.status === AllocationStatus.RESERVED ||
          seg.allocation.status === AllocationStatus.IN_TRANSIT ||
          seg.allocation.status === AllocationStatus.AFFECTED,
      )
      .reduce((sum, seg) => sum + seg.palletQuantity, 0);

    const clamped = Math.min(Math.max(0, activeSum), b.totalPallets);
    if (b.reservedPallets !== clamped) {
      await prisma.capacityBucket.update({
        where: { id: b.id },
        data: { reservedPallets: clamped },
      });
    }
  }
}

async function main() {
  console.log('Seeding full Cold-Chain showcase dataset (idempotent)...');

  // =========================================================================
  // 1. TEMPERATURE ZONES (3)
  // =========================================================================
  const frozen = await prisma.temperatureZone.upsert({
    where: { code: 'FROZEN' },
    update: {},
    create: {
      code: 'FROZEN',
      name: 'Deep Frozen (−25°C to −18°C)',
      minTempC: -25,
      maxTempC: -18,
      description: 'Seafood exports, frozen biologics, and ice cream',
    },
  });

  const chilled = await prisma.temperatureZone.upsert({
    where: { code: 'CHILLED' },
    update: {},
    create: {
      code: 'CHILLED',
      name: 'Chilled (2°C to 8°C)',
      minTempC: 2,
      maxTempC: 8,
      description: 'Vaccines, insulin, dairy, and fresh produce',
    },
  });

  const cool = await prisma.temperatureZone.upsert({
    where: { code: 'COOL' },
    update: {},
    create: {
      code: 'COOL',
      name: 'Controlled Cool (10°C to 15°C)',
      minTempC: 10,
      maxTempC: 15,
      description: 'Temperature-sensitive pharmaceuticals and biologics',
    },
  });

  // =========================================================================
  // 2. REGIONAL HUBS (6)
  // =========================================================================
  const hubDefs = [
    { code: 'DHK', name: 'Dhaka Central Cold Hub', city: 'Dhaka', latitude: 23.8103, longitude: 90.4125 },
    { code: 'CML', name: 'Cumilla Transit Hub', city: 'Cumilla', latitude: 23.4607, longitude: 91.1809 },
    { code: 'CTG', name: 'Chattogram Port Cold Hub', city: 'Chattogram', latitude: 22.3569, longitude: 91.7832 },
    { code: 'SYL', name: 'Sylhet Regional Hub', city: 'Sylhet', latitude: 24.8949, longitude: 91.8687 },
    { code: 'BGR', name: 'Bogura Agri Cold Hub', city: 'Bogura', latitude: 24.8465, longitude: 89.3773 },
    { code: 'KHL', name: 'Khulna Seafood Export Hub', city: 'Khulna', latitude: 22.8456, longitude: 89.5403 },
  ];

  const hubs = new Map<string, { id: string; code: string }>();
  for (const h of hubDefs) {
    const rec = await prisma.hub.upsert({
      where: { code: h.code },
      update: {},
      create: h,
    });
    hubs.set(h.code, rec);
  }

  // =========================================================================
  // 3. MULTI-SEGMENT ROUTES (3)
  // =========================================================================
  const routeDhkCtg = await prisma.route.upsert({
    where: { code: 'DHK-CTG' },
    update: {},
    create: {
      code: 'DHK-CTG',
      name: 'Dhaka → Cumilla → Chattogram Corridor',
      originHubId: hubs.get('DHK')!.id,
      destinationHubId: hubs.get('CTG')!.id,
      totalDistanceKm: 248,
      segments: {
        create: [
          { fromHubId: hubs.get('DHK')!.id, toHubId: hubs.get('CML')!.id, sequence: 1, distanceKm: 98, estimatedMin: 110 },
          { fromHubId: hubs.get('CML')!.id, toHubId: hubs.get('CTG')!.id, sequence: 2, distanceKm: 150, estimatedMin: 165 },
        ],
      },
    },
    include: { segments: { orderBy: { sequence: 'asc' } } },
  });

  const routeDhkSyl = await prisma.route.upsert({
    where: { code: 'DHK-SYL' },
    update: {},
    create: {
      code: 'DHK-SYL',
      name: 'Dhaka → Sylhet Corridor',
      originHubId: hubs.get('DHK')!.id,
      destinationHubId: hubs.get('SYL')!.id,
      totalDistanceKm: 240,
      segments: {
        create: [
          { fromHubId: hubs.get('DHK')!.id, toHubId: hubs.get('SYL')!.id, sequence: 1, distanceKm: 240, estimatedMin: 260 },
        ],
      },
    },
    include: { segments: { orderBy: { sequence: 'asc' } } },
  });

  const routeDhkKhl = await prisma.route.upsert({
    where: { code: 'DHK-KHL' },
    update: {},
    create: {
      code: 'DHK-KHL',
      name: 'Dhaka → Bogura → Khulna Corridor',
      originHubId: hubs.get('DHK')!.id,
      destinationHubId: hubs.get('KHL')!.id,
      totalDistanceKm: 360,
      segments: {
        create: [
          { fromHubId: hubs.get('DHK')!.id, toHubId: hubs.get('BGR')!.id, sequence: 1, distanceKm: 190, estimatedMin: 210 },
          { fromHubId: hubs.get('BGR')!.id, toHubId: hubs.get('KHL')!.id, sequence: 2, distanceKm: 170, estimatedMin: 190 },
        ],
      },
    },
    include: { segments: { orderBy: { sequence: 'asc' } } },
  });

  // =========================================================================
  // 4. REFRIGERATED FLEET (7 trucks across all 3 corridors)
  // =========================================================================
  const truckSpecs = [
    {
      code: 'TRK-001',
      registrationNumber: 'DM-TA-11-2001',
      carrierName: 'Bengal Cold Express',
      status: TruckStatus.DISRUPTED,
      journeyStatus: JourneyStatus.DISRUPTED,
      lat: 23.48,
      lng: 91.15,
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 20 },
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 12 },
      ],
    },
    {
      code: 'TRK-002',
      registrationNumber: 'DM-TA-11-2002',
      carrierName: 'Padma Reefer Logistics',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 23.51,
      lng: 91.05,
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 1, maxTempC: 8, palletCapacity: 14 },
        { zoneId: cool.id, label: 'COOL-B', minTempC: 10, maxTempC: 15, palletCapacity: 10 },
      ],
    },
    {
      code: 'TRK-003',
      registrationNumber: 'DM-TA-11-2003',
      carrierName: 'Meghna Cold Freight',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 23.62,
      lng: 90.82,
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 18 },
      ],
    },
    {
      code: 'TRK-004',
      registrationNumber: 'DM-TA-11-2004',
      carrierName: 'Cox Seafood Reefers',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 23.49,
      lng: 91.12,
      route: routeDhkCtg,
      compartments: [
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 24 },
      ],
    },
    {
      code: 'TRK-005',
      registrationNumber: 'DM-TA-11-2005',
      carrierName: 'Delta Pharma Carriers',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 23.47,
      lng: 91.17,
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 4 },
      ],
    },
    {
      code: 'TRK-006',
      registrationNumber: 'DM-TA-11-2006',
      carrierName: 'NorthStar Agro Cold',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 24.82,
      lng: 89.40,
      route: routeDhkKhl,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 20 },
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 16 },
      ],
    },
    {
      code: 'TRK-007',
      registrationNumber: 'DM-TA-11-2007',
      carrierName: 'Surma Cold Chain',
      status: TruckStatus.ACTIVE,
      journeyStatus: JourneyStatus.IN_TRANSIT,
      lat: 24.38,
      lng: 91.22,
      route: routeDhkSyl,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 16 },
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 8 },
      ],
    },
  ];

  const trucks = new Map<string, any>();
  const journeys = new Map<string, any>();
  const comps = new Map<string, any>(); // key: `${truckCode}:${label}`

  for (const spec of truckSpecs) {
    let truck = await prisma.truck.findUnique({ where: { code: spec.code } });
    if (!truck) {
      truck = await prisma.truck.create({
        data: {
          code: spec.code,
          registrationNumber: spec.registrationNumber,
          carrierName: spec.carrierName,
          status: spec.status,
          currentLat: spec.lat,
          currentLng: spec.lng,
          avgSpeedKmh: 55,
        },
      });
    } else if (spec.code === 'TRK-001' && truck.status !== TruckStatus.DISRUPTED) {
      // Ensure TRK-001 stays in showcase disrupted state ONLY if DSR-SEED-001 isn't already resolved
      const existingDsr1 = await prisma.disruption.findUnique({
        where: { referenceCode: 'DSR-SEED-001' },
      });
      if (!existingDsr1 || existingDsr1.status !== DisruptionStatus.RESCUE_DISPATCHED) {
        truck = await prisma.truck.update({
          where: { id: truck.id },
          data: { status: TruckStatus.DISRUPTED },
        });
      }
    }

    for (const cSpec of spec.compartments) {
      const comp = await ensureCompartment(truck.id, cSpec);
      comps.set(`${spec.code}:${cSpec.label}`, comp);
    }

    let journey = await prisma.truckJourney.findFirst({
      where: { truckId: truck.id },
      orderBy: { createdAt: 'asc' },
    });

    if (!journey) {
      journey = await prisma.truckJourney.create({
        data: {
          truckId: truck.id,
          routeId: spec.route.id,
          status: spec.journeyStatus,
          currentSeq: 1,
          departureAt: minutesAgo(90),
          arrivalAt: hoursFromNow(4),
        },
      });
    } else if (spec.code === 'TRK-001') {
      const existingDsr1 = await prisma.disruption.findUnique({
        where: { referenceCode: 'DSR-SEED-001' },
      });
      if (!existingDsr1 || existingDsr1.status !== DisruptionStatus.RESCUE_DISPATCHED) {
        journey = await prisma.truckJourney.update({
          where: { id: journey.id },
          data: { status: JourneyStatus.DISRUPTED },
        });
      }
    }

    await ensureBucketsForJourney(journey.id, spec.route.id, truck.id);

    trucks.set(spec.code, truck);
    journeys.set(spec.code, journey);
  }

  // Helper to create an idempotent shipment with one or more allocation legs
  async function ensureShipment(input: {
    referenceCode: string;
    externalShipmentId: string;
    customerName: string;
    cargoType: string;
    originCode: string;
    destCode: string;
    tempMinC: number;
    tempMaxC: number;
    palletQuantity: number;
    status: ShipmentStatus;
    allowSplit?: boolean;
    spoilageHoursFromNow?: number;
    createdMinutesAgo?: number;
    legs: Array<{
      truckCode: string;
      compLabel: string;
      palletQuantity: number;
      status: AllocationStatus;
      isRescue?: boolean;
    }>;
  }) {
    const existing = await prisma.shipment.findUnique({
      where: { referenceCode: input.referenceCode },
    });
    if (existing) {
      // Keep SHP-SEED-VAC1 flagged AFFECTED if DSR-SEED-001 is still awaiting rescue
      if (input.referenceCode === 'SHP-SEED-VAC1') {
        const dsr1 = await prisma.disruption.findUnique({
          where: { referenceCode: 'DSR-SEED-001' },
        });
        if (!dsr1 || dsr1.status !== DisruptionStatus.RESCUE_DISPATCHED) {
          await prisma.shipment.update({
            where: { id: existing.id },
            data: { status: ShipmentStatus.AFFECTED },
          });
          await prisma.bookingAllocation.updateMany({
            where: { shipmentId: existing.id, status: { not: AllocationStatus.RELEASED } },
            data: { status: AllocationStatus.AFFECTED },
          });
        }
      }
      return existing;
    }

    return prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.create({
        data: {
          referenceCode: input.referenceCode,
          externalShipmentId: input.externalShipmentId,
          customerName: input.customerName,
          cargoType: input.cargoType,
          originHubId: hubs.get(input.originCode)!.id,
          destinationHubId: hubs.get(input.destCode)!.id,
          tempMinC: input.tempMinC,
          tempMaxC: input.tempMaxC,
          palletQuantity: input.palletQuantity,
          allowSplit: input.allowSplit ?? true,
          spoilageDeadlineAt: hoursFromNow(input.spoilageHoursFromNow ?? 5),
          status: input.status,
          createdAt: minutesAgo(input.createdMinutesAgo ?? 45),
        },
      });

      for (const leg of input.legs) {
        const journey = journeys.get(leg.truckCode)!;
        const comp = comps.get(`${leg.truckCode}:${leg.compLabel}`)!;
        const buckets = await tx.capacityBucket.findMany({
          where: { journeyId: journey.id, compartmentId: comp.id },
        });

        await tx.bookingAllocation.create({
          data: {
            shipmentId: shipment.id,
            journeyId: journey.id,
            compartmentId: comp.id,
            palletQuantity: leg.palletQuantity,
            status: leg.status,
            isRescue: leg.isRescue ?? false,
            segments: {
              create: buckets.map((b) => ({
                routeSegmentId: b.routeSegmentId,
                capacityBucketId: b.id,
                palletQuantity: leg.palletQuantity,
              })),
            },
          },
        });
      }

      return shipment;
    });
  }

  // =========================================================================
  // 5. SHIPMENTS & SPLIT ALLOCATIONS (8 rich shipments across ALL statuses)
  // =========================================================================
  const shpVac1 = await ensureShipment({
    referenceCode: 'SHP-SEED-VAC1',
    externalShipmentId: 'ERP-SEED-VAC-001',
    customerName: 'Square Pharmaceuticals Cold Division',
    cargoType: 'VACCINES',
    originCode: 'DHK',
    destCode: 'CTG',
    tempMinC: 2,
    tempMaxC: 8,
    palletQuantity: 10,
    status: ShipmentStatus.AFFECTED,
    spoilageHoursFromNow: 2,
    createdMinutesAgo: 110,
    legs: [
      { truckCode: 'TRK-001', compLabel: 'CHILLED-A', palletQuantity: 10, status: AllocationStatus.AFFECTED },
    ],
  });

  // Real multi-truck atomic split shipment: 3p on TRK-002 + 5p on TRK-003 (leaves 11p & 13p free!)
  const shpSpl1 = await ensureShipment({
    referenceCode: 'SHP-SEED-SPL1',
    externalShipmentId: 'ERP-SEED-SPL-002',
    customerName: 'Incepta Biologics Ltd.',
    cargoType: 'VACCINES',
    originCode: 'DHK',
    destCode: 'CTG',
    tempMinC: 2,
    tempMaxC: 8,
    palletQuantity: 8,
    status: ShipmentStatus.CONFIRMED,
    spoilageHoursFromNow: 6,
    createdMinutesAgo: 72,
    legs: [
      { truckCode: 'TRK-002', compLabel: 'CHILLED-A', palletQuantity: 3, status: AllocationStatus.RESERVED },
      { truckCode: 'TRK-003', compLabel: 'CHILLED-A', palletQuantity: 5, status: AllocationStatus.RESERVED },
    ],
  });

  const shpSea1 = await ensureShipment({
    referenceCode: 'SHP-SEED-SEA1',
    externalShipmentId: 'ERP-SEED-SEA-003',
    customerName: 'Apex Marine Seafood Exports',
    cargoType: 'SEAFOOD',
    originCode: 'DHK',
    destCode: 'CTG',
    tempMinC: -22,
    tempMaxC: -18,
    palletQuantity: 12,
    status: ShipmentStatus.IN_TRANSIT,
    spoilageHoursFromNow: 12,
    createdMinutesAgo: 95,
    legs: [
      { truckCode: 'TRK-004', compLabel: 'FROZEN-A', palletQuantity: 12, status: AllocationStatus.IN_TRANSIT },
    ],
  });

  await ensureShipment({
    referenceCode: 'SHP-SEED-INS1',
    externalShipmentId: 'ERP-SEED-INS-004',
    customerName: 'Beximco Pharma Cold Chain',
    cargoType: 'INSULIN',
    originCode: 'DHK',
    destCode: 'CTG',
    tempMinC: 10,
    tempMaxC: 15,
    palletQuantity: 4,
    status: ShipmentStatus.IN_TRANSIT,
    spoilageHoursFromNow: 8,
    createdMinutesAgo: 60,
    legs: [
      { truckCode: 'TRK-002', compLabel: 'COOL-B', palletQuantity: 4, status: AllocationStatus.IN_TRANSIT },
    ],
  });

  await ensureShipment({
    referenceCode: 'SHP-SEED-AGR1',
    externalShipmentId: 'ERP-SEED-AGR-005',
    customerName: 'PRAN Agro Fresh Exports',
    cargoType: 'PRODUCE',
    originCode: 'DHK',
    destCode: 'KHL',
    tempMinC: 2,
    tempMaxC: 8,
    palletQuantity: 8,
    status: ShipmentStatus.CONFIRMED,
    spoilageHoursFromNow: 10,
    createdMinutesAgo: 50,
    legs: [
      { truckCode: 'TRK-006', compLabel: 'CHILLED-A', palletQuantity: 8, status: AllocationStatus.RESERVED },
    ],
  });

  // Historical RESCUED shipment showing RELEASED original leg + active isRescue: true leg
  const shpBio1 = await ensureShipment({
    referenceCode: 'SHP-SEED-BIO1',
    externalShipmentId: 'ERP-SEED-BIO-006',
    customerName: 'Renata Biologics Cold Hub',
    cargoType: 'VACCINES',
    originCode: 'DHK',
    destCode: 'SYL',
    tempMinC: 2,
    tempMaxC: 8,
    palletQuantity: 5,
    status: ShipmentStatus.RESCUED,
    spoilageHoursFromNow: 5,
    createdMinutesAgo: 165,
    legs: [
      { truckCode: 'TRK-003', compLabel: 'CHILLED-A', palletQuantity: 5, status: AllocationStatus.RELEASED },
      { truckCode: 'TRK-007', compLabel: 'CHILLED-A', palletQuantity: 5, status: AllocationStatus.RESERVED, isRescue: true },
    ],
  });

  await ensureShipment({
    referenceCode: 'SHP-SEED-CNL1',
    externalShipmentId: 'ERP-SEED-CNL-007',
    customerName: 'Aarong Dairy Logistics',
    cargoType: 'DAIRY',
    originCode: 'DHK',
    destCode: 'CTG',
    tempMinC: 2,
    tempMaxC: 8,
    palletQuantity: 3,
    status: ShipmentStatus.CANCELLED,
    spoilageHoursFromNow: 7,
    createdMinutesAgo: 140,
    legs: [
      { truckCode: 'TRK-003', compLabel: 'CHILLED-A', palletQuantity: 3, status: AllocationStatus.CANCELLED },
    ],
  });

  await syncBucketReservations();

  // =========================================================================
  // 6. TEMPERATURE READINGS (10 telemetry samples including excursion spike)
  // =========================================================================
  const existingReadingsCount = await prisma.temperatureReading.count();
  if (existingReadingsCount === 0) {
    await prisma.temperatureReading.createMany({
      data: [
        { truckId: trucks.get('TRK-001').id, compartment: 'CHILLED-A', temperatureC: 4.2, latitude: 23.75, longitude: 90.52, isAnomaly: false, recordedAt: minutesAgo(75) },
        { truckId: trucks.get('TRK-001').id, compartment: 'CHILLED-A', temperatureC: 6.1, latitude: 23.62, longitude: 90.80, isAnomaly: false, recordedAt: minutesAgo(45) },
        { truckId: trucks.get('TRK-001').id, compartment: 'CHILLED-A', temperatureC: 11.4, latitude: 23.51, longitude: 91.05, isAnomaly: true, recordedAt: minutesAgo(22) },
        { truckId: trucks.get('TRK-001').id, compartment: 'CHILLED-A', temperatureC: 15.8, latitude: 23.48, longitude: 91.15, isAnomaly: true, recordedAt: minutesAgo(14) },
        { truckId: trucks.get('TRK-002').id, compartment: 'CHILLED-A', temperatureC: 3.9, latitude: 23.51, longitude: 91.05, isAnomaly: false, recordedAt: minutesAgo(12) },
        { truckId: trucks.get('TRK-002').id, compartment: 'COOL-B', temperatureC: 12.1, latitude: 23.51, longitude: 91.05, isAnomaly: false, recordedAt: minutesAgo(11) },
        { truckId: trucks.get('TRK-003').id, compartment: 'CHILLED-A', temperatureC: 4.6, latitude: 23.62, longitude: 90.82, isAnomaly: false, recordedAt: minutesAgo(10) },
        { truckId: trucks.get('TRK-004').id, compartment: 'FROZEN-A', temperatureC: -20.8, latitude: 23.49, longitude: 91.12, isAnomaly: false, recordedAt: minutesAgo(9) },
        { truckId: trucks.get('TRK-006').id, compartment: 'CHILLED-A', temperatureC: 5.0, latitude: 24.82, longitude: 89.40, isAnomaly: false, recordedAt: minutesAgo(7) },
        { truckId: trucks.get('TRK-007').id, compartment: 'CHILLED-A', temperatureC: 4.1, latitude: 24.38, longitude: 91.22, isAnomaly: false, recordedAt: minutesAgo(5) },
      ],
    });
  }

  // =========================================================================
  // 7. DISRUPTIONS (1 ACTIVE awaiting HR approval + 1 RESOLVED historical)
  // =========================================================================
  let dsr1 = await prisma.disruption.findUnique({ where: { referenceCode: 'DSR-SEED-001' } });
  if (!dsr1) {
    dsr1 = await prisma.disruption.create({
      data: {
        referenceCode: 'DSR-SEED-001',
        truckId: trucks.get('TRK-001').id,
        type: DisruptionType.COOLING_FAILURE,
        severity: DisruptionSeverity.CRITICAL,
        status: DisruptionStatus.RESCUE_PROPOSED,
        summary: 'Reefer compressor failure near Cumilla bypass — compartment rose to 15.8°C (safe range 2..8°C)',
        currentLat: 23.48,
        currentLng: 91.15,
        observedTempC: 15.8,
        safeWindowMinutes: 95,
        version: 2,
        affectedPallets: 10,
        createdAt: minutesAgo(14),
      },
    });
  }

  let rpl1 = await prisma.rescuePlan.findUnique({ where: { referenceCode: 'RPL-SEED-001' } });
  if (!rpl1) {
    rpl1 = await prisma.rescuePlan.create({
      data: {
        disruptionId: dsr1.id,
        referenceCode: 'RPL-SEED-001',
        status: RescuePlanStatus.PENDING,
        algorithmVersion: 'local-deterministic-v1',
        aiExplanation:
          'Recommended rescue: TRK-002 (CHILLED-A) with score 91.4/100. Arrives in 27 min (68 min safety margin before vaccine spoilage deadline), 11/10 pallet snug fit, certified [1..8°C] exact containment on DHK-CTG corridor. Evaluated 5 compartment(s): 2 passed all deterministic safety checks, 3 rejected.',
        recommendedScore: 91.4,
        totalPallets: 10,
        createdAt: minutesAgo(13),
        candidates: {
          create: [
            {
              truckId: trucks.get('TRK-002').id,
              compartmentId: comps.get('TRK-002:CHILLED-A').id,
              journeyId: journeys.get('TRK-002').id,
              isEligible: true,
              isSelected: true,
              temperatureCompatible: true,
              routeCompatible: true,
              availablePallets: 11,
              requiredPallets: 10,
              distanceKm: 10.7,
              estimatedArrivalMin: 27,
              safeWindowMin: 95,
              etaScore: 82.95,
              capacityScore: 95.45,
              routeScore: 95.72,
              totalScore: 91.4,
              rationale:
                'Score 91.4/100 — arrives in 27 min (68 min safety margin), 10.7 km away, 11/10 pallet fit, certified [1..8°C] on DHK-CTG.',
            },
            {
              truckId: trucks.get('TRK-003').id,
              compartmentId: comps.get('TRK-003:CHILLED-A').id,
              journeyId: journeys.get('TRK-003').id,
              isEligible: true,
              isSelected: false,
              temperatureCompatible: true,
              routeCompatible: true,
              availablePallets: 13,
              requiredPallets: 10,
              distanceKm: 37.1,
              estimatedArrivalMin: 56,
              safeWindowMin: 95,
              etaScore: 64.63,
              capacityScore: 88.46,
              routeScore: 85.16,
              totalScore: 81.6,
              rationale:
                'Score 81.6/100 — arrives in 56 min (39 min safety margin), 37.1 km away, 13/10 pallet fit, certified [2..8°C] on DHK-CTG.',
            },
            {
              truckId: trucks.get('TRK-004').id,
              compartmentId: comps.get('TRK-004:FROZEN-A').id,
              journeyId: journeys.get('TRK-004').id,
              isEligible: false,
              isSelected: false,
              temperatureCompatible: false,
              routeCompatible: true,
              availablePallets: 12,
              requiredPallets: 10,
              distanceKm: 3.3,
              estimatedArrivalMin: 19,
              safeWindowMin: 95,
              rejectionReason:
                'Incompatible temp range: compartment [-25..-18°C] does not contain cargo [2..8°C]',
              rationale: 'REJECTED: Incompatible temp range',
            },
            {
              truckId: trucks.get('TRK-005').id,
              compartmentId: comps.get('TRK-005:CHILLED-A').id,
              journeyId: journeys.get('TRK-005').id,
              isEligible: false,
              isSelected: false,
              temperatureCompatible: true,
              routeCompatible: true,
              availablePallets: 4,
              requiredPallets: 10,
              distanceKm: 2.3,
              estimatedArrivalMin: 18,
              safeWindowMin: 95,
              rejectionReason:
                'Insufficient capacity: 4 available < 10 required pallets',
              rationale: 'REJECTED: Insufficient capacity',
            },
            {
              truckId: trucks.get('TRK-006').id,
              compartmentId: comps.get('TRK-006:CHILLED-A').id,
              journeyId: journeys.get('TRK-006').id,
              isEligible: false,
              isSelected: false,
              temperatureCompatible: true,
              routeCompatible: false,
              availablePallets: 12,
              requiredPallets: 10,
              distanceKm: 232.5,
              estimatedArrivalMin: 269,
              safeWindowMin: 95,
              rejectionReason:
                'Route DHK-KHL does not cover affected corridor; ETA 269 min exceeds cargo safe window (95 min)',
              rationale: 'REJECTED: Route mismatch & ETA exceeded',
            },
          ],
        },
        allocations: {
          create: [
            {
              shipmentId: shpVac1.id,
              truckId: trucks.get('TRK-002').id,
              journeyId: journeys.get('TRK-002').id,
              compartmentId: comps.get('TRK-002:CHILLED-A').id,
              palletQuantity: 10,
            },
          ],
        },
      },
    });
  }

  // Historical resolved disruption with DISPATCHED rescue plan, SUPERSEDED peer, and DispatchDecision
  let dsr2 = await prisma.disruption.findUnique({ where: { referenceCode: 'DSR-SEED-002' } });
  if (!dsr2) {
    dsr2 = await prisma.disruption.create({
      data: {
        referenceCode: 'DSR-SEED-002',
        truckId: trucks.get('TRK-003').id,
        type: DisruptionType.TRAFFIC_DELAY,
        severity: DisruptionSeverity.HIGH,
        status: DisruptionStatus.RESCUE_DISPATCHED,
        summary: 'Extended highway jam near Narsingdi risking 5 biologics pallets spoilage window',
        currentLat: 23.92,
        currentLng: 90.71,
        observedTempC: 7.4,
        safeWindowMinutes: 120,
        version: 3,
        affectedPallets: 5,
        createdAt: minutesAgo(155),
        resolvedAt: minutesAgo(132),
      },
    });
  }

  let rpl2 = await prisma.rescuePlan.findUnique({ where: { referenceCode: 'RPL-SEED-002' } });
  if (!rpl2) {
    rpl2 = await prisma.rescuePlan.create({
      data: {
        disruptionId: dsr2.id,
        referenceCode: 'RPL-SEED-002',
        status: RescuePlanStatus.DISPATCHED,
        algorithmVersion: 'local-deterministic-v1',
        aiExplanation:
          'Recommended rescue: TRK-007 (CHILLED-A) with score 88.2/100. Successfully dispatched by ops-manager-alice (v2 → v3); competing approval blocked with HTTP 409.',
        recommendedScore: 88.2,
        totalPallets: 5,
        createdAt: minutesAgo(150),
        candidates: {
          create: [
            {
              truckId: trucks.get('TRK-007').id,
              compartmentId: comps.get('TRK-007:CHILLED-A').id,
              journeyId: journeys.get('TRK-007').id,
              isEligible: true,
              isSelected: true,
              temperatureCompatible: true,
              routeCompatible: true,
              availablePallets: 16,
              requiredPallets: 5,
              distanceKm: 28.4,
              estimatedArrivalMin: 46,
              safeWindowMin: 120,
              etaScore: 77.0,
              capacityScore: 85.0,
              routeScore: 88.6,
              totalScore: 88.2,
              rationale: 'Selected & dispatched — 5 biologics pallets rescued safely.',
            },
          ],
        },
        allocations: {
          create: [
            {
              shipmentId: shpBio1.id,
              truckId: trucks.get('TRK-007').id,
              journeyId: journeys.get('TRK-007').id,
              compartmentId: comps.get('TRK-007:CHILLED-A').id,
              palletQuantity: 5,
            },
          ],
        },
      },
      include: { candidates: true },
    });

    await prisma.dispatchDecision.create({
      data: {
        rescuePlanId: rpl2.id,
        disruptionId: dsr2.id,
        dispatcherRef: 'ops-manager-alice',
        decision: DispatchDecisionType.APPROVE,
        expectedVersion: 2,
        resultingVersion: 3,
        overrideReason: 'Confirmed standby crew at Sylhet junction',
        selectedCandidateId: rpl2.candidates[0]?.id,
        createdAt: minutesAgo(132),
      },
    });
  }

  // Competing superseded plan for DSR-SEED-002 (shows partial unique index safety!)
  const rpl2b = await prisma.rescuePlan.findUnique({ where: { referenceCode: 'RPL-SEED-002B' } });
  if (!rpl2b) {
    await prisma.rescuePlan.create({
      data: {
        disruptionId: dsr2.id,
        referenceCode: 'RPL-SEED-002B',
        status: RescuePlanStatus.SUPERSEDED,
        algorithmVersion: 'local-deterministic-v1',
        aiExplanation: 'Superseded automatically when RPL-SEED-002 won the optimistic version lock (v2 → v3).',
        recommendedScore: 79.5,
        totalPallets: 5,
        createdAt: minutesAgo(148),
      },
    });
  }

  // =========================================================================
  // 8. IDEMPOTENCY KEYS & WEBHOOK EVENTS (deduplication tables populated)
  // =========================================================================
  const idemSamples = [
    {
      scope: 'POST:/api/v1/bookings',
      key: 'erp-seed-vac-001',
      payload: { externalShipmentId: 'ERP-SEED-VAC-001', palletQuantity: 10 },
      response: { id: shpVac1.id, referenceCode: 'SHP-SEED-VAC1', status: 'CONFIRMED' },
    },
    {
      scope: 'POST:/api/v1/bookings',
      key: 'erp-seed-spl-002',
      payload: { externalShipmentId: 'ERP-SEED-SPL-002', palletQuantity: 8, allowSplit: true },
      response: { id: shpSpl1.id, referenceCode: 'SHP-SEED-SPL1', isSplitShipment: true },
    },
    {
      scope: 'POST:/api/v1/bookings',
      key: 'erp-seed-sea-003',
      payload: { externalShipmentId: 'ERP-SEED-SEA-003', palletQuantity: 12 },
      response: { id: shpSea1.id, referenceCode: 'SHP-SEED-SEA1', status: 'CONFIRMED' },
    },
  ];

  for (const s of idemSamples) {
    await prisma.idempotencyKey.upsert({
      where: { scope_key: { scope: s.scope, key: s.key } },
      update: {},
      create: {
        scope: s.scope,
        key: s.key,
        requestHash: sha256(s.payload),
        status: IdempotencyStatus.COMPLETED,
        responseStatus: 201,
        responseBody: s.response,
      },
    });
  }

  const webhookSamples = [
    {
      provider: 'sensitech-iot',
      externalEventId: 'evt-seed-temp-001',
      eventType: 'IOT_TEMPERATURE',
      payload: { truckCode: 'TRK-001', compartment: 'CHILLED-A', temperatureC: 15.8 },
      status: WebhookStatus.PROCESSED,
      resultRefId: dsr1.id,
      processedAt: minutesAgo(14),
    },
    {
      provider: 'fleet-telematics',
      externalEventId: 'evt-seed-delay-002',
      eventType: 'TRUCKING_DISRUPTION',
      payload: { truckCode: 'TRK-003', type: 'TRAFFIC_DELAY', safeWindowMinutes: 120 },
      status: WebhookStatus.PROCESSED,
      resultRefId: dsr2.id,
      processedAt: minutesAgo(155),
    },
    {
      provider: 'sensitech-iot',
      externalEventId: 'evt-seed-ok-003',
      eventType: 'IOT_TEMPERATURE',
      payload: { truckCode: 'TRK-002', compartment: 'CHILLED-A', temperatureC: 3.9 },
      status: WebhookStatus.PROCESSED,
      resultRefId: null,
      processedAt: minutesAgo(12),
    },
  ];

  for (const w of webhookSamples) {
    await prisma.webhookEvent.upsert({
      where: {
        provider_externalEventId: {
          provider: w.provider,
          externalEventId: w.externalEventId,
        },
      },
      update: {},
      create: w,
    });
  }

  // =========================================================================
  // 9. IMMUTABLE AUDIT LOGS (10 rich operational records)
  // =========================================================================
  const existingAudits = await prisma.auditLog.count();
  if (existingAudits === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          actorRef: 'ERP-SEED-BIO-006',
          action: 'BOOKING_CONFIRMED',
          entityType: 'SHIPMENT',
          entityId: shpBio1.id,
          metadata: { palletQuantity: 5, corridor: 'DHK-SYL', cargoType: 'VACCINES' },
          createdAt: minutesAgo(165),
        },
        {
          actorRef: 'fleet-telematics',
          action: 'DISRUPTION_CREATED',
          entityType: 'DISRUPTION',
          entityId: dsr2.id,
          metadata: { truckCode: 'TRK-003', type: 'TRAFFIC_DELAY', affectedPallets: 5 },
          createdAt: minutesAgo(155),
        },
        {
          actorRef: 'auto-triage',
          action: 'RESCUE_PLAN_GENERATED',
          entityType: 'RESCUE_PLAN',
          entityId: rpl2.id,
          metadata: { recommendedTruck: 'TRK-007', recommendedScore: 88.2, eligible: 1 },
          createdAt: minutesAgo(150),
        },
        {
          actorRef: 'ops-manager-alice',
          action: 'RESCUE_PLAN_APPROVED',
          entityType: 'RESCUE_PLAN',
          entityId: rpl2.id,
          metadata: { expectedVersion: 2, resultingVersion: 3, rescuedPallets: 5, rescueTruckCode: 'TRK-007' },
          createdAt: minutesAgo(132),
        },
        {
          actorRef: 'ops-manager-bob',
          action: 'RESCUE_DISPATCH_CONFLICT',
          entityType: 'RESCUE_PLAN',
          entityId: rpl2.id,
          metadata: { expectedVersion: 2, currentVersion: 3, code: 'RESCUE_PLAN_CONFLICT', message: 'Already resolved by ops-manager-alice' },
          createdAt: minutesAgo(132),
        },
        {
          actorRef: 'operator',
          action: 'BOOKING_CANCELLED',
          entityType: 'SHIPMENT',
          entityId: 'SHP-SEED-CNL1',
          metadata: { reason: 'ERP order cancelled before dispatch', releasedPallets: 3 },
          createdAt: minutesAgo(125),
        },
        {
          actorRef: 'ERP-SEED-VAC-001',
          action: 'BOOKING_CONFIRMED',
          entityType: 'SHIPMENT',
          entityId: shpVac1.id,
          metadata: { palletQuantity: 10, truckCode: 'TRK-001', tempRange: '2..8C' },
          createdAt: minutesAgo(110),
        },
        {
          actorRef: 'ERP-SEED-SPL-002',
          action: 'SPLIT_BOOKING_CONFIRMED',
          entityType: 'SHIPMENT',
          entityId: shpSpl1.id,
          metadata: { palletQuantity: 8, legs: 2, split: [{ truck: 'TRK-002', pallets: 3 }, { truck: 'TRK-003', pallets: 5 }] },
          createdAt: minutesAgo(72),
        },
        {
          actorRef: 'sensitech-iot',
          action: 'DISRUPTION_CREATED',
          entityType: 'DISRUPTION',
          entityId: dsr1.id,
          metadata: { truckCode: 'TRK-001', type: 'COOLING_FAILURE', observedTempC: 15.8, affectedPallets: 10 },
          createdAt: minutesAgo(14),
        },
        {
          actorRef: 'auto-triage',
          action: 'RESCUE_PLAN_GENERATED',
          entityType: 'RESCUE_PLAN',
          entityId: rpl1.id,
          metadata: { recommendedTruck: 'TRK-002', recommendedScore: 91.4, eligibleCandidates: 2, rejectedCandidates: 3 },
          createdAt: minutesAgo(13),
        },
      ],
    });
  }

  // =========================================================================
  // 10. TRANSACTIONAL OUTBOX EVENTS (mix of PUBLISHED and PENDING)
  // =========================================================================
  const existingOutbox = await prisma.outboxEvent.count();
  if (existingOutbox === 0) {
    await prisma.outboxEvent.createMany({
      data: [
        {
          eventType: 'booking.confirmed',
          aggregateId: shpSea1.id,
          payload: { referenceCode: 'SHP-SEED-SEA1', truckCode: 'TRK-004', pallets: 12 },
          attempts: 1,
          createdAt: minutesAgo(95),
          publishedAt: minutesAgo(94),
        },
        {
          eventType: 'booking.confirmed',
          aggregateId: shpSpl1.id,
          payload: { referenceCode: 'SHP-SEED-SPL1', isSplitShipment: true, pallets: 8 },
          attempts: 1,
          createdAt: minutesAgo(72),
          publishedAt: minutesAgo(71),
        },
        {
          eventType: 'rescue.dispatched',
          aggregateId: rpl2.id,
          payload: { rescuePlanRef: 'RPL-SEED-002', rescueTruckCode: 'TRK-007', rescuedPallets: 5, dispatcherRef: 'ops-manager-alice' },
          attempts: 1,
          createdAt: minutesAgo(132),
          publishedAt: minutesAgo(131),
        },
        {
          eventType: 'truck.status.changed',
          aggregateId: trucks.get('TRK-001').id,
          payload: { truckCode: 'TRK-001', previousStatus: 'ACTIVE', status: 'DISRUPTED' },
          attempts: 1,
          createdAt: minutesAgo(14),
          publishedAt: minutesAgo(13),
        },
        {
          eventType: 'disruption.created',
          aggregateId: dsr1.id,
          payload: { referenceCode: 'DSR-SEED-001', truckCode: 'TRK-001', severity: 'CRITICAL', observedTempC: 15.8 },
          attempts: 1,
          createdAt: minutesAgo(14),
          publishedAt: null, // Visible under "Pending only" filter until BullMQ worker runs
        },
        {
          eventType: 'rescue.plan.generated',
          aggregateId: rpl1.id,
          payload: { referenceCode: 'RPL-SEED-001', recommendedTruck: 'TRK-002', recommendedScore: 91.4 },
          attempts: 0,
          createdAt: minutesAgo(13),
          publishedAt: null,
        },
        {
          eventType: 'capacity.updated',
          aggregateId: shpSpl1.id,
          payload: { reason: 'booking.confirmed', truckCodes: ['TRK-002', 'TRK-003'] },
          attempts: 0,
          createdAt: minutesAgo(12),
          publishedAt: null,
        },
      ],
    });
  }

  console.log('Seed complete! Populated every domain table:');
  console.log('  - 3 temperature zones (FROZEN, CHILLED, COOL)');
  console.log('  - 6 hubs, 3 multi-segment routes (DHK-CTG, DHK-SYL, DHK-KHL)');
  console.log('  - 7 trucks (TRK-001 DISRUPTED, TRK-002..TRK-007 ACTIVE) + capacity buckets');
  console.log('  - 7 shipments (AFFECTED, SPLIT CONFIRMED, IN_TRANSIT, RESCUED, CANCELLED)');
  console.log('  - 10 temperature readings, 3 idempotency keys, 3 webhook events');
  console.log('  - 2 disruptions (DSR-SEED-001 active w/ PENDING plan + 5 candidates, DSR-SEED-002 resolved w/ decision)');
  console.log('  - 10 audit logs (incl. RESCUE_DISPATCH_CONFLICT) & 7 outbox events (4 published, 3 pending)');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
