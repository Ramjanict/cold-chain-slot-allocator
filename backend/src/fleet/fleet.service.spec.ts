import { ConflictException } from '@nestjs/common';
import { FleetService } from './fleet.service';
import type { PrismaService } from '../database/prisma.service';
import type { AuditService } from '../audit/audit.service';

describe('FleetService.createTruck uniqueness', () => {
  const baseDto = {
    code: 'TRK-009',
    registrationNumber: 'DM-TA-11-2009',
    carrierName: 'Jamuna Cold Logistics',
    compartments: [
      {
        zoneId: 'zone-chilled',
        label: 'CHILLED-A',
        minTempC: 2,
        maxTempC: 8,
        palletCapacity: 16,
      },
    ],
  };

  function makeService(mocks: {
    existingCode?: { id: string; code: string } | null;
    existingReg?: { id: string; code: string; registrationNumber: string } | null;
    existingName?: { id: string; code: string; carrierName: string } | null;
  }) {
    const findFirst = jest
      .fn()
      .mockResolvedValueOnce(mocks.existingCode ?? null)
      .mockResolvedValueOnce(mocks.existingReg ?? null)
      .mockResolvedValueOnce(mocks.existingName ?? null);

    const create = jest.fn().mockResolvedValue({
      id: 'trk-9',
      code: baseDto.code,
      carrierName: baseDto.carrierName,
      compartments: [{ id: 'c1', label: 'CHILLED-A' }],
    });

    const tx = {
      truck: { findFirst, create },
    };

    const prisma = {
      $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;

    const audit = {
      recordAudit: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return { service: new FleetService(prisma, audit), create };
  }

  it('rejects duplicate truck name (carrierName) with 409 Conflict', async () => {
    const { service, create } = makeService({
      existingName: {
        id: 'trk-7',
        code: 'TRK-007',
        carrierName: 'Jamuna Cold Logistics',
      },
    });

    await expect(service.createTruck(baseDto)).rejects.toThrow(ConflictException);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects duplicate truck code with 409 Conflict', async () => {
    const { service, create } = makeService({
      existingCode: { id: 'trk-9', code: 'TRK-009' },
    });

    await expect(service.createTruck(baseDto)).rejects.toThrow(ConflictException);
    expect(create).not.toHaveBeenCalled();
  });

  it('creates truck when code, registration, and name are all unique', async () => {
    const { service, create } = makeService({});

    const result = await service.createTruck({
      ...baseDto,
      carrierName: '  Padma Cold Express  ',
    });
    expect(result.id).toBe('trk-9');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data.carrierName).toBe('Padma Cold Express');
  });
});
