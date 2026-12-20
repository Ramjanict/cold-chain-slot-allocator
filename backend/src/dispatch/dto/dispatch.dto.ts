import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApproveRescuePlanDto {
  @ApiProperty({
    example: 2,
    description: 'Expected disruption version for optimistic concurrency control',
  })
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @ApiProperty({ example: 'ops-manager-alice' })
  @IsString()
  dispatcherRef: string;

  @ApiPropertyOptional({ example: 'Confirmed cooling crew ready at Cumilla hub' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class OverrideRescuePlanDto extends ApproveRescuePlanDto {
  @ApiProperty({
    description: 'ID of an eligible rescue_candidate to override the AI recommendation with',
  })
  @IsUUID()
  overrideCandidateId: string;
}

export class RejectRescuePlanDto {
  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @ApiProperty({ example: 'ops-manager-bob' })
  @IsString()
  dispatcherRef: string;

  @ApiProperty({ example: 'Awaiting closer backup unit from Dhaka hub' })
  @IsString()
  reason: string;
}
