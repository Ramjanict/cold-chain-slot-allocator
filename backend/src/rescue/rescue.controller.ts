import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RescuePlannerService } from './rescue-planner.service';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Rescue Plans (Local AI-Assisted)')
@Controller('rescue-plans')
export class RescueController {
  constructor(private readonly rescuePlanner: RescuePlannerService) {}

  @Get(':id')
  @ResponseMessage('Rescue plan details retrieved successfully')
  @ApiOperation({
    summary: 'Inspect a rescue plan, ranked eligible candidates, and rejected reasons',
  })
  getPlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.rescuePlanner.getPlanById(id);
  }
}
