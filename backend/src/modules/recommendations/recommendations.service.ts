import { Injectable } from '@nestjs/common';
import { EntryType, Prisma, RecommendationType, TaskStatus, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { ApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from '../schedule/schedule.service';

type Interval = { start: Date; end: Date };

type ExpandedBlock = { id: string; title: string; type: TimeBlockType; availabilityMode: TimeBlockAvailabilityMode; start: Date; end: Date };
type WorkHours = {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
};
type ScheduledTaskEntry = {
  id: string;
  taskId: string;
  title: string;
  priority: number;
  durationMin: number;
  deadline: Date | null;
  actualStart: Date | null;
  createdAt: Date;
  startTime: Date;
  endTime: Date;
};
type ActiveTask = {
  id: string;
  title: string;
  priority: number;
  durationMin: number;
  deadline: Date | null;
  actualStart: Date | null;
  createdAt: Date;
  isSplitAllowed: boolean;
};
type RecommendationImpact = {
  weekLoadBefore: number;
  weekLoadAfter: number;
  primaryDayDate: string | null;
  primaryDayLoadBefore: number | null;
  primaryDayLoadAfter: number | null;
  secondaryDayDate: string | null;
  secondaryDayLoadBefore: number | null;
  secondaryDayLoadAfter: number | null;
  conflictsBefore: number;
  conflictsAfter: number;
  movedMinutes: number;
  freedMinutes: number;
  freeMinutesBefore?: number;
  freeMinutesAfter?: number;
};
type ActionMutation = {
  scheduleEntryId: string;
  taskId: string;
  startTime: string;
  endTime: string;
  previousStartTime?: string | null;
  previousEndTime?: string | null;
};
type RecommendationPayload = { mutations: ActionMutation[] };
type RecommendationDraft = {
  type: RecommendationType;
  title: string;
  description: string;
  reason: string;
  priority: number;
  targetDate: string | null;
  primaryTaskId: string | null;
  impact: RecommendationImpact;
  actionPayload: RecommendationPayload;
};

const SLOT_MINUTES = 15;

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduleService: ScheduleService,
  ) {}

  countActive(userId: string) {
    return this.prisma.recommendation.count({ where: { userId, status: false } });
  }

  async list(userId: string, from?: Date, to?: Date) {
    const recommendations = await this.prisma.recommendation.findMany({
      where: {
        userId,
        ...(from || to
          ? {
              createdAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      },
      include: { task: true },
      orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
    });

    const taskMap = new Map(recommendations.flatMap((item) => (item.task ? [[item.task.id, item.task]] : [])));
    return recommendations.map((item) => this.toResponse(item, taskMap));
  }

  async generate(userId: string, from: Date, to: Date, forceRefresh: boolean) {
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      throw new ApiError('VALIDATION_ERROR', 'Некорректный диапазон генерации рекомендаций');
    }

    if (forceRefresh) {
      await this.prisma.recommendation.deleteMany({ where: { userId, status: false } });
    }

    const [user, tasks, entries, timeBlocks] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true, preferredDayStart: true, preferredDayEnd: true },
      }),
      this.prisma.task.findMany({
        where: { userId, parentId: null, status: { in: [TaskStatus.pending, TaskStatus.scheduled, TaskStatus.in_progress] } },
        orderBy: [{ createdAt: 'asc' }],
      }),
      this.prisma.scheduleEntry.findMany({
        where: { userId, AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }] },
        include: { task: true },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.timeBlock.findMany({
        where: {
          userId,
          isActive: true,
          OR: [
            { repeatRule: { not: null } },
            { AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }] },
          ],
        },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    await this.prisma.recommendation.deleteMany({ where: { userId, status: false } });

    const activeTasks = tasks.map<ActiveTask>((task) => ({
      id: task.id,
      title: task.title,
      priority: task.priority,
      durationMin: task.durationMin,
      deadline: task.deadline,
      actualStart: task.actualStart,
      createdAt: task.createdAt,
      isSplitAllowed: task.isSplitAllowed,
    }));

    const expandedBlocks = this.expandBlocks(timeBlocks, from, to);
    const workHours = this.resolveWorkHours(user);
    const scheduledTaskEntries = entries
      .filter((entry) => entry.entryType === EntryType.task && entry.task)
      .map<ScheduledTaskEntry>((entry) => ({
        id: entry.id,
        taskId: entry.taskId!,
        title: entry.task!.title,
        priority: entry.task!.priority,
        durationMin: Math.round((entry.endTime.getTime() - entry.startTime.getTime()) / 60000),
        deadline: entry.task!.deadline,
        actualStart: entry.task!.actualStart,
        createdAt: entry.task!.createdAt,
        startTime: entry.startTime,
        endTime: entry.endTime,
      }));

    const summaryBefore = this.buildSummary(entries, expandedBlocks, activeTasks, from, to);
    const drafts = [
      ...this.buildDeadlineApproachingRecommendations(activeTasks, scheduledTaskEntries, entries, expandedBlocks, workHours, from, to, summaryBefore),
      ...this.buildUnscheduledHighPriorityRecommendations(activeTasks, scheduledTaskEntries, entries, expandedBlocks, workHours, from, to, summaryBefore),
      ...this.buildOverloadedDayRecommendations(summaryBefore),
      ...this.buildLargeUnsplitTaskRecommendations(activeTasks, summaryBefore),
      ...this.buildNoBreaksRecommendation(expandedBlocks, summaryBefore),
      ...this.buildFreeSlotRecommendations(activeTasks, scheduledTaskEntries, entries, expandedBlocks, workHours, from, to, summaryBefore),
      ...this.buildMoveTaskRecommendations(scheduledTaskEntries, entries, expandedBlocks, workHours, activeTasks, from, to, summaryBefore),
      ...this.buildBufferRecommendations(scheduledTaskEntries, entries, expandedBlocks, workHours, activeTasks, from, to, summaryBefore),
      ...this.buildUnscheduledRecommendations(activeTasks, scheduledTaskEntries, entries, expandedBlocks, workHours, from, to, summaryBefore),
    ].sort((left, right) => right.priority - left.priority).slice(0, 8);

    const created = await this.prisma.$transaction(
      drafts.map((item) =>
        this.prisma.recommendation.create({
          data: {
            id: randomUUID(),
            userId,
            taskId: item.primaryTaskId ?? undefined,
            type: item.type,
            title: item.title,
            description: item.description,
            reason: item.reason,
            priority: item.priority,
            targetDate: item.targetDate ? new Date(item.targetDate) : null,
            impact: item.impact as unknown as Prisma.InputJsonValue,
            actionPayload: item.actionPayload as unknown as Prisma.InputJsonValue,
          },
          include: { task: true },
        }),
      ),
    );

    const taskMap = new Map(tasks.map((task) => [task.id, task]));
    return created.map((item) => this.toResponse(item, taskMap));
  }

  async apply(userId: string, recommendationId: string) {
    const recommendation = await this.prisma.recommendation.findFirst({ where: { id: recommendationId, userId }, include: { task: true } });
    if (!recommendation) throw new ApiError('NOT_FOUND', 'Рекомендация не найдена');
    if (recommendation.status) throw new ApiError('CONFLICT', 'Рекомендация уже применена');

    const payload = (recommendation.actionPayload ?? {}) as Prisma.JsonObject;
    const mutations = Array.isArray(payload.mutations) ? (payload.mutations as unknown as ActionMutation[]) : [];

    // Informational recommendations (no mutations) — just acknowledge them
    if (mutations.length === 0) {
      await this.prisma.recommendation.update({ where: { id: recommendation.id }, data: { status: true, appliedAt: new Date() } });
      const refreshed = await this.prisma.recommendation.findFirst({ where: { id: recommendationId, userId }, include: { task: true } });
      const taskMap = new Map(refreshed?.task ? [[refreshed.task.id, refreshed.task]] : []);
      return { recommendation: this.toResponse(refreshed!, taskMap), appliedMutations: 0, rollbackSnapshotId: null };
    }

    const rollbackSnapshot = await this.scheduleService.saveSnapshot(userId, 'apply_recommendation');
    await this.prisma.$transaction(async (tx) => {
      for (const mutation of mutations) {
        const startTime = new Date(mutation.startTime);
        const endTime = new Date(mutation.endTime);
        const scheduledMinutes = Math.max(15, Math.round((endTime.getTime() - startTime.getTime()) / 60000));

        const existing = await tx.scheduleEntry.findFirst({ where: { id: mutation.scheduleEntryId, userId } });
        if (existing) {
          await tx.scheduleEntry.update({ where: { id: existing.id }, data: { startTime, endTime, source: 'recommendation' } });
        } else {
          await tx.scheduleEntry.create({
            data: {
              id: mutation.scheduleEntryId,
              userId,
              taskId: mutation.taskId,
              entryType: EntryType.task,
              startTime,
              endTime,
              status: 'planned',
              source: 'recommendation',
              isLocked: false,
            },
          });
        }

        await tx.task.updateMany({
          where: { id: mutation.taskId, userId },
          data: { actualStart: startTime, durationMin: scheduledMinutes, scheduledMinutes, status: TaskStatus.scheduled },
        });
      }

      await tx.recommendation.update({ where: { id: recommendation.id }, data: { status: true, appliedAt: new Date() } });
    });

    const refreshed = await this.prisma.recommendation.findFirst({ where: { id: recommendationId, userId }, include: { task: true } });
    const taskMap = new Map(refreshed?.task ? [[refreshed.task.id, refreshed.task]] : []);
    return { recommendation: this.toResponse(refreshed!, taskMap), appliedMutations: mutations.length, rollbackSnapshotId: rollbackSnapshot.id };
  }

  private buildMutation(
    scheduleEntryId: string,
    taskId: string,
    startTime: Date,
    endTime: Date,
    previous?: { startTime: Date; endTime: Date },
  ): ActionMutation {
    return {
      scheduleEntryId,
      taskId,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      previousStartTime: previous?.startTime.toISOString() ?? null,
      previousEndTime: previous?.endTime.toISOString() ?? null,
    };
  }

  private zeroImpact(summaryBefore: ReturnType<RecommendationsService['buildSummary']>, overrides: Partial<RecommendationImpact> = {}): RecommendationImpact {
    return {
      weekLoadBefore: summaryBefore.weekLoadIndex,
      weekLoadAfter: summaryBefore.weekLoadIndex,
      primaryDayDate: null,
      primaryDayLoadBefore: null,
      primaryDayLoadAfter: null,
      secondaryDayDate: null,
      secondaryDayLoadBefore: null,
      secondaryDayLoadAfter: null,
      conflictsBefore: summaryBefore.unscheduledCount,
      conflictsAfter: summaryBefore.unscheduledCount,
      movedMinutes: 0,
      freedMinutes: 0,
      freeMinutesBefore: summaryBefore.freeMinutes,
      freeMinutesAfter: summaryBefore.freeMinutes,
      ...overrides,
    };
  }

  private buildDeadlineApproachingRecommendations(
    tasks: ActiveTask[],
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const now = new Date();
    const twoDaysMs = 2 * 24 * 60 * 60 * 1000;
    const scheduledIds = new Set(scheduledTaskEntries.map((e) => e.taskId));
    const urgentUnscheduled = tasks
      .filter((t) => t.deadline && t.deadline > now && t.deadline.getTime() - now.getTime() <= twoDaysMs && !scheduledIds.has(t.id))
      .sort((a, b) => a.deadline!.getTime() - b.deadline!.getTime());

    return urgentUnscheduled.slice(0, 2).map((task) => {
      const limitTo = task.deadline! < to ? task.deadline! : to;
      const placement = this.findFirstPlacement(task, scheduledTaskEntries, expandedBlocks, workHours, from, limitTo);
      const deadlineLabel = task.deadline!.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long' });

      if (!placement) {
        return {
          type: RecommendationType.reschedule_day,
          title: `Срочно: «${task.title}» — дедлайн ${deadlineLabel}, нет окна`,
          description: 'Не найдено свободного окна до дедлайна. Измените дедлайн, сократите задачу или перенесите другие дела.',
          reason: `Задача должна быть завершена до ${deadlineLabel}, но не запланирована.`,
          priority: 1,
          targetDate: this.toDayKey(task.deadline!),
          primaryTaskId: task.id,
          impact: this.zeroImpact(summaryBefore),
          actionPayload: { mutations: [] },
        };
      }

      const fakeEntryId = randomUUID();
      const simulatedEntries = [...entries, { id: fakeEntryId, taskId: task.id, entryType: EntryType.task, startTime: placement.start, endTime: placement.end }];
      const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);
      const targetDay = this.toDayKey(placement.start);

      return {
        type: RecommendationType.reschedule_day,
        title: `Срочно: «${task.title}» — дедлайн ${deadlineLabel}`,
        description: `Задача не запланирована, а дедлайн через 2 дня. Найдено ближайшее доступное окно.`,
        reason: `Дедлайн: ${deadlineLabel}. Задача не имеет временного слота.`,
        priority: 1,
        targetDate: targetDay,
        primaryTaskId: task.id,
        impact: {
          weekLoadBefore: summaryBefore.weekLoadIndex,
          weekLoadAfter: after.weekLoadIndex,
          primaryDayDate: targetDay,
          primaryDayLoadBefore: summaryBefore.days.get(targetDay)?.loadIndex ?? null,
          primaryDayLoadAfter: after.days.get(targetDay)?.loadIndex ?? null,
          secondaryDayDate: null, secondaryDayLoadBefore: null, secondaryDayLoadAfter: null,
          conflictsBefore: summaryBefore.unscheduledCount,
          conflictsAfter: after.unscheduledCount,
          movedMinutes: task.durationMin,
          freedMinutes: 0,
        },
        actionPayload: { mutations: [this.buildMutation(fakeEntryId, task.id, placement.start, placement.end)] },
      };
    });
  }

  private buildUnscheduledHighPriorityRecommendations(
    tasks: ActiveTask[],
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const scheduledIds = new Set(scheduledTaskEntries.map((e) => e.taskId));
    const highPriorityUnscheduled = tasks
      .filter((t) => t.priority === 3 && !scheduledIds.has(t.id))
      .sort((a, b) => {
        if (!!a.deadline !== !!b.deadline) return a.deadline ? -1 : 1;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

    return highPriorityUnscheduled.slice(0, 2).map((task) => {
      const placement = this.findFirstPlacement(task, scheduledTaskEntries, expandedBlocks, workHours, from, to);

      if (!placement) {
        return {
          type: RecommendationType.reschedule_day,
          title: `Задача с высоким приоритетом «${task.title}» не в расписании`,
          description: 'Задача П3 не получила временной слот. Запустите автопланирование или разместите её вручную.',
          reason: 'Задачи с приоритетом П3 должны планироваться в первую очередь.',
          priority: 1,
          targetDate: null,
          primaryTaskId: task.id,
          impact: this.zeroImpact(summaryBefore),
          actionPayload: { mutations: [] },
        };
      }

      const fakeEntryId = randomUUID();
      const simulatedEntries = [...entries, { id: fakeEntryId, taskId: task.id, entryType: EntryType.task, startTime: placement.start, endTime: placement.end }];
      const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);
      const targetDay = this.toDayKey(placement.start);

      return {
        type: RecommendationType.reschedule_day,
        title: `Приоритетная задача «${task.title}» — найдено окно`,
        description: 'Задача П3 без слота в расписании. Система нашла ближайшее свободное время.',
        reason: 'Задачи с высоким приоритетом должны быть запланированы первыми.',
        priority: 1,
        targetDate: targetDay,
        primaryTaskId: task.id,
        impact: {
          weekLoadBefore: summaryBefore.weekLoadIndex,
          weekLoadAfter: after.weekLoadIndex,
          primaryDayDate: targetDay,
          primaryDayLoadBefore: summaryBefore.days.get(targetDay)?.loadIndex ?? null,
          primaryDayLoadAfter: after.days.get(targetDay)?.loadIndex ?? null,
          secondaryDayDate: null, secondaryDayLoadBefore: null, secondaryDayLoadAfter: null,
          conflictsBefore: summaryBefore.unscheduledCount,
          conflictsAfter: after.unscheduledCount,
          movedMinutes: task.durationMin,
          freedMinutes: 0,
        },
        actionPayload: { mutations: [this.buildMutation(fakeEntryId, task.id, placement.start, placement.end)] },
      };
    });
  }

  private buildOverloadedDayRecommendations(
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const OVERLOAD_TASK_MINUTES = 8 * 60; // 8 hours of tasks
    return [...summaryBefore.days.values()]
      .filter((day) => day.taskMinutes >= OVERLOAD_TASK_MINUTES)
      .sort((a, b) => b.taskMinutes - a.taskMinutes)
      .slice(0, 2)
      .map((day) => {
        const h = Math.floor(day.taskMinutes / 60);
        const m = day.taskMinutes % 60;
        const timeLabel = m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
        return {
          type: RecommendationType.reduce_load,
          title: `Перегруженный день: ${this.formatHumanDay(day.date)}`,
          description: `В этот день запланировано ${timeLabel} задач — это больше 8 часов. Рекомендуем перенести часть на другой день.`,
          reason: `Длительная работа без разгрузки снижает концентрацию и качество результата.`,
          priority: 1,
          targetDate: day.date,
          primaryTaskId: null,
          impact: this.zeroImpact(summaryBefore, { primaryDayDate: day.date, primaryDayLoadBefore: day.loadIndex, primaryDayLoadAfter: day.loadIndex }),
          actionPayload: { mutations: [] },
        };
      });
  }

  private buildLargeUnsplitTaskRecommendations(
    tasks: ActiveTask[],
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const LARGE_MINUTES = 3 * 60;
    return tasks
      .filter((t) => t.durationMin > LARGE_MINUTES && !t.isSplitAllowed)
      .sort((a, b) => b.durationMin - a.durationMin)
      .slice(0, 2)
      .map((task) => {
        const h = Math.floor(task.durationMin / 60);
        const m = task.durationMin % 60;
        const timeLabel = m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
        return {
          type: RecommendationType.split_task,
          title: `Длинная задача «${task.title}» не разбита (${timeLabel})`,
          description: 'Включите разбивку задачи или разделите её вручную на более короткие части для лучшей планируемости.',
          reason: `Задачи дольше 3 часов сложнее вписывать в расписание целым блоком — они часто остаются незапланированными.`,
          priority: 2,
          targetDate: null,
          primaryTaskId: task.id,
          impact: this.zeroImpact(summaryBefore),
          actionPayload: { mutations: [] },
        };
      });
  }

  private buildNoBreaksRecommendation(
    expandedBlocks: ExpandedBlock[],
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const hasBreakTime = expandedBlocks.some((b) => b.type === TimeBlockType.personal || b.type === TimeBlockType.sport);
    if (hasBreakTime) return [];
    return [{
      type: RecommendationType.add_buffer,
      title: 'Нет личного времени или спорта на этой неделе',
      description: 'В расписании нет блоков «Личное» или «Спорт». Добавьте регулярные перерывы для восстановления.',
      reason: 'Непрерывная работа без отдыха увеличивает риск усталости и снижает общую продуктивность.',
      priority: 2,
      targetDate: null,
      primaryTaskId: null,
      impact: this.zeroImpact(summaryBefore),
      actionPayload: { mutations: [] },
    }];
  }

  private buildFreeSlotRecommendations(
    tasks: ActiveTask[],
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ): RecommendationDraft[] {
    const FREE_SLOT_MINUTES = 120;
    const availability = this.buildAvailabilityWindows(expandedBlocks, workHours, from, to);
    const taskIntervals = this.normalizeIntervals(scheduledTaskEntries.map((e) => ({ start: e.startTime, end: e.endTime })));
    const freeIntervals = this.subtractIntervals(availability, taskIntervals)
      .filter((interval) => (interval.end.getTime() - interval.start.getTime()) / 60000 >= FREE_SLOT_MINUTES)
      .sort((a, b) => (b.end.getTime() - b.start.getTime()) - (a.end.getTime() - a.start.getTime()));

    if (freeIntervals.length === 0) return [];

    const scheduledIds = new Set(scheduledTaskEntries.map((e) => e.taskId));
    const bestSlot = freeIntervals[0];
    const slotMinutes = Math.round((bestSlot.end.getTime() - bestSlot.start.getTime()) / 60000);
    const slotDay = this.toDayKey(bestSlot.start);
    const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const slotLabel = `${fmt(bestSlot.start)}–${fmt(bestSlot.end)}`;

    const candidateTask = tasks
      .filter((t) => !scheduledIds.has(t.id) && t.durationMin <= slotMinutes)
      .sort((a, b) => b.priority - a.priority || a.durationMin - b.durationMin)[0];

    if (candidateTask) {
      const placement = { start: bestSlot.start, end: new Date(bestSlot.start.getTime() + candidateTask.durationMin * 60000) };
      const fakeEntryId = randomUUID();
      const simulatedEntries = [...entries, { id: fakeEntryId, taskId: candidateTask.id, entryType: EntryType.task, startTime: placement.start, endTime: placement.end }];
      const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);

      return [{
        type: RecommendationType.move_task,
        title: `Свободное окно ${slotLabel} — можно разместить «${candidateTask.title}»`,
        description: `${this.formatHumanDay(slotDay)} есть незаполненное окно ${slotLabel}. Задача войдёт в него без конфликтов.`,
        reason: `Обнаружено незаполненное окно ${Math.floor(slotMinutes / 60)} ч ${slotMinutes % 60} мин (${freeIntervals.length} всего).`,
        priority: 2,
        targetDate: slotDay,
        primaryTaskId: candidateTask.id,
        impact: {
          weekLoadBefore: summaryBefore.weekLoadIndex,
          weekLoadAfter: after.weekLoadIndex,
          primaryDayDate: slotDay,
          primaryDayLoadBefore: summaryBefore.days.get(slotDay)?.loadIndex ?? null,
          primaryDayLoadAfter: after.days.get(slotDay)?.loadIndex ?? null,
          secondaryDayDate: null, secondaryDayLoadBefore: null, secondaryDayLoadAfter: null,
          conflictsBefore: summaryBefore.unscheduledCount,
          conflictsAfter: after.unscheduledCount,
          movedMinutes: candidateTask.durationMin,
          freedMinutes: 0,
        },
        actionPayload: { mutations: [this.buildMutation(fakeEntryId, candidateTask.id, placement.start, placement.end)] },
      }];
    }

    return [{
      type: RecommendationType.move_task,
      title: `Незаполненные окна в расписании: ${slotLabel}`,
      description: `${this.formatHumanDay(slotDay)} есть свободное окно ${Math.floor(slotMinutes / 60)} ч. Уплотните расписание или добавьте новые задачи.`,
      reason: `Найдено ${freeIntervals.length} свободных окон > 2 ч. Расписание можно оптимизировать.`,
      priority: 2,
      targetDate: slotDay,
      primaryTaskId: null,
      impact: this.zeroImpact(summaryBefore),
      actionPayload: { mutations: [] },
    }];
  }

  private buildMoveTaskRecommendations(
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    tasks: ActiveTask[],
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ) {
    const recommendations: RecommendationDraft[] = [];
    const busyDays = [...summaryBefore.days.values()].filter((day) => day.loadIndex >= 75).sort((a, b) => b.loadIndex - a.loadIndex);
    const freeDays = [...summaryBefore.days.values()].filter((day) => day.freeMinutes >= 60 && day.loadIndex <= 60).sort((a, b) => a.loadIndex - b.loadIndex);

    for (const busyDay of busyDays) {
      const candidateEntries = scheduledTaskEntries
        .filter((entry) => this.toDayKey(entry.startTime) === busyDay.date)
        .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : b.durationMin - a.durationMin));

      for (const candidate of candidateEntries) {
        for (const freeDay of freeDays) {
          if (freeDay.date === busyDay.date) continue;
          const placement = this.findPlacementForDay(candidate, scheduledTaskEntries, expandedBlocks, workHours, freeDay.date, from, to);
          if (!placement) continue;

          const simulatedEntries = entries.map((entry) => entry.id === candidate.id ? { ...entry, startTime: placement.start, endTime: placement.end } : entry);
          const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);

          recommendations.push({
            type: RecommendationType.move_task,
            title: `Перенести "${candidate.title}" на ${this.formatHumanDay(freeDay.date)}`,
            description: 'Задача уйдет с перегруженного дня в более свободный интервал без нарушения дедлайна.',
            reason: `Сейчас ${this.formatHumanDay(busyDay.date)} имеет индекс ${busyDay.loadIndex}%, а ${this.formatHumanDay(freeDay.date)} загружен заметно меньше.`,
            priority: 3,
            targetDate: freeDay.date,
            primaryTaskId: candidate.taskId,
            impact: {
              weekLoadBefore: summaryBefore.weekLoadIndex,
              weekLoadAfter: after.weekLoadIndex,
              primaryDayDate: busyDay.date,
              primaryDayLoadBefore: busyDay.loadIndex,
              primaryDayLoadAfter: after.days.get(busyDay.date)?.loadIndex ?? null,
              secondaryDayDate: freeDay.date,
              secondaryDayLoadBefore: freeDay.loadIndex,
              secondaryDayLoadAfter: after.days.get(freeDay.date)?.loadIndex ?? null,
              conflictsBefore: summaryBefore.unscheduledCount,
              conflictsAfter: after.unscheduledCount,
              movedMinutes: candidate.durationMin,
              freedMinutes: candidate.durationMin,
            },
            actionPayload: { mutations: [this.buildMutation(candidate.id, candidate.taskId, placement.start, placement.end, candidate)] },
          });
          break;
        }
        if (recommendations.length > 0) break;
      }
      if (recommendations.length >= 2) break;
    }

    return recommendations;
  }

  private buildBufferRecommendations(
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    tasks: ActiveTask[],
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ) {
    const recommendations: RecommendationDraft[] = [];
    const tasksByDay = new Map<string, ScheduledTaskEntry[]>();
    for (const entry of scheduledTaskEntries) {
      const key = this.toDayKey(entry.startTime);
      const bucket = tasksByDay.get(key) ?? [];
      bucket.push(entry);
      tasksByDay.set(key, bucket);
    }

    for (const [day, dayEntries] of tasksByDay.entries()) {
      const sorted = [...dayEntries].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
      for (let index = 1; index < sorted.length; index += 1) {
        const previous = sorted[index - 1];
        const current = sorted[index];
        const gapMinutes = Math.round((current.startTime.getTime() - previous.endTime.getTime()) / 60000);
        if (gapMinutes >= 15) continue;

        const shiftedStart = new Date(previous.endTime.getTime() + 15 * 60000);
        const shiftedEnd = new Date(shiftedStart.getTime() + current.durationMin * 60000);
        if (!this.canPlaceShiftedEntry(current, shiftedStart, shiftedEnd, scheduledTaskEntries, expandedBlocks, workHours, from, to)) continue;

        const simulatedEntries = entries.map((entry) => entry.id === current.id ? { ...entry, startTime: shiftedStart, endTime: shiftedEnd } : entry);
        const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);
        const dayBefore = summaryBefore.days.get(day);
        const dayAfter = after.days.get(day);

        recommendations.push({
          type: RecommendationType.add_buffer,
          title: `Добавить 15 мин буфера перед "${current.title}"`,
          description: 'Между задачами появится короткая пауза, а план дня станет менее плотным.',
          reason: `Сейчас между "${previous.title}" и "${current.title}" нет перерыва.`,
          priority: 2,
          targetDate: day,
          primaryTaskId: current.taskId,
          impact: {
            weekLoadBefore: summaryBefore.weekLoadIndex,
            weekLoadAfter: after.weekLoadIndex,
            primaryDayDate: day,
            primaryDayLoadBefore: dayBefore?.loadIndex ?? null,
            primaryDayLoadAfter: dayAfter?.loadIndex ?? null,
            secondaryDayDate: null,
            secondaryDayLoadBefore: null,
            secondaryDayLoadAfter: null,
            conflictsBefore: summaryBefore.unscheduledCount,
            conflictsAfter: after.unscheduledCount,
            movedMinutes: 15,
            freedMinutes: 0,
          },
          actionPayload: { mutations: [this.buildMutation(current.id, current.taskId, shiftedStart, shiftedEnd, current)] },
        });
        break;
      }
      if (recommendations.length >= 2) break;
    }

    return recommendations;
  }

  private buildUnscheduledRecommendations(
    tasks: ActiveTask[],
    scheduledTaskEntries: ScheduledTaskEntry[],
    entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>,
    expandedBlocks: ExpandedBlock[],
    workHours: WorkHours | null,
    from: Date,
    to: Date,
    summaryBefore: ReturnType<RecommendationsService['buildSummary']>,
  ) {
    const scheduledTaskIds = new Set(scheduledTaskEntries.map((entry) => entry.taskId));
    const unscheduled = tasks
      .filter((task) => !scheduledTaskIds.has(task.id))
      .sort((a, b) => {
        if (!!a.deadline !== !!b.deadline) return a.deadline ? -1 : 1;
        if (a.deadline && b.deadline && a.deadline.getTime() !== b.deadline.getTime()) return a.deadline.getTime() - b.deadline.getTime();
        if (b.priority !== a.priority) return b.priority - a.priority;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

    const recommendations: RecommendationDraft[] = [];
    for (const task of unscheduled) {
      const placement = this.findFirstPlacement(task, scheduledTaskEntries, expandedBlocks, workHours, from, to);
      if (!placement) continue;

      const fakeEntryId = randomUUID();
      const simulatedEntries = [...entries, { id: fakeEntryId, taskId: task.id, entryType: EntryType.task, startTime: placement.start, endTime: placement.end }];
      const after = this.buildSummary(simulatedEntries, expandedBlocks, tasks, from, to);
      const targetDay = this.toDayKey(placement.start);

      recommendations.push({
        type: RecommendationType.reschedule_day,
        title: `Встроить "${task.title}" в ${this.formatHumanDay(targetDay)}`,
        description: 'Система нашла свободное окно для неразмещенной задачи без нарушения дедлайна.',
        reason: 'Задача сейчас не попала в расписание. Предлагаем ближайший доступный интервал.',
        priority: 3,
        targetDate: targetDay,
        primaryTaskId: task.id,
        impact: {
          weekLoadBefore: summaryBefore.weekLoadIndex,
          weekLoadAfter: after.weekLoadIndex,
          primaryDayDate: targetDay,
          primaryDayLoadBefore: summaryBefore.days.get(targetDay)?.loadIndex ?? null,
          primaryDayLoadAfter: after.days.get(targetDay)?.loadIndex ?? null,
          secondaryDayDate: null,
          secondaryDayLoadBefore: null,
          secondaryDayLoadAfter: null,
          conflictsBefore: summaryBefore.unscheduledCount,
          conflictsAfter: after.unscheduledCount,
          movedMinutes: task.durationMin,
          freedMinutes: 0,
        },
        actionPayload: { mutations: [this.buildMutation(fakeEntryId, task.id, placement.start, placement.end)] },
      });
      break;
    }

    return recommendations;
  }

  private findPlacementForDay(task: ScheduledTaskEntry, scheduledTaskEntries: ScheduledTaskEntry[], expandedBlocks: ExpandedBlock[], workHours: WorkHours | null, dayKey: string, from: Date, to: Date) {
    const dayStart = new Date(`${dayKey}T00:00:00`);
    const dayEnd = new Date(`${dayKey}T23:59:59.999`);
    const rangeStart = dayStart < from ? from : dayStart;
    const rangeEnd = dayEnd > to ? to : dayEnd;
    const availability = this.buildAvailabilityWindows(expandedBlocks, workHours, rangeStart, rangeEnd);
    const otherTaskIntervals = scheduledTaskEntries.filter((entry) => entry.id !== task.id).map((entry) => ({ start: entry.startTime, end: entry.endTime }));
    const earliestStart = task.actualStart && task.actualStart > rangeStart ? task.actualStart : rangeStart;
    const latestFinish = task.deadline && task.deadline < rangeEnd ? task.deadline : rangeEnd;
    const taskDuration = this.ceilToSlot(task.durationMin);

    for (const window of availability) {
      let cursor = this.roundUpToSlot(window.start > earliestStart ? window.start : earliestStart);
      const windowEnd = latestFinish < window.end ? latestFinish : window.end;
      while (cursor.getTime() + taskDuration * 60000 <= windowEnd.getTime()) {
        const candidateEnd = new Date(cursor.getTime() + taskDuration * 60000);
        const collides = otherTaskIntervals.some((interval) => candidateEnd > interval.start && cursor < interval.end);
        if (!collides) return { start: cursor, end: candidateEnd };
        cursor = new Date(cursor.getTime() + SLOT_MINUTES * 60000);
      }
    }

    return null;
  }

  private canPlaceShiftedEntry(task: ScheduledTaskEntry, shiftedStart: Date, shiftedEnd: Date, scheduledTaskEntries: ScheduledTaskEntry[], expandedBlocks: ExpandedBlock[], workHours: WorkHours | null, from: Date, to: Date) {
    if (shiftedStart < from || shiftedEnd > to) return false;
    if (task.deadline && shiftedEnd > task.deadline) return false;
    const availability = this.buildAvailabilityWindows(expandedBlocks, workHours, from, to);
    const fitsWindow = availability.some((interval) => shiftedStart >= interval.start && shiftedEnd <= interval.end);
    if (!fitsWindow) return false;
    return !scheduledTaskEntries.filter((entry) => entry.id !== task.id).some((entry) => shiftedEnd > entry.startTime && shiftedStart < entry.endTime);
  }

  private findFirstPlacement(task: ActiveTask, scheduledTaskEntries: ScheduledTaskEntry[], expandedBlocks: ExpandedBlock[], workHours: WorkHours | null, from: Date, to: Date) {
    const availability = this.buildAvailabilityWindows(expandedBlocks, workHours, from, to);
    const earliestStart = task.actualStart && task.actualStart > from ? task.actualStart : from;
    const latestFinish = task.deadline && task.deadline < to ? task.deadline : to;
    const taskDuration = this.ceilToSlot(task.durationMin);
    const busyIntervals = this.normalizeIntervals(scheduledTaskEntries.map((entry) => ({ start: entry.startTime, end: entry.endTime })));

    for (const window of availability) {
      let cursor = this.roundUpToSlot(window.start > earliestStart ? window.start : earliestStart);
      const windowEnd = latestFinish < window.end ? latestFinish : window.end;
      while (cursor.getTime() + taskDuration * 60000 <= windowEnd.getTime()) {
        const candidateEnd = new Date(cursor.getTime() + taskDuration * 60000);
        const collides = busyIntervals.some((interval) => candidateEnd > interval.start && cursor < interval.end);
        if (!collides) return { start: cursor, end: candidateEnd };
        cursor = new Date(cursor.getTime() + SLOT_MINUTES * 60000);
      }
    }

    return null;
  }

  private buildAvailabilityWindows(blocks: ExpandedBlock[], workHours: WorkHours | null, from: Date, to: Date) {
    const baseWindows = workHours
      ? this.buildWorkHourWindows(from, to, workHours)
      : [{ start: from, end: to }];
    const busyBlocks = this.normalizeIntervals(blocks.filter((block) => this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time && block.end >= from && block.start <= to).map((block) => ({ start: block.start < from ? from : block.start, end: block.end > to ? to : block.end })));
    return this.subtractIntervals(this.normalizeIntervals(baseWindows), busyBlocks);
  }

  private getAvailabilityMode(block: { availabilityMode?: TimeBlockAvailabilityMode | null }) {
    return block.availabilityMode ?? TimeBlockAvailabilityMode.visual_only;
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

    return this.normalizeIntervals(windows);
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

  private buildSummary(entries: Array<{ id: string; taskId: string | null; entryType: EntryType; startTime: Date; endTime: Date }>, expandedBlocks: ExpandedBlock[], tasks: ActiveTask[], from: Date, to: Date) {
    const totalMinutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
    const sleepMinutes = this.sumIntervals(this.normalizeIntervals(expandedBlocks.filter((block) => block.type === TimeBlockType.sleep).map((block) => ({ start: block.start, end: block.end }))));
    const occupiedMinutes = this.sumIntervals(this.normalizeIntervals(expandedBlocks.filter((block) => this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time && block.type !== TimeBlockType.sleep).map((block) => ({ start: block.start, end: block.end }))));
    const taskMinutes = this.sumIntervals(this.normalizeIntervals(entries.filter((entry) => entry.entryType === EntryType.task).map((entry) => ({ start: entry.startTime, end: entry.endTime }))));
    const days = new Map<string, { date: string; loadIndex: number; freeMinutes: number; taskMinutes: number }>();

    for (const dayKey of this.listDayKeysBetween(from, to)) {
      const dayStart = new Date(`${dayKey}T00:00:00`);
      const dayEnd = new Date(`${dayKey}T23:59:59.999`);
      const daySleep = this.sumIntervals(this.normalizeIntervals(expandedBlocks.filter((block) => block.type === TimeBlockType.sleep).map((block) => this.clipToRange(block.start, block.end, dayStart, dayEnd)).filter((interval): interval is Interval => !!interval)));
      const dayOccupied = this.sumIntervals(this.normalizeIntervals(expandedBlocks.filter((block) => this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time && block.type !== TimeBlockType.sleep).map((block) => this.clipToRange(block.start, block.end, dayStart, dayEnd)).filter((interval): interval is Interval => !!interval)));
      const dayTasks = this.sumIntervals(this.normalizeIntervals(entries.filter((entry) => entry.entryType === EntryType.task).map((entry) => this.clipToRange(entry.startTime, entry.endTime, dayStart, dayEnd)).filter((interval): interval is Interval => !!interval)));
      const dayTotal = 24 * 60;
      const loadIndex = Number((((daySleep + dayOccupied + dayTasks) / dayTotal) * 100).toFixed(2));
      days.set(dayKey, { date: dayKey, loadIndex, freeMinutes: Math.max(0, dayTotal - daySleep - dayOccupied - dayTasks), taskMinutes: dayTasks });
    }

    const scheduledTaskIds = new Set(entries.filter((entry) => entry.entryType === EntryType.task && entry.taskId).map((entry) => entry.taskId!));
    return {
      weekLoadIndex: totalMinutes === 0 ? 0 : Number((((sleepMinutes + occupiedMinutes + taskMinutes) / totalMinutes) * 100).toFixed(2)),
      freeMinutes: Math.max(0, totalMinutes - sleepMinutes - occupiedMinutes - taskMinutes),
      days,
      unscheduledCount: tasks.filter((task) => !scheduledTaskIds.has(task.id)).length,
    };
  }

  private toResponse(recommendation: Prisma.RecommendationGetPayload<{ include: { task: true } }>, taskMap: Map<string, { id: string; title: string; priority: number; durationMin: number; actualStart: Date | null }>) {
    const impact = (recommendation.impact ?? {}) as Prisma.JsonObject;
    const payload = (recommendation.actionPayload ?? {}) as Prisma.JsonObject;
    const mutations = Array.isArray(payload.mutations) ? (payload.mutations as unknown as ActionMutation[]) : [];
    const affectedTasks = mutations.map((mutation) => {
      const task = taskMap.get(mutation.taskId) ?? recommendation.task;
      if (!task) return null;
      return {
        taskId: task.id,
        title: task.title,
        priority: task.priority,
        durationMin: task.durationMin,
        currentStart: mutation.previousStartTime ?? task.actualStart?.toISOString() ?? null,
        currentEnd: mutation.previousEndTime ?? null,
        proposedStart: mutation.startTime ?? null,
        proposedEnd: mutation.endTime ?? null,
      };
    }).filter((item): item is NonNullable<typeof item> => !!item);

    return {
      id: recommendation.id,
      type: recommendation.type,
      title: recommendation.title,
      description: recommendation.description,
      reason: recommendation.reason,
      priority: recommendation.priority,
      targetDate: recommendation.targetDate ? recommendation.targetDate.toISOString() : null,
      status: recommendation.status,
      createdAt: recommendation.createdAt.toISOString(),
      appliedAt: recommendation.appliedAt ? recommendation.appliedAt.toISOString() : null,
      impact: {
        weekLoadBefore: Number(impact.weekLoadBefore ?? 0),
        weekLoadAfter: Number(impact.weekLoadAfter ?? 0),
        primaryDayDate: (impact.primaryDayDate as string | null) ?? null,
        primaryDayLoadBefore: impact.primaryDayLoadBefore === null || impact.primaryDayLoadBefore === undefined ? null : Number(impact.primaryDayLoadBefore),
        primaryDayLoadAfter: impact.primaryDayLoadAfter === null || impact.primaryDayLoadAfter === undefined ? null : Number(impact.primaryDayLoadAfter),
        secondaryDayDate: (impact.secondaryDayDate as string | null) ?? null,
        secondaryDayLoadBefore: impact.secondaryDayLoadBefore === null || impact.secondaryDayLoadBefore === undefined ? null : Number(impact.secondaryDayLoadBefore),
        secondaryDayLoadAfter: impact.secondaryDayLoadAfter === null || impact.secondaryDayLoadAfter === undefined ? null : Number(impact.secondaryDayLoadAfter),
        conflictsBefore: Number(impact.conflictsBefore ?? 0),
        conflictsAfter: Number(impact.conflictsAfter ?? 0),
        movedMinutes: Number(impact.movedMinutes ?? 0),
        freedMinutes: Number(impact.freedMinutes ?? 0),
        freeMinutesBefore: Number(impact.freeMinutesBefore ?? 0),
        freeMinutesAfter: Number(impact.freeMinutesAfter ?? 0),
      },
      affectedTasks,
    };
  }

  private expandBlocks(timeBlocks: Array<{ id: string; title: string; type: TimeBlockType; availabilityMode?: TimeBlockAvailabilityMode | null; startTime: Date; endTime: Date; repeatRule: string | null }>, from: Date, to: Date) {
    const result: ExpandedBlock[] = [];
    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);
      for (const occurrence of occurrences) {
        result.push({
          id: block.id,
          title: block.title,
          type: block.type,
          availabilityMode: block.availabilityMode ?? TimeBlockAvailabilityMode.visual_only,
          start: occurrence.start,
          end: occurrence.end,
        });
      }
    }
    return result.sort((left, right) => left.start.getTime() - right.start.getTime());
  }

  private expandOccurrences(startTime: Date, endTime: Date, repeatRule: string | null, from: Date, to: Date) {
    if (!repeatRule) return endTime >= from && startTime <= to ? [{ start: startTime, end: endTime }] : [];

    const durationMs = endTime.getTime() - startTime.getTime();
    const freq = this.extractRuleValue(repeatRule, 'FREQ');
    const byDay = this.extractRuleValue(repeatRule, 'BYDAY');
    const occurrences: Interval[] = [];

    if (freq === 'DAILY') {
      const cursor = new Date(startTime);
      while (cursor <= to) {
        const occurrenceEnd = new Date(cursor.getTime() + durationMs);
        if (occurrenceEnd >= from && cursor <= to) occurrences.push({ start: new Date(cursor), end: occurrenceEnd });
        cursor.setDate(cursor.getDate() + 1);
      }
      return occurrences;
    }

    if (freq === 'WEEKLY') {
      const allowedDays = new Set((byDay ?? '').split(',').filter(Boolean));
      const cursor = new Date(from);
      cursor.setHours(startTime.getHours(), startTime.getMinutes(), startTime.getSeconds(), startTime.getMilliseconds());
      while (cursor <= to) {
        const weekday = this.toByDay(cursor);
        if (allowedDays.size === 0 ? weekday === this.toByDay(startTime) : allowedDays.has(weekday)) {
          const occurrenceEnd = new Date(cursor.getTime() + durationMs);
          if (occurrenceEnd >= from && cursor <= to) occurrences.push({ start: new Date(cursor), end: occurrenceEnd });
        }
        cursor.setDate(cursor.getDate() + 1);
      }
      return occurrences;
    }

    return endTime >= from && startTime <= to ? [{ start: startTime, end: endTime }] : [];
  }

  private extractRuleValue(rule: string, key: string) {
    const match = rule.split(';').find((part) => part.startsWith(`${key}=`));
    return match ? match.slice(key.length + 1) : null;
  }

  private toByDay(date: Date) {
    return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][date.getDay()];
  }

  private normalizeIntervals(intervals: Interval[]) {
    const sorted = [...intervals].filter((interval) => interval.start < interval.end).sort((left, right) => left.start.getTime() - right.start.getTime());
    if (sorted.length === 0) return [];
    const merged: Interval[] = [sorted[0]];
    for (const interval of sorted.slice(1)) {
      const last = merged[merged.length - 1];
      if (interval.start <= last.end) {
        if (interval.end > last.end) last.end = interval.end;
      } else {
        merged.push({ start: interval.start, end: interval.end });
      }
    }
    return merged;
  }

  private subtractIntervals(base: Interval[], occupied: Interval[]) {
    let result = [...base];
    for (const busy of occupied) {
      const next: Interval[] = [];
      for (const interval of result) {
        if (busy.end <= interval.start || busy.start >= interval.end) {
          next.push(interval);
          continue;
        }
        if (busy.start > interval.start) next.push({ start: interval.start, end: busy.start });
        if (busy.end < interval.end) next.push({ start: busy.end, end: interval.end });
      }
      result = next;
    }
    return result.filter((interval) => interval.start < interval.end);
  }

  private clipToRange(start: Date, end: Date, rangeStart: Date, rangeEnd: Date) {
    if (end <= rangeStart || start >= rangeEnd) return null;
    return { start: start < rangeStart ? rangeStart : start, end: end > rangeEnd ? rangeEnd : end };
  }

  private sumIntervals(intervals: Interval[]) {
    return intervals.reduce((sum, interval) => sum + Math.round((interval.end.getTime() - interval.start.getTime()) / 60000), 0);
  }

  private listDayKeysBetween(from: Date, to: Date) {
    const cursor = new Date(from);
    cursor.setHours(0, 0, 0, 0);
    const end = new Date(to);
    end.setHours(0, 0, 0, 0);
    const result: string[] = [];
    while (cursor <= end) {
      result.push(this.toDayKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return result;
  }

  private toDayKey(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private roundUpToSlot(date: Date) {
    const rounded = new Date(date);
    rounded.setSeconds(0, 0);
    const minutes = rounded.getMinutes();
    const mod = minutes % SLOT_MINUTES;
    if (mod !== 0) rounded.setMinutes(minutes + (SLOT_MINUTES - mod));
    return rounded;
  }

  private ceilToSlot(minutes: number) {
    return Math.max(SLOT_MINUTES, Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES);
  }

  private formatHumanDay(dayKey: string) {
    return new Date(`${dayKey}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'long', day: '2-digit', month: '2-digit' });
  }
}
