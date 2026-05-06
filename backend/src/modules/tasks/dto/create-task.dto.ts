import { IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTaskDto {
  @ApiProperty({ example: 'Подготовить слайды' })
  @IsString()
  title!: string;

  @ApiPropertyOptional({ example: 'Сделать 12 слайдов к предзащите' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '2026-04-20T18:00:00Z', description: 'ISO 8601' })
  @IsOptional()
  @IsDateString()
  deadline?: string;

  @ApiPropertyOptional({ example: '2026-04-20T09:00:00Z', description: 'Желаемое время начала, ISO 8601' })
  @IsOptional()
  @IsDateString()
  preferredStart?: string;

  @ApiPropertyOptional({ example: 180, minimum: 1, description: 'Не требуется для подзадач' })
  @IsOptional()
  @IsInt()
  @Min(1)
  durationMin?: number;

  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @ApiPropertyOptional({ example: 3, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  complexity?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isSplitAllowed?: boolean;

  @ApiPropertyOptional({ example: 'FREQ=DAILY', description: 'iCalendar RRULE string' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  repeatRule?: string;

  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440000', description: 'ID родительской задачи' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional({ example: ['uuid1', 'uuid2'], description: 'IDs тегов' })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  tagIds?: string[];
}
