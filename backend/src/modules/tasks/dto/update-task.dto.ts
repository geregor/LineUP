import { IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { TaskStatus } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateTaskDto {
  @ApiPropertyOptional({ example: 'Подготовить слайды (обновлено)' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '2026-04-20T18:00:00Z', description: 'ISO 8601, null для очистки' })
  @IsOptional()
  @IsDateString()
  deadline?: string | null;

  @ApiPropertyOptional({ example: '2026-04-20T09:00:00Z', description: 'Желаемое время начала, ISO 8601, null для очистки' })
  @IsOptional()
  @IsDateString()
  preferredStart?: string | null;

  @ApiPropertyOptional({ example: 200, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  durationMin?: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  complexity?: number;

  @ApiPropertyOptional({ enum: TaskStatus, example: TaskStatus.in_progress })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isSplitAllowed?: boolean;

  @ApiPropertyOptional({ example: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', description: 'iCalendar RRULE string, null to remove' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  repeatRule?: string | null;

  @ApiPropertyOptional({ example: ['uuid1', 'uuid2'], description: 'IDs тегов (заменяет все теги задачи)' })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  tagIds?: string[];
}
