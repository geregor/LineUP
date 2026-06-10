import { HttpClient } from '@/lib/http-client';
import { TimeBlock } from '@/types/api';

export class TimeBlocksApi {
  constructor(private readonly client: HttpClient) {}

  list() {
    return this.client.get<{ items: TimeBlock[] }>('/time-blocks');
  }

  get(id: string) {
    return this.client.get<TimeBlock>(`/time-blocks/${id}`);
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
    availabilityMode?: 'visual_only' | 'blocks_time' | 'allows_tasks';
  }) {
    return this.client.post<TimeBlock>('/time-blocks', input);
  }

  update(
    id: string,
    input: Partial<{
      title: string;
      description: string | null;
      color: string | null;
      type: string;
      startTime: string;
      endTime: string;
      repeatRule: string | null;
      isFixed: boolean;
      isActive: boolean;
      availabilityMode: 'visual_only' | 'blocks_time' | 'allows_tasks';
    }>,
  ) {
    return this.client.patch<{
      id: string;
      title?: string;
      isFixed?: boolean;
      repeatRule?: string | null;
      updatedAt: string;
    }>(`/time-blocks/${id}`, input);
  }

  remove(id: string) {
    return this.client.delete<{ success: true }>(`/time-blocks/${id}`);
  }
}
