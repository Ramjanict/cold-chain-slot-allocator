import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JourneyStatus } from '@prisma/client';

export class CreateHubDto {
  @ApiProperty({ example: 'DHK' })
  @IsString()
  code: string;

  @ApiProperty({ example: 'Dhaka Cold Hub' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'Dhaka' })
  @IsString()
  city: string;

  @ApiProperty({ example: 23.8103 })
  @IsNumber()
  latitude: number;

  @ApiProperty({ example: 90.4125 })
  @IsNumber()
  longitude: number;
}

export class CreateRouteSegmentDto {
  @ApiProperty()
  @IsUUID()
  fromHubId: string;

  @ApiProperty()
  @IsUUID()
  toHubId: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Min(1)
  sequence: number;

  @ApiProperty({ example: 96 })
  @IsNumber()
  @Min(1)
  distanceKm: number;

  @ApiProperty({ example: 110 })
  @IsNumber()
  @Min(1)
  estimatedMin: number;
}

export class CreateRouteDto {
  @ApiProperty({ example: 'DHK-CTG' })
  @IsString()
  code: string;

  @ApiProperty({ example: 'Dhaka to Chattogram Corridor' })
  @IsString()
  name: string;

  @ApiProperty()
  @IsUUID()
  originHubId: string;

  @ApiProperty()
  @IsUUID()
  destinationHubId: string;

  @ApiProperty({ type: [CreateRouteSegmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateRouteSegmentDto)
  segments: CreateRouteSegmentDto[];
}

export class CreateJourneyDto {
  @ApiProperty()
  @IsUUID()
  truckId: string;

  @ApiProperty()
  @IsUUID()
  routeId: string;

  @ApiProperty()
  @IsDateString()
  departureAt: string;

  @ApiProperty()
  @IsDateString()
  arrivalAt: string;

  @ApiPropertyOptional({ enum: JourneyStatus, default: JourneyStatus.IN_TRANSIT })
  @IsOptional()
  @IsEnum(JourneyStatus)
  status?: JourneyStatus;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  currentSeq?: number;
}
