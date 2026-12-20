import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import {
  AllocationStatus,
  JourneyStatus,
  PrismaClient,
  ShipmentStatus,
  TruckStatus,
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

async function main() {
  console.log('Seeding cold-chain database (idempotent)...');

  // 1. Temperature Zones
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
      description: 'Sensitive pharmaceuticals and confectionery',
    },
  });

  // 2. Regional Hubs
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

  // 3. Multi-segment Routes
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
          {
            fromHubId: hubs.get('DHK')!.id,
            toHubId: hubs.get('CML')!.id,
            sequence: 1,
            distanceKm: 98,
            estimatedMin: 110,
          },
          {
            fromHubId: hubs.get('CML')!.id,
            toHubId: hubs.get('CTG')!.id,
            sequence: 2,
            distanceKm: 150,
            estimatedMin: 165,
          },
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
          {
            fromHubId: hubs.get('DHK')!.id,
            toHubId: hubs.get('SYL')!.id,
            sequence: 1,
            distanceKm: 240,
            estimatedMin: 260,
          },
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
          {
            fromHubId: hubs.get('DHK')!.id,
            toHubId: hubs.get('BGR')!.id,
            sequence: 1,
            distanceKm: 190,
            estimatedMin: 210,
          },
          {
            fromHubId: hubs.get('BGR')!.id,
            toHubId: hubs.get('KHL')!.id,
            sequence: 2,
            distanceKm: 170,
            estimatedMin: 190,
          },
        ],
      },
    },
    include: { segments: { orderBy: { sequence: 'asc' } } },
  });

  // 4. Refrigerated Fleet (designed to showcase ALL 4 business scenarios!)
  const truckSpecs = [
    {
      code: 'TRK-001',
      registrationNumber: 'DM-TA-11-2001',
      carrierName: 'Bengal Cold Express',
      lat: 23.48,
      lng: 91.15, // Near Cumilla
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
      lat: 23.51,
      lng: 91.05, // Very close to TRK-001 -> ideal rescue candidate #1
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
      lat: 23.62,
      lng: 90.82, // Slightly further -> ideal eligible backup candidate #2
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 18 },
      ],
    },
    {
      code: 'TRK-004',
      registrationNumber: 'DM-TA-11-2004',
      carrierName: 'Cox Seafood Reefers',
      lat: 23.49,
      lng: 91.12, // Very close, BUT frozen only -> MUST be rejected for chilled cargo!
      route: routeDhkCtg,
      compartments: [
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 24 },
      ],
    },
    {
      code: 'TRK-005',
      registrationNumber: 'DM-TA-11-2005',
      carrierName: 'Delta Pharma Carriers',
      lat: 23.47,
      lng: 91.17, // Close & compatible temp, BUT small capacity (4 pallets) -> rejected for 10-pallet rescue!
      route: routeDhkCtg,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 4 },
      ],
    },
    {
      code: 'TRK-006',
      registrationNumber: 'DM-TA-11-2006',
      carrierName: 'NorthStar Agro Cold',
      lat: 24.82,
      lng: 89.40, // Wrong corridor (DHK-KHL) -> rejected for route mismatch!
      route: routeDhkKhl,
      compartments: [
        { zoneId: chilled.id, label: 'CHILLED-A', minTempC: 2, maxTempC: 8, palletCapacity: 20 },
        { zoneId: frozen.id, label: 'FROZEN-A', minTempC: -25, maxTempC: -18, palletCapacity: 16 },
      ],
    },
  ];

  const createdTrucks = new Map<string, any>();

  for (const spec of truckSpecs) {
    let truck = await prisma.truck.findUnique({
      where: { code: spec.code },
      include: { compartments: true, journeys: { include: { capacityBuckets: true } } },
    });

    if (!truck) {
      truck = await prisma.truck.create({
        data: {
          code: spec.code,
          registrationNumber: spec.registrationNumber,
          carrierName: spec.carrierName,
          status: TruckStatus.ACTIVE,
          currentLat: spec.lat,
          currentLng: spec.lng,
          avgSpeedKmh: 55,
          compartments: {
            create: spec.compartments,
          },
        },
        include: { compartments: true, journeys: { include: { capacityBuckets: true } } },
      });
    }

    if (truck.journeys.length === 0) {
      const now = new Date();
      const arrival = new Date(now.getTime() + 5 * 60 * 60 * 1000);
      const journey = await prisma.truckJourney.create({
        data: {
          truckId: truck.id,
          routeId: spec.route.id,
          status: JourneyStatus.IN_TRANSIT,
          currentSeq: 1,
          departureAt: now,
          arrivalAt: arrival,
        },
      });

      const buckets = [];
      for (const seg of spec.route.segments) {
        for (const comp of truck.compartments) {
          buckets.push({
            journeyId: journey.id,
            routeSegmentId: seg.id,
            compartmentId: comp.id,
            totalPallets: comp.palletCapacity,
            reservedPallets: 0,
          });
        }
      }
      await prisma.capacityBucket.createMany({ data: buckets, skipDuplicates: true });
    }

    createdTrucks.set(spec.code, truck);
  }

  // 5. Seed one initial high-value vaccine shipment on TRK-001 (10 chilled pallets)
  // so triggering a cooling failure webhook on TRK-001 immediately produces a rich rescue plan!
  const existingSeedShipment = await prisma.shipment.findUnique({
    where: { referenceCode: 'SHP-SEED-VAC1' },
  });

  if (!existingSeedShipment) {
    const trk1 = await prisma.truck.findUnique({
      where: { code: 'TRK-001' },
      include: {
        compartments: true,
        journeys: { include: { capacityBuckets: true } },
      },
    });
    const chilledComp = trk1?.compartments.find((c) => c.label === 'CHILLED-A');
    const journey = trk1?.journeys[0];

    if (trk1 && chilledComp && journey) {
      const buckets = journey.capacityBuckets.filter(
        (b) => b.compartmentId === chilledComp.id,
      );

      await prisma.$transaction(async (tx) => {
        const shipment = await tx.shipment.create({
          data: {
            referenceCode: 'SHP-SEED-VAC1',
            externalShipmentId: 'ERP-SEED-VAC-001',
            customerName: 'Square Pharmaceuticals Cold Division',
            cargoType: 'VACCINES',
            originHubId: hubs.get('DHK')!.id,
            destinationHubId: hubs.get('CTG')!.id,
            tempMinC: 2,
            tempMaxC: 8,
            palletQuantity: 10,
            allowSplit: true,
            spoilageDeadlineAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
            status: ShipmentStatus.IN_TRANSIT,
          },
        });

        await tx.bookingAllocation.create({
          data: {
            shipmentId: shipment.id,
            journeyId: journey.id,
            compartmentId: chilledComp.id,
            palletQuantity: 10,
            status: AllocationStatus.IN_TRANSIT,
            isRescue: false,
            segments: {
              create: buckets.map((b) => ({
                routeSegmentId: b.routeSegmentId,
                capacityBucketId: b.id,
                palletQuantity: 10,
              })),
            },
          },
        });

        for (const b of buckets) {
          await tx.capacityBucket.update({
            where: { id: b.id },
            data: { reservedPallets: 10 },
          });
        }
      });
    }
  }

  console.log(
    `Seed complete: 3 zones, ${hubDefs.length} hubs, 3 routes (${routeDhkCtg.code}, ${routeDhkSyl.code}, ${routeDhkKhl.code}), ${truckSpecs.length} trucks, 1 active vaccine shipment on TRK-001.`,
  );
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
