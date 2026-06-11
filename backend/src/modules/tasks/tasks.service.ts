import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApiError } from '../common/errors';
import { EntrySource, EntryType, Prisma, TaskStatus, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';

const TAG_SELECT = { select: { tag: { select: { id: true, name: true, color: true } } } };
const SLOT_MINUTES = 15;

type Interval = { start: Date; end: Date };
type ExactSlotAvailability = { displacedTaskIds: string[] };
type WorkHours = {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
};

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, input: {
    title: string;
    description?: string;
    deadline?: Date | null;
    actualStart?: Date | null;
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

    const durationMin = input.durationMin ?? 0;
    const shouldCreateExactEntry = Boolean(input.actualStart && !input.parentId);
    const exactStart = input.actualStart ?? null;
    const exactEnd = exactStart ? new Date(exactStart.getTime() + this.ceilToSlot(durationMin) * 60000) : null;
    let availability: ExactSlotAvailability = { displacedTaskIds: [] };

    if (shouldCreateExactEntry && exactStart && exactEnd) {
      availability = await this.assertExactTaskSlotAvailable(userId, null, exactStart, exactEnd);
    }

    return this.prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          userId,
          title: input.title,
          description: input.description,
          deadline: input.deadline ?? null,
          actualStart: exactStart,
          durationMin,
          priority: input.priority ?? 3,
          complexity: input.complexity ?? 3,
          isSplitAllowed: input.isSplitAllowed ?? false,
          repeatRule: input.repeatRule ?? null,
          parentId: input.parentId ?? null,
          ...(shouldCreateExactEntry ? { status: TaskStatus.scheduled, scheduledMinutes: durationMin } : {}),
        },
      });

      if (input.tagIds?.length) {
        await tx.taskTag.createMany({
          data: input.tagIds.map((tagId) => ({ taskId: task.id, tagId })),
          skipDuplicates: true,
        });
      }

      if (shouldCreateExactEntry && exactStart && exactEnd) {
        await this.displaceTasksFromSchedule(tx, userId, availability.displacedTaskIds);
        await tx.scheduleEntry.create({
          data: {
            userId,
            taskId: task.id,
            entryType: EntryType.task,
            startTime: exactStart,
            endTime: exactEnd,
            status: 'planned',
            source: EntrySource.manual,
            isLocked: false,
          },
        });
      }

      return tx.task.findUniqueOrThrow({
        where: { id: task.id },
        include: { taskTags: TAG_SELECT },
      });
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
    actualStart: Date | null;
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

    const existingTask = (input.actualStart !== undefined || input.durationMin !== undefined)
      ? await this.prisma.task.findFirst({
          where: { id, userId },
          select: { id: true, durationMin: true, actualStart: true, status: true, parentId: true },
        })
      : null;

    if ((input.actualStart !== undefined || input.durationMin !== undefined) && !existingTask) {
      throw new ApiError('NOT_FOUND', 'Task not found');
    }

    const nextPreferredStart = input.actualStart !== undefined ? input.actualStart : existingTask?.actualStart ?? null;
    const nextDurationMin = input.durationMin ?? existingTask?.durationMin ?? 0;
    const shouldSyncExactEntry = Boolean(existingTask && !existingTask.parentId && nextPreferredStart);
    const exactEnd = nextPreferredStart ? new Date(nextPreferredStart.getTime() + this.ceilToSlot(nextDurationMin) * 60000) : null;
    let availability: ExactSlotAvailability = { displacedTaskIds: [] };

    if (shouldSyncExactEntry && nextPreferredStart && exactEnd) {
      availability = await this.assertExactTaskSlotAvailable(userId, id, nextPreferredStart, exactEnd);
    }

    const normalizedStatus = shouldSyncExactEntry
      ? TaskStatus.scheduled
      : input.actualStart === null
        ? TaskStatus.pending
        : input.status;
    const { tagIds, ...taskData } = input;
    const normalizedTaskData: Prisma.TaskUpdateManyMutationInput = {
      ...taskData,
      ...(shouldSyncExactEntry ? { status: TaskStatus.scheduled, scheduledMinutes: nextDurationMin } : {}),
      ...(input.actualStart === null ? { status: TaskStatus.pending, scheduledMinutes: 0 } : {}),
      ...(normalizedStatus === TaskStatus.done ? { completedAt: new Date() } : {}),
      ...(normalizedStatus !== undefined && normalizedStatus !== TaskStatus.done ? { completedAt: null } : {}),
    };

    const result = await this.prisma.task.updateMany({
      where: { id, userId },
      data: normalizedTaskData,
    });
    if (result.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');

    if (input.actualStart !== undefined || shouldSyncExactEntry) {
      await this.prisma.$transaction(async (tx) => {
        await tx.scheduleEntry.deleteMany({ where: { userId, taskId: id, entryType: EntryType.task } });
        await this.displaceTasksFromSchedule(tx, userId, availability.displacedTaskIds);
        if (shouldSyncExactEntry && nextPreferredStart && exactEnd) {
          await tx.scheduleEntry.create({
            data: {
              userId,
              taskId: id,
              entryType: EntryType.task,
              startTime: nextPreferredStart,
              endTime: exactEnd,
              status: 'planned',
              source: EntrySource.manual,
              isLocked: false,
            },
          });
        }
      });
    }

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

    return { ...result, displacedTasksCount: availability.displacedTaskIds.length };
  }

  private async assertExactTaskSlotAvailable(userId: string, taskId: string | null, start: Date, end: Date): Promise<ExactSlotAvailability> {
    if (end <= start) {
      throw new ApiError('VALIDATION_ERROR', 'Время окончания должно быть позже времени начала');
    }

    const [user, blockingBlocks, overlappingEntries] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true, preferredDayStart: true, preferredDayEnd: true },
      }),
      this.prisma.timeBlock.findMany({
        where: {
          userId,
          isActive: true,
          availabilityMode: TimeBlockAvailabilityMode.blocks_time,
          OR: [
            { repeatRule: { not: null } },
            { AND: [{ endTime: { gt: start } }, { startTime: { lt: end } }] },
          ],
        },
      }),
      this.prisma.scheduleEntry.findMany({
        where: {
          userId,
          entryType: EntryType.task,
          ...(taskId ? { taskId: { not: taskId } } : {}),
          AND: [{ endTime: { gt: start } }, { startTime: { lt: end } }],
        },
        include: { task: { select: { id: true, title: true, actualStart: true } } },
      }),
    ]);

    const workHours = this.resolveWorkHours(user);
    if (workHours) {
      const workWindows = this.buildWorkHourWindows(start, end, workHours);
      const fitsWorkHours = workWindows.some((window) => start >= window.start && end <= window.end);
      if (!fitsWorkHours) {
        throw new ApiError('CONFLICT', 'Выбранное время не помещается в рабочие часы профиля');
      }
    }

    const expandedBlocks = this.expandBlocks(blockingBlocks, start, end);
    const blockingBlock = expandedBlocks.find((block) => end > block.start && start < block.end);
    if (blockingBlock) {
      throw new ApiError('CONFLICT', `Выбранное время пересекается с блокирующим блоком "${blockingBlock.title}"`);
    }

    const overlappingEntry = overlappingEntries[0];
    const protectedOverlap = overlappingEntries.find((entry) => (
      entry.isLocked ||
      entry.source === EntrySource.manual ||
      Boolean(entry.task?.actualStart)
    ));
    if (protectedOverlap) {
      throw new ApiError('CONFLICT', `Выбранное время пересекается с задачей "${protectedOverlap.task?.title ?? 'без названия'}"`);
    }

    return {
      displacedTaskIds: [...new Set(overlappingEntries.map((entry) => entry.taskId).filter(Boolean) as string[])],
    };
  }

  private async displaceTasksFromSchedule(
    tx: Prisma.TransactionClient,
    userId: string,
    taskIds: string[],
  ) {
    if (taskIds.length === 0) return;

    await tx.scheduleEntry.deleteMany({
      where: {
        userId,
        taskId: { in: taskIds },
        entryType: EntryType.task,
      },
    });
    await tx.task.updateMany({
      where: {
        userId,
        id: { in: taskIds },
        actualStart: null,
      },
      data: {
        status: TaskStatus.pending,
        scheduledMinutes: 0,
      },
    });
  }

  private resolveWorkHours(user: { timezone: string | null; preferredDayStart: Date | null; preferredDayEnd: Date | null } | null): WorkHours | null {
    if (!user?.preferredDayStart || !user.preferredDayEnd) return null;

    const startHour = user.preferredDayStart.getUTCHours();
    const startMinute = user.preferredDayStart.getUTCMinutes();
    const endHour = user.preferredDayEnd.getUTCHours();
    const endMinute = user.preferredDayEnd.getUTCMinutes();
    const startTotal = startHour * 60 + startMinute;
    const endTotal = endHour * 60 + endMinute;

    if (endTotal <= startTotal) return null;

    return {
      startHour,
      startMinute,
      endHour,
      endMinute,
      timezone: user.timezone || 'UTC',
    };
  }

  private buildWorkHourWindows(from: Date, to: Date, workHours: WorkHours): Interval[] {
    const windows: Interval[] = [];
    let cursor = this.getZonedDateParts(from, workHours.timezone);
    const endKey = this.zonedDateKey(this.getZonedDateParts(to, workHours.timezone));

    while (this.zonedDateKey(cursor) <= endKey) {
      const start = this.zonedTimeToUtc(cursor.year, cursor.month, cursor.day, workHours.startHour, workHours.startMinute, workHours.timezone);
      const end = this.zonedTimeToUtc(cursor.year, cursor.month, cursor.day, workHours.endHour, workHours.endMinute, workHours.timezone);
      const clipped = this.clipToRange(start, end, from, to);
      if (clipped) windows.push(clipped);
      cursor = this.addUtcCalendarDay(cursor);
    }

    return windows;
  }

  private expandBlocks(timeBlocks: Array<{ id: string; title: string; type: TimeBlockType; startTime: Date; endTime: Date; repeatRule: string | null }>, from: Date, to: Date) {
    const result: Array<{ id: string; title: string; start: Date; end: Date }> = [];
    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);
      for (const occurrence of occurrences) {
        result.push({ id: block.id, title: block.title, start: occurrence.start, end: occurrence.end });
      }
    }
    return result;
  }

  private expandOccurrences(start: Date, end: Date, repeatRule: string | null, from: Date, to: Date) {
    const duration = end.getTime() - start.getTime();
    if (!repeatRule) {
      return end >= from && start <= to ? [{ start, end }] : [];
    }

    const result: Interval[] = [];
    const weeklyDays = this.parseWeeklyDays(repeatRule);
    const cursor = new Date(from);
    cursor.setHours(start.getHours(), start.getMinutes(), start.getSeconds(), start.getMilliseconds());
    cursor.setDate(cursor.getDate() - 1);

    while (cursor <= to) {
      cursor.setDate(cursor.getDate() + 1);
      const dayStart = new Date(cursor);
      const dayEnd = new Date(dayStart.getTime() + duration);
      const isDaily = repeatRule.includes('FREQ=DAILY');
      const isWeeklyMatch = repeatRule.includes('FREQ=WEEKLY') && weeklyDays.has(dayStart.getDay());
      if ((isDaily || isWeeklyMatch) && dayEnd >= from && dayStart <= to) {
        result.push({ start: dayStart, end: dayEnd });
      }
    }
    return result;
  }

  private parseWeeklyDays(rule: string) {
    const map = new Map([
      ['SU', 0], ['MO', 1], ['TU', 2], ['WE', 3], ['TH', 4], ['FR', 5], ['SA', 6],
    ]);
    const byDay = rule.split(';').find((part) => part.startsWith('BYDAY='))?.replace('BYDAY=', '');
    return new Set((byDay ? byDay.split(',') : []).map((day) => map.get(day)).filter((day): day is number => day !== undefined));
  }

  private clipToRange(start: Date, end: Date, from: Date, to: Date): Interval | null {
    const clippedStart = start < from ? from : start;
    const clippedEnd = end > to ? to : end;
    return clippedStart < clippedEnd ? { start: clippedStart, end: clippedEnd } : null;
  }

  private getZonedDateParts(date: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    return {
      year: Number(parts.find((part) => part.type === 'year')?.value),
      month: Number(parts.find((part) => part.type === 'month')?.value),
      day: Number(parts.find((part) => part.type === 'day')?.value),
    };
  }

  private getZonedDateTimeParts(date: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);

    return {
      year: Number(parts.find((part) => part.type === 'year')?.value),
      month: Number(parts.find((part) => part.type === 'month')?.value),
      day: Number(parts.find((part) => part.type === 'day')?.value),
      hour: Number(parts.find((part) => part.type === 'hour')?.value),
      minute: Number(parts.find((part) => part.type === 'minute')?.value),
      second: Number(parts.find((part) => part.type === 'second')?.value),
    };
  }

  private zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string) {
    const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    let guess = new Date(desiredUtc);

    for (let i = 0; i < 2; i++) {
      const actual = this.getZonedDateTimeParts(guess, timeZone);
      const actualUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second, 0);
      guess = new Date(guess.getTime() + (desiredUtc - actualUtc));
    }

    return guess;
  }

  private zonedDateKey(parts: { year: number; month: number; day: number }) {
    return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  }

  private addUtcCalendarDay(parts: { year: number; month: number; day: number }) {
    const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1, 12, 0, 0, 0));
    return {
      year: next.getUTCFullYear(),
      month: next.getUTCMonth() + 1,
      day: next.getUTCDate(),
    };
  }

  private ceilToSlot(minutes: number) {
    return Math.max(SLOT_MINUTES, Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES);
  }

  async delete(userId: string, id: string) {
    const res = await this.prisma.$transaction(async (tx) => {
      await tx.scheduleEntry.deleteMany({ where: { userId, taskId: id } });
      return tx.task.deleteMany({ where: { id, userId } });
    });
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
