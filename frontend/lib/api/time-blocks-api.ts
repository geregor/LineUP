import { HttpClient } from '@/lib/http-client';
import { TimeBlock } from '@/types/api';

export class TimeBlocksApi {
  constructor(private readonly client: HttpClient) {}

  list() {
    return this.client.get<{ items: TimeBlock[] }>('/time-blocks');
  }

  create(input: {
    title: string;
    description?: string;
    color?: string | null;
    type: string;
    startTime: string;
    endTime: string;
    repeatRule?: string | null;
    isFixed: boolean;
    isActive: boolean;
  }) {
    return this.client.post<TimeBlock>('/time-blocks', input);
  }

  remove(id: string) {
    return this.client.delete<{ success: true }>(`/time-blocks/${id}`);
  }
}
