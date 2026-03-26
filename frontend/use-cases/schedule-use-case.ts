import { ScheduleApi } from '@/lib/api/schedule-api';

export class ScheduleUseCase {
  constructor(private readonly scheduleApi: ScheduleApi) {}

  getWeek(fromIso: string, toIso: string) {
    return this.scheduleApi.getRange(fromIso, toIso);
  }

  rebuild(fromIso: string, toIso: string, strategy: 'compress' | 'break_optimized', breakDurationMin: number) {
    return this.scheduleApi.rebuild(fromIso, toIso, strategy, breakDurationMin);
  }

  updateEntry(id: string, input: { startTime?: string; endTime?: string }) {
    return this.scheduleApi.updateEntry(id, input);
  }

  saveSnapshot(createdByAction?: string) {
    return this.scheduleApi.saveSnapshot(createdByAction);
  }

  listSnapshots() {
    return this.scheduleApi.listSnapshots();
  }

  restoreSnapshot(id: string) {
    return this.scheduleApi.restoreSnapshot(id);
  }
}
