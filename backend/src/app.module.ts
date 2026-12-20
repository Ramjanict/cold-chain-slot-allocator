import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { PrismaModule } from './database/prisma.module';
import { AuditModule } from './audit/audit.module';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { FleetModule } from './fleet/fleet.module';
import { RoutesModule } from './routes/routes.module';
import { CapacityModule } from './capacity/capacity.module';
import { BookingsModule } from './bookings/bookings.module';
import { RescueModule } from './rescue/rescue.module';
import { DisruptionsModule } from './disruptions/disruptions.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { NotificationsModule } from './notifications/notifications.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', 'backend/.env', '../.env'],
      load: [configuration],
    }),
    PrismaModule,
    AuditModule,
    IdempotencyModule,
    FleetModule,
    RoutesModule,
    CapacityModule,
    BookingsModule,
    RescueModule,
    DisruptionsModule,
    DispatchModule,
    NotificationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
