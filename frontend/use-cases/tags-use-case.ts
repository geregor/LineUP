import { TagsApi } from '@/lib/api/tags-api';

export class TagsUseCase {
  constructor(private readonly tagsApi: TagsApi) {}

  list() {
    return this.tagsApi.list();
  }

  create(input: { name: string; color?: string }) {
    return this.tagsApi.create(input);
  }

  update(id: string, input: { name?: string; color?: string }) {
    return this.tagsApi.update(id, input);
  }

  remove(id: string) {
    return this.tagsApi.remove(id);
  }

  getStats() {
    return this.tagsApi.getStats();
  }
}
