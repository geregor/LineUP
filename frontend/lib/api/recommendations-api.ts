import { HttpClient } from '@/lib/http-client';
import { RecommendationApplyResponse, RecommendationListResponse } from '@/types/api';

export class RecommendationsApi {
  constructor(private readonly client: HttpClient) {}

  list(fromIso?: string, toIso?: string) {
    const params = new URLSearchParams();
    if (fromIso) params.set('from', fromIso);
    if (toIso) params.set('to', toIso);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    return this.client.get<RecommendationListResponse>(`/recommendations${suffix}`);
  }

  generate(fromIso: string, toIso: string, forceRefresh = true) {
    return this.client.post<RecommendationListResponse>('/recommendations/generate', {
      from: fromIso,
      to: toIso,
      forceRefresh,
    });
  }

  count() {
    return this.client.get<{ count: number }>('/recommendations/count');
  }

  apply(id: string) {
    return this.client.post<RecommendationApplyResponse>(`/recommendations/${id}/apply`, {});
  }
}
