import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { NotificationChannel, NotificationStatus, NotificationType } from '@prisma/client';

@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async checkDeadlineReminders() {
    this.logger.log('Running deadline reminder check...');

    const users = await this.prisma.user.findMany({
      where: { notificationsEnabled: true },
      select: { id: true, email: true, name: true, notificationHoursBefore: true },
    });

    await Promise.all(users.map((user) => this.processUserDeadlines(user)));
  }

  private async processUserDeadlines(user: {
    id: string;
    email: string;
    name: string;
    notificationHoursBefore: number;
  }) {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + user.notificationHoursBefore * 60 * 60 * 1000);

    const tasks = await this.prisma.task.findMany({
      where: {
        userId: user.id,
        deadline: { gte: now, lte: windowEnd },
        status: { notIn: ['done', 'cancelled'] },
      },
      select: { id: true, title: true, deadline: true },
    });

    if (tasks.length === 0) return;

    // Batch-load already-sent notifications to avoid N+1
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
      } catch (err) {
        await this.prisma.notificationLog.update({
          where: { id: log.id },
          data: { status: NotificationStatus.failed, errorMessage: String(err) },
        });
      }
    }
  }
}
