import {
  IsArray,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TruckStatus } from '@prisma/client';

export const ALLOWED_TEMPERATURE_ZONES = ['FROZEN', 'CHILLED'] as const;
export type AllowedTemperatureZone = (typeof ALLOWED_TEMPERATURE_ZONES)[number];

export class CreateTemperatureZoneDto {
  @ApiProperty({ enum: ALLOWED_TEMPERATURE_ZONES, example: 'CHILLED' })
  @IsString()
  @IsIn(ALLOWED_TEMPERATURE_ZONES, {
    message: 'Temperature zone code must be FROZEN or CHILLED',
  })
  code: string;

  @ApiProperty({ example: 'Chilled (2°C to 8°C)' })
  @IsString()
  name: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  minTempC: number;

  @ApiProperty({ example: 8 })
  @IsNumber()
  maxTempC: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateCompartmentDto {
  @ApiProperty()
  @IsUUID()
  zoneId: string;

  @ApiProperty({ example: 'CHILLED-A' })
  @IsString()
  label: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  minTempC: number;

  @ApiProperty({ example: 8 })
  @IsNumber()
  maxTempC: number;

  @ApiProperty({ example: 20 })
  @IsNumber()
  @Min(1)
  @Max(100)
  palletCapacity: number;
}

export class CreateTruckDto {
  @ApiProperty({ example: 'DM-TA-11-9001' })
  @IsString()
  registrationNumber: string;

  @ApiProperty({ example: 'TRK-009' })
  @IsString()
  code: string;

  @ApiProperty({ example: 'Bengal Cold Express' })
  @IsString()
  carrierName: string;

  @ApiPropertyOptional({ example: 23.8103 })
  @IsOptional()
  @IsNumber()
  currentLat?: number;

  @ApiPropertyOptional({ example: 90.4125 })
  @IsOptional()
  @IsNumber()
  currentLng?: number;

  @ApiPropertyOptional({ example: 55 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(120)
  avgSpeedKmh?: number;

  @ApiProperty({ type: [CreateCompartmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCompartmentDto)
  compartments: CreateCompartmentDto[];
}

export class UpdateTruckStatusDto {
  @ApiProperty({ enum: TruckStatus })
  @IsEnum(TruckStatus)
  status: TruckStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  currentLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  currentLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
