import { TimeBlocksApi } from '@/lib/api/time-blocks-api';

export class TimeBlocksUseCase {
  constructor(private readonly timeBlocksApi: TimeBlocksApi) {}

  list() {
    return this.timeBlocksApi.list();
  }

  get(id: string) {
    return this.timeBlocksApi.get(id);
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
    return this.timeBlocksApi.create(input);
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
    return this.timeBlocksApi.update(id, input);
  }

  remove(id: string) {
    return this.timeBlocksApi.remove(id);
  }
}
