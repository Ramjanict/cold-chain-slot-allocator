import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DisruptionsService } from './disruptions.service';
import {
  IotTemperatureWebhookDto,
  TruckingDisruptionWebhookDto,
} from './dto/disruptions.dto';

@ApiTags('Webhooks (Deduplicated)')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly disruptionsService: DisruptionsService) {}

  @Post('iot/temperature')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Receive IoT temperature reading/alert (strictly deduplicated by provider + externalEventId)',
  })
  async receiveTemperature(@Body() dto: IotTemperatureWebhookDto) {
    const result = await this.disruptionsService.handleIotTemperatureWebhook(dto);
    const message = result.deduplicated
      ? 'Duplicate IoT temperature alert ignored'
      : 'anomalyDetected' in result && result.anomalyDetected
        ? 'Temperature excursion detected and rescue plan generated'
        : 'IoT temperature reading recorded within safe range';
    return { __envelopeMessage: message, __envelopeData: result };
  }

  @Post('trucking/disruption')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Receive cooling failure or breakdown webhook (strictly deduplicated)',
  })
  async receiveDisruption(@Body() dto: TruckingDisruptionWebhookDto) {
    const result = await this.disruptionsService.handleDisruptionWebhook(dto);
    const message = result.deduplicated
      ? 'Duplicate disruption webhook ignored'
      : 'Disruption registered and rescue plan generated successfully';
    return { __envelopeMessage: message, __envelopeData: result };
  }
}
