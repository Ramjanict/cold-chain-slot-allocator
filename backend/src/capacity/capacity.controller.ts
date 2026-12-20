import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CapacityEngineService } from './capacity-engine.service';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Capacity Engine')
@Controller('capacity')
export class CapacityController {
  constructor(private readonly capacityEngine: CapacityEngineService) {}

  @Get('availability')
  @ResponseMessage('Capacity availability retrieved successfully')
  @ApiOperation({
    summary: 'Query live segment-level cold-chain capacity or compatible route options',
  })
  @ApiQuery({ name: 'originHubId', required: false })
  @ApiQuery({ name: 'destinationHubId', required: false })
  @ApiQuery({ name: 'tempMinC', required: false })
  @ApiQuery({ name: 'tempMaxC', required: false })
  getAvailability(
    @Query('originHubId') originHubId?: string,
    @Query('destinationHubId') destinationHubId?: string,
    @Query('tempMinC') tempMinC?: string,
    @Query('tempMaxC') tempMaxC?: string,
  ) {
    return this.capacityEngine.getAvailabilityMatrix({
      originHubId,
      destinationHubId,
      tempMinC: tempMinC !== undefined ? parseFloat(tempMinC) : undefined,
      tempMaxC: tempMaxC !== undefined ? parseFloat(tempMaxC) : undefined,
    });
  }

  @Get('trucks/:id')
  @ResponseMessage('Truck capacity details retrieved successfully')
  @ApiOperation({ summary: 'Get segment-level capacity buckets for a specific truck' })
  getTruckCapacity(@Param('id', ParseUUIDPipe) id: string) {
    return this.capacityEngine.getTruckCapacity(id);
  }
}
