import { TaskStatus } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/dto/success-response.dto';

export class TaskResponseDto {
  @ApiProperty({ example: '1ec8f894-f0ea-4ef9-b093-5d7dc4a503af' })
  id!: string;

  @ApiProperty({ example: 'd8b4fca9-004f-4860-8b97-7f72f4b31bb2' })
  userId!: string;

  @ApiProperty({ example: 'Подготовить слайды' })
  title!: string;

  @ApiProperty({ example: 'Сделать 12 слайдов к предзащите', nullable: true })
  description!: string | null;

  @ApiProperty({ example: '2026-04-20T18:00:00Z', nullable: true })
  deadline!: string | null;

  @ApiProperty({ example: '2026-04-20T09:00:00Z', nullable: true })
  actualStart!: string | null;

  @ApiProperty({ example: '2026-04-20T12:00:00Z', nullable: true })
  actualEnd!: string | null;

  @ApiProperty({ example: 180 })
  durationMin!: number;

  @ApiProperty({ example: 4 })
  priority!: number;

  @ApiProperty({ example: 3 })
  complexity!: number;

  @ApiProperty({ enum: TaskStatus, example: TaskStatus.pending })
  status!: TaskStatus;

  @ApiProperty({ example: true })
  isSplitAllowed!: boolean;

  @ApiProperty({ example: 0 })
  scheduledMinutes!: number;

  @ApiProperty({ example: null, nullable: true })
  completedAt!: string | null;

  @ApiProperty({ example: '2026-03-15T10:10:00Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-03-15T10:10:00Z' })
  updatedAt!: string;
}

export class TaskListItemDto {
  @ApiProperty({ example: '1ec8f894-f0ea-4ef9-b093-5d7dc4a503af' })
  id!: string;

  @ApiProperty({ example: 'Подготовить слайды' })
  title!: string;

  @ApiProperty({ example: '2026-04-20T18:00:00Z', nullable: true })
  deadline!: string | null;

  @ApiProperty({ example: '2026-04-20T09:00:00Z', nullable: true })
  actualStart!: string | null;

  @ApiProperty({ example: '2026-04-20T12:00:00Z', nullable: true })
  actualEnd!: string | null;

  @ApiProperty({ example: 180 })
  durationMin!: number;

  @ApiProperty({ example: 4 })
  priority!: number;

  @ApiProperty({ enum: TaskStatus, example: TaskStatus.pending })
  status!: TaskStatus;
}

export class TaskListResponseDto {
  @ApiProperty({ type: TaskListItemDto, isArray: true })
  items!: TaskListItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class TaskUpdateResponseDto {
  @ApiProperty({ example: '1ec8f894-f0ea-4ef9-b093-5d7dc4a503af' })
  id!: string;

  @ApiPropertyOptional({ enum: TaskStatus, example: TaskStatus.in_progress })
  status?: TaskStatus;

  @ApiPropertyOptional({ example: 5 })
  priority?: number;

  @ApiPropertyOptional({ example: 'Подготовить слайды (обновлено)' })
  title?: string;

  @ApiProperty({ example: 0 })
  displacedTasksCount!: number;

  @ApiProperty({ example: '2026-03-15T10:30:00Z' })
  updatedAt!: string;
}
