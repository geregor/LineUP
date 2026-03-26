import { TasksApi } from '@/lib/api/tasks-api';

export class TasksUseCase {
  constructor(private readonly tasksApi: TasksApi) {}

  list() {
    return this.tasksApi.list();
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

  remove(taskId: string) {
    return this.tasksApi.remove(taskId);
  }
}
