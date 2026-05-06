import { TasksApi } from '@/lib/api/tasks-api';

export class TasksUseCase {
  constructor(private readonly tasksApi: TasksApi) {}

  list(params?: { cursor?: string; limit?: number }) {
    return this.tasksApi.list(params);
  }

  get(id: string) {
    return this.tasksApi.get(id);
  }

  getDetail(id: string) {
    return this.tasksApi.getDetail(id);
  }

  create(input: {
    title: string;
    description?: string;
    deadline?: string;
    preferredStart?: string;
    durationMin?: number;
    priority?: number;
    complexity?: number;
    isSplitAllowed?: boolean;
    repeatRule?: string | null;
    parentId?: string | null;
    tagIds?: string[];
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
      repeatRule: string | null;
      tagIds: string[];
    }>,
  ) {
    return this.tasksApi.update(taskId, input);
  }

  remove(taskId: string) {
    return this.tasksApi.remove(taskId);
  }

  listSubtasks(taskId: string) {
    return this.tasksApi.listSubtasks(taskId);
  }

  addDependency(taskId: string, dependsOnId: string) {
    return this.tasksApi.addDependency(taskId, dependsOnId);
  }

  removeDependency(taskId: string, dependsOnId: string) {
    return this.tasksApi.removeDependency(taskId, dependsOnId);
  }
}
