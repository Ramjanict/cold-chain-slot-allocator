import { Module } from '@nestjs/common';
import { RescueModule } from '../rescue/rescue.module';
import { DisruptionsController } from './disruptions.controller';
import { WebhooksController } from './webhooks.controller';
import { DisruptionsService } from './disruptions.service';

@Module({
  imports: [RescueModule],
  controllers: [DisruptionsController, WebhooksController],
  providers: [DisruptionsService],
  exports: [DisruptionsService],
})
export class DisruptionsModule {}
