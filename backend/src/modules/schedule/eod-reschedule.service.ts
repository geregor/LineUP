import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntryType, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from './schedule.service';

/** Returns YYYY-MM-DD in the given IANA timezone */
export function getLocalDateStr(date: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date);
}

/** Returns the local hour (0–23) in the given IANA timezone */
export function getLocalHour(date: Date, tz: string): number {
  const h = new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: false, timeZone: tz }).format(date);
  const parsed = parseInt(h, 10);
  return parsed === 24 ? 0 : parsed;
}

/** Converts a local YYYY-MM-DD to the UTC Date that represents midnight at the start of that day */
function localMidnightUtc(localDateStr: string, tz: string): Date {
  // Use noon UTC as pivot to avoid DST ambiguity, then compute the timezone offset
  const pivotUtc = new Date(`${localDateStr}T12:00:00Z`);

  // Ask Intl what local H:M:S corresponds to this UTC instant in the target timezone
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric', minute: 'numeric', second: 'numeric',
    hour12: false,
  }).formatToParts(pivotUtc);

  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
  const localH = get('hour') === 24 ? 0 : get('hour');
  const localM = get('minute');
  const localS = get('second');

  // Offset = UTC noon − local noon (in ms)
  const localNoonMs = localH * 3600000 + localM * 60000 + localS * 1000;
  const utcNoonMs = 12 * 3600000;
  const offsetMs = utcNoonMs - localNoonMs;

  // Local midnight = 00:00 local = UTC midnight + offset
  const localDateMidnightMs = new Date(`${localDateStr}T00:00:00Z`).getTime() + offsetMs;
  return new Date(localDateMidnightMs);
}

/** Returns the UTC start and end of the local calendar day before localDateStr */
function yesterdayBoundsUtc(localDateStr: string, tz: string): { start: Date; end: Date } {
  const [y, m, d] = localDateStr.split('-').map(Number);
  const prevDate = new Date(Date.UTC(y, m - 1, d - 1));
  const prevDateStr = prevDate.toISOString().slice(0, 10);

  return {
    start: localMidnightUtc(prevDateStr, tz),
    end: localMidnightUtc(localDateStr, tz),
  };
}

@Injectable()
export class EodRescheduleService {
  private readonly logger = new Logger(EodRescheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduleService: ScheduleService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async runForUser(user: {
    id: string;
    email: string;
    name: string;
    timezone: string | null;
    lastEodRescheduleDate: string | null;
  }): Promise<void> {
    const now = new Date();
    const tz = user.timezone ?? 'UTC';
    const localDateStr = getLocalDateStr(now, tz);

    if (user.lastEodRescheduleDate === localDateStr) return;

    const { start: yesterdayStart, end: yesterdayEnd } = yesterdayBoundsUtc(localDateStr, tz);

    const entries = await this.prisma.scheduleEntry.findMany({
      where: {
        userId: user.id,
        entryType: EntryType.task,
        startTime: { gte: yesterdayStart, lt: yesterdayEnd },
        task: { status: { notIn: [TaskStatus.done, TaskStatus.cancelled] } },
      },
      include: { task: { select: { id: true, title: true, deadline: true } } },
    });

    if (entries.length === 0) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastEodRescheduleDate: localDateStr },
      });
      return;
    }

    const overdueTaskIds: string[] = [];
    const rescheduleTaskIds: string[] = [];
    const rescheduledTitles: string[] = [];

    for (const entry of entries) {
      if (!entry.task) continue;
      if (entry.task.deadline && new Date(entry.task.deadline) < now) {
        overdueTaskIds.push(entry.task.id);
      } else {
        rescheduleTaskIds.push(entry.task.id);
        rescheduledTitles.push(entry.task.title);
      }
    }

    if (overdueTaskIds.length > 0) {
      await this.prisma.task.updateMany({
        where: { id: { in: overdueTaskIds } },
        data: { isOverdue: true },
      });
    }

    if (rescheduleTaskIds.length > 0) {
      await this.prisma.scheduleEntry.deleteMany({
        where: {
          taskId: { in: rescheduleTaskIds },
          startTime: { gte: yesterdayStart, lt: yesterdayEnd },
        },
      });
      await this.prisma.task.updateMany({
        where: { id: { in: rescheduleTaskIds } },
        data: { status: TaskStatus.pending, scheduledMinutes: 0 },
      });

      const todayStart = yesterdayEnd;
      const twoWeeksOut = new Date(todayStart.getTime() + 14 * 24 * 60 * 60 * 1000);

      try {
        await this.scheduleService.rebuild(user.id, todayStart, twoWeeksOut, false, 'compress', 30);
      } catch (err) {
        this.logger.warn(`EOD rebuild failed for user ${user.id}: ${String(err)}`);
      }
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastEodRescheduleDate: localDateStr },
    });

    const movedCount = rescheduleTaskIds.length;
    const overdueCount = overdueTaskIds.length;

    if (movedCount > 0 || overdueCount > 0) {
      this.logger.log(`EOD reschedule for ${user.email}: moved=${movedCount} overdue=${overdueCount}`);
      this.eventEmitter.emit('eod.rescheduled', {
        user: { id: user.id, email: user.email, name: user.name },
        movedCount,
        overdueCount,
        rescheduledTitles,
      });
    }
  }
}
