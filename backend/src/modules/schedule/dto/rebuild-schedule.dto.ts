import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsISO8601, IsInt, IsOptional, Max, Min } from 'class-validator';

export class RebuildScheduleDto {
  @ApiProperty({ example: '2026-03-16T00:00:00Z' })
  @IsISO8601()
  from!: string;

  @ApiProperty({ example: '2026-03-22T23:59:59Z' })
  @IsISO8601()
  to!: string;

  @ApiPropertyOptional({ example: 'priority', enum: ['priority', 'break_optimized'] })
  @IsOptional()
  @IsIn(['priority', 'break_optimized'])
  strategy?: 'priority' | 'break_optimized';

  @ApiPropertyOptional({ example: 30, minimum: 15, maximum: 360, description: 'Длина перерыва между задачами в минутах' })
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(360)
  breakDurationMin?: number;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @IsBoolean()
  includeRecommendations?: boolean;
}
