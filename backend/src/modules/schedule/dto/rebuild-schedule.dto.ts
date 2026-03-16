import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsISO8601, IsOptional } from 'class-validator';

export class RebuildScheduleDto {
  @ApiProperty({ example: '2026-03-16T00:00:00Z' })
  @IsISO8601()
  from!: string;

  @ApiProperty({ example: '2026-03-22T23:59:59Z' })
  @IsISO8601()
  to!: string;

  @ApiPropertyOptional({ example: 'balanced', enum: ['balanced'] })
  @IsOptional()
  @IsIn(['balanced'])
  strategy?: 'balanced';

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @IsBoolean()
  includeRecommendations?: boolean;
}
