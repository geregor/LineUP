import { TimeBlocksApi } from '@/lib/api/time-blocks-api';

export class TimeBlocksUseCase {
  constructor(private readonly timeBlocksApi: TimeBlocksApi) {}

  list() {
    return this.timeBlocksApi.list();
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
    return this.timeBlocksApi.create(input);
  }

  remove(id: string) {
    return this.timeBlocksApi.remove(id);
  }
}
