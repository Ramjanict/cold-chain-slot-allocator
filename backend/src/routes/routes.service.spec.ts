import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { JourneyStatus } from '@prisma/client';
import { RoutesService } from './routes.service';
import { JourneyOverlapException } from '../common/exceptions/domain.exceptions';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';

describe('RoutesService.createJourney overlap protection', () => {
  const truckId = '11111111-1111-1111-1111-111111111111';
  const routeId = '22222222-2222-2222-2222-222222222222';
  const baseTruck = {
    id: truckId,
    code: 'TRK-001',
    compartments: [{ id: 'comp-1', palletCapacity: 20 }],
  };
  const baseRoute = {
    id: routeId,
    code: 'DHK-CTG',
    name: 'Dhaka to Chattogram',
    segments: [{ id: 'seg-1', sequence: 1 }],
  };

  function makeMocks(overlappingJourney: any = null) {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      truckJourney: {
        findFirst: jest.fn().mockResolvedValue(overlappingJourney),
        create: jest.fn().mockResolvedValue({ id: 'j-new' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'j-new' }),
      },
      capacityBucket: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const prisma = {
      truck: { findUnique: jest.fn().mockResolvedValue(baseTruck) },
      route: { findUnique: jest.fn().mockResolvedValue(baseRoute) },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    } as unknown as PrismaService;

    const audit = {
      recordAudit: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return { service: new RoutesService(prisma, audit), tx, audit };
  }

  it('rejects arrivalAt <= departureAt with BadRequestException', async () => {
    const { service } = makeMocks();
    await expect(
      service.createJourney({
        truckId,
        routeId,
        departureAt: '2026-12-22T12:00:00.000Z',
        arrivalAt: '2026-12-22T12:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('acquires a truck row lock and throws JourneyOverlapException on overlapping active journey', async () => {
    const { service, tx } = makeMocks({
      id: 'j-existing',
      status: JourneyStatus.IN_TRANSIT,
      departureAt: new Date('2026-12-22T08:00:00.000Z'),
      arrivalAt: new Date('2026-12-22T14:00:00.000Z'),
      route: { code: 'DHK-CTG', name: 'Dhaka to Chattogram' },
    });

    await expect(
      service.createJourney({
        truckId,
        routeId,
        departureAt: '2026-12-22T10:00:00.000Z',
        arrivalAt: '2026-12-22T16:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(JourneyOverlapException);

    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.truckJourney.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          truckId,
          status: {
            in: [
              JourneyStatus.SCHEDULED,
              JourneyStatus.IN_TRANSIT,
              JourneyStatus.DISRUPTED,
            ],
          },
          departureAt: { lt: new Date('2026-12-22T16:00:00.000Z') },
          arrivalAt: { gt: new Date('2026-12-22T10:00:00.000Z') },
        }),
      }),
    );
    expect(tx.truckJourney.create).not.toHaveBeenCalled();
  });

  it('allows creating a non-overlapping active journey and initializes capacity buckets', async () => {
    const { service, tx, audit } = makeMocks(null);

    const result = await service.createJourney({
      truckId,
      routeId,
      departureAt: '2026-12-22T14:00:00.000Z',
      arrivalAt: '2026-12-22T20:00:00.000Z',
    });

    expect(result).toEqual({ id: 'j-new' });
    expect(tx.truckJourney.create).toHaveBeenCalledTimes(1);
    expect(tx.capacityBucket.createMany).toHaveBeenCalledTimes(1);
    expect(audit.recordAudit).toHaveBeenCalledTimes(1);
  });

  it('skips overlap check for historical COMPLETED or CANCELLED journeys', async () => {
    const { service, tx } = makeMocks({ id: 'j-existing' });

    await service.createJourney({
      truckId,
      routeId,
      status: JourneyStatus.COMPLETED,
      departureAt: '2026-12-22T08:00:00.000Z',
      arrivalAt: '2026-12-22T14:00:00.000Z',
    });

    expect(tx.truckJourney.findFirst).not.toHaveBeenCalled();
    expect(tx.truckJourney.create).toHaveBeenCalledTimes(1);
  });
});

describe('RoutesService.createRoute and createHub validation', () => {
  const hubA = '11111111-1111-1111-1111-111111111111';
  const hubB = '22222222-2222-2222-2222-222222222222';
  const hubC = '33333333-3333-3333-3333-333333333333';

  function makeService(existingRoute: any = null, existingHub: any = null) {
    const prisma = {
      route: {
        findFirst: jest.fn().mockResolvedValue(existingRoute),
        create: jest.fn().mockResolvedValue({ id: 'route-new', code: 'SYL-BGR' }),
      },
      hub: {
        findFirst: jest.fn().mockResolvedValue(existingHub),
        create: jest.fn().mockResolvedValue({ id: 'hub-new', code: 'RJS' }),
      },
    } as unknown as PrismaService;
    const audit = {} as AuditService;
    return { service: new RoutesService(prisma, audit), prisma };
  }

  it('rejects non-contiguous segments', async () => {
    const { service } = makeService();
    await expect(
      service.createRoute({
        code: 'SYL-BGR',
        name: 'Broken Route',
        originHubId: hubA,
        destinationHubId: hubC,
        segments: [
          { fromHubId: hubA, toHubId: hubB, sequence: 1, distanceKm: 100, estimatedMin: 120 },
          { fromHubId: hubA, toHubId: hubC, sequence: 2, distanceKm: 100, estimatedMin: 120 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects duplicate route corridor code', async () => {
    const { service } = makeService({ id: 'r-existing', code: 'SYL-BGR' });
    await expect(
      service.createRoute({
        code: 'syl-bgr',
        name: 'Sylhet to Bogura',
        originHubId: hubA,
        destinationHubId: hubC,
        segments: [
          { fromHubId: hubA, toHubId: hubB, sequence: 1, distanceKm: 100, estimatedMin: 120 },
          { fromHubId: hubB, toHubId: hubC, sequence: 2, distanceKm: 150, estimatedMin: 180 },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates a valid multi-segment corridor with computed total distance', async () => {
    const { service, prisma } = makeService();
    await service.createRoute({
      code: ' syl-bgr ',
      name: ' Sylhet → Dhaka → Bogura Corridor ',
      originHubId: hubA,
      destinationHubId: hubC,
      segments: [
        { fromHubId: hubA, toHubId: hubB, sequence: 1, distanceKm: 240, estimatedMin: 260 },
        { fromHubId: hubB, toHubId: hubC, sequence: 2, distanceKm: 190, estimatedMin: 210 },
      ],
    });
    expect(prisma.route.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code: 'SYL-BGR',
          totalDistanceKm: 430,
        }),
      }),
    );
  });

  it('rejects duplicate hub code', async () => {
    const { service } = makeService(null, { id: 'h-existing', code: 'RJS' });
    await expect(
      service.createHub({
        code: 'rjs',
        name: 'Rajshahi Hub',
        city: 'Rajshahi',
        latitude: 24.3745,
        longitude: 88.6042,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('RoutesService.deleteRoute', () => {
  const routeId = '44444444-4444-4444-4444-444444444444';

  function makeMocks(existingRoute: any, journeyCount = 0) {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      route: {
        findUnique: jest.fn().mockResolvedValue(existingRoute),
        delete: jest.fn().mockResolvedValue(existingRoute),
      },
      truckJourney: {
        count: jest.fn().mockResolvedValue(journeyCount),
      },
      outboxEvent: {
        create: jest.fn().mockResolvedValue({ id: 'evt-1' }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    } as unknown as PrismaService;
    const audit = {
      recordAudit: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return { service: new RoutesService(prisma, audit), tx, audit };
  }

  it('throws NotFoundException when route does not exist', async () => {
    const { service } = makeMocks(null);
    await expect(service.deleteRoute(routeId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects deleting a route referenced by truck journeys with 409 Conflict', async () => {
    const { service, tx } = makeMocks(
      { id: routeId, code: 'DHK-CTG', name: 'Dhaka to CTG', segments: [{ id: 's1' }] },
      2,
    );
    await expect(service.deleteRoute(routeId)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.route.delete).not.toHaveBeenCalled();
  });

  it('deletes an unused route and records audit + outbox events', async () => {
    const { service, tx, audit } = makeMocks(
      { id: routeId, code: 'SYL-BGR', name: 'Sylhet to Bogura', segments: [{ id: 's1' }, { id: 's2' }] },
      0,
    );
    const res = await service.deleteRoute(routeId);
    expect(res).toEqual({ id: routeId, code: 'SYL-BGR', deleted: true });
    expect(tx.route.delete).toHaveBeenCalledWith({ where: { id: routeId } });
    expect(audit.recordAudit).toHaveBeenCalledTimes(1);
    expect(tx.outboxEvent.create).toHaveBeenCalledTimes(1);
  });
});
