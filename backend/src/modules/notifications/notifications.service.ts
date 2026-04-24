import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly resend: Resend | null;
  private readonly fromEmail: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.fromEmail = config.get<string>('EMAIL_FROM') ?? 'LineUP <noreply@lineup.app>';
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
}
