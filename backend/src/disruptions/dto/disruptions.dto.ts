import { IsEnum, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DisruptionSeverity, DisruptionType } from '@prisma/client';

export class IotTemperatureWebhookDto {
  @ApiProperty({ example: 'sensitech-iot' })
  @IsString()
  provider: string;

  @ApiProperty({ example: 'evt-temp-0001' })
  @IsString()
  externalEventId: string;

  @ApiProperty()
  @IsUUID()
  truckId: string;

  @ApiPropertyOptional({ example: 'CHILLED-A' })
  @IsOptional()
  @IsString()
  compartment?: string;

  @ApiProperty({ example: 15.2 })
  @IsNumber()
  temperatureC: number;

  @ApiPropertyOptional({ example: 23.4607 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 91.1809 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  safeWindowMinutes?: number;
}

export class TruckingDisruptionWebhookDto {
  @ApiProperty({ example: 'fleet-telematics' })
  @IsString()
  provider: string;

  @ApiProperty({ example: 'evt-brk-0001' })
  @IsString()
  externalEventId: string;

  @ApiProperty()
  @IsUUID()
  truckId: string;

  @ApiProperty({ enum: DisruptionType, example: DisruptionType.COOLING_FAILURE })
  @IsEnum(DisruptionType)
  type: DisruptionType;

  @ApiProperty({ enum: DisruptionSeverity, example: DisruptionSeverity.CRITICAL })
  @IsEnum(DisruptionSeverity)
  severity: DisruptionSeverity;

  @ApiProperty({ example: 'Reefer compressor failed near Cumilla bypass' })
  @IsString()
  summary: string;

  @ApiPropertyOptional({ example: 23.4607 })
  @IsOptional()
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional({ example: 91.1809 })
  @IsOptional()
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional({ example: 14.8 })
  @IsOptional()
  @IsNumber()
  observedTempC?: number;

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  safeWindowMinutes?: number;
}
