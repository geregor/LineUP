import { HttpClient } from '@/lib/http-client';
import { WeeklyAnalytics, TagStat } from '@/types/api';

export type HeatmapCell = { weekday: number; hour: number; minutes: number };
export type TrendPoint = { date: string; completed: number; total: number; completionRate: number };
export type DistributionItem = { type: string; minutes: number; percentage: number };

export class AnalyticsApi {
  constructor(private readonly client: HttpClient) {}

  getWeeklySummary(fromIso: string, toIso: string) {
    const tz = -new Date().getTimezoneOffset(); // minutes ahead of UTC, e.g. +180 for UTC+3
    return this.client.get<WeeklyAnalytics>(
      `/analytics/weekly-summary?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&tz=${tz}`,
    );
  }

  getHeatmap(fromIso: string, toIso: string) {
    return this.client.get<HeatmapCell[]>(
      `/analytics/heatmap?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    );
  }

  getTrend(fromIso: string, toIso: string, groupBy: 'day' | 'week' = 'day') {
    return this.client.get<TrendPoint[]>(
      `/analytics/trend?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&groupBy=${groupBy}`,
    );
  }

  getDistribution(fromIso: string, toIso: string) {
    return this.client.get<DistributionItem[]>(
      `/analytics/distribution?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
    );
  }

  getTagStats() {
    return this.client.get<TagStat[]>('/analytics/tags');
  }
}
