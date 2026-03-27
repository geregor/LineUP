import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsOptional } from 'class-validator';

export class GenerateRecommendationsDto {
  @ApiProperty({ example: '2026-03-27T00:00:00.000Z' })
  @IsDateString()
  from!: string;

  @ApiProperty({ example: '2026-04-02T23:59:59.999Z' })
  @IsDateString()
  to!: string;

  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  forceRefresh?: boolean;
}
