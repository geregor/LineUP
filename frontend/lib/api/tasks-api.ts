import { HttpClient } from '@/lib/http-client';
import { AuthStore } from '@/lib/auth-store';
import { config } from '@/lib/config';
import { Task, TaskDetail, TaskDependency, TaskListResponse } from '@/types/api';

export class TasksApi {
  constructor(private readonly client: HttpClient) {}

  list(params?: { status?: string; cursor?: string; limit?: number }) {
    const q = new URLSearchParams();
    q.set('limit', String(params?.limit ?? 50));
    if (params?.status) q.set('status', params.status);
    if (params?.cursor) q.set('cursor', params.cursor);
    return this.client.get<TaskListResponse>(`/tasks?${q.toString()}`);
  }

  get(id: string) {
    return this.client.get<Task>(`/tasks/${id}`);
  }

  getDetail(id: string) {
    return this.client.get<TaskDetail>(`/tasks/${id}`);
  }

  create(input: {
    title: string;
    description?: string;
    deadline?: string;
    actualStart?: string;
    durationMin?: number;
    priority?: number;
    complexity?: number;
    isSplitAllowed?: boolean;
    repeatRule?: string | null;
    parentId?: string | null;
    tagIds?: string[];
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
      actualStart: string | null;
      durationMin: number;
      complexity: number;
      isSplitAllowed: boolean;
      repeatRule: string | null;
      tagIds: string[];
    }>,
  ) {
    return this.client.patch<{ id: string; status?: string; priority?: number; title?: string; displacedTasksCount: number; updatedAt: string }>(
      `/tasks/${id}`,
      input,
    );
  }

  remove(id: string) {
    return this.client.delete<{ success: true }>(`/tasks/${id}`);
  }

  listSubtasks(taskId: string) {
    return this.client.get<{ items: Task[] }>(`/tasks/${taskId}/subtasks`);
  }

  addDependency(taskId: string, dependsOnId: string) {
    return this.client.post<TaskDependency>(`/tasks/${taskId}/dependencies`, { dependsOnId });
  }

  removeDependency(taskId: string, dependsOnId: string) {
    return this.client.delete<{ success: true }>(`/tasks/${taskId}/dependencies/${dependsOnId}`);
  }

  async exportCSV(): Promise<void> {
    const token = AuthStore.getAccessToken();
    const url = `${config.apiBaseUrl}/tasks/export?format=csv`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token ?? ''}` } });
    if (!res.ok) throw new Error(`Не удалось экспортировать задачи. Код ответа: ${res.status}`);
    const blob = await res.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'tasks.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }
}
