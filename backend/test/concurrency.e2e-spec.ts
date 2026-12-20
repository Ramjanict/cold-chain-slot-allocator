import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/database/prisma.service';

/**
 * REAL POSTGRESQL CONCURRENCY & BUSINESS CORRECTNESS E2E SUITE
 * Covers all 4 core business problems mandated by the RajTech brief:
 *  1. Flash-surge overselling (50 concurrent requests for 1 remaining pallet)
 *  2. Atomic split-shipment success & full rollback on partial failure
 *  3. Duplicate ERP retries (same Idempotency-Key x5) & payload mismatch (409)
 *  4. Duplicate IoT temperature webhook storms -> single disruption
 *  5. Conflicting simultaneous dispatcher approvals -> 1 wins (200), 1 loses (409)
 */
describe('Cold-Chain Concurrency & Resilience E2E (Real PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dhkId: string;
  let ctgId: string;
  let trk1Id: string;
  let trk2Id: string;
  let trk3Id: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
    const hubs = await prisma.hub.findMany();
    dhkId = hubs.find((h) => h.code === 'DHK')!.id;
    ctgId = hubs.find((h) => h.code === 'CTG')!.id;
    const trucks = await prisma.truck.findMany();
    trk1Id = trucks.find((t) => t.code === 'TRK-001')!.id;
    trk2Id = trucks.find((t) => t.code === 'TRK-002')!.id;
    trk3Id = trucks.find((t) => t.code === 'TRK-003')!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. prevents overselling under 50 concurrent bookings for the last 1 chilled pallet', async () => {
    const trk5 = await prisma.truck.findUnique({
      where: { code: 'TRK-005' },
      include: { compartments: true, journeys: { include: { capacityBuckets: true } } },
    });
    const comp = trk5!.compartments[0];
    const journey = trk5!.journeys[0];

    // Force TRK-005 to have exactly 1 pallet left
    await prisma.capacityBucket.updateMany({
      where: { journeyId: journey.id, compartmentId: comp.id },
      data: { reservedPallets: comp.palletCapacity - 1 },
    });

    const requests = Array.from({ length: 50 }, (_, idx) =>
      request(app.getHttpServer())
        .post('/api/v1/bookings')
        .set('Idempotency-Key', `flash-surge-${Date.now()}-${idx}`)
        .send({
          customerName: `Burst Client ${idx}`,
          cargoType: 'VACCINES',
          originHubId: dhkId,
          destinationHubId: ctgId,
          tempMinC: 2,
          tempMaxC: 8,
          palletQuantity: 1,
          explicitAllocations: [
            { journeyId: journey.id, compartmentId: comp.id, palletQuantity: 1 },
          ],
        }),
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(49);

    const finalBuckets = await prisma.capacityBucket.findMany({
      where: { journeyId: journey.id, compartmentId: comp.id },
    });
    for (const b of finalBuckets) {
      expect(b.reservedPallets).toBe(b.totalPallets);
    }
  });

  it('2. atomically rolls back Leg A when Leg B fails in a split shipment', async () => {
    const trk2 = await prisma.truck.findUnique({
      where: { id: trk2Id },
      include: { compartments: true, journeys: { include: { capacityBuckets: true } } },
    });
    const trk3 = await prisma.truck.findUnique({
      where: { id: trk3Id },
      include: { compartments: true, journeys: { include: { capacityBuckets: true } } },
    });

    const trk2Chilled = trk2!.compartments.find((c) => c.label === 'CHILLED-A')!;
    const trk3Chilled = trk3!.compartments.find((c) => c.label === 'CHILLED-A')!;
    const beforeBuckets = await prisma.capacityBucket.findMany({
      where: { journeyId: trk2!.journeys[0].id, compartmentId: trk2Chilled.id },
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .send({
        customerName: 'Rollback Check Pharma',
        cargoType: 'INSULIN',
        originHubId: dhkId,
        destinationHubId: ctgId,
        tempMinC: 2,
        tempMaxC: 8,
        palletQuantity: 50,
        explicitAllocations: [
          { journeyId: trk2!.journeys[0].id, compartmentId: trk2Chilled.id, palletQuantity: 4 },
          { journeyId: trk3!.journeys[0].id, compartmentId: trk3Chilled.id, palletQuantity: 46 }, // exceeds capacity!
        ],
      });

    expect(res.status).toBe(409);

    const afterBuckets = await prisma.capacityBucket.findMany({
      where: { journeyId: trk2!.journeys[0].id, compartmentId: trk2Chilled.id },
    });
    expect(afterBuckets.map((b) => b.reservedPallets)).toEqual(
      beforeBuckets.map((b) => b.reservedPallets),
    );
  });

  it('3. deduplicates 5 concurrent retries with the same Idempotency-Key and rejects mismatched payloads', async () => {
    const key = `idem-retry-${Date.now()}`;
    const payload = {
      customerName: 'Retry Storm ERP',
      cargoType: 'DAIRY',
      originHubId: dhkId,
      destinationHubId: ctgId,
      tempMinC: 2,
      tempMaxC: 8,
      palletQuantity: 1,
    };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .post('/api/v1/bookings')
          .set('Idempotency-Key', key)
          .send(payload),
      ),
    );

    const uniqueShipmentIds = new Set(responses.map((r) => r.body.data.id));
    expect(responses.every((r) => r.status === 201 && r.body.success === true)).toBe(true);
    expect(uniqueShipmentIds.size).toBe(1);

    const mismatch = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Idempotency-Key', key)
      .send({ ...payload, palletQuantity: 2 });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.code).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
  });

  it('4. deduplicates duplicate IoT temperature alerts and resolves competing dispatcher approvals atomically', async () => {
    const eventId = `iot-storm-${Date.now()}`;
    const alertPayload = {
      provider: 'sensitech-iot',
      externalEventId: eventId,
      truckId: trk1Id,
      compartment: 'CHILLED-A',
      temperatureC: 16.4,
      safeWindowMinutes: 120,
    };

    const webhookResponses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app.getHttpServer())
          .post('/api/v1/webhooks/iot/temperature')
          .send(alertPayload),
      ),
    );

    const nonDupes = webhookResponses.filter((r) => r.body.data.deduplicated === false);
    const dupes = webhookResponses.filter((r) => r.body.data.deduplicated === true);
    expect(nonDupes.length).toBe(1);
    expect(dupes.length).toBe(3);

    const disruption = nonDupes[0].body.data.disruption;
    const planA = nonDupes[0].body.data.rescuePlan;
    expect(planA).toBeTruthy();

    // Generate a competing rescue plan B at the same disruption
    const planBRes = await request(app.getHttpServer())
      .post(`/api/v1/disruptions/${disruption.id}/rescue-plans`)
      .send();
    expect(planBRes.status).toBe(201);
    const currentVersion = planBRes.body.data.disruptionVersion;

    // Fire TWO simultaneous dispatcher approvals with the exact same version!
    const [dispA, dispB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/rescue-plans/${planA.id}/approve`)
        .send({ expectedVersion: currentVersion, dispatcherRef: 'dispatcher-alice' }),
      request(app.getHttpServer())
        .post(`/api/v1/rescue-plans/${planBRes.body.data.id}/approve`)
        .send({ expectedVersion: currentVersion, dispatcherRef: 'dispatcher-bob' }),
    ]);

    const statuses = [dispA.status, dispB.status].sort();
    expect(statuses).toEqual([200, 409]);
  });
});
