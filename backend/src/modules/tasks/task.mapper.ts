import type { Task } from '@prisma/client';

export function toTaskResponse(task: Task) {
  return {
    id: task.id,
    userId: task.userId,
    title: task.title,
    description: task.description,
    deadline: task.deadline ? task.deadline.toISOString() : null,
    preferredStart: task.preferredStart ? task.preferredStart.toISOString() : null,
    durationMin: task.durationMin,
    priority: task.priority,
    complexity: task.complexity,
    status: task.status,
    isSplitAllowed: task.isSplitAllowed,
    scheduledMinutes: task.scheduledMinutes,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toTaskListItem(task: Task) {
  return {
    id: task.id,
    title: task.title,
    deadline: task.deadline ? task.deadline.toISOString() : null,
    preferredStart: task.preferredStart ? task.preferredStart.toISOString() : null,
    durationMin: task.durationMin,
    priority: task.priority,
    status: task.status,
  };
}
