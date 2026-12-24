import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoutesService } from './routes.service';
import { CreateHubDto, CreateJourneyDto, CreateRouteDto } from './dto/routes.dto';
import { ResponseMessage } from '../common/decorators/response-message.decorator';

@ApiTags('Routes & Journeys')
@Controller('routes')
export class RoutesController {
  constructor(private readonly routesService: RoutesService) {}

  @Post('hubs')
  @ResponseMessage('Hub created successfully')
  @ApiOperation({ summary: 'Create a regional cold-chain hub' })
  createHub(@Body() dto: CreateHubDto) {
    return this.routesService.createHub(dto);
  }

  @Get('hubs')
  @ResponseMessage('Hubs retrieved successfully')
  @ApiOperation({ summary: 'List all hubs' })
  listHubs() {
    return this.routesService.listHubs();
  }

  @Post()
  @ResponseMessage('Route created successfully')
  @ApiOperation({ summary: 'Create a route with ordered segments' })
  createRoute(@Body() dto: CreateRouteDto) {
    return this.routesService.createRoute(dto);
  }

  @Get()
  @ResponseMessage('Routes retrieved successfully')
  @ApiOperation({ summary: 'List all routes and segments' })
  listRoutes() {
    return this.routesService.listRoutes();
  }

  @Delete(':id')
  @ResponseMessage('Route corridor deleted successfully')
  @ApiOperation({ summary: 'Delete a route corridor that has no assigned truck journeys' })
  deleteRoute(@Param('id', ParseUUIDPipe) id: string) {
    return this.routesService.deleteRoute(id);
  }

  @Post('journeys')
  @ResponseMessage('Truck journey created and capacity buckets initialized successfully')
  @ApiOperation({ summary: 'Create an active truck journey and auto-generate capacity buckets' })
  createJourney(@Body() dto: CreateJourneyDto) {
    return this.routesService.createJourney(dto);
  }

  @Get('journeys')
  @ResponseMessage('Truck journeys retrieved successfully')
  @ApiOperation({ summary: 'List all truck journeys with live buckets' })
  listJourneys() {
    return this.routesService.listJourneys();
  }
}
