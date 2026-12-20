import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DisruptionsService } from './disruptions.service';
import { RescuePlannerService } from '../rescue/rescue-planner.service';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Disruptions')
@Controller('disruptions')
export class DisruptionsController {
  constructor(
    private readonly disruptionsService: DisruptionsService,
    private readonly rescuePlanner: RescuePlannerService,
  ) {}

  @Get()
  @ResponseMessage('Disruptions retrieved successfully')
  @ApiOperation({ summary: 'List all disruptions with rescue plans and dispatch decisions' })
  listDisruptions() {
    return this.disruptionsService.listDisruptions();
  }

  @Get(':id')
  @ResponseMessage('Disruption details retrieved successfully')
  @ApiOperation({ summary: 'Get disruption detail including affected cargo and telemetry' })
  getDisruption(@Param('id', ParseUUIDPipe) id: string) {
    return this.disruptionsService.getDisruptionById(id);
  }

  @Post(':id/rescue-plans')
  @ResponseMessage('Rescue plan generated successfully')
  @ApiOperation({
    summary: 'Generate a new rescue plan using deterministic filtering & local AI ranking',
  })
  generatePlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.rescuePlanner.generatePlanForDisruption(id, 'manual-trigger');
  }
}
