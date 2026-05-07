import { ApiProperty } from '@nestjs/swagger';

export class GoogleCalendarStatusDto {
  @ApiProperty({ example: true })
  connected!: boolean;

  @ApiProperty({ example: 'user@gmail.com', nullable: true })
  googleEmail!: string | null;

  @ApiProperty({ example: 'primary', nullable: true })
  calendarId!: string | null;

  @ApiProperty({ example: '2026-03-27T12:30:00.000Z', nullable: true })
  lastSyncedAt!: string | null;
}

export class GoogleCalendarConnectUrlDto {
  @ApiProperty({ example: 'https://accounts.google.com/o/oauth2/v2/auth?...' })
  authUrl!: string;
}

export class GoogleCalendarSyncDto {
  @ApiProperty({ example: 12 })
  created!: number;

  @ApiProperty({ example: 5 })
  updated!: number;

  @ApiProperty({ example: 2 })
  deleted!: number;

  @ApiProperty({ example: '2026-03-27T12:45:00.000Z' })
  syncedAt!: string;
}

export class GoogleCalendarImportDto {
  @ApiProperty({ example: 8 })
  imported!: number;

  @ApiProperty({ example: 2 })
  updated!: number;

  @ApiProperty({ example: 1 })
  skipped!: number;

  @ApiProperty({ example: 3 })
  skippedLineupEvents!: number;

  @ApiProperty({ example: 1 })
  skippedAllDay!: number;

  @ApiProperty({ example: 4 })
  completedPast!: number;

  @ApiProperty({ example: 2 })
  futureConflicts!: number;

  @ApiProperty({ example: '2026-05-07T12:45:00.000Z' })
  syncedAt!: string;
}
