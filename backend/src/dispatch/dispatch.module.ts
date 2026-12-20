import { Module } from '@nestjs/common';
import { CapacityModule } from '../capacity/capacity.module';
import { RescueModule } from '../rescue/rescue.module';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';

@Module({
  imports: [CapacityModule, RescueModule],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class DispatchModule {}
