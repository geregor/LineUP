import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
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

  @ApiProperty({ example: 180, minimum: 1 })
  @IsInt()
  @Min(1)
  durationMin!: number;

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
}
