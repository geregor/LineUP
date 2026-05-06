import { HttpClient } from '@/lib/http-client';
import { Tag, TagStat } from '@/types/api';

export class TagsApi {
  constructor(private readonly client: HttpClient) {}

  list() {
    return this.client.get<Tag[]>('/tags');
  }

  create(input: { name: string; color?: string }) {
    return this.client.post<Tag>('/tags', input);
  }

  update(id: string, input: { name?: string; color?: string }) {
    return this.client.patch<Tag>(`/tags/${id}`, input);
  }

  remove(id: string) {
    return this.client.delete<{ success: true }>(`/tags/${id}`);
  }

  getStats() {
    return this.client.get<TagStat[]>('/analytics/tags');
  }
}
