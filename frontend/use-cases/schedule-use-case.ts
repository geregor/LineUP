import { ScheduleApi } from '@/lib/api/schedule-api';

export class ScheduleUseCase {
  constructor(private readonly scheduleApi: ScheduleApi) {}

  getWeek(fromIso: string, toIso: string) {
    return this.scheduleApi.getRange(fromIso, toIso);
  }

  rebuild(fromIso: string, toIso: string, strategy: 'priority' | 'break_optimized', breakDurationMin: number) {
    return this.scheduleApi.rebuild(fromIso, toIso, strategy, breakDurationMin);
  }
}
