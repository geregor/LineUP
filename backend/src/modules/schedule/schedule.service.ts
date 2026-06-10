import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntrySource, EntryType, Prisma, TaskStatus, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { ApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';

type RebuildStrategy = 'compress' | 'break_optimized';
type ConflictReasonCode =
  | 'NO_FREE_SLOT'
  | 'DEADLINE_TOO_EARLY'
  | 'DURATION_TOO_LONG'
  | 'BLOCKED_BY_FIXED_TIME'
  | 'DEPENDENCY_NOT_DONE'
  | 'OUTSIDE_WORK_HOURS';

type Interval = {
  start: Date;
  end: Date;
};

type TaskCandidate = {
  id: string;
  title: string;
  priority: number;
  durationMin: number;
  deadline: Date | null;
  actualStart: Date | null;
  createdAt: Date;
  dependencies: Array<{ id: string; title: string; status: TaskStatus }>;
};

type ScheduleConflictDetail = {
  taskId: string;
  taskTitle: string;
  durationMin: number;
  deadline: string | null;
  reasonCode: ConflictReasonCode;
  humanReason: string;
  possibleActions: string[];
};

type ExpandedBlock = {
  id: string;
  title: string;
  type: TimeBlockType;
  availabilityMode: TimeBlockAvailabilityMode;
  color: string | null;
  start: Date;
  end: Date;
};

type WorkHours = {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
};

type SnapshotSummary = {
  id: string;
  createdByAction: string;
  createdAt: string;
  itemsCount: number;
};

type PlanningImpact = {
  weekLoadBefore: number;
  weekLoadAfter: number;
  conflictsBefore: number;
  conflictsAfter: number;
  freeMinutesBefore: number;
  freeMinutesAfter: number;
  movedTasks: number;
};


const SLOT_MINUTES = 15;

@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  list(userId: string, from: Date, to: Date) {
    return this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      orderBy: { startTime: 'asc' },
    });
  }

  async exportICal(userId: string, from: Date, to: Date): Promise<string> {
    const entries = await this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      include: {
        task: { select: { title: true, description: true } },
        timeBlock: { select: { title: true, type: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    const toICalDate = (d: Date) =>
      d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

    const now = toICalDate(new Date());

    const vevents = entries.map((e) => {
      const summary = e.task?.title ?? e.timeBlock?.title ?? 'Блок времени';
      const description = e.task?.description ?? e.timeBlock?.type ?? '';
      return [
        'BEGIN:VEVENT',
        `UID:${e.id}@lineup.app`,
        `DTSTAMP:${now}`,
        `DTSTART:${toICalDate(e.startTime)}`,
        `DTEND:${toICalDate(e.endTime)}`,
        `SUMMARY:${summary.replace(/[\\;,]/g, (c) => '\\' + c)}`,
        ...(description ? [`DESCRIPTION:${description.replace(/[\\;,\n]/g, (c) => c === '\n' ? '\\n' : '\\' + c)}`] : []),
        'END:VEVENT',
      ].join('\r\n');
    });

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//LineUP//LineUP Scheduler//RU',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      ...vevents,
      'END:VCALENDAR',
    ].join('\r\n');
  }

  async updateEntry(
    userId: string,
    entryId: string,
    input: { startTime?: Date; endTime?: Date },
  ) {
    const entry = await this.prisma.scheduleEntry.findFirst({
      where: { id: entryId, userId },
    });

    if (!entry) {
      throw new ApiError('NOT_FOUND', 'Schedule entry not found');
    }

    if (entry.entryType !== EntryType.task || !entry.taskId) {
      throw new ApiError('VALIDATION_ERROR', 'Only task schedule entries can be moved');
    }

    const nextStart = input.startTime ?? entry.startTime;
    const nextEnd = input.endTime ?? entry.endTime;

    if (nextEnd <= nextStart) {
      throw new ApiError('VALIDATION_ERROR', 'Schedule entry end must be later than start');
    }

    await this.assertManualPlacementAllowed(userId, entry.id, nextStart, nextEnd);

    const scheduledMinutes = Math.max(15, Math.round((nextEnd.getTime() - nextStart.getTime()) / 60000));

    const [updatedEntry] = await this.prisma.$transaction([
      this.prisma.scheduleEntry.update({
        where: { id: entry.id },
        data: {
          startTime: nextStart,
          endTime: nextEnd,
        },
      }),
      this.prisma.task.update({
        where: { id: entry.taskId },
        data: {
          actualStart: nextStart,
          durationMin: scheduledMinutes,
          scheduledMinutes,
          status: TaskStatus.scheduled,
        },
      }),
    ]);

    return updatedEntry;
  }

  private async assertManualPlacementAllowed(userId: string, entryId: string, nextStart: Date, nextEnd: Date) {
    const [timeBlocks, user, overlappingTasks] = await Promise.all([
      this.prisma.timeBlock.findMany({
        where: {
          userId,
          isActive: true,
          OR: [
            { repeatRule: { not: null } },
            { AND: [{ endTime: { gt: nextStart } }, { startTime: { lt: nextEnd } }] },
          ],
        },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          timezone: true,
          preferredDayStart: true,
          preferredDayEnd: true,
        },
      }),
      this.prisma.scheduleEntry.findMany({
        where: {
          userId,
          id: { not: entryId },
          entryType: EntryType.task,
          AND: [{ endTime: { gt: nextStart } }, { startTime: { lt: nextEnd } }],
        },
      }),
    ]);

    if (overlappingTasks.length > 0) {
      throw new ApiError('CONFLICT', 'Выбранное время пересекается с другой задачей');
    }

    const workHours = this.resolveWorkHours(user);
    const expandedBlocks = this.expandBlocks(timeBlocks, nextStart, nextEnd);
    const availabilityWindows = this.buildAvailabilityWindows(expandedBlocks, nextStart, nextEnd, workHours);
    const fitsAvailability = availabilityWindows.some((window) => nextStart >= window.start && nextEnd <= window.end);

    if (!fitsAvailability) {
      const blockingBlock = expandedBlocks.find((block) =>
        this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time && nextEnd > block.start && nextStart < block.end,
      );
      throw new ApiError(
        'CONFLICT',
        blockingBlock
          ? `Выбранное время пересекается с блокирующим блоком "${blockingBlock.title}"`
          : 'Выбранное время выходит за рабочие часы профиля',
      );
    }
  }

  async rebuild(
    userId: string,
    from: Date,
    to: Date,
    includeRecommendations: boolean,
    strategy: RebuildStrategy = 'compress',
    breakDurationMin = SLOT_MINUTES,
  ) {
    await this.saveSnapshot(userId, 'manual_rebuild');

    const [tasks, timeBlocks, existingScheduleEntries, user] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          userId,
          parentId: null,
          status: { in: [TaskStatus.pending, TaskStatus.scheduled, TaskStatus.in_progress] },
        },
        include: { dependencies: { select: { dependsOnId: true, dependsOn: { select: { title: true, status: true } } } } },
        orderBy: [{ createdAt: 'asc' }],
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
      this.prisma.scheduleEntry.findMany({
        where: {
          userId,
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          timezone: true,
          preferredDayStart: true,
          preferredDayEnd: true,
        },
      }),
    ]);

    const expandedBlocks = this.expandBlocks(timeBlocks, from, to);
    const beforeSummary = this.summarizeSchedule(existingScheduleEntries, expandedBlocks, from, to);
    const taskCandidates: TaskCandidate[] = [];
    for (const task of tasks) {
      const dependencies = (task as any).dependencies?.map((d: { dependsOnId: string; dependsOn: { title: string; status: TaskStatus } }) => ({
        id: d.dependsOnId,
        title: d.dependsOn.title,
        status: d.dependsOn.status,
      })) ?? [];
      if (!task.repeatRule) {
        taskCandidates.push({
          id: task.id,
          title: task.title,
          priority: task.priority,
          durationMin: task.durationMin,
          deadline: task.deadline,
          actualStart: task.actualStart,
          createdAt: task.createdAt,
          dependencies,
        });
      } else {
        const anchor = task.actualStart ?? from;
        const anchorEnd = new Date(anchor.getTime() + task.durationMin * 60_000);
        const occurrences = this.expandOccurrences(anchor, anchorEnd, task.repeatRule, from, to);
        for (const occ of occurrences) {
          taskCandidates.push({
            id: task.id,
            title: task.title,
            priority: task.priority,
            durationMin: task.durationMin,
            deadline: task.deadline,
            actualStart: occ.start,
            createdAt: task.createdAt,
            dependencies,
          });
        }
      }
    }

    const sortedTasks = [...taskCandidates].sort((left, right) => {
      if (!!left.actualStart !== !!right.actualStart) return left.actualStart ? -1 : 1;
      if (left.actualStart && right.actualStart) {
        const preferredDiff = left.actualStart.getTime() - right.actualStart.getTime();
        if (preferredDiff !== 0) return preferredDiff;
      }
      if (!!left.deadline !== !!right.deadline) return left.deadline ? -1 : 1;
      if (left.deadline && right.deadline) {
        const deadlineDiff = left.deadline.getTime() - right.deadline.getTime();
        if (deadlineDiff !== 0) return deadlineDiff;
      }
      if (right.priority !== left.priority) return right.priority - left.priority;
      return left.createdAt.getTime() - right.createdAt.getTime();
    });

    const workHours = this.resolveWorkHours(user);
    const workHourWindows = workHours ? this.buildWorkHourWindows(from, to, workHours) : null;
    const availabilityWindows = this.buildAvailabilityWindows(expandedBlocks, from, to, workHours);
    const scheduledEntries: Prisma.ScheduleEntryCreateManyInput[] = [];
    const taskPlacements: Interval[] = [];
    const conflicts: string[] = [];
    const conflictDetails: ScheduleConflictDetail[] = [];
    const scheduledEndByTaskId = new Map<string, Date>();

    // Multi-pass: tasks with unresolved dependencies are deferred to the next pass
    const remaining = [...sortedTasks];
    for (let pass = 0; pass < 3 && remaining.length > 0; pass++) {
      const deferred: TaskCandidate[] = [];

      for (const task of remaining) {
        const unresolvedDependencies = task.dependencies.filter((dependency) =>
          dependency.status !== TaskStatus.done && !scheduledEndByTaskId.has(dependency.id),
        );
        const allDepsScheduled = unresolvedDependencies.length === 0;
        if (!allDepsScheduled && pass < 2) {
          deferred.push(task);
          continue;
        }

        if (!allDepsScheduled) {
          conflicts.push(task.title);
          conflictDetails.push(this.buildDependencyConflict(task, unresolvedDependencies));
          continue;
        }

        const depEndTimes = task.dependencies
          .map((dependency) => dependency.id)
          .map((id) => scheduledEndByTaskId.get(id))
          .filter((d): d is Date => d !== undefined);
        const taskFrom = depEndTimes.length > 0
          ? new Date(Math.max(...depEndTimes.map((d) => d.getTime()), from.getTime()))
          : from;

        if (workHourWindows && this.hasPreferredIntervalOutsideWorkHours(task, workHourWindows, from, to)) {
          conflicts.push(task.title);
          conflictDetails.push(this.buildOutsideWorkHoursConflict(task, workHourWindows));
          continue;
        }

        const placement = this.findPlacement(task, availabilityWindows, taskPlacements, taskFrom, to, strategy, breakDurationMin);

        if (!placement) {
          conflicts.push(task.title);
          conflictDetails.push(this.explainPlacementConflict(task, availabilityWindows, taskPlacements, taskFrom, to, strategy, breakDurationMin));
          continue;
        }

        scheduledEndByTaskId.set(task.id, placement.end);
        scheduledEntries.push({
          id: randomUUID(),
          userId,
          taskId: task.id,
          entryType: EntryType.task,
          startTime: placement.start,
          endTime: placement.end,
          status: 'planned',
          source: EntrySource.system,
          isLocked: false,
        });

        taskPlacements.push(placement);
      }

      remaining.splice(0, remaining.length, ...deferred);
    }

    const timeBlockEntries: Prisma.ScheduleEntryCreateManyInput[] = expandedBlocks.map((block) => ({
      id: randomUUID(),
      userId,
      timeBlockId: block.id,
      entryType: EntryType.time_block,
      startTime: block.start,
      endTime: block.end,
      status: 'planned',
      source: EntrySource.manual,
      isLocked: true,
    }));

    const scheduledMinutesByTaskId = new Map<string, number>();
    for (const entry of scheduledEntries) {
      if (!entry.taskId) continue;
      const minutes = Math.round(
        (new Date(entry.endTime).getTime() - new Date(entry.startTime).getTime()) / 60000,
      );
      scheduledMinutesByTaskId.set(entry.taskId, (scheduledMinutesByTaskId.get(entry.taskId) ?? 0) + minutes);
    }
    const scheduledTaskIds = new Set(scheduledMinutesByTaskId.keys());
    const candidateTaskIds = [...new Set(taskCandidates.map((task) => task.id))];
    const unscheduledCandidateTaskIds = candidateTaskIds.filter((taskId) => !scheduledTaskIds.has(taskId));

    await this.prisma.$transaction([
      this.prisma.scheduleEntry.deleteMany({
        where: {
          userId,
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
      }),
      ...(timeBlockEntries.length > 0 ? [this.prisma.scheduleEntry.createMany({ data: timeBlockEntries })] : []),
      ...(scheduledEntries.length > 0 ? [this.prisma.scheduleEntry.createMany({ data: scheduledEntries })] : []),
      ...(unscheduledCandidateTaskIds.length > 0
        ? [
            this.prisma.task.updateMany({
              where: {
                userId,
                id: { in: unscheduledCandidateTaskIds },
                status: TaskStatus.scheduled,
              },
              data: {
                status: TaskStatus.pending,
                scheduledMinutes: 0,
              },
            }),
          ]
        : []),
      ...[...scheduledMinutesByTaskId.entries()].map(([taskId, scheduledMinutes]) =>
        this.prisma.task.update({
          where: { id: taskId },
          data: {
            status: TaskStatus.scheduled,
            scheduledMinutes,
          },
        }),
      ),
    ]);

    const afterSummary = this.summarizeSchedule([...timeBlockEntries, ...scheduledEntries], expandedBlocks, from, to);
    const conflictsBefore = this.countUnscheduledTasks(taskCandidates, existingScheduleEntries);
    const planningImpact: PlanningImpact = {
      weekLoadBefore: beforeSummary.loadIndex,
      weekLoadAfter: afterSummary.loadIndex,
      conflictsBefore,
      conflictsAfter: conflicts.length,
      freeMinutesBefore: beforeSummary.freeMinutes,
      freeMinutesAfter: afterSummary.freeMinutes,
      movedTasks: this.countMovedTasks(existingScheduleEntries, scheduledEntries),
    };

    const result = {
      rebuildId: randomUUID(),
      updatedEntries: scheduledEntries.length + timeBlockEntries.length,
      skippedTasks: conflicts.length,
      overloadDays: this.collectOverloadDays(scheduledEntries),
      generatedRecommendations: includeRecommendations ? conflicts.length : 0,
      strategy,
      slotMinutes: SLOT_MINUTES,
      conflicts,
      conflictDetails,
      planningImpact,
    };

    this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, notificationsEnabled: true } })
      .then((user) => {
        if (user?.notificationsEnabled) {
          this.eventEmitter.emit('schedule.rebuilt', {
            userId,
            email: user.email,
            name: user.name,
            scheduledTasks: scheduledEntries.length,
            conflicts: conflicts.length,
          });
        }
      })
      .catch(() => {});

    return result;
  }

  async saveSnapshot(userId: string, createdByAction = 'manual_snapshot') {
    const entries = await this.prisma.scheduleEntry.findMany({
      where: { userId },
      orderBy: { startTime: 'asc' },
    });

    const snapshotGroupId = randomUUID();
    const snapshotCreatedAt = new Date();

    await this.prisma.$transaction([
      this.prisma.scheduleSnapshotItem.deleteMany({ where: { userId } }),
      ...(entries.length > 0
        ? [
            this.prisma.scheduleSnapshotItem.createMany({
              data: entries.map((entry) => ({
                id: randomUUID(),
                userId,
                snapshotGroupId,
                createdByAction,
                snapshotCreatedAt,
                taskId: entry.taskId,
                timeBlockId: entry.timeBlockId,
                entryType: entry.entryType,
                startTime: entry.startTime,
                endTime: entry.endTime,
                status: entry.status,
                source: entry.source,
                isLocked: entry.isLocked,
              })),
            }),
          ]
        : []),
    ]);

    return {
      id: snapshotGroupId,
      createdByAction,
      createdAt: snapshotCreatedAt.toISOString(),
      itemsCount: entries.length,
    };
  }

  async listSnapshots(userId: string) {
    const groups = await this.prisma.scheduleSnapshotItem.groupBy({
      by: ['snapshotGroupId', 'createdByAction', 'snapshotCreatedAt'],
      where: { userId },
      _count: { _all: true },
      orderBy: { snapshotCreatedAt: 'desc' },
    });

    return groups.map<SnapshotSummary>((g) => ({
      id: g.snapshotGroupId,
      createdByAction: g.createdByAction,
      createdAt: g.snapshotCreatedAt.toISOString(),
      itemsCount: g._count._all,
    }));
  }

  async restoreSnapshot(userId: string, snapshotId: string) {
    const items = await this.prisma.scheduleSnapshotItem.findMany({
      where: { snapshotGroupId: snapshotId, userId },
      orderBy: { startTime: 'asc' },
    });

    const anchor = await this.prisma.scheduleSnapshotItem.findFirst({ where: { userId } });
    if (!anchor || anchor.snapshotGroupId !== snapshotId) {
      throw new ApiError('NOT_FOUND', 'Schedule snapshot not found');
    }

    const snapshotCreatedAt = anchor.snapshotCreatedAt;
    const taskIdsInSnapshot = [...new Set(items.map((item) => item.taskId).filter(Boolean))] as string[];

    await this.prisma.$transaction(async (tx) => {
      await tx.scheduleEntry.deleteMany({ where: { userId } });

      if (items.length > 0) {
        await tx.scheduleEntry.createMany({
          data: items.map((item) => ({
            id: randomUUID(),
            userId,
            taskId: item.taskId,
            timeBlockId: item.timeBlockId,
            entryType: item.entryType,
            startTime: item.startTime,
            endTime: item.endTime,
            status: item.status,
            source: item.source,
            isLocked: item.isLocked,
          })),
        });
      }

      await tx.task.updateMany({
        where: { userId, status: TaskStatus.scheduled },
        data: { status: TaskStatus.pending, scheduledMinutes: 0 },
      });

      for (const taskId of taskIdsInSnapshot) {
        const minutes = items
          .filter((item) => item.taskId === taskId)
          .reduce((sum, item) => sum + Math.round((item.endTime.getTime() - item.startTime.getTime()) / 60000), 0);

        await tx.task.updateMany({
          where: { id: taskId, userId },
          data: { status: TaskStatus.scheduled, scheduledMinutes: minutes },
        });
      }
    });

    return {
      restoredSnapshotId: snapshotId,
      restoredEntries: items.length,
      createdAt: snapshotCreatedAt.toISOString(),
    };
  }

  private summarizeSchedule(
    entries: Array<{ entryType: EntryType; startTime: Date | string; endTime: Date | string }>,
    expandedBlocks: ExpandedBlock[],
    from: Date,
    to: Date,
  ) {
    const totalMinutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
    const sleepMinutes = this.sumIntervals(this.normalizeIntervals(
      expandedBlocks
        .filter((block) => block.type === TimeBlockType.sleep)
        .map((block) => this.clipToRange(block.start, block.end, from, to))
        .filter((interval): interval is Interval => !!interval),
    ));
    const occupiedMinutes = this.sumIntervals(this.normalizeIntervals(
      expandedBlocks
        .filter((block) => this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time && block.type !== TimeBlockType.sleep)
        .map((block) => this.clipToRange(block.start, block.end, from, to))
        .filter((interval): interval is Interval => !!interval),
    ));
    const taskMinutes = this.sumIntervals(this.normalizeIntervals(
      entries
        .filter((entry) => entry.entryType === EntryType.task)
        .map((entry) => this.clipToRange(new Date(entry.startTime), new Date(entry.endTime), from, to))
        .filter((interval): interval is Interval => !!interval),
    ));
    const awakeMinutes = Math.max(1, totalMinutes - sleepMinutes);
    const freeMinutes = Math.max(0, awakeMinutes - occupiedMinutes - taskMinutes);
    const loadIndex = Math.min(100, Number((((occupiedMinutes + taskMinutes) / awakeMinutes) * 100).toFixed(2)));
    return { loadIndex, freeMinutes, taskMinutes, occupiedMinutes };
  }

  private countUnscheduledTasks(tasks: TaskCandidate[], entries: Array<{ entryType: EntryType; taskId: string | null }>) {
    const scheduledTaskIds = new Set(entries.filter((entry) => entry.entryType === EntryType.task && entry.taskId).map((entry) => entry.taskId!));
    return tasks.filter((task) => !scheduledTaskIds.has(task.id)).length;
  }

  private countMovedTasks(
    beforeEntries: Array<{ entryType: EntryType; taskId: string | null; startTime: Date; endTime: Date }>,
    afterEntries: Prisma.ScheduleEntryCreateManyInput[],
  ) {
    const beforeByTaskId = new Map(
      beforeEntries
        .filter((entry) => entry.entryType === EntryType.task && entry.taskId)
        .map((entry) => [entry.taskId!, entry.startTime.toISOString() + '|' + entry.endTime.toISOString()]),
    );
    return afterEntries.filter((entry) => {
      if (!entry.taskId) return false;
      const previous = beforeByTaskId.get(entry.taskId);
      const next = new Date(entry.startTime).toISOString() + '|' + new Date(entry.endTime).toISOString();
      return previous !== next;
    }).length;
  }

  private clipToRange(start: Date, end: Date, rangeStart: Date, rangeEnd: Date) {
    if (end <= rangeStart || start >= rangeEnd) return null;
    return {
      start: start < rangeStart ? rangeStart : start,
      end: end > rangeEnd ? rangeEnd : end,
    };
  }

  private buildAvailabilityWindows(blocks: ExpandedBlock[], from: Date, to: Date, workHours: WorkHours | null = null) {
    const baseWindows = workHours
      ? this.buildWorkHourWindows(from, to, workHours)
      : [{ start: from, end: to }];

    const busyBlocks = this.normalizeIntervals(
      blocks
        .filter((block) => this.getAvailabilityMode(block) === TimeBlockAvailabilityMode.blocks_time)
        .map((block) => ({ start: block.start, end: block.end })),
    );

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

  private findPlacement(
    task: TaskCandidate,
    availabilityWindows: Interval[],
    scheduledTasks: Interval[],
    from: Date,
    to: Date,
    strategy: RebuildStrategy,
    breakDurationMin: number,
  ) {
    const taskDuration = this.ceilToSlot(task.durationMin);
    const breakDuration = strategy === 'break_optimized' ? this.ceilToSlot(breakDurationMin) : 0;
    const busyIntervals = this.normalizeIntervals(
      scheduledTasks.map((interval) => ({
        start: interval.start,
        end: new Date(interval.end.getTime() + breakDuration * 60000),
      })),
    );

    if (task.actualStart && task.actualStart >= from && task.actualStart < to) {
      const exactStart = this.roundUpToSlot(task.actualStart);
      const exactEnd = new Date(exactStart.getTime() + taskDuration * 60000);
      const latestFinish = task.deadline && task.deadline < to ? task.deadline : to;

      if (exactEnd > latestFinish) return null;

      const fitsAvailability = availabilityWindows.some((window) =>
        exactStart >= window.start && exactEnd <= window.end,
      );
      const collides = busyIntervals.some((interval) =>
        exactEnd > interval.start && exactStart < interval.end,
      );

      return fitsAvailability && !collides ? { start: exactStart, end: exactEnd } : null;
    }

    const earliestStart = this.roundUpToSlot(task.actualStart && task.actualStart > from ? task.actualStart : from);
    const latestFinish = task.deadline && task.deadline < to ? task.deadline : to;

    for (const window of availabilityWindows) {
      const availableStart = earliestStart > window.start ? earliestStart : window.start;
      const availableEnd = latestFinish < window.end ? latestFinish : window.end;

      if (availableStart >= availableEnd) continue;

      let cursor = this.roundUpToSlot(availableStart);

      while (cursor.getTime() + taskDuration * 60000 <= availableEnd.getTime()) {
        const candidateEnd = new Date(cursor.getTime() + taskDuration * 60000);
        const collides = busyIntervals.some(
          (interval) => candidateEnd > interval.start && cursor < interval.end,
        );

        if (!collides) {
          return { start: cursor, end: candidateEnd };
        }

        cursor = new Date(cursor.getTime() + SLOT_MINUTES * 60000);
      }
    }

    return null;
  }

  private hasPreferredIntervalOutsideWorkHours(
    task: TaskCandidate,
    workHourWindows: Interval[],
    from: Date,
    to: Date,
  ) {
    if (!task.actualStart) return false;
    if (task.actualStart < from || task.actualStart >= to) return false;
    const exactStart = this.roundUpToSlot(task.actualStart);
    const exactEnd = new Date(exactStart.getTime() + this.ceilToSlot(task.durationMin) * 60000);
    return !workHourWindows.some((interval) => exactStart >= interval.start && exactEnd <= interval.end);
  }

  private buildOutsideWorkHoursConflict(task: TaskCandidate, workHourWindows: Interval[]): ScheduleConflictDetail {
    const nearestWindow = this.findNearestInterval(task.actualStart!, workHourWindows);
    return this.conflictDetail(
      task,
      'OUTSIDE_WORK_HOURS',
      nearestWindow
        ? `Желаемый интервал задачи от ${this.formatRuDateTime(task.actualStart!)} на ${task.durationMin} мин не помещается в рабочие часы. Ближайшее рабочее окно: ${this.formatRuDateTime(nearestWindow.start)} - ${this.formatRuDateTime(nearestWindow.end)}.`
        : `Желаемый интервал задачи от ${this.formatRuDateTime(task.actualStart!)} на ${task.durationMin} мин находится вне рабочих часов, а в выбранном периоде нет доступных рабочих окон.`,
      ['Изменить желаемое начало', 'Расширить рабочие часы в профиле', 'Убрать желаемое начало у задачи'],
    );
  }

  private findNearestInterval(date: Date, intervals: Interval[]) {
    if (intervals.length === 0) return null;
    return intervals.reduce((nearest, interval) => {
      const nearestDistance = Math.min(
        Math.abs(date.getTime() - nearest.start.getTime()),
        Math.abs(date.getTime() - nearest.end.getTime()),
      );
      const currentDistance = Math.min(
        Math.abs(date.getTime() - interval.start.getTime()),
        Math.abs(date.getTime() - interval.end.getTime()),
      );
      return currentDistance < nearestDistance ? interval : nearest;
    }, intervals[0]);
  }

  private buildDependencyConflict(
    task: TaskCandidate,
    unresolvedDependencies: Array<{ id: string; title: string; status: TaskStatus }>,
  ): ScheduleConflictDetail {
    const dependencyNames = unresolvedDependencies.map((dependency) => dependency.title).join(', ');
    return {
      taskId: task.id,
      taskTitle: task.title,
      durationMin: task.durationMin,
      deadline: task.deadline?.toISOString() ?? null,
      reasonCode: 'DEPENDENCY_NOT_DONE',
      humanReason: `Задачу нельзя разместить, пока не выполнены или не запланированы зависимости: ${dependencyNames}.`,
      possibleActions: [
        'Выполнить зависимые задачи',
        'Перенести зависимые задачи раньше',
        'Убрать зависимость, если она больше не актуальна',
      ],
    };
  }

  private explainPlacementConflict(
    task: TaskCandidate,
    availabilityWindows: Interval[],
    scheduledTasks: Interval[],
    from: Date,
    to: Date,
    strategy: RebuildStrategy,
    breakDurationMin: number,
  ): ScheduleConflictDetail {
    const durationMin = this.ceilToSlot(task.durationMin);
    const earliestStart = this.roundUpToSlot(task.actualStart && task.actualStart > from ? task.actualStart : from);
    const latestFinish = task.deadline && task.deadline < to ? task.deadline : to;
    const clippedWindows = availabilityWindows
      .map((window) => ({
        start: earliestStart > window.start ? earliestStart : window.start,
        end: latestFinish < window.end ? latestFinish : window.end,
      }))
      .filter((window) => window.start < window.end);

    if (task.deadline && task.deadline <= earliestStart) {
      return this.conflictDetail(
        task,
        'DEADLINE_TOO_EARLY',
        `Дедлайн наступает раньше доступного времени начала. Задачу нужно завершить до ${this.formatRuDateTime(task.deadline)}, но начать можно не раньше ${this.formatRuDateTime(earliestStart)}.`,
        ['Перенести дедлайн', 'Сдвинуть желаемое начало раньше', 'Уменьшить длительность задачи'],
      );
    }

    if (clippedWindows.length === 0) {
      const reasonCode: ConflictReasonCode = availabilityWindows.length === 0 ? 'BLOCKED_BY_FIXED_TIME' : 'OUTSIDE_WORK_HOURS';
      return this.conflictDetail(
        task,
        reasonCode,
        reasonCode === 'BLOCKED_BY_FIXED_TIME'
          ? 'В выбранном периоде всё доступное время перекрыто фиксированными блоками.'
          : 'Желаемое время или дедлайн задачи выходят за доступные окна планирования.',
        reasonCode === 'BLOCKED_BY_FIXED_TIME'
          ? ['Освободить фиксированный блок времени', 'Перенести задачу на другой день', 'Разрешить личное окно для планирования']
          : ['Изменить желаемое начало', 'Расширить период планирования', 'Перенести дедлайн'],
      );
    }

    const longestWindowMin = this.longestIntervalMinutes(clippedWindows);
    if (longestWindowMin < durationMin) {
      return this.conflictDetail(
        task,
        'DURATION_TOO_LONG',
        `Задаче нужно ${this.formatDuration(durationMin)}, но самое длинное доступное окно до дедлайна — ${this.formatDuration(longestWindowMin)}.`,
        ['Разрешить разделение задачи', 'Уменьшить длительность', 'Перенести дедлайн'],
      );
    }

    const breakDuration = strategy === 'break_optimized' ? this.ceilToSlot(breakDurationMin) : 0;
    const busyIntervals = this.normalizeIntervals(
      scheduledTasks.map((interval) => ({
        start: interval.start,
        end: new Date(interval.end.getTime() + breakDuration * 60000),
      })),
    );
    const freeAfterScheduled = this.subtractIntervals(clippedWindows, busyIntervals);
    const longestFreeMin = this.longestIntervalMinutes(freeAfterScheduled);

    if (longestFreeMin < durationMin) {
      return this.conflictDetail(
        task,
        'NO_FREE_SLOT',
        `Свободное время есть, но после уже размещённых задач самое длинное окно — ${this.formatDuration(longestFreeMin)}, а задаче нужно ${this.formatDuration(durationMin)}.`,
        ['Сжать расписание повторно', 'Повысить приоритет задачи', 'Перенести менее важные задачи'],
      );
    }

    return this.conflictDetail(
      task,
      'NO_FREE_SLOT',
      'Не удалось найти подходящее свободное окно с учётом дедлайна, приоритета и уже размещённых задач.',
      ['Изменить параметры задачи', 'Расширить период планирования', 'Сформировать рекомендацию'],
    );
  }

  private conflictDetail(
    task: TaskCandidate,
    reasonCode: ConflictReasonCode,
    humanReason: string,
    possibleActions: string[],
  ): ScheduleConflictDetail {
    return {
      taskId: task.id,
      taskTitle: task.title,
      durationMin: task.durationMin,
      deadline: task.deadline?.toISOString() ?? null,
      reasonCode,
      humanReason,
      possibleActions,
    };
  }

  private longestIntervalMinutes(intervals: Interval[]) {
    return intervals.reduce((max, interval) => {
      const minutes = Math.max(0, Math.floor((interval.end.getTime() - interval.start.getTime()) / 60000));
      return Math.max(max, minutes);
    }, 0);
  }

  private formatDuration(minutes: number) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest} мин`;
    if (rest === 0) return `${hours} ч`;
    return `${hours} ч ${rest} мин`;
  }

  private formatRuDateTime(date: Date) {
    return date.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private expandBlocks(timeBlocks: Array<{ id: string; title: string; type: TimeBlockType; availabilityMode?: TimeBlockAvailabilityMode | null; color: string | null; startTime: Date; endTime: Date; repeatRule: string | null }>, from: Date, to: Date) {
    const result: ExpandedBlock[] = [];

    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);

      for (const occurrence of occurrences) {
        result.push({
          id: block.id,
          title: block.title,
          type: block.type,
          availabilityMode: block.availabilityMode ?? TimeBlockAvailabilityMode.visual_only,
          color: block.color,
          start: occurrence.start,
          end: occurrence.end,
        });
      }
    }

    return result.sort((left, right) => left.start.getTime() - right.start.getTime());
  }

  private expandOccurrences(startTime: Date, endTime: Date, repeatRule: string | null, from: Date, to: Date) {
    if (!repeatRule) {
      return endTime >= from && startTime <= to ? [{ start: startTime, end: endTime }] : [];
    }

    const durationMs = endTime.getTime() - startTime.getTime();
    const freq = this.extractRuleValue(repeatRule, 'FREQ');
    const byDay = this.extractRuleValue(repeatRule, 'BYDAY');
    const occurrences: Interval[] = [];

    if (freq === 'DAILY') {
      const cursor = new Date(startTime);
      while (cursor <= to) {
        const occurrenceEnd = new Date(cursor.getTime() + durationMs);
        if (occurrenceEnd >= from && cursor <= to) {
          occurrences.push({ start: new Date(cursor), end: occurrenceEnd });
        }
        cursor.setDate(cursor.getDate() + 1);
      }
      return occurrences;
    }

    if (freq === 'WEEKLY') {
      const allowedDays = byDay
        ? new Set(byDay.split(',').filter(Boolean))
        : new Set([this.toByDay(startTime)]);
      const cursor = new Date(from);
      cursor.setHours(startTime.getHours(), startTime.getMinutes(), startTime.getSeconds(), startTime.getMilliseconds());

      while (cursor <= to) {
        const weekday = this.toByDay(cursor);
        if (allowedDays.has(weekday)) {
          const occurrenceEnd = new Date(cursor.getTime() + durationMs);
          if (occurrenceEnd >= from && cursor <= to) {
            occurrences.push({ start: new Date(cursor), end: occurrenceEnd });
          }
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
    const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    return weekdays[date.getDay()];
  }

  private normalizeIntervals(intervals: Interval[]) {
    const sorted = [...intervals]
      .filter((interval) => interval.start < interval.end)
      .sort((left, right) => left.start.getTime() - right.start.getTime());

    if (sorted.length === 0) return [];

    const merged: Interval[] = [sorted[0]];

    for (const interval of sorted.slice(1)) {
      const last = merged[merged.length - 1];
      if (interval.start <= last.end) {
        if (interval.end > last.end) last.end = interval.end;
        continue;
      }
      merged.push({ start: interval.start, end: interval.end });
    }

    return merged;
  }

  private sumIntervals(intervals: Interval[]) {
    return intervals.reduce((sum, interval) => sum + Math.round((interval.end.getTime() - interval.start.getTime()) / 60000), 0);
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
        if (busy.start > interval.start) {
          next.push({ start: interval.start, end: busy.start });
        }
        if (busy.end < interval.end) {
          next.push({ start: busy.end, end: interval.end });
        }
      }
      result = next;
    }

    return result.filter((interval) => interval.start < interval.end);
  }

  private intersectIntervals(left: Interval[], right: Interval[]) {
    const result: Interval[] = [];

    for (const a of left) {
      for (const b of right) {
        const start = a.start > b.start ? a.start : b.start;
        const end = a.end < b.end ? a.end : b.end;
        if (start < end) {
          result.push({ start, end });
        }
      }
    }

    return this.normalizeIntervals(result);
  }

  private ceilToSlot(minutes: number) {
    return Math.max(SLOT_MINUTES, Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES);
  }

  private roundUpToSlot(date: Date) {
    const rounded = new Date(date);
    rounded.setSeconds(0, 0);
    const minutes = rounded.getMinutes();
    const mod = minutes % SLOT_MINUTES;
    if (mod !== 0) {
      rounded.setMinutes(minutes + (SLOT_MINUTES - mod));
    }
    return rounded;
  }

  private collectOverloadDays(entries: Prisma.ScheduleEntryCreateManyInput[]) {
    const minutesByDay = new Map<string, number>();

    for (const entry of entries) {
      const key = new Date(entry.startTime).toISOString().slice(0, 10);
      const minutes = Math.round(
        (new Date(entry.endTime).getTime() - new Date(entry.startTime).getTime()) / 60000,
      );
      minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + minutes);
    }

    return [...minutesByDay.entries()]
      .filter(([, minutes]) => minutes > 8 * 60)
      .map(([key]) => key);
  }
}
