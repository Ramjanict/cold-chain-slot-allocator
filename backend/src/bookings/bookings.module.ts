import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { AllocationPlannerService } from './allocation-planner.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [CapacityModule],
  controllers: [BookingsController],
  providers: [BookingsService, AllocationPlannerService],
  exports: [BookingsService],
})
export class BookingsModule {}
