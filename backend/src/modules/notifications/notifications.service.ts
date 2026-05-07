import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationChannel, NotificationStatus, NotificationType } from '@prisma/client';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly resend: Resend | null;
  private readonly fromEmail: string;
  private readonly frontendUrl: string;
  private readonly pushEnabled: boolean;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly googleCalendar: GoogleCalendarService,
  ) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.fromEmail = config.get<string>('EMAIL_FROM') ?? 'LineUP <noreply@lineup.app>';
    this.frontendUrl = config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';

    const vapidPublic = config.get<string>('VAPID_PUBLIC_KEY');
    const vapidPrivate = config.get<string>('VAPID_PRIVATE_KEY');
    const vapidEmail = config.get<string>('VAPID_EMAIL') ?? 'mailto:noreply@lineup.app';
    this.pushEnabled = !!(vapidPublic && vapidPrivate);
    if (this.pushEnabled) {
      webpush.setVapidDetails(vapidEmail, vapidPublic!, vapidPrivate!);
    }
  }

  getVapidPublicKey(): string | null {
    return this.config.get<string>('VAPID_PUBLIC_KEY') ?? null;
  }

  @OnEvent('schedule.rebuilt')
  async onScheduleRebuilt(payload: { userId: string; email: string; name: string; scheduledTasks: number; conflicts: number }) {
    await this.sendScheduleReadyEmail({
      to: payload.email,
      userName: payload.name,
      scheduledTasks: payload.scheduledTasks,
      conflicts: payload.conflicts,
    });
    this.googleCalendar.syncCalendar(payload.userId).catch((err) => {
      this.logger.warn(`[Auto-sync] Google Calendar sync failed for user ${payload.userId}: ${String(err)}`);
    });
  }

  @OnEvent('eod.rescheduled')
  async onEodRescheduled(payload: {
    user: { id: string; email: string; name: string };
    movedCount: number;
    overdueCount: number;
    rescheduledTitles: string[];
  }) {
    await this.sendEodRescheduleNotification(payload.user, {
      movedCount: payload.movedCount,
      overdueCount: payload.overdueCount,
      rescheduledTitles: payload.rescheduledTitles,
    });
  }

  async savePushSubscription(
    userId: string,
    sub: { endpoint: string; p256dh: string; auth: string },
  ): Promise<void> {
    await this.prisma.pushSubscription.upsert({
      where: { userId_endpoint: { userId, endpoint: sub.endpoint } },
      create: { userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
      update: { p256dh: sub.p256dh, auth: sub.auth },
    });
  }

  async deletePushSubscription(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  async sendPushToUser(
    userId: string,
    payload: { title: string; body: string; url: string; type: NotificationType },
    options: { bypassThrottle?: boolean } = {},
  ): Promise<number> {
    if (!this.pushEnabled) {
      this.logger.warn('[DEV] Push not sent — VAPID keys not configured');
      return 0;
    }

    if (!options.bypassThrottle) {
      // Server-side throttle: skip if same type sent in last 3 hours
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
      const recent = await this.prisma.notificationLog.findFirst({
        where: {
          userId,
          channel: NotificationChannel.push,
          type: payload.type,
          sentAt: { gte: threeHoursAgo },
          status: NotificationStatus.sent,
        },
      });
      if (recent) return 0;
    }

    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return 0;

    const pushPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url,
      type: payload.type,
    });

    const results = await Promise.allSettled(
      subs.map((sub) =>
        webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          pushPayload,
        ).then(() => ({ id: sub.id, ok: true }))
         .catch(async (err: any) => {
           if (err.statusCode === 410) {
             await this.prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
           }
           return { id: sub.id, ok: false };
         }),
      ),
    );

    const sentAny = results.some((r) => r.status === 'fulfilled' && (r.value as any).ok);
    const sentCount = results.filter((r) => r.status === 'fulfilled' && (r.value as any).ok).length;
    if (sentAny) {
      await this.prisma.notificationLog.create({
        data: {
          userId,
          channel: NotificationChannel.push,
          type: payload.type,
          title: payload.title,
          message: payload.body,
          status: NotificationStatus.sent,
          sentAt: new Date(),
        },
      });
    }

    return sentCount;
  }

  async sendEodRescheduleNotification(
    user: { id: string; email: string; name: string },
    data: { movedCount: number; overdueCount: number; rescheduledTitles: string[] },
  ): Promise<void> {
    const { movedCount, overdueCount, rescheduledTitles } = data;
    const dashboardUrl = `${this.frontendUrl}/app/dashboard`;

    const title = `LineUP: ${movedCount > 0 ? `${movedCount} задач перенесено` : 'Просроченные задачи'}`;
    const body = [
      movedCount > 0 ? `${movedCount} задач перенесено на ближайшие дни` : null,
      overdueCount > 0 ? `${overdueCount} задач с истёкшим дедлайном пропущено` : null,
    ].filter(Boolean).join('. ');

    // Email
    await this.sendEodRescheduleEmail({
      to: user.email,
      userName: user.name,
      movedCount,
      overdueCount,
      rescheduledTitles,
      dashboardUrl,
    });

    // Push
    await this.sendPushToUser(user.id, {
      title,
      body,
      url: '/app/dashboard',
      type: NotificationType.schedule_changed,
    });

    // In-app
    await this.prisma.notificationLog.create({
      data: {
        userId: user.id,
        channel: NotificationChannel.in_app,
        type: NotificationType.schedule_changed,
        title,
        message: body,
        status: NotificationStatus.sent,
        sentAt: new Date(),
      },
    });
  }

  private async sendEodRescheduleEmail(input: {
    to: string;
    userName: string;
    movedCount: number;
    overdueCount: number;
    rescheduledTitles: string[];
    dashboardUrl: string;
  }): Promise<void> {
    const { to, userName, movedCount, overdueCount, rescheduledTitles, dashboardUrl } = input;
    const subject = `📅 LineUP: ${movedCount} задач перенесено на сегодня`;

    const taskList = rescheduledTitles.slice(0, 8).map((t) => `<li>${t}</li>`).join('');
    const moreCount = rescheduledTitles.length > 8 ? rescheduledTitles.length - 8 : 0;

    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">📅 Расписание обновлено</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Вчерашние незавершённые задачи были автоматически перенесены вперёд.
        </p>
        ${movedCount > 0 ? `
        <div style="background: #f0fdf4; border-left: 4px solid #22c55e; border-radius: 8px; padding: 16px 20px; margin-bottom: 16px;">
          <div style="font-weight: 700; color: #111; font-size: 15px; margin-bottom: 8px;">Перенесено задач: ${movedCount}</div>
          ${taskList ? `<ul style="margin: 0; padding-left: 20px; color: #374151; font-size: 14px; line-height: 1.8;">${taskList}${moreCount > 0 ? `<li style="color: #6b7280;">...и ещё ${moreCount}</li>` : ''}</ul>` : ''}
        </div>` : ''}
        ${overdueCount > 0 ? `
        <div style="background: #fef2f2; border-left: 4px solid #dc2626; border-radius: 8px; padding: 16px 20px; margin-bottom: 16px;">
          <div style="font-weight: 700; color: #111; font-size: 15px;">Пропущено задач с истёкшим дедлайном: ${overdueCount}</div>
          <div style="color: #6b7280; font-size: 13px; margin-top: 4px;">Эти задачи не перенесены — дедлайн уже прошёл.</div>
        </div>` : ''}
        <div style="margin: 0 0 24px;">
          <a href="${dashboardUrl}" style="display: inline-block; background: #5B6CF9; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Открыть дашборд
          </a>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`EOD reschedule email sent to ${to}: moved=${movedCount} overdue=${overdueCount}`);
    } else {
      this.logger.warn(`[DEV] EOD email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendTestEmail(input: { to: string; userName: string }): Promise<void> {
    const { to, userName } = input;
    const subject = '✅ Тест уведомлений LineUP работает!';
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">✅ Уведомления настроены</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Это тестовое письмо подтверждает, что email-уведомления от LineUP работают корректно.
        </p>
        <div style="background: #f0fdf4; border-left: 4px solid #22c55e; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 15px; margin-bottom: 4px;">Что будет дальше?</div>
          <div style="color: #6b7280; font-size: 14px; line-height: 1.6;">
            Когда дедлайн задачи приблизится на указанное вами время — вы получите такое же письмо, но уже с реальной задачей.
          </div>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Управляйте уведомлениями в <strong>Профиле → Уведомления о дедлайнах</strong>.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Test email sent to ${to}`);
    } else {
      this.logger.warn(`[DEV] Test email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendDeadlineReminderEmail(input: {
    to: string;
    userName: string;
    taskTitle: string;
    deadline: Date;
    hoursLeft: number;
  }): Promise<void> {
    const { to, userName, taskTitle, deadline, hoursLeft } = input;

    const deadlineStr = deadline.toLocaleString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    });

    const subject = `⏰ Напоминание: «${taskTitle}» через ${Math.round(hoursLeft)} ч.`;
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">⏰ Дедлайн приближается</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Напоминаем, что у задачи скоро истекает срок.
        </p>
        <div style="background: #f9fafb; border-left: 4px solid #6366f1; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 16px; margin-bottom: 4px;">${taskTitle}</div>
          <div style="color: #6b7280; font-size: 14px;">Дедлайн: ${deadlineStr}</div>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.<br/>
          Вы можете управлять уведомлениями в настройках профиля.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Deadline reminder sent to ${to} for task "${taskTitle}"`);
    } else {
      this.logger.warn(`[DEV] Email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendPasswordResetEmail(input: {
    to: string;
    userName: string;
    resetUrl: string;
  }): Promise<void> {
    const { to, userName, resetUrl } = input;
    const subject = 'Сброс пароля — LineUP';
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">🔑 Сброс пароля</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Мы получили запрос на сброс пароля вашего аккаунта LineUP.
        </p>
        <div style="margin: 0 0 24px;">
          <a href="${resetUrl}" style="display: inline-block; background: #111; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Сбросить пароль
          </a>
        </div>
        <div style="background: #f9fafb; border-left: 4px solid #6b7280; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 15px; margin-bottom: 4px;">Ссылка действует 1 час</div>
          <div style="color: #6b7280; font-size: 14px; line-height: 1.6;">
            Если вы не запрашивали сброс пароля, просто проигнорируйте это письмо.
          </div>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Password reset email sent to ${to}`);
    } else {
      this.logger.warn(`[DEV] Password reset email not sent (no RESEND_API_KEY). Reset URL: ${resetUrl}`);
    }
  }

  async sendScheduleReadyEmail(input: {
    to: string;
    userName: string;
    scheduledTasks: number;
    conflicts: number;
  }): Promise<void> {
    const { to, userName, scheduledTasks, conflicts } = input;
    const plannerUrl = `${this.frontendUrl}/app/planner`;
    const subject = '📅 Расписание готово — LineUP';
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">📅 Расписание обновлено</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Ваше расписание было успешно перестроено.
        </p>
        <div style="background: #f0fdf4; border-left: 4px solid #22c55e; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="display: flex; gap: 32px;">
            <div>
              <div style="font-size: 28px; font-weight: 700; color: #111;">${scheduledTasks}</div>
              <div style="font-size: 13px; color: #6b7280;">Запланировано задач</div>
            </div>
            ${conflicts > 0 ? `<div>
              <div style="font-size: 28px; font-weight: 700; color: #dc2626;">${conflicts}</div>
              <div style="font-size: 13px; color: #6b7280;">Конфликтов</div>
            </div>` : ''}
          </div>
        </div>
        <div style="margin: 0 0 24px;">
          <a href="${plannerUrl}" style="display: inline-block; background: #111; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Открыть планировщик
          </a>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Schedule ready email sent to ${to}`);
    } else {
      this.logger.warn(`[DEV] Schedule ready email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendWeeklySummaryEmail(input: {
    to: string;
    userName: string;
    tasksCompleted: number;
    tasksTotal: number;
    hoursScheduled: number;
    topUnfinished: string[];
  }): Promise<void> {
    const { to, userName, tasksCompleted, tasksTotal, hoursScheduled, topUnfinished } = input;
    const plannerUrl = `${this.frontendUrl}/app/planner`;
    const subject = '📊 Итоги недели — LineUP';
    const unfinishedList = topUnfinished.length > 0
      ? `<div style="background: #fef9c3; border-left: 4px solid #eab308; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 14px; margin-bottom: 8px;">Незавершённые задачи:</div>
          <ul style="margin: 0; padding-left: 20px; color: #374151; font-size: 14px; line-height: 1.8;">
            ${topUnfinished.map((t) => `<li>${t}</li>`).join('')}
          </ul>
         </div>`
      : '';
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">📊 Итоги недели</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Вот ваши результаты за прошедшую неделю.
        </p>
        <div style="display: flex; gap: 12px; margin-bottom: 20px;">
          <div style="flex: 1; background: #f9fafb; border-radius: 8px; padding: 16px; text-align: center;">
            <div style="font-size: 28px; font-weight: 700; color: #22c55e;">${tasksCompleted}</div>
            <div style="font-size: 12px; color: #6b7280;">из ${tasksTotal} задач</div>
            <div style="font-size: 13px; color: #374151; margin-top: 4px;">выполнено</div>
          </div>
          <div style="flex: 1; background: #f9fafb; border-radius: 8px; padding: 16px; text-align: center;">
            <div style="font-size: 28px; font-weight: 700; color: #6366f1;">${hoursScheduled.toFixed(1)}</div>
            <div style="font-size: 12px; color: #6b7280;">часов</div>
            <div style="font-size: 13px; color: #374151; margin-top: 4px;">в расписании</div>
          </div>
        </div>
        ${unfinishedList}
        <div style="margin: 0 0 24px;">
          <a href="${plannerUrl}" style="display: inline-block; background: #111; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Спланировать следующую неделю
          </a>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.<br/>
          Вы можете управлять уведомлениями в настройках профиля.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Weekly summary email sent to ${to}`);
    } else {
      this.logger.warn(`[DEV] Weekly summary email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendOverloadWarningEmail(input: {
    to: string;
    userName: string;
    overloadedDays: { date: string; loadIndex: number }[];
    weekStart: string;
  }): Promise<void> {
    const { to, userName, overloadedDays, weekStart } = input;
    const plannerUrl = `${this.frontendUrl}/app/planner`;

    const weekStartDate = new Date(`${weekStart}T00:00:00`);
    const weekLabel = weekStartDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

    const dayRows = overloadedDays
      .map((d) => {
        const label = new Date(`${d.date}T12:00:00`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
        const pct = Math.round(d.loadIndex);
        const barWidth = Math.min(pct, 100);
        return `
          <div style="margin-bottom: 10px;">
            <div style="display: flex; justify-content: space-between; font-size: 13px; color: #374151; margin-bottom: 4px;">
              <span style="text-transform: capitalize;">${label}</span>
              <span style="font-weight: 700; color: #dc2626;">${pct}%</span>
            </div>
            <div style="height: 6px; background: #f3f4f6; border-radius: 3px;">
              <div style="height: 6px; width: ${barWidth}%; background: #dc2626; border-radius: 3px;"></div>
            </div>
          </div>`;
      })
      .join('');

    const subject = `⚠️ Перегруженная неделя — неделя с ${weekLabel}`;
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">⚠️ Предупреждение о перегрузке</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Анализ показал, что на следующей неделе у вас <strong>${overloadedDays.length} перегруженных дня</strong> с нагрузкой выше 80%.
        </p>
        <div style="background: #fef2f2; border-left: 4px solid #dc2626; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 14px; margin-bottom: 12px;">Перегруженные дни:</div>
          ${dayRows}
        </div>
        <p style="color: #374151; font-size: 14px; margin: 0 0 20px;">
          Рекомендуем пересмотреть расписание — перенести часть задач, разбить крупные задачи или снизить приоритет некоторых пунктов.
        </p>
        <div style="margin: 0 0 24px;">
          <a href="${plannerUrl}" style="display: inline-block; background: #111; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Открыть планировщик
          </a>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Это письмо отправлено автоматически сервисом <strong>LineUP</strong>.<br/>
          Вы можете управлять уведомлениями в настройках профиля.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Overload warning email sent to ${to} (${overloadedDays.length} overloaded days)`);
    } else {
      this.logger.warn(`[DEV] Overload warning email not sent (no RESEND_API_KEY). Would send to ${to}: ${subject}`);
    }
  }

  async sendVerificationEmail(input: {
    to: string;
    userName: string;
    verifyUrl: string;
  }): Promise<void> {
    const { to, userName, verifyUrl } = input;
    const subject = 'Подтвердите email — LineUP';
    const html = `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb;">
        <div style="font-size: 22px; font-weight: 700; color: #111; margin-bottom: 8px;">Подтвердите email</div>
        <p style="color: #374151; font-size: 15px; margin: 0 0 20px;">
          Привет, ${userName}!<br/>Чтобы завершить регистрацию в LineUP, подтвердите адрес электронной почты.
        </p>
        <div style="margin: 0 0 24px;">
          <a href="${verifyUrl}" style="display: inline-block; background: #2563eb; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Подтвердить email
          </a>
        </div>
        <div style="background: #eff6ff; border-left: 4px solid #2563eb; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px;">
          <div style="font-weight: 700; color: #111; font-size: 15px; margin-bottom: 4px;">Срок действия ссылки</div>
          <div style="color: #6b7280; font-size: 14px; line-height: 1.6;">
            Ссылка действует 24 часа. Если срок истечёт, запросите новое письмо на странице входа.
          </div>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin: 0;">
          Если вы не создавали аккаунт в LineUP, просто проигнорируйте это письмо.
        </p>
      </div>
    `;

    if (this.resend) {
      await this.resend.emails.send({ from: this.fromEmail, to, subject, html });
      this.logger.log(`Verification email sent to ${to}`);
    } else {
      this.logger.warn(`[DEV] Verification email not sent (no RESEND_API_KEY). Would send to ${to}: ${verifyUrl}`);
    }
  }
}
