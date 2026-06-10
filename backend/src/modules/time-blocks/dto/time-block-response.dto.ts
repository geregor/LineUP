import { TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class TimeBlockResponseDto {
  @ApiProperty({ example: '49ee3f69-76d0-4d1d-bef4-38566abf2d84' })
  id!: string;

  @ApiProperty({ example: 'd8b4fca9-004f-4860-8b97-7f72f4b31bb2' })
  userId!: string;

  @ApiProperty({ example: 'Учеба' })
  title!: string;

  @ApiProperty({ example: 'Пары в университете', nullable: true })
  description!: string | null;

  @ApiProperty({ example: '#D4E2FF', nullable: true })
  color!: string | null;

  @ApiProperty({ enum: TimeBlockType, example: TimeBlockType.study })
  type!: TimeBlockType;

  @ApiProperty({ example: '2026-03-16T08:00:00Z' })
  startTime!: string;

  @ApiProperty({ example: '2026-03-16T12:00:00Z' })
  endTime!: string;

  @ApiProperty({ example: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', nullable: true })
  repeatRule!: string | null;

  @ApiProperty({ example: true })
  isFixed!: boolean;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ enum: TimeBlockAvailabilityMode, example: TimeBlockAvailabilityMode.visual_only })
  availabilityMode!: TimeBlockAvailabilityMode;

  @ApiProperty({ example: '2026-03-15T10:40:00Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-03-15T10:40:00Z' })
  updatedAt!: string;
}

export class TimeBlockListItemDto {
  @ApiProperty({ example: '49ee3f69-76d0-4d1d-bef4-38566abf2d84' })
  id!: string;

  @ApiProperty({ example: 'Учеба' })
  title!: string;

  @ApiProperty({ enum: TimeBlockType, example: TimeBlockType.study })
  type!: TimeBlockType;

  @ApiProperty({ example: '2026-03-16T08:00:00Z' })
  startTime!: string;

  @ApiProperty({ example: '#D4E2FF', nullable: true })
  color!: string | null;

  @ApiProperty({ example: '2026-03-16T12:00:00Z' })
  endTime!: string;

  @ApiProperty({ example: true })
  isFixed!: boolean;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ enum: TimeBlockAvailabilityMode, example: TimeBlockAvailabilityMode.visual_only })
  availabilityMode!: TimeBlockAvailabilityMode;
}

export class TimeBlockListResponseDto {
  @ApiProperty({ type: TimeBlockListItemDto, isArray: true })
  items!: TimeBlockListItemDto[];
}

export class TimeBlockUpdateResponseDto {
  @ApiProperty({ example: '49ee3f69-76d0-4d1d-bef4-38566abf2d84' })
  id!: string;

  @ApiProperty({ example: 'Учеба (обновлено)', required: false })
  title?: string;

  @ApiProperty({ example: false, required: false })
  isFixed?: boolean;

  @ApiProperty({ example: 'FREQ=WEEKLY;BYDAY=MO,WE,FR', nullable: true, required: false })
  repeatRule?: string | null;

  @ApiProperty({ enum: TimeBlockAvailabilityMode, required: false })
  availabilityMode?: TimeBlockAvailabilityMode;

  @ApiProperty({ example: '2026-03-15T10:50:00Z' })
  updatedAt!: string;
}
