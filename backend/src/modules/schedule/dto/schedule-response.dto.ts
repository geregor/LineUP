import { EntrySource, EntryStatus, EntryType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class ScheduleEntryResponseDto {
  @ApiProperty({ example: 'cb13ab4e-6ffe-44f0-9bf6-0a8e55317f4d' })
  id!: string;

  @ApiProperty({ enum: EntryType, example: EntryType.task })
  entryType!: EntryType;

  @ApiProperty({ example: '1ec8f894-f0ea-4ef9-b093-5d7dc4a503af', nullable: true })
  taskId!: string | null;

  @ApiProperty({ example: null, nullable: true })
  timeBlockId!: string | null;

  @ApiProperty({ example: '2026-03-16T13:00:00Z' })
  startTime!: string;

  @ApiProperty({ example: '2026-03-16T14:00:00Z' })
  endTime!: string;

  @ApiProperty({ enum: EntryStatus, example: EntryStatus.planned })
  status!: EntryStatus;

  @ApiProperty({ enum: EntrySource, example: EntrySource.system })
  source!: EntrySource;

  @ApiProperty({ example: false })
  isLocked!: boolean;
}

export class ScheduleResponseDto {
  @ApiProperty({ example: '2026-03-16T00:00:00Z' })
  from!: string;

  @ApiProperty({ example: '2026-03-22T23:59:59Z' })
  to!: string;

  @ApiProperty({ type: ScheduleEntryResponseDto, isArray: true })
  entries!: ScheduleEntryResponseDto[];
}

export class ScheduleEntryUpdateResponseDto {
  @ApiProperty({ type: ScheduleEntryResponseDto })
  entry!: ScheduleEntryResponseDto;
}

export class ScheduleConflictDetailDto {
  @ApiProperty({ example: '1ec8f894-f0ea-4ef9-b093-5d7dc4a503af' })
  taskId!: string;

  @ApiProperty({ example: 'Задача 2' })
  taskTitle!: string;

  @ApiProperty({ example: 270 })
  durationMin!: number;

  @ApiProperty({ example: '2026-03-26T13:00:00.000Z', nullable: true })
  deadline!: string | null;

  @ApiProperty({
    example: 'DURATION_TOO_LONG',
    enum: ['NO_FREE_SLOT', 'DEADLINE_TOO_EARLY', 'DURATION_TOO_LONG', 'BLOCKED_BY_FIXED_TIME', 'DEPENDENCY_NOT_DONE', 'OUTSIDE_WORK_HOURS'],
  })
  reasonCode!: string;

  @ApiProperty({ example: 'Задаче нужно 4 ч 30 мин, но самое длинное свободное окно до дедлайна — 2 ч.' })
  humanReason!: string;

  @ApiProperty({ example: ['Разрешить разделение задачи', 'Уменьшить длительность'], type: [String] })
  possibleActions!: string[];
}

class SchedulePlanningImpactDto {
  @ApiProperty({ example: 42.5 })
  weekLoadBefore!: number;

  @ApiProperty({ example: 51.3 })
  weekLoadAfter!: number;

  @ApiProperty({ example: 3 })
  conflictsBefore!: number;

  @ApiProperty({ example: 1 })
  conflictsAfter!: number;

  @ApiProperty({ example: 420 })
  freeMinutesBefore!: number;

  @ApiProperty({ example: 300 })
  freeMinutesAfter!: number;

  @ApiProperty({ example: 4 })
  movedTasks!: number;
}

export class ScheduleRebuildResponseDto {
  @ApiProperty({ example: 'f5b39606-fb79-42cf-ac0f-bec7d6b02132' })
  rebuildId!: string;

  @ApiProperty({ example: 12 })
  updatedEntries!: number;

  @ApiProperty({ example: 1 })
  skippedTasks!: number;

  @ApiProperty({ example: ['2026-03-18'], type: [String] })
  overloadDays!: string[];

  @ApiProperty({ example: 3 })
  generatedRecommendations!: number;

  @ApiProperty({ example: 'compress', enum: ['compress', 'break_optimized'] })
  strategy!: 'compress' | 'break_optimized';

  @ApiProperty({ example: 15 })
  slotMinutes!: number;

  @ApiProperty({ example: ['Task 2'], type: [String] })
  conflicts!: string[];

  @ApiProperty({ type: ScheduleConflictDetailDto, isArray: true })
  conflictDetails!: ScheduleConflictDetailDto[];

  @ApiProperty({ type: SchedulePlanningImpactDto })
  planningImpact!: SchedulePlanningImpactDto;
}
