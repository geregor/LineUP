import { HttpClient } from '@/lib/http-client';
import { WeeklyAnalytics } from '@/types/api';

export class AnalyticsApi {
  constructor(private readonly client: HttpClient) {}

  getWeeklySummary(fromIso: string, toIso: string) {
    return this.client.get<WeeklyAnalytics>(
      `/analytics/weekly-summary?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    );
  }
}
