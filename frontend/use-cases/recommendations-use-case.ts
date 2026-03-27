import { RecommendationsApi } from '@/lib/api/recommendations-api';

export class RecommendationsUseCase {
  constructor(private readonly recommendationsApi: RecommendationsApi) {}

  list(fromIso?: string, toIso?: string) {
    return this.recommendationsApi.list(fromIso, toIso);
  }

  generate(fromIso: string, toIso: string, forceRefresh = true) {
    return this.recommendationsApi.generate(fromIso, toIso, forceRefresh);
  }

  apply(id: string) {
    return this.recommendationsApi.apply(id);
  }
}
