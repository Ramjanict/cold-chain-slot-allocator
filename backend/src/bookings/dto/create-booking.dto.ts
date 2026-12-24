import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AllocationLegInputDto {
  @ApiProperty({ description: 'Target truck journey ID' })
  @IsUUID()
  journeyId: string;

  @ApiProperty({ description: 'Target compartment ID' })
  @IsUUID()
  compartmentId: string;

  @ApiProperty({ example: 6 })
  @IsInt()
  @Min(1)
  @Max(200)
  palletQuantity: number;
}

export class BookingZoneRequestDto {
  @ApiPropertyOptional({ example: 'CHILLED', description: 'Temperature zone code label (e.g. CHILLED, FROZEN)' })
  @IsOptional()
  @IsString()
  zoneCode?: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  tempMinC: number;

  @ApiProperty({ example: 8 })
  @IsNumber()
  tempMaxC: number;

  @ApiProperty({ example: 6 })
  @IsInt()
  @Min(1)
  @Max(500)
  palletQuantity: number;
}

export class CreateBookingDto {
  @ApiPropertyOptional({ example: 'ERP-VAC-10001' })
  @IsOptional()
  @IsString()
  externalShipmentId?: string;

  @ApiProperty({ example: 'Square Pharmaceuticals Cold Division' })
  @IsString()
  customerName: string;

  @ApiProperty({ example: 'VACCINES' })
  @IsString()
  cargoType: string;

  @ApiProperty()
  @IsUUID()
  originHubId: string;

  @ApiProperty()
  @IsUUID()
  destinationHubId: string;

  @ApiPropertyOptional({
    example: 2,
    description: 'Required when zoneRequests is not provided.',
  })
  @ValidateIf((o: CreateBookingDto) => !o.zoneRequests?.length || o.tempMinC !== undefined)
  @IsNumber()
  tempMinC?: number;

  @ApiPropertyOptional({
    example: 8,
    description: 'Required when zoneRequests is not provided.',
  })
  @ValidateIf((o: CreateBookingDto) => !o.zoneRequests?.length || o.tempMaxC !== undefined)
  @IsNumber()
  tempMaxC?: number;

  @ApiPropertyOptional({
    example: 10,
    description: 'Required when zoneRequests is not provided; automatically summed from zoneRequests when supplied.',
  })
  @ValidateIf((o: CreateBookingDto) => !o.zoneRequests?.length || o.palletQuantity !== undefined)
  @IsInt()
  @Min(1)
  @Max(500)
  palletQuantity?: number;

  @ApiPropertyOptional({
    type: [BookingZoneRequestDto],
    description:
      'Optional list of temperature zone requests (e.g. CHILLED + FROZEN) to allocate atomically in a single shipment transaction.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BookingZoneRequestDto)
  zoneRequests?: BookingZoneRequestDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowSplit?: boolean;

  @ApiPropertyOptional({ description: 'ISO timestamp before cargo spoils' })
  @IsOptional()
  @IsDateString()
  spoilageDeadlineAt?: string;

  @ApiPropertyOptional({
    type: [AllocationLegInputDto],
    description:
      'Optional explicit split-allocation plan (useful for deterministic atomic rollback tests).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationLegInputDto)
  explicitAllocations?: AllocationLegInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
