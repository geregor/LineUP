import { Injectable } from '@nestjs/common';
import { EntryType, TimeBlockType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Interval = {
  start: Date;
  end: Date;
};

type ExpandedBlock = {
  type: TimeBlockType;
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
          AND: [{ endTime: { gte: from } }, { startTime: { lte: to } }],
        },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const occupiedTypes = new Set<TimeBlockType>([
      TimeBlockType.work,
      TimeBlockType.study,
      TimeBlockType.meeting,
      TimeBlockType.sport,
      TimeBlockType.other,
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
          .filter((block) => occupiedTypes.has(block.type))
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

    const freeMinutes = Math.max(0, totalMinutes - sleepMinutes - occupiedMinutes - taskMinutes);
    const loadIndex = totalMinutes > 0 ? Number((((sleepMinutes + occupiedMinutes + taskMinutes) / totalMinutes) * 100).toFixed(2)) : 0;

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
            .filter((block) => occupiedTypes.has(block.type))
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
      const dayFree = Math.max(0, totalDayMinutes - daySleep - dayOccupied - dayTasks);
      const weekday = new Date(`${dayKey}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'short' });

      return {
        date: dayKey,
        weekday: weekday.slice(0, 1).toUpperCase() + weekday.slice(1, 2),
        sleepMinutes: daySleep,
        taskMinutes: dayTasks,
        occupiedMinutes: dayOccupied,
        freeMinutes: dayFree,
        personalWindowMinutes: dayPersonal,
        loadIndex: Number((((daySleep + dayOccupied + dayTasks) / totalDayMinutes) * 100).toFixed(2)),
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
    timeBlocks: Array<{ type: TimeBlockType; startTime: Date; endTime: Date; repeatRule: string | null }>,
    from: Date,
    to: Date,
  ) {
    const result: ExpandedBlock[] = [];

    for (const block of timeBlocks) {
      const occurrences = this.expandOccurrences(block.startTime, block.endTime, block.repeatRule, from, to);
      for (const occurrence of occurrences) {
        result.push({
          type: block.type,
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
}
