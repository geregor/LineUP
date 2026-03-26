import { HttpClient } from '@/lib/http-client';
import { ScheduleEntry, ScheduleRebuildResult } from '@/types/api';

export class ScheduleApi {
  constructor(private readonly client: HttpClient) {}

  getRange(fromIso: string, toIso: string) {
    return this.client.get<{ from: string; to: string; entries: ScheduleEntry[] }>(
      `/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    );
  }

  rebuild(fromIso: string, toIso: string, strategy: 'priority' | 'break_optimized', breakDurationMin: number) {
    return this.client.post<ScheduleRebuildResult>('/schedule/rebuild', {
      from: fromIso,
      to: toIso,
      strategy,
      breakDurationMin,
      includeRecommendations: true,
    });
  }
}
