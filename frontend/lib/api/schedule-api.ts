import { HttpClient } from '@/lib/http-client';
import { AuthStore } from '@/lib/auth-store';
import { config } from '@/lib/config';
import { ScheduleEntry, ScheduleEntryUpdateResult, ScheduleRebuildResult, ScheduleSnapshot, ScheduleSnapshotRestoreResult } from '@/types/api';

export class ScheduleApi {
  constructor(private readonly client: HttpClient) {}

  getRange(fromIso: string, toIso: string) {
    return this.client.get<{ from: string; to: string; entries: ScheduleEntry[] }>(
      `/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    );
  }

  rebuild(fromIso: string, toIso: string, strategy: 'compress' | 'break_optimized', breakDurationMin: number) {
    return this.client.post<ScheduleRebuildResult>('/schedule/rebuild', {
      from: fromIso,
      to: toIso,
      strategy,
      breakDurationMin,
      includeRecommendations: true,
    });
  }

  updateEntry(id: string, input: { startTime?: string; endTime?: string }) {
    return this.client.patch<ScheduleEntryUpdateResult>(`/schedule/entries/${id}`, input);
  }

  saveSnapshot(createdByAction = 'manual_snapshot') {
    return this.client.post<ScheduleSnapshot>('/schedule/snapshots', { createdByAction });
  }

  listSnapshots() {
    return this.client.get<{ items: ScheduleSnapshot[] }>('/schedule/snapshots');
  }

  restoreSnapshot(id: string) {
    return this.client.post<ScheduleSnapshotRestoreResult>(`/schedule/snapshots/${id}/restore`);
  }

  async exportICal(from: string, to: string): Promise<void> {
    const token = AuthStore.getAccessToken();
    const url = `${config.apiBaseUrl}/schedule/export?format=ical&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token ?? ''}` } });
    if (!res.ok) throw new Error(`Не удалось экспортировать расписание. Код ответа: ${res.status}`);
    const blob = await res.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'schedule.ics';
    link.click();
    URL.revokeObjectURL(link.href);
  }
}
