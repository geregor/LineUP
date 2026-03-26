import { ApiProperty } from '@nestjs/swagger';

export class AnalyticsPieSegmentDto {
  @ApiProperty({ example: 'sleep' })
  key!: string;

  @ApiProperty({ example: 'Сон' })
  label!: string;

  @ApiProperty({ example: 3360 })
  minutes!: number;

  @ApiProperty({ example: '#5BA8F0' })
  color!: string;
}

export class AnalyticsDayBreakdownDto {
  @ApiProperty({ example: '2026-03-26' })
  date!: string;

  @ApiProperty({ example: 'Чт' })
  weekday!: string;

  @ApiProperty({ example: 480 })
  sleepMinutes!: number;

  @ApiProperty({ example: 240 })
  taskMinutes!: number;

  @ApiProperty({ example: 450 })
  occupiedMinutes!: number;

  @ApiProperty({ example: 270 })
  freeMinutes!: number;

  @ApiProperty({ example: 720 })
  personalWindowMinutes!: number;

  @ApiProperty({ example: 48.61 })
  loadIndex!: number;
}

export class WeeklyAnalyticsResponseDto {
  @ApiProperty({ example: '2026-03-26T00:00:00.000Z' })
  from!: string;

  @ApiProperty({ example: '2026-04-01T23:59:59.999Z' })
  to!: string;

  @ApiProperty({ example: 10080 })
  totalMinutes!: number;

  @ApiProperty({ example: 3360 })
  sleepMinutes!: number;

  @ApiProperty({ example: 420 })
  taskMinutes!: number;

  @ApiProperty({ example: 3150 })
  occupiedMinutes!: number;

  @ApiProperty({ example: 3150 })
  freeMinutes!: number;

  @ApiProperty({ example: 1800 })
  personalWindowMinutes!: number;

  @ApiProperty({ example: 68.75 })
  loadIndex!: number;

  @ApiProperty({ example: '2026-03-27' })
  busiestDay!: string;

  @ApiProperty({ type: [AnalyticsPieSegmentDto] })
  pie!: AnalyticsPieSegmentDto[];

  @ApiProperty({ type: [AnalyticsDayBreakdownDto] })
  days!: AnalyticsDayBreakdownDto[];
}
