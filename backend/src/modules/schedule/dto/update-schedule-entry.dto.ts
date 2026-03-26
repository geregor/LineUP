import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional } from 'class-validator';

export class UpdateScheduleEntryDto {
  @ApiPropertyOptional({ example: '2026-03-26T09:00:00Z' })
  @IsOptional()
  @IsISO8601()
  startTime?: string;

  @ApiPropertyOptional({ example: '2026-03-26T12:00:00Z' })
  @IsOptional()
  @IsISO8601()
  endTime?: string;
}
