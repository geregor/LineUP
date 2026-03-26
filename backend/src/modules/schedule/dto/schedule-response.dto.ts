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
}
