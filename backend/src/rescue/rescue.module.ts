import { Module } from '@nestjs/common';
import { CandidateFilterService } from './candidate-filter.service';
import { CandidateRankingService } from './candidate-ranking.service';
import { RescueValidatorService } from './rescue-validator.service';
import { RescuePlannerService } from './rescue-planner.service';
import { RescueController } from './rescue.controller';

@Module({
  controllers: [RescueController],
  providers: [
    CandidateFilterService,
    CandidateRankingService,
    RescueValidatorService,
    RescuePlannerService,
  ],
  exports: [RescuePlannerService, RescueValidatorService],
})
export class RescueModule {}
