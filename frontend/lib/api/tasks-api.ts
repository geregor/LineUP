import { HttpClient } from '@/lib/http-client';
import { Task } from '@/types/api';

export class TasksApi {
  constructor(private readonly client: HttpClient) {}

  list() {
    return this.client.get<{ items: Task[]; meta: { page: number; limit: number; total: number } }>(
      '/tasks?page=1&limit=100',
    );
  }

  get(id: string) {
    return this.client.get<Task>(`/tasks/${id}`);
  }

  create(input: {
    title: string;
    description?: string;
    deadline?: string;
    preferredStart?: string;
    durationMin: number;
    priority: number;
    complexity: number;
    isSplitAllowed: boolean;
  }) {
    return this.client.post<Task>('/tasks', input);
  }

  update(
    id: string,
    input: Partial<{
      status: string;
      priority: number;
      title: string;
      description: string | null;
      deadline: string | null;
      preferredStart: string | null;
      durationMin: number;
      complexity: number;
      isSplitAllowed: boolean;
    }>,
  ) {
    return this.client.patch<{ id: string; status?: string; priority?: number; title?: string; updatedAt: string }>(
      `/tasks/${id}`,
      input,
    );
  }

  remove(id: string) {
    return this.client.delete<{ success: true }>(`/tasks/${id}`);
  }
}
