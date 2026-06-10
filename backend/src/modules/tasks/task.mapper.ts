import type { Task, TaskDependency, TaskTag, Tag } from '@prisma/client';

type TaskTagWithTag = Partial<Pick<TaskTag, 'taskId' | 'tagId'>> & {
  tag: Pick<Tag, 'id' | 'name' | 'color'>;
};

type TaskWithRelations = Task & {
  subtasks?: Task[];
  dependencies?: (TaskDependency & { dependsOn: { id: string; title: string; status: string; priority: number } })[];
  taskTags?: TaskTagWithTag[];
};

type TaskListItemRaw = Task & {
  _count?: { subtasks: number };
  subtasksCount?: number;
  completedSubtasksCount?: number;
  taskTags?: TaskTagWithTag[];
};

function mapTags(taskTags?: TaskTagWithTag[]) {
  return taskTags?.map((tt) => tt.tag) ?? [];
}

export function toTaskResponse(task: TaskWithRelations) {
  return {
    id: task.id,
    userId: task.userId,
    title: task.title,
    description: task.description,
    deadline: task.deadline ? task.deadline.toISOString() : null,
    actualStart: task.actualStart ? task.actualStart.toISOString() : null,
    actualEnd: task.actualEnd ? task.actualEnd.toISOString() : null,
    durationMin: task.durationMin,
    priority: task.priority,
    complexity: task.complexity,
    status: task.status,
    isSplitAllowed: task.isSplitAllowed,
    isOverdue: task.deadline !== null && task.deadline < new Date() && task.status !== 'done' && task.status !== 'cancelled',
    scheduledMinutes: task.scheduledMinutes,
    repeatRule: task.repeatRule,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    parentId: task.parentId ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    tags: mapTags(task.taskTags),
    subtasks: task.subtasks?.map((s) => ({
      id: s.id,
      title: s.title,
      status: s.status,
      priority: s.priority,
      durationMin: s.durationMin,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
    })) ?? [],
    dependencies: task.dependencies?.map((d) => ({
      id: d.id,
      dependsOnId: d.dependsOnId,
      dependsOn: d.dependsOn,
    })) ?? [],
  };
}

export function toTaskListItem(task: TaskListItemRaw) {
  return {
    id: task.id,
    userId: task.userId,
    title: task.title,
    description: task.description,
    deadline: task.deadline ? task.deadline.toISOString() : null,
    actualStart: task.actualStart ? task.actualStart.toISOString() : null,
    actualEnd: task.actualEnd ? task.actualEnd.toISOString() : null,
    durationMin: task.durationMin,
    priority: task.priority,
    complexity: task.complexity,
    status: task.status,
    isSplitAllowed: task.isSplitAllowed,
    isOverdue: task.deadline !== null && task.deadline < new Date() && task.status !== 'done' && task.status !== 'cancelled',
    scheduledMinutes: task.scheduledMinutes,
    repeatRule: task.repeatRule,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    parentId: task.parentId ?? null,
    subtasksCount: task.subtasksCount ?? task._count?.subtasks ?? 0,
    completedSubtasksCount: task.completedSubtasksCount ?? 0,
    tags: mapTags(task.taskTags),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}
