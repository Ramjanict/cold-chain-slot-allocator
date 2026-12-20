import {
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

  @ApiProperty({ example: 2 })
  @IsNumber()
  tempMinC: number;

  @ApiProperty({ example: 8 })
  @IsNumber()
  tempMaxC: number;

  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(1)
  @Max(500)
  palletQuantity: number;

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
