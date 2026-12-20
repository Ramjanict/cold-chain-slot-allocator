import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../database/prisma.service';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  @ResponseMessage('Service health status retrieved successfully')
  @ApiOperation({ summary: 'Check PostgreSQL and Redis connectivity' })
  async check() {
    let dbStatus = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    let redisStatus = 'ok';
    const redis = new Redis({
      host: this.configService.get<string>('redis.host') ?? 'localhost',
      port: this.configService.get<number>('redis.port') ?? 6379,
      password: this.configService.get<string>('redis.password') || undefined,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    });
    try {
      await redis.ping();
    } catch {
      redisStatus = 'unavailable';
    } finally {
      redis.disconnect();
    }

    return {
      status: dbStatus === 'ok' ? 'ok' : 'degraded',
      service: 'cold-chain-backend',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgresql: dbStatus,
        redis: redisStatus,
      },
    };
  }
}
