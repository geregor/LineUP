import type { Task } from '@/types/api';

type TaskStatusInput = Pick<Task, 'status' | 'actualStart' | 'actualEnd' | 'durationMin' | 'scheduledMinutes' | 'deadline'>;

export function isTaskOverdue(task: Pick<Task, 'deadline' | 'status'>, now = new Date()) {
  if (!task.deadline) return false;
  if (task.status === 'done' || task.status === 'cancelled') return false;
  return new Date(task.deadline) < now;
}

export function getStatusAfterDoneToggle(task: TaskStatusInput, now = new Date()) {
  if (task.status !== 'done') return 'done';

  if (task.actualStart) {
    const start = new Date(task.actualStart);
    const end = task.actualEnd
      ? new Date(task.actualEnd)
      : new Date(start.getTime() + Math.max(1, task.durationMin) * 60_000);

    if (now >= start && now <= end) return 'in_progress';
    return 'scheduled';
  }

  if (task.scheduledMinutes > 0) return 'scheduled';

  if (task.deadline && new Date(task.deadline) < now) return 'pending';
  return 'pending';
}
