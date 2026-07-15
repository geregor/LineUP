import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import { EntryType, NotificationChannel, NotificationStatus, NotificationType, TaskStatus } from '@prisma/client';

const OVERLOAD_THRESHOLD = 80; // percent of day
const OVERLOAD_MIN_DAYS = 3;   // how many days must be overloaded to trigger warning
const DAY_MINUTES = 24 * 60;   // 1440
const DEADLINE_REMINDER_HOURS_BEFORE = 24;

@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly googleCalendar: GoogleCalendarService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async renewExpiringWatches() {
    this.logger.log('Running Google Calendar watch renewal check...');
    await this.googleCalendar.refreshExpiringWatches().catch((err) => {
      this.logger.error(`Watch renewal cron failed: ${String(err)}`);
    });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async checkDeadlineReminders() {
    this.logger.log('Running deadline reminder check...');

    const users = await this.prisma.user.findMany({
      where: { notificationsEnabled: true },
      select: { id: true, email: true, name: true },
    });

    await Promise.all(users.map((user) => this.processUserDeadlines(user)));
  }

  @Cron('0 8 * * 1')
  async sendWeeklySummaries() {
    this.logger.log('Running weekly summary job...');

    const users = await this.prisma.user.findMany({
      where: { notificationsEnabled: true },
      select: { id: true, email: true, name: true },
    });

    await Promise.all(users.map((user) => this.processUserWeeklySummary(user)));
  }

  private async processUserWeeklySummary(user: { id: string; email: string; name: string }) {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [tasksCompleted, activeTasks, scheduleEntries, overdueTasks] = await Promise.all([
      this.prisma.task.count({
        where: { userId: user.id, status: TaskStatus.done, completedAt: { gte: weekAgo } },
      }),
      this.prisma.task.count({
        where: { userId: user.id, status: { notIn: [TaskStatus.done, TaskStatus.cancelled] } },
      }),
      this.prisma.scheduleEntry.findMany({
        where: {
          userId: user.id,
          entryType: EntryType.task,
          startTime: { gte: weekAgo, lte: now },
        },
        select: { startTime: true, endTime: true },
      }),
      this.prisma.task.findMany({
        where: {
          userId: user.id,
          status: { notIn: [TaskStatus.done, TaskStatus.cancelled] },
          deadline: { lt: now },
        },
        orderBy: { deadline: 'asc' },
        take: 3,
        select: { title: true },
      }),
    ]);

    if (tasksCompleted === 0 && activeTasks === 0) return;

    const scheduledMinutes = scheduleEntries.reduce((sum, e) => {
      return sum + (new Date(e.endTime).getTime() - new Date(e.startTime).getTime()) / 60000;
    }, 0);

    await this.notifications.sendWeeklySummaryEmail({
      to: user.email,
      userName: user.name,
      tasksCompleted,
      tasksTotal: activeTasks,
      hoursScheduled: scheduledMinutes / 60,
      topUnfinished: overdueTasks.map((t) => t.title),
    });
  }

  @Cron('0 18 * * 5')
  async checkNextWeekOverload() {
    this.logger.log('Running next-week overload check...');

    // Вычисляем ближайший понедельник
    const now = new Date();
    const daysUntilMonday = ((8 - now.getDay()) % 7) || 7;
    const nextMonday = new Date(now);
    nextMonday.setDate(now.getDate() + daysUntilMonday);
    nextMonday.setHours(0, 0, 0, 0);
    const nextSunday = new Date(nextMonday);
    nextSunday.setDate(nextMonday.getDate() + 6);
    nextSunday.setHours(23, 59, 59, 999);

    const users = await this.prisma.user.findMany({
      where: { notificationsEnabled: true },
      select: { id: true, email: true, name: true },
    });

    await Promise.all(users.map((user) => this.processUserOverload(user, nextMonday, nextSunday)));
  }

  private async processUserOverload(
    user: { id: string; email: string; name: string },
    nextMonday: Date,
    nextSunday: Date,
  ) {
    // Пропускаем если предупреждение о перегрузке на эту неделю уже отправлялось
    const alreadySent = await this.prisma.notificationLog.findFirst({
      where: {
        userId: user.id,
        type: NotificationType.overload_warning,
        status: NotificationStatus.sent,
        scheduledAt: { gte: nextMonday },
      },
    });
    if (alreadySent) return;

    const entries = await this.prisma.scheduleEntry.findMany({
      where: {
        userId: user.id,
        entryType: { in: [EntryType.task, EntryType.time_block] },
        startTime: { gte: nextMonday },
        endTime: { lte: nextSunday },
      },
      select: { startTime: true, endTime: true },
    });

    const minutesByDay = new Map<string, number>();
    for (const entry of entries) {
      const dayKey = entry.startTime.toISOString().slice(0, 10);
      const duration = (entry.endTime.getTime() - entry.startTime.getTime()) / 60000;
      minutesByDay.set(dayKey, (minutesByDay.get(dayKey) ?? 0) + duration);
    }

    const overloadedDays = Array.from(minutesByDay.entries())
      .map(([date, minutes]) => ({ date, loadIndex: (minutes / DAY_MINUTES) * 100 }))
      .filter((d) => d.loadIndex >= OVERLOAD_THRESHOLD)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (overloadedDays.length < OVERLOAD_MIN_DAYS) return;

    const weekStart = nextMonday.toISOString().slice(0, 10);
    const log = await this.prisma.notificationLog.create({
      data: {
        userId: user.id,
        channel: NotificationChannel.email,
        type: NotificationType.overload_warning,
        title: `Предупреждение о перегрузке — неделя с ${weekStart}`,
        message: `Перегружено ${overloadedDays.length} дней с нагрузкой выше ${OVERLOAD_THRESHOLD}%.`,
        status: NotificationStatus.queued,
        scheduledAt: nextMonday,
      },
    });

    try {
      await this.notifications.sendOverloadWarningEmail({
        to: user.email,
        userName: user.name,
        overloadedDays,
        weekStart,
      });

      await this.prisma.notificationLog.update({
        where: { id: log.id },
        data: { status: NotificationStatus.sent, sentAt: new Date() },
      });

      this.notifications.sendPushToUser(user.id, {
        title: '⚠️ Перегруженная неделя',
        body: `${overloadedDays.length} дн. с нагрузкой выше ${OVERLOAD_THRESHOLD}%`,
        url: '/app/planner',
        type: NotificationType.overload_warning,
      }).catch((err) => this.logger.warn(`[Push] Overload push failed for user ${user.id}: ${String(err)}`));
    } catch (err) {
      await this.prisma.notificationLog.update({
        where: { id: log.id },
        data: { status: NotificationStatus.failed, errorMessage: String(err) },
      });
    }
  }

  private async processUserDeadlines(user: { id: string; email: string; name: string }) {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + DEADLINE_REMINDER_HOURS_BEFORE * 60 * 60 * 1000);

    const tasks = await this.prisma.task.findMany({
      where: {
        userId: user.id,
        deadline: { gte: now, lte: windowEnd },
        status: { notIn: ['done', 'cancelled'] },
      },
      select: { id: true, title: true, deadline: true },
    });

    if (tasks.length === 0) return;

    // Пакетная загрузка отправленных уведомлений, чтобы избежать N+1 запросов
    const sentLogs = await this.prisma.notificationLog.findMany({
      where: {
        userId: user.id,
        relatedTaskId: { in: tasks.map((t) => t.id) },
        type: NotificationType.deadline_reminder,
        status: NotificationStatus.sent,
      },
      select: { relatedTaskId: true },
    });
    const sentTaskIds = new Set(sentLogs.map((l) => l.relatedTaskId));

    for (const task of tasks) {
      if (!task.deadline || sentTaskIds.has(task.id)) continue;

      const hoursLeft = (task.deadline.getTime() - now.getTime()) / (1000 * 60 * 60);

      const log = await this.prisma.notificationLog.create({
        data: {
          userId: user.id,
          relatedTaskId: task.id,
          channel: NotificationChannel.email,
          type: NotificationType.deadline_reminder,
          title: `Дедлайн задачи «${task.title}»`,
          message: `До дедлайна осталось ${Math.round(hoursLeft)} ч.`,
          status: NotificationStatus.queued,
          scheduledAt: now,
        },
      });

      try {
        await this.notifications.sendDeadlineReminderEmail({
          to: user.email,
          userName: user.name,
          taskTitle: task.title,
          deadline: task.deadline,
          hoursLeft,
        });

        await this.prisma.notificationLog.update({
          where: { id: log.id },
          data: { status: NotificationStatus.sent, sentAt: new Date() },
        });

        // Push-уведомление (throttle 3ч по типу — пропустит только первое за окно)
        this.notifications.sendPushToUser(user.id, {
          title: `⏰ «${task.title}»`,
          body: `Дедлайн через ${Math.round(hoursLeft)} ч.`,
          url: '/app/tasks',
          type: NotificationType.deadline_reminder,
        }).catch((err) => this.logger.warn(`[Push] Deadline push failed for user ${user.id}: ${String(err)}`));
      } catch (err) {
        await this.prisma.notificationLog.update({
          where: { id: log.id },
          data: { status: NotificationStatus.failed, errorMessage: String(err) },
        });
      }
    }
  }
}
