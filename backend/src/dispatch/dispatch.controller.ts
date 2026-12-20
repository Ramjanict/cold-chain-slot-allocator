import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DispatchService } from './dispatch.service';
import {
  ApproveRescuePlanDto,
  OverrideRescuePlanDto,
  RejectRescuePlanDto,
} from './dto/dispatch.dto';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Dispatcher Decisions & Overrides')
@Controller('rescue-plans')
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Rescue plan approved and dispatched successfully')
  @ApiOperation({
    summary:
      'Atomically approve & dispatch a rescue plan (protected by optimistic version + row lock + partial unique index)',
  })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveRescuePlanDto,
  ) {
    return this.dispatchService.approvePlan(id, dto);
  }

  @Post(':id/override')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Rescue plan overridden and dispatched successfully')
  @ApiOperation({
    summary:
      'Atomically override the AI recommendation with another eligible candidate (deterministic validation still enforced)',
  })
  override(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OverrideRescuePlanDto,
  ) {
    return this.dispatchService.overridePlan(id, dto);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Rescue plan rejected successfully')
  @ApiOperation({ summary: 'Reject a pending rescue plan with version check and audit log' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectRescuePlanDto,
  ) {
    return this.dispatchService.rejectPlan(id, dto);
  }
}
