import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateScheduleSnapshotDto {
  @ApiPropertyOptional({ example: 'manual_snapshot' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  createdByAction?: string;
}

export class ScheduleSnapshotDto {
  @ApiProperty({ example: 'f5b39606-fb79-42cf-ac0f-bec7d6b02132' })
  id!: string;

  @ApiProperty({ example: 'manual_snapshot' })
  createdByAction!: string;

  @ApiProperty({ example: '2026-03-26T12:30:00Z' })
  createdAt!: string;

  @ApiProperty({ example: 8 })
  itemsCount!: number;
}

export class ScheduleSnapshotListResponseDto {
  @ApiProperty({ type: ScheduleSnapshotDto, isArray: true })
  items!: ScheduleSnapshotDto[];
}

export class ScheduleSnapshotRestoreResponseDto {
  @ApiProperty({ example: 'f5b39606-fb79-42cf-ac0f-bec7d6b02132' })
  restoredSnapshotId!: string;

  @ApiProperty({ example: 8 })
  restoredEntries!: number;

  @ApiProperty({ example: '2026-03-26T12:30:00Z' })
  createdAt!: string;
}
