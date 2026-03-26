import { AnalyticsApi } from '@/lib/api/analytics-api';

export class AnalyticsUseCase {
  constructor(private readonly analyticsApi: AnalyticsApi) {}

  getWeeklySummary(fromIso: string, toIso: string) {
    return this.analyticsApi.getWeeklySummary(fromIso, toIso);
  }
}
