import { TasksApi } from '@/lib/api/tasks-api';

export class TasksUseCase {
  constructor(private readonly tasksApi: TasksApi) {}

  list() {
    return this.tasksApi.list();
  }

  get(id: string) {
    return this.tasksApi.get(id);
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
    return this.tasksApi.create(input);
  }

  markDone(taskId: string) {
    return this.tasksApi.update(taskId, { status: 'done' });
  }

  update(
    taskId: string,
    input: Partial<{
      title: string;
      description: string | null;
      deadline: string | null;
      preferredStart: string | null;
      durationMin: number;
      priority: number;
      complexity: number;
      isSplitAllowed: boolean;
      status: string;
    }>,
  ) {
    return this.tasksApi.update(taskId, input);
  }

  remove(taskId: string) {
    return this.tasksApi.remove(taskId);
  }
}
