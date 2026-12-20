import { Module } from '@nestjs/common';
import { CapacityController } from './capacity.controller';
import { CapacityEngineService } from './capacity-engine.service';

@Module({
  controllers: [CapacityController],
  providers: [CapacityEngineService],
  exports: [CapacityEngineService],
})
export class CapacityModule {}
