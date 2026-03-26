import { Injectable } from '@nestjs/common';
import { EntrySource, EntryType, Prisma, TaskStatus, TimeBlockType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

type RebuildStrategy = 'priority' | 'break_optimized';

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
  preferredStart: Date | null;
  createdAt: Date;
};

type ExpandedBlock = {
  id: string;
  title: string;
  type: TimeBlockType;
  color: string | null;
  start: Date;
  end: Date;
};

const SLOT_MINUTES = 15;

@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string, from: Date, to: Date) {
    return this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      orderBy: { startTime: 'asc' },
    });
  }

  async rebuild(
    userId: string,
    from: Date,
    to: Date,
    includeRecommendations: boolean,
    strategy: RebuildStrategy = 'priority',
    breakDurationMin = SLOT_MINUTES,
  ) {
    const [tasks, timeBlocks] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          userId,
          status: { in: [TaskStatus.pending, TaskStatus.scheduled, TaskStatus.in_progress] },
        },
        orderBy: [{ createdAt: 'asc' }],
      }),
      this.prisma.timeBlock.findMany({
        where: {
          userId,
          isActive: true,
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const expandedBlocks = this.expandBlocks(timeBlocks, from, to);
    const taskCandidates = tasks.map<TaskCandidate>((task) => ({
      id: task.id,
      title: task.title,
      priority: task.priority,
      durationMin: task.durationMin,
      deadline: task.deadline,
      preferredStart: task.preferredStart,
      createdAt: task.createdAt,
    }));

    const sortedTasks = [...taskCandidates].sort((left, right) => {
      if (strategy === 'priority') {
        if (right.priority !== left.priority) return right.priority - left.priority;
        if (!!left.deadline !== !!right.deadline) return left.deadline ? -1 : 1;
      }
      if (left.deadline && right.deadline) {
        const deadlineDiff = left.deadline.getTime() - right.deadline.getTime();
        if (deadlineDiff !== 0) return deadlineDiff;
      }
      if (!!left.preferredStart !== !!right.preferredStart) return left.preferredStart ? -1 : 1;
      if (left.preferredStart && right.preferredStart) {
        const preferredDiff = left.preferredStart.getTime() - right.preferredStart.getTime();
        if (preferredDiff !== 0) return preferredDiff;
      }
      return left.createdAt.getTime() - right.createdAt.getTime();
    });

    const availabilityWindows = this.buildAvailabilityWindows(expandedBlocks, from, to);
    const scheduledEntries: Prisma.ScheduleEntryCreateManyInput[] = [];
    const taskPlacements: Interval[] = [];
    const conflicts: string[] = [];

    for (const task of sortedTasks) {
      const placement = this.findPlacement(task, availabilityWindows, taskPlacements, from, to, strategy, breakDurationMin);

      if (!placement) {
        conflicts.push(task.title);
        continue;
      }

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

    await this.prisma.$transaction([
      this.prisma.scheduleEntry.deleteMany({
        where: {
          userId,
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
      }),
      ...(timeBlockEntries.length > 0 ? [this.prisma.scheduleEntry.createMany({ data: timeBlockEntries })] : []),
      ...(scheduledEntries.length > 0 ? [this.prisma.scheduleEntry.createMany({ data: scheduledEntries })] : []),
      ...scheduledEntries.map((entry) =>
        this.prisma.task.update({
          where: { id: entry.taskId! },
          data: {
            status: TaskStatus.scheduled,
            scheduledMinutes: Math.round(
              (new Date(entry.endTime).getTime() - new Date(entry.startTime).getTime()) / 60000,
            ),
          },
        }),
      ),
    ]);

    return {
      rebuildId: randomUUID(),
      updatedEntries: scheduledEntries.length + timeBlockEntries.length,
      skippedTasks: conflicts.length,
      overloadDays: this.collectOverloadDays(scheduledEntries),
      generatedRecommendations: includeRecommendations ? conflicts.length : 0,
      strategy,
      slotMinutes: SLOT_MINUTES,
      conflicts,
    };
  }

  private buildAvailabilityWindows(blocks: ExpandedBlock[], from: Date, to: Date) {
    const personalBlocks = blocks
      .filter((block) => block.type === TimeBlockType.personal)
      .map((block) => ({ start: block.start, end: block.end }));

    if (personalBlocks.length > 0) {
      return this.normalizeIntervals(personalBlocks);
    }

    const busyBlocks = this.normalizeIntervals(
      blocks
        .filter((block) => block.type !== TimeBlockType.personal)
        .map((block) => ({ start: block.start, end: block.end })),
    );

    return this.subtractIntervals([{ start: from, end: to }], busyBlocks);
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
    const earliestStart = this.roundUpToSlot(task.preferredStart && task.preferredStart > from ? task.preferredStart : from);
    const latestFinish = task.deadline && task.deadline < to ? task.deadline : to;
    const busyIntervals = this.normalizeIntervals(
      scheduledTasks.map((interval) => ({
        start: interval.start,
        end: new Date(interval.end.getTime() + breakDuration * 60000),
      })),
    );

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

  private expandBlocks(timeBlocks: Array<{ id: string; title: string; type: TimeBlockType; color: string | null; startTime: Date; endTime: Date; repeatRule: string | null }>, from: Date, to: Date) {
    const result: ExpandedBlock[] = [];

    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);

      for (const occurrence of occurrences) {
        result.push({
          id: block.id,
          title: block.title,
          type: block.type,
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
      const allowedDays = new Set((byDay ?? '').split(',').filter(Boolean));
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
