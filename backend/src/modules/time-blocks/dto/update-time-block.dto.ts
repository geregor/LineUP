import { TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateTimeBlockDto {
  @ApiPropertyOptional({ example: 'Учеба (обновлено)' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ enum: TimeBlockType, example: TimeBlockType.study })
  @IsOptional()
  @IsEnum(TimeBlockType)
  type?: TimeBlockType;

  @ApiPropertyOptional({ example: '2026-03-16T09:00:00Z' })
  @IsOptional()
  @IsDateString()
  startTime?: string;

  @ApiPropertyOptional({ example: '2026-03-16T13:00:00Z' })
  @IsOptional()
  @IsDateString()
  endTime?: string;

  @ApiPropertyOptional({ example: 'FREQ=WEEKLY;BYDAY=MO,WE,FR', nullable: true })
  @IsOptional()
  @IsString()
  repeatRule?: string | null;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isFixed?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: TimeBlockAvailabilityMode, example: TimeBlockAvailabilityMode.blocks_time })
  @IsOptional()
  @IsEnum(TimeBlockAvailabilityMode)
  availabilityMode?: TimeBlockAvailabilityMode;

  @ApiPropertyOptional({ example: '#D4E2FF', nullable: true })
  @IsOptional()
  @IsString()
  color?: string | null;
}
