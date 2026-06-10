import { TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTimeBlockDto {
  @ApiProperty({ example: 'Учеба' })
  @IsString()
  title!: string;

  @ApiPropertyOptional({ example: 'Пары в университете' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: TimeBlockType, example: TimeBlockType.study })
  @IsEnum(TimeBlockType)
  type!: TimeBlockType;

  @ApiProperty({ example: '2026-03-16T08:00:00Z' })
  @IsDateString()
  startTime!: string;

  @ApiProperty({ example: '2026-03-16T12:00:00Z' })
  @IsDateString()
  endTime!: string;

  @ApiPropertyOptional({ example: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' })
  @IsOptional()
  @IsString()
  repeatRule?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isFixed?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: TimeBlockAvailabilityMode, example: TimeBlockAvailabilityMode.visual_only })
  @IsOptional()
  @IsEnum(TimeBlockAvailabilityMode)
  availabilityMode?: TimeBlockAvailabilityMode;

  @ApiPropertyOptional({ example: '#D4E2FF' })
  @IsOptional()
  @IsString()
  color?: string;
}
