import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';
import { TaskStatus } from '@prisma/client';

const TAG_SELECT = { select: { tag: { select: { id: true, name: true, color: true } } } };

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: {
    title: string;
    description?: string;
    deadline?: Date | null;
    preferredStart?: Date | null;
    durationMin?: number;
    priority?: number;
    complexity?: number;
    isSplitAllowed?: boolean;
    repeatRule?: string;
    parentId?: string | null;
    tagIds?: string[];
  }) {
    if (input.parentId) {
      const parent = await this.prisma.task.findFirst({ where: { id: input.parentId, userId } });
      if (!parent) throw new ApiError('NOT_FOUND', 'Parent task not found');
    }

    const task = await this.prisma.task.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        deadline: input.deadline ?? null,
        preferredStart: input.preferredStart ?? null,
        durationMin: input.durationMin ?? 0,
        priority: input.priority ?? 3,
        complexity: input.complexity ?? 3,
        isSplitAllowed: input.isSplitAllowed ?? false,
        repeatRule: input.repeatRule ?? null,
        parentId: input.parentId ?? null,
      },
    });

    if (input.tagIds?.length) {
      await this.prisma.taskTag.createMany({
        data: input.tagIds.map((tagId) => ({ taskId: task.id, tagId })),
        skipDuplicates: true,
      });
    }

    return this.prisma.task.findUniqueOrThrow({
      where: { id: task.id },
      include: { taskTags: TAG_SELECT },
    });
  }

  async getById(userId: string, id: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, userId },
      include: {
        subtasks: { orderBy: { createdAt: 'asc' } },
        dependencies: {
          include: {
            dependsOn: { select: { id: true, title: true, status: true, priority: true } },
          },
        },
        taskTags: TAG_SELECT,
      },
    });
    if (!task) throw new ApiError('NOT_FOUND', 'Task not found');
    return task;
  }

  async list(userId: string, input: { status?: TaskStatus; from?: Date; to?: Date; cursor?: string; limit: number; tagId?: string }) {
    const where: any = { userId, parentId: null };
    if (input.status) where.status = input.status;
    if (input.from || input.to) {
      where.createdAt = {};
      if (input.from) where.createdAt.gte = input.from;
      if (input.to) where.createdAt.lte = input.to;
    }
    if (input.tagId) {
      where.taskTags = { some: { tagId: input.tagId } };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: {
          _count: { select: { subtasks: true } },
          taskTags: TAG_SELECT,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
        take: input.limit + 1,
      }),
      this.prisma.task.count({ where }),
    ]);

    const hasMore = items.length > input.limit;
    const pageItems = hasMore ? items.slice(0, input.limit) : items;

    const tasksWithSubs = pageItems.filter((t) => t._count.subtasks > 0);
    const doneByParent = new Map<string, number>();
    if (tasksWithSubs.length > 0) {
      const ids = tasksWithSubs.map((t) => t.id);
      const doneCounts = await this.prisma.task.groupBy({
        by: ['parentId'],
        where: { parentId: { in: ids }, status: 'done' },
        _count: { _all: true },
      });
      for (const row of doneCounts) {
        if (row.parentId) doneByParent.set(row.parentId, row._count._all);
      }
    }

    const enriched = pageItems.map((t) => ({
      ...t,
      subtasksCount: t._count.subtasks,
      completedSubtasksCount: doneByParent.get(t.id) ?? 0,
    }));

    return { items: enriched, nextCursor: hasMore ? pageItems[pageItems.length - 1].id : null, total };
  }

  async update(userId: string, id: string, input: Partial<{
    title: string;
    description: string | null;
    deadline: Date | null;
    preferredStart: Date | null;
    durationMin: number;
    priority: number;
    complexity: number;
    status: TaskStatus;
    isSplitAllowed: boolean;
    completedAt: Date | null;
    repeatRule: string | null;
    parentId: string | null;
    tagIds: string[];
  }>) {
    if (input.status === 'done') {
      const pendingSubtasks = await this.prisma.task.count({
        where: { parentId: id, status: { not: 'done' } },
      });
      if (pendingSubtasks > 0) {
        throw new ApiError('CONFLICT', 'Сначала выполните все подзадачи');
      }
    }

    const { tagIds, ...taskData } = input;

    const result = await this.prisma.task.updateMany({
      where: { id, userId },
      data: taskData,
    });
    if (result.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');

    if (tagIds !== undefined) {
      await this.prisma.taskTag.deleteMany({ where: { taskId: id } });
      if (tagIds.length > 0) {
        await this.prisma.taskTag.createMany({
          data: tagIds.map((tagId) => ({ taskId: id, tagId })),
          skipDuplicates: true,
        });
      }
    }

    // Auto-complete parent when all its subtasks are done
    if (input.status === 'done') {
      const task = await this.prisma.task.findFirst({ where: { id, userId }, select: { parentId: true } });
      if (task?.parentId) {
        const remaining = await this.prisma.task.count({
          where: { parentId: task.parentId, status: { not: 'done' } },
        });
        if (remaining === 0) {
          await this.prisma.task.updateMany({
            where: { id: task.parentId, userId },
            data: { status: 'done', completedAt: new Date() },
          });
        }
      }
    }

    return result;
  }

  async delete(userId: string, id: string) {
    const res = await this.prisma.task.deleteMany({ where: { id, userId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');
    return { success: true as const };
  }

  async listSubtasks(userId: string, taskId: string) {
    const parent = await this.prisma.task.findFirst({ where: { id: taskId, userId } });
    if (!parent) throw new ApiError('NOT_FOUND', 'Task not found');
    return this.prisma.task.findMany({
      where: { parentId: taskId },
      include: { taskTags: TAG_SELECT },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addDependency(taskId: string, dependsOnId: string, userId: string) {
    const [task, dependsOn] = await Promise.all([
      this.prisma.task.findFirst({ where: { id: taskId, userId } }),
      this.prisma.task.findFirst({ where: { id: dependsOnId, userId } }),
    ]);
    if (!task) throw new ApiError('NOT_FOUND', 'Task not found');
    if (!dependsOn) throw new ApiError('NOT_FOUND', 'Dependency task not found');
    if (taskId === dependsOnId) throw new ApiError('CONFLICT', 'Task cannot depend on itself');

    const wouldCycle = await this.hasPath(dependsOnId, taskId);
    if (wouldCycle) throw new ApiError('CONFLICT', 'Circular dependency detected');

    return this.prisma.taskDependency.create({ data: { taskId, dependsOnId } });
  }

  async removeDependency(taskId: string, dependsOnId: string, userId: string) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new ApiError('NOT_FOUND', 'Task not found');
    const res = await this.prisma.taskDependency.deleteMany({ where: { taskId, dependsOnId } });
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Dependency not found');
    return { success: true as const };
  }

  private async hasPath(fromId: string, toId: string): Promise<boolean> {
    const visited = new Set<string>();
    const queue = [fromId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === toId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      const deps = await this.prisma.taskDependency.findMany({
        where: { taskId: current },
        select: { dependsOnId: true },
      });
      queue.push(...deps.map((d) => d.dependsOnId));
    }
    return false;
  }

  async exportCSV(userId: string): Promise<string> {
    const tasks = await this.prisma.task.findMany({
      where: { userId },
      include: { taskTags: TAG_SELECT },
      orderBy: { createdAt: 'desc' },
    });

    const escape = (v: string | null | undefined) => {
      const s = v ?? '';
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };

    const header = 'ID,Название,Статус,Приоритет,Сложность,Длительность (мин),Дедлайн,Повтор,Теги,Создана';
    const rows = tasks.map((t) =>
      [
        escape(t.id),
        escape(t.title),
        escape(t.status),
        String(t.priority),
        String(t.complexity),
        String(t.durationMin),
        escape(t.deadline ? t.deadline.toISOString() : null),
        escape(t.repeatRule),
        escape(t.taskTags.map((tt) => tt.tag.name).join('; ')),
        escape(t.createdAt.toISOString()),
      ].join(','),
    );

    return [header, ...rows].join('\n');
  }
}
