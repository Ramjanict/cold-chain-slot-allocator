import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FleetService } from './fleet.service';
import { CreateTemperatureZoneDto, CreateTruckDto, UpdateTruckStatusDto } from './dto/fleet.dto';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Fleet')
@Controller('fleet')
export class FleetController {
  constructor(private readonly fleetService: FleetService) {}

  @Post('zones')
  @ResponseMessage('Temperature zone created successfully')
  @ApiOperation({ summary: 'Create a temperature zone definition' })
  createZone(@Body() dto: CreateTemperatureZoneDto) {
    return this.fleetService.createZone(dto);
  }

  @Get('zones')
  @ResponseMessage('Temperature zones retrieved successfully')
  @ApiOperation({ summary: 'List all temperature zones' })
  listZones() {
    return this.fleetService.listZones();
  }

  @Post('trucks')
  @ResponseMessage('Truck registered successfully')
  @ApiOperation({ summary: 'Register a refrigerated truck with compartments' })
  createTruck(@Body() dto: CreateTruckDto) {
    return this.fleetService.createTruck(dto);
  }

  @Get('trucks')
  @ResponseMessage('Trucks retrieved successfully')
  @ApiOperation({ summary: 'List all trucks with active journeys and capacity buckets' })
  listTrucks() {
    return this.fleetService.listTrucks();
  }

  @Get('trucks/:id')
  @ResponseMessage('Truck details retrieved successfully')
  @ApiOperation({ summary: 'Get detailed truck state, journeys, and telemetry' })
  getTruck(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleetService.getTruckById(id);
  }

  @Patch('trucks/:id/status')
  @ResponseMessage('Truck status updated successfully')
  @ApiOperation({ summary: 'Update truck operational status and coordinates' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTruckStatusDto,
  ) {
    return this.fleetService.updateTruckStatus(id, dto);
  }

  @Delete('trucks/:id')
  @ResponseMessage('Truck deleted successfully')
  @ApiOperation({ summary: 'Delete a truck if it has no booking, disruption, or rescue history' })
  deleteTruck(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleetService.deleteTruck(id);
  }
}
