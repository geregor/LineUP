import { Injectable } from '@nestjs/common';
import { EntryType, TaskStatus, TimeBlockAvailabilityMode, TimeBlockType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Interval = {
  start: Date;
  end: Date;
};

type ExpandedBlock = {
  type: TimeBlockType;
  availabilityMode: TimeBlockAvailabilityMode;
  start: Date;
  end: Date;
};

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getWeeklySummary(userId: string, from: Date, to: Date, tzOffsetMin: number = 0) {
    const [scheduleEntries, timeBlocks] = await Promise.all([
      this.prisma.scheduleEntry.findMany({
        where: {
          userId,
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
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

    const expandedBlocks = this.expandBlocks(timeBlocks, from, to);
    const totalMinutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));

    const sleepMinutes = this.sumIntervals(
      this.normalizeIntervals(
        expandedBlocks.filter((block) => block.type === TimeBlockType.sleep).map((block) => ({ start: block.start, end: block.end })),
      ),
    );

    const occupiedMinutes = this.sumIntervals(
      this.normalizeIntervals(
        expandedBlocks
          .filter((block) => block.availabilityMode === TimeBlockAvailabilityMode.blocks_time && block.type !== TimeBlockType.sleep)
          .map((block) => ({ start: block.start, end: block.end })),
      ),
    );

    const personalWindowMinutes = this.sumIntervals(
      this.normalizeIntervals(
        expandedBlocks.filter((block) => block.type === TimeBlockType.personal).map((block) => ({ start: block.start, end: block.end })),
      ),
    );

    const taskMinutes = this.sumIntervals(
      this.normalizeIntervals(
        scheduleEntries
          .filter((entry) => entry.entryType === EntryType.task)
          .map((entry) => ({
            start: entry.startTime < from ? from : entry.startTime,
            end: entry.endTime > to ? to : entry.endTime,
          })),
      ),
    );

    const awakeMinutes = Math.max(1, totalMinutes - sleepMinutes);
    const freeMinutes = Math.max(0, awakeMinutes - occupiedMinutes - taskMinutes);
    const loadIndex = awakeMinutes > 0 ? Math.min(100, Number((((occupiedMinutes + taskMinutes) / awakeMinutes) * 100).toFixed(2))) : 0;

    const dayKeys = this.listDayKeysBetween(from, to, tzOffsetMin);
    const days = dayKeys.map((dayKey) => {
      // Build day boundaries in UTC that correspond to local midnight/end-of-day
      const [y, m, d] = dayKey.split('-').map(Number);
      const dayStart = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - tzOffsetMin * 60_000);
      const dayEnd = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - tzOffsetMin * 60_000);

      const daySleep = this.sumIntervals(
        this.normalizeIntervals(
          expandedBlocks
            .filter((block) => block.type === TimeBlockType.sleep)
            .map((block) => this.clipToRange(block.start, block.end, dayStart, dayEnd))
            .filter((interval): interval is Interval => !!interval),
        ),
      );

      const dayOccupied = this.sumIntervals(
        this.normalizeIntervals(
          expandedBlocks
            .filter((block) => block.availabilityMode === TimeBlockAvailabilityMode.blocks_time && block.type !== TimeBlockType.sleep)
            .map((block) => this.clipToRange(block.start, block.end, dayStart, dayEnd))
            .filter((interval): interval is Interval => !!interval),
        ),
      );

      const dayPersonal = this.sumIntervals(
        this.normalizeIntervals(
          expandedBlocks
            .filter((block) => block.type === TimeBlockType.personal)
            .map((block) => this.clipToRange(block.start, block.end, dayStart, dayEnd))
            .filter((interval): interval is Interval => !!interval),
        ),
      );

      const dayTasks = this.sumIntervals(
        this.normalizeIntervals(
          scheduleEntries
            .filter((entry) => entry.entryType === EntryType.task)
            .map((entry) => this.clipToRange(entry.startTime, entry.endTime, dayStart, dayEnd))
            .filter((interval): interval is Interval => !!interval),
        ),
      );

      const totalDayMinutes = 24 * 60;
      const awakeMinutes = Math.max(1, totalDayMinutes - daySleep);
      const dayFree = Math.max(0, awakeMinutes - dayOccupied - dayTasks);
      const weekday = new Date(`${dayKey}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'short' });

      return {
        date: dayKey,
        weekday: weekday.slice(0, 1).toUpperCase() + weekday.slice(1, 2),
        sleepMinutes: daySleep,
        taskMinutes: dayTasks,
        occupiedMinutes: dayOccupied,
        freeMinutes: dayFree,
        personalWindowMinutes: dayPersonal,
        loadIndex: Math.min(100, Number((((dayOccupied + dayTasks) / awakeMinutes) * 100).toFixed(2))),
      };
    });

    const busiestDay = [...days].sort((left, right) => right.loadIndex - left.loadIndex)[0]?.date ?? dayKeys[0] ?? from.toISOString().slice(0, 10);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      totalMinutes,
      sleepMinutes,
      taskMinutes,
      occupiedMinutes,
      freeMinutes,
      personalWindowMinutes,
      loadIndex,
      busiestDay,
      pie: [
        { key: 'free', label: 'Свободное время', minutes: freeMinutes, color: '#D9D9D9' },
        { key: 'sleep', label: 'Сон', minutes: sleepMinutes, color: '#5BA8F0' },
        { key: 'tasks', label: 'Задачи', minutes: taskMinutes, color: '#111111' },
        { key: 'occupied', label: 'Обязательная занятость', minutes: occupiedMinutes, color: '#8F8F8F' },
      ],
      days,
    };
  }

  async getHeatmap(userId: string, from: Date, to: Date) {
    const entries = await this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      select: { startTime: true, endTime: true },
    });

    // weekday → count of occurrences in range (for averaging)
    const weekdayCounts = new Array(7).fill(0);
    const cursor = new Date(from);
    cursor.setUTCHours(0, 0, 0, 0);
    const end = new Date(to);
    end.setUTCHours(23, 59, 59, 999);
    while (cursor <= end) {
      const jsDay = cursor.getUTCDay();
      const weekday = jsDay === 0 ? 6 : jsDay - 1;
      weekdayCounts[weekday]++;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    const grid = new Map<string, number>();

    for (const entry of entries) {
      const start = entry.startTime < from ? from : entry.startTime;
      const endTime = entry.endTime > to ? to : entry.endTime;
      const cur = new Date(start);
      cur.setMinutes(0, 0, 0);

      while (cur < endTime) {
        const hourEnd = new Date(cur.getTime() + 3600_000);
        const cellStart = cur < start ? start : cur;
        const cellEnd = hourEnd > endTime ? endTime : hourEnd;
        const minutes = Math.round((cellEnd.getTime() - cellStart.getTime()) / 60_000);

        if (minutes > 0) {
          const jsDay = cur.getDay();
          const weekday = jsDay === 0 ? 6 : jsDay - 1;
          const hour = cur.getHours();
          const key = `${weekday}_${hour}`;
          grid.set(key, (grid.get(key) ?? 0) + minutes);
        }

        cur.setTime(cur.getTime() + 3600_000);
      }
    }

    const result: { weekday: number; hour: number; minutes: number }[] = [];
    for (const [key, totalMinutes] of grid.entries()) {
      const [weekdayStr, hourStr] = key.split('_');
      const weekday = Number(weekdayStr);
      const hour = Number(hourStr);
      const count = weekdayCounts[weekday] || 1;
      result.push({ weekday, hour, minutes: Math.round(totalMinutes / count) });
    }

    return result;
  }

  async getTrend(userId: string, from: Date, to: Date, groupBy: 'day' | 'week') {
    const tasks = await this.prisma.task.findMany({
      where: {
        userId,
        status: { not: TaskStatus.cancelled },
        OR: [
          { deadline: { gte: from, lte: to } },
          { completedAt: { gte: from, lte: to } },
        ],
      },
      select: { deadline: true, status: true, completedAt: true },
    });

    const periods = groupBy === 'week' ? this.buildWeekPeriods(from, to) : this.buildDayPeriods(from, to);

    return periods.map(({ start: pStart, end: pEnd, label }) => {
      const completed = tasks.filter((t) => t.completedAt && t.completedAt >= pStart && t.completedAt <= pEnd).length;
      const total = tasks.filter((t) => t.deadline && t.deadline >= pStart && t.deadline <= pEnd).length;
      return {
        date: label,
        completed,
        total,
        completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
      };
    });
  }

  async getTypeDistribution(userId: string, from: Date, to: Date) {
    const entries = await this.prisma.scheduleEntry.findMany({
      where: {
        userId,
        entryType: EntryType.time_block,
        AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
      },
      include: { timeBlock: { select: { type: true } } },
    });

    const typeMinutes = new Map<string, number>();

    for (const entry of entries) {
      if (!entry.timeBlock) continue;
      const start = entry.startTime < from ? from : entry.startTime;
      const end = entry.endTime > to ? to : entry.endTime;
      const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
      const type = entry.timeBlock.type as string;
      typeMinutes.set(type, (typeMinutes.get(type) ?? 0) + minutes);
    }

    const total = [...typeMinutes.values()].reduce((a, b) => a + b, 0);

    return [...typeMinutes.entries()]
      .map(([type, minutes]) => ({
        type,
        minutes,
        percentage: total > 0 ? Math.round((minutes / total) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }

  private buildDayPeriods(from: Date, to: Date) {
    const periods: { start: Date; end: Date; label: string }[] = [];
    const cur = new Date(from);
    cur.setHours(0, 0, 0, 0);
    while (cur <= to) {
      const start = new Date(cur);
      const end = new Date(cur);
      end.setHours(23, 59, 59, 999);
      const label = cur.toISOString().slice(0, 10);
      periods.push({ start, end, label });
      cur.setDate(cur.getDate() + 1);
    }
    return periods;
  }

  private buildWeekPeriods(from: Date, to: Date) {
    const periods: { start: Date; end: Date; label: string }[] = [];
    const cur = new Date(from);
    cur.setHours(0, 0, 0, 0);
    // align to Monday
    const dayOfWeek = cur.getDay();
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    cur.setDate(cur.getDate() + diff);

    while (cur <= to) {
      const start = new Date(cur);
      const end = new Date(cur);
      end.setDate(end.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      periods.push({ start, end: end > to ? to : end, label: start.toISOString().slice(0, 10) });
      cur.setDate(cur.getDate() + 7);
    }
    return periods;
  }

  private listDayKeysBetween(from: Date, to: Date, tzOffsetMin: number = 0) {
    // Shift dates into "local time space" using UTC arithmetic, so toISOString gives local YYYY-MM-DD
    const toLocalUtc = (d: Date) => new Date(d.getTime() + tzOffsetMin * 60_000);

    const cursor = toLocalUtc(new Date(from));
    cursor.setUTCHours(0, 0, 0, 0);
    const end = toLocalUtc(new Date(to));
    end.setUTCHours(0, 0, 0, 0);
    const result: string[] = [];

    while (cursor <= end) {
      result.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return result;
  }

  private clipToRange(start: Date, end: Date, rangeStart: Date, rangeEnd: Date) {
    if (end <= rangeStart || start >= rangeEnd) return null;
    return {
      start: start < rangeStart ? rangeStart : start,
      end: end > rangeEnd ? rangeEnd : end,
    };
  }

  private expandBlocks(
    timeBlocks: Array<{ type: TimeBlockType; availabilityMode?: TimeBlockAvailabilityMode | null; startTime: Date; endTime: Date; repeatRule: string | null }>,
    from: Date,
    to: Date,
  ) {
    const result: ExpandedBlock[] = [];

    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);
      for (const occurrence of occurrences) {
        result.push({
          type: block.type,
          availabilityMode: block.availabilityMode ?? TimeBlockAvailabilityMode.visual_only,
          start: occurrence.start,
          end: occurrence.end,
        });
      }
    }

    return result;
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
        if (allowedDays.size === 0 ? weekday === this.toByDay(startTime) : allowedDays.has(weekday)) {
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
        if (interval.end > last.end) {
          last.end = interval.end;
        }
      } else {
        merged.push({ start: interval.start, end: interval.end });
      }
    }

    return merged;
  }

  private sumIntervals(intervals: Interval[]) {
    return intervals.reduce((sum, interval) => sum + Math.round((interval.end.getTime() - interval.start.getTime()) / 60000), 0);
  }

  async getTagStats(userId: string) {
    const tags = await this.prisma.tag.findMany({
      where: { userId },
      include: {
        taskTags: {
          include: {
            task: { select: { status: true } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    return tags
      .map((tag) => ({
        tagId: tag.id,
        name: tag.name,
        color: tag.color,
        total: tag.taskTags.length,
        completed: tag.taskTags.filter((tt) => tt.task.status === 'done').length,
      }))
      .filter((s) => s.total > 0);
  }
}
