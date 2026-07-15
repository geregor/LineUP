import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EntrySource, EntryType, Prisma, TaskStatus } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { ApiError } from '../common/errors';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';

const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const GOOGLE_SCOPES = ['openid', 'email', 'profile', GOOGLE_CALENDAR_SCOPE];

type OAuthState = {
  mode: 'login' | 'connect';
  userId?: string;
  returnPath?: string;
};

type GoogleUserInfo = {
  sub: string;
  email: string;
  name?: string;
};

type SyncItem = {
  sourceType: string;
  sourceId: string;
  summary: string;
  description: string;
  start: string;
  end: string;
  timeZone: string;
  recurrence?: string[];
  colorId?: string;
};

type GoogleCalendarEvent = {
  id: string;
  summary?: string;
  description?: string;
  status?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
};

type GoogleEventsListResponse = {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
};

type ImportGoogleTasksResult = {
  imported: number;
  updated: number;
  skipped: number;
  skippedLineupEvents: number;
  skippedAllDay: number;
  completedPast: number;
  futureConflicts: number;
  syncedAt: string;
};

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    @Inject(forwardRef(() => AuthService))
    private readonly auth: AuthService,
  ) {}

  async buildLoginAuthUrl(mode: 'login' | 'connect') {
    return this.buildGoogleAuthUrl(await this.signState({ mode }));
  }

  async buildConnectAuthUrl(userId: string, returnPath?: string) {
    return this.buildGoogleAuthUrl(await this.signState({ mode: 'connect', userId, returnPath }));
  }

  async handleCallback(code: string, stateToken: string) {
    const state = await this.verifyState(stateToken);
    const oauth = this.createOAuthClient();
    let tokens: { access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null };
    try {
      const tokenResult = await oauth.getToken({ code, redirect_uri: this.getRedirectUri() });
      tokens = tokenResult.tokens;
    } catch (error) {
      throw this.mapGoogleOAuthError(error, 'Google OAuth token exchange failed');
    }

    if (!tokens.access_token || !tokens.refresh_token) {
      throw new ApiError('INTERNAL_ERROR', 'Google OAuth did not return required tokens. Re-consent is required.');
    }

    oauth.setCredentials(tokens);
    const googleUser = await this.fetchGoogleUser(tokens.access_token);

    if (state.mode === 'login') {
      let user = await this.users.findByEmail(googleUser.email);
      if (!user) {
        user = await this.users.create({
          email: googleUser.email,
          passwordHash: await this.createGooglePasswordHash(googleUser),
          name: googleUser.name ?? googleUser.email.split('@')[0],
          timezone: 'Europe/Moscow',
          isVerified: true,
        });
      } else if (!user.isVerified) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { isVerified: true },
        });
      }

      await this.upsertIntegration(user.id, googleUser, tokens);
      this.registerWatch(user.id).catch((err) => this.logger.warn(`[Watch] Registration failed for user ${user.id}: ${String(err)}`));

      const appTokens = await this.auth.issueTokensForUser({ userId: user.id, email: user.email });
      const frontendBase = this.getFrontendBaseUrl();
      const params = new URLSearchParams({
        accessToken: appTokens.accessToken,
        refreshToken: appTokens.refreshToken,
        userId: user.id,
        googleCalendarConnected: 'true',
      });
      return `${frontendBase}/auth/google/callback?${params.toString()}`;
    }

    if (!state.userId) {
      throw new ApiError('VALIDATION_ERROR', 'Missing user context for Google Calendar connect');
    }

    await this.upsertIntegration(state.userId, googleUser, tokens);
    this.registerWatch(state.userId).catch((err) => this.logger.warn(`[Watch] Registration failed for user ${state.userId}: ${String(err)}`));
    const frontendBase = this.getFrontendBaseUrl();
    const returnPath = state.returnPath?.startsWith('/') ? state.returnPath : '/app/profile';
    const separator = returnPath.includes('?') ? '&' : '?';
    return `${frontendBase}${returnPath}${separator}googleCalendar=connected`;
  }

  async getStatus(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    return {
      connected: Boolean(integration?.isCalendarConnected),
      googleEmail: integration?.googleEmail ?? null,
      calendarId: integration?.calendarId ?? null,
      lastSyncedAt: integration?.lastSyncedAt?.toISOString() ?? null,
    };
  }

  async disconnect(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration) {
      return { success: true as const };
    }

    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(integration.accessToken)}`, {
        method: 'POST',
      });
    } catch {
      // Ошибки отзыва токена игнорируем — интеграция всё равно удаляется
    }

    await this.stopWatch(userId).catch((err) => this.logger.warn(`[Watch] Failed to stop watch during disconnect for user ${userId}: ${String(err)}`));

    await this.prisma.googleIntegration.delete({ where: { userId } });

    return { success: true as const };
  }

  async registerWatch(userId: string): Promise<void> {
    const webhookUrl = this.config.get<string>('GOOGLE_CALENDAR_WEBHOOK_URL');
    if (!webhookUrl) {
      this.logger.warn('[Watch] GOOGLE_CALENDAR_WEBHOOK_URL not set — skipping watch registration');
      return;
    }

    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration?.isCalendarConnected) return;

    if (integration.watchChannelId && integration.watchResourceId) {
      await this.stopWatch(userId).catch((err) => this.logger.warn(`[Watch] Failed to stop previous watch for user ${userId}: ${String(err)}`));
    }

    const accessToken = await this.ensureAccessToken(userId);
    const channelId = randomUUID();
    const calendarId = integration.calendarId;

    const response = await this.googleRequest<{ id: string; resourceId: string; expiration: string }>(
      accessToken,
      `/calendars/${encodeURIComponent(calendarId)}/events/watch`,
      {
        method: 'POST',
        body: JSON.stringify({ id: channelId, type: 'web_hook', address: webhookUrl }),
      },
    );

    await this.prisma.googleIntegration.update({
      where: { userId },
      data: {
        watchChannelId: response.id,
        watchResourceId: response.resourceId,
        watchExpiry: new Date(Number(response.expiration)),
      },
    });

    this.logger.log(`[Watch] Registered for user ${userId}, channel ${response.id}`);
  }

  async stopWatch(userId: string): Promise<void> {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration?.watchChannelId || !integration?.watchResourceId) return;

    try {
      const accessToken = await this.ensureAccessToken(userId);
      await fetch('https://www.googleapis.com/calendar/v3/channels/stop', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: integration.watchChannelId, resourceId: integration.watchResourceId }),
      });
    } catch {
      // Канал мог уже истечь или быть удалён — ошибку игнорируем
    }

    await this.prisma.googleIntegration.update({
      where: { userId },
      data: { watchChannelId: null, watchResourceId: null, watchExpiry: null },
    });

    this.logger.log(`[Watch] Stopped channel ${integration.watchChannelId} for user ${userId}`);
  }

  async handleWebhookNotification(channelId: string, resourceState: string): Promise<void> {
    if (resourceState === 'sync') {
      this.logger.log(`[Webhook] Sync handshake for channel ${channelId}`);
      return;
    }

    const integration = await this.prisma.googleIntegration.findFirst({
      where: { watchChannelId: channelId },
      select: { userId: true },
    });

    if (!integration) {
      this.logger.warn(`[Webhook] Unknown channel ID: ${channelId} — ignoring`);
      return;
    }

    this.logger.log(`[Webhook] Change notification for user ${integration.userId}, state=${resourceState}`);
    this.syncCalendar(integration.userId).catch((err) => {
      this.logger.error(`[Webhook] Sync failed for user ${integration.userId}: ${String(err)}`);
    });
  }

  async refreshExpiringWatches(): Promise<void> {
    const threshold = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const expiring = await this.prisma.googleIntegration.findMany({
      where: { isCalendarConnected: true, watchExpiry: { lte: threshold } },
      select: { userId: true, watchChannelId: true },
    });

    if (expiring.length > 0) {
      this.logger.log(`[Watch] Renewing ${expiring.length} expiring watch(es)`);
    }

    for (const record of expiring) {
      await this.registerWatch(record.userId).catch((err) => {
        this.logger.error(`[Watch] Renewal failed for user ${record.userId}: ${String(err)}`);
      });
    }
  }

  async clearCalendar(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration || !integration.isCalendarConnected) {
      throw new ApiError('VALIDATION_ERROR', 'Google Calendar is not connected');
    }

    const accessToken = await this.ensureAccessToken(userId);
    const calendarId = integration.calendarId;
    const tasks = await this.prisma.task.findMany({
      where: { userId, googleEventId: { not: null }, googleImported: false },
      select: { id: true, googleEventId: true },
    });

    let deleted = 0;
    for (const task of tasks) {
      try {
        await this.googleRequest(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(task.googleEventId!)}`, {
          method: 'DELETE',
        });
        deleted += 1;
      } catch {
        // Событие уже удалено из Google Calendar — игнорируем
      }
    }

    if (tasks.length > 0) {
      await this.prisma.task.updateMany({
        where: { userId, id: { in: tasks.map((t) => t.id) } },
        data: { googleEventId: null },
      });
    }
    await this.prisma.googleIntegration.update({ where: { userId }, data: { lastSyncedAt: new Date() } });

    this.logger.log(`[Clear] Deleted ${deleted} events from Google Calendar for user ${userId}`);
    return { deleted };
  }

  async syncCalendar(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration || !integration.isCalendarConnected) {
      throw new ApiError('VALIDATION_ERROR', 'Google Calendar is not connected');
    }

    const accessToken = await this.ensureAccessToken(userId);
    const calendarId = integration.calendarId;

    const [user, scheduleEntries] = await Promise.all([
      this.users.findById(userId),
      this.prisma.scheduleEntry.findMany({
        where: { userId, entryType: EntryType.task },
        include: { task: true },
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const timeZone = user?.timezone ?? 'Europe/Moscow';
    const currentTaskIds = new Set(scheduleEntries.map((e) => e.taskId).filter(Boolean) as string[]);

    // Задачи с googleEventId, которых больше нет в расписании — удаляем из Google Calendar
    const orphanedTasks = await this.prisma.task.findMany({
      where: { userId, googleEventId: { not: null }, googleImported: false, id: { notIn: [...currentTaskIds] } },
      select: { id: true, googleEventId: true },
    });

    let created = 0;
    let updated = 0;
    let deleted = 0;
    const taskGoogleEventUpdates: Array<{ id: string; googleEventId: string | null }> = [];

    for (const orphan of orphanedTasks) {
      try {
        await this.googleRequest(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(orphan.googleEventId!)}`, {
          method: 'DELETE',
        });
      } catch {
        // Событие уже удалено из Google Calendar — игнорируем
      }
      taskGoogleEventUpdates.push({ id: orphan.id, googleEventId: null });
      deleted += 1;
    }

    for (const entry of scheduleEntries) {
      if (!entry.task) continue;

      const item: SyncItem = {
        sourceType: 'schedule_entry',
        sourceId: entry.id,
        summary: entry.task.title,
        description: [
          entry.task.description ?? '',
          `Приоритет: ${entry.task.priority}`,
          `Статус: ${entry.task.status}`,
        ].filter(Boolean).join('\n'),
        start: entry.startTime.toISOString(),
        end: entry.endTime.toISOString(),
        timeZone,
      };

      const eventBody = this.toGoogleEventBody(item);

      if (entry.task.googleEventId && !entry.task.googleImported) {
        await this.googleRequest(
          accessToken,
          `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(entry.task.googleEventId)}`,
          { method: 'PUT', body: JSON.stringify(eventBody) },
        );
        updated += 1;
      } else if (!entry.task.googleEventId) {
        const createdEvent = await this.googleRequest<{ id: string }>(
          accessToken,
          `/calendars/${encodeURIComponent(calendarId)}/events`,
          { method: 'POST', body: JSON.stringify(eventBody) },
        );
        taskGoogleEventUpdates.push({ id: entry.task.id, googleEventId: createdEvent.id });
        created += 1;
      }
    }

    const now = new Date();
    await this.prisma.$transaction([
      ...taskGoogleEventUpdates.map(({ id, googleEventId }) =>
        this.prisma.task.update({ where: { id }, data: { googleEventId } }),
      ),
      this.prisma.googleIntegration.update({ where: { userId }, data: { lastSyncedAt: now } }),
    ]);

    return { created, updated, deleted, syncedAt: now.toISOString() };
  }

  async importGoogleTasks(userId: string): Promise<ImportGoogleTasksResult> {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration || !integration.isCalendarConnected) {
      throw new ApiError('VALIDATION_ERROR', 'Google Calendar is not connected');
    }

    const accessToken = await this.ensureAccessToken(userId);
    const calendarId = integration.calendarId;
    const now = new Date();
    const events = await this.listGoogleEvents(accessToken, calendarId);

    const [user, importedTasks] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true, preferredDayStart: true, preferredDayEnd: true },
      }),
      this.prisma.task.findMany({
        where: { userId, googleEventId: { not: null } },
        select: { id: true, googleEventId: true, googleImported: true },
      }),
    ]);

    const tasksByGoogleEventId = new Map(importedTasks.map((t) => [t.googleEventId!, t]));
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    let skippedLineupEvents = 0;
    let skippedAllDay = 0;
    let completedPast = 0;
    let futureConflicts = 0;

    for (const event of events) {
      if (!event.id || event.status === 'cancelled') {
        skipped += 1;
        continue;
      }

      const existingTask = tasksByGoogleEventId.get(event.id);
      if (existingTask && !existingTask.googleImported) {
        // Событие создано LineUP при синхронизации — пропускаем, чтобы не дублировать
        skippedLineupEvents += 1;
        continue;
      }

      const startRaw = event.start?.dateTime;
      const endRaw = event.end?.dateTime;
      if (!startRaw || !endRaw) {
        skippedAllDay += 1;
        continue;
      }

      const start = new Date(startRaw);
      const end = new Date(endRaw);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        skipped += 1;
        continue;
      }

      const isPast = end < now;
      const durationMin = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
      const title = event.summary?.trim() || 'Событие Google Calendar';
      const importedDescription = [
        event.description?.trim() ?? '',
        'Импортировано из Google Calendar.',
        `Google event id: ${event.id}`,
      ].filter(Boolean).join('\n');
      const outsideWorkHours = !isPast && this.isOutsidePreferredWorkHours(start, end, user);
      const shouldScheduleImportedTask = !isPast && !outsideWorkHours;

      const taskUpdateData = {
        title,
        description: importedDescription,
        actualStart: start,
        deadline: end,
        durationMin,
        status: isPast ? TaskStatus.done : shouldScheduleImportedTask ? TaskStatus.scheduled : TaskStatus.pending,
        completedAt: isPast ? end : null,
        scheduledMinutes: shouldScheduleImportedTask ? durationMin : 0,
      } satisfies Prisma.TaskUpdateManyMutationInput;

      if (existingTask?.googleImported) {
        const updateResult = await this.prisma.task.updateMany({
          where: { id: existingTask.id, userId },
          data: taskUpdateData,
        });
        if (updateResult.count > 0) {
          await this.syncImportedTaskScheduleEntry(userId, existingTask.id, start, end, shouldScheduleImportedTask);
          updated += 1;
        } else {
          const task = await this.prisma.task.create({
            data: { id: randomUUID(), userId, googleEventId: event.id, googleImported: true, isSplitAllowed: false, priority: 2, complexity: 2, ...taskUpdateData },
          });
          await this.syncImportedTaskScheduleEntry(userId, task.id, start, end, shouldScheduleImportedTask);
          imported += 1;
        }
      } else {
        const task = await this.prisma.task.create({
          data: { id: randomUUID(), userId, googleEventId: event.id, googleImported: true, isSplitAllowed: false, priority: 2, complexity: 2, ...taskUpdateData },
        });
        await this.syncImportedTaskScheduleEntry(userId, task.id, start, end, shouldScheduleImportedTask);
        imported += 1;
      }

      if (isPast) completedPast += 1;
      if (outsideWorkHours) futureConflicts += 1;
    }

    await this.prisma.googleIntegration.update({ where: { userId }, data: { lastSyncedAt: now } });

    return {
      imported,
      updated,
      skipped,
      skippedLineupEvents,
      skippedAllDay,
      completedPast,
      futureConflicts,
      syncedAt: now.toISOString(),
    };
  }

  private async syncImportedTaskScheduleEntry(userId: string, taskId: string, start: Date, end: Date, shouldSchedule: boolean) {
    await this.prisma.scheduleEntry.deleteMany({
      where: {
        userId,
        taskId,
        entryType: EntryType.task,
      },
    });

    if (!shouldSchedule) return;

    await this.prisma.scheduleEntry.create({
      data: {
        userId,
        taskId,
        entryType: EntryType.task,
        startTime: start,
        endTime: end,
        status: 'planned',
        source: EntrySource.manual,
        isLocked: false,
      },
    });
  }

  private async upsertIntegration(
    userId: string,
    googleUser: GoogleUserInfo,
    tokens: { access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null },
  ) {
    if (!tokens.access_token || !tokens.refresh_token || !tokens.expiry_date) {
      throw new ApiError('INTERNAL_ERROR', 'Google Calendar access was not granted with offline access');
    }

    return this.prisma.googleIntegration.upsert({
      where: { userId },
      create: {
        userId,
        googleEmail: googleUser.email,
        googleSubject: googleUser.sub,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        tokenExpiryDate: new Date(tokens.expiry_date),
        calendarId: 'primary',
        isCalendarConnected: true,
      },
      update: {
        googleEmail: googleUser.email,
        googleSubject: googleUser.sub,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        tokenExpiryDate: new Date(tokens.expiry_date),
        calendarId: 'primary',
        isCalendarConnected: true,
      },
    });
  }

  private async ensureAccessToken(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration) {
      throw new ApiError('VALIDATION_ERROR', 'Google Calendar is not connected');
    }

    if (integration.tokenExpiryDate.getTime() > Date.now() + 60_000) {
      return integration.accessToken;
    }

    const body = new URLSearchParams({
      client_id: this.getGoogleClientId(),
      client_secret: this.getGoogleClientSecret(),
      refresh_token: integration.refreshToken,
      grant_type: 'refresh_token',
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!response.ok) {
      throw new ApiError('INTERNAL_ERROR', 'Failed to refresh Google Calendar token');
    }

    const data = (await response.json()) as { access_token: string; expires_in: number };
    const tokenExpiryDate = new Date(Date.now() + data.expires_in * 1000);

    await this.prisma.googleIntegration.update({
      where: { userId },
      data: {
        accessToken: data.access_token,
        tokenExpiryDate,
      },
    });

    return data.access_token;
  }

  private async googleRequest<T = unknown>(accessToken: string, path: string, init: RequestInit) {
    const response = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new ApiError('INTERNAL_ERROR', `Google Calendar request failed: ${text}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private async listGoogleEvents(accessToken: string, calendarId: string) {
    const events: GoogleCalendarEvent[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
        timeMin: new Date(Date.UTC(2000, 0, 1, 0, 0, 0, 0)).toISOString(),
        timeMax: new Date(Date.UTC(2100, 0, 1, 0, 0, 0, 0)).toISOString(),
      });
      if (pageToken) params.set('pageToken', pageToken);

      const response = await this.googleRequest<GoogleEventsListResponse>(
        accessToken,
        `/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
        { method: 'GET' },
      );

      events.push(...(response.items ?? []));
      pageToken = response.nextPageToken;
    } while (pageToken);

    return events;
  }

  private isOutsidePreferredWorkHours(
    start: Date,
    end: Date,
    user: { timezone: string | null; preferredDayStart: Date | null; preferredDayEnd: Date | null } | null,
  ) {
    if (!user?.preferredDayStart || !user.preferredDayEnd) return false;
    const startTotal = user.preferredDayStart.getUTCHours() * 60 + user.preferredDayStart.getUTCMinutes();
    const endTotal = user.preferredDayEnd.getUTCHours() * 60 + user.preferredDayEnd.getUTCMinutes();
    if (endTotal <= startTotal) return false;

    const timeZone = user.timezone || 'Europe/Moscow';
    const zonedStart = this.getZonedDateTimeParts(start, timeZone);
    const endProbe = new Date(end.getTime() - 1);
    const zonedEnd = this.getZonedDateTimeParts(endProbe, timeZone);
    const startsAndEndsSameDay =
      zonedStart.year === zonedEnd.year &&
      zonedStart.month === zonedEnd.month &&
      zonedStart.day === zonedEnd.day;
    const eventStartTotal = zonedStart.hour * 60 + zonedStart.minute;
    const eventEndTotal = zonedEnd.hour * 60 + zonedEnd.minute + 1;

    return !startsAndEndsSameDay || eventStartTotal < startTotal || eventEndTotal > endTotal;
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

  private toGoogleEventBody(item: SyncItem) {
    const body: Record<string, unknown> = {
      summary: item.summary,
      description: item.description,
      start: { dateTime: item.start, timeZone: item.timeZone },
      end: { dateTime: item.end, timeZone: item.timeZone },
    };

    if (item.recurrence?.length) {
      body.recurrence = item.recurrence;
    }

    if (item.colorId) {
      body.colorId = item.colorId;
    }

    return body;
  }

  private createOAuthClient() {
    const redirectUri = this.getRedirectUri();
    if (!/^https?:\/\/.+/i.test(redirectUri)) {
      throw new ApiError('INTERNAL_ERROR', `Invalid redirect_uri: ${redirectUri}`);
    }

    return new OAuth2Client({
      clientId: this.getGoogleClientId(),
      clientSecret: this.getGoogleClientSecret(),
      redirectUri,
    });
  }

  private async fetchGoogleUser(accessToken: string): Promise<GoogleUserInfo> {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new ApiError('INTERNAL_ERROR', `Failed to load Google profile: ${text}`);
    }

    const data = (await response.json()) as GoogleUserInfo;
    if (!data.email || !data.sub) {
      throw new ApiError('INTERNAL_ERROR', 'Google profile response is incomplete');
    }
    return data;
  }

  private buildGoogleAuthUrl(state: string) {
    const oauth = this.createOAuthClient();
    return oauth.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: GOOGLE_SCOPES,
      state,
      include_granted_scopes: true,
    });
  }

  private async signState(state: OAuthState) {
    const secret = this.config.get<string>('JWT_ACCESS_SECRET') ?? 'dev_access_secret';
    return this.jwt.signAsync(state, {
      secret,
      expiresIn: '10m',
    });
  }

  private async verifyState(token: string) {
    try {
      const secret = this.config.get<string>('JWT_ACCESS_SECRET') ?? 'dev_access_secret';
      return await this.jwt.verifyAsync<OAuthState>(token, { secret });
    } catch {
      throw new ApiError('UNAUTHORIZED', 'Invalid Google OAuth state');
    }
  }

  private async createGooglePasswordHash(googleUser: GoogleUserInfo) {
    return bcrypt.hash(`google_${googleUser.sub}`, 10);
  }

  private getGoogleClientId() {
    const value = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!value) throw new ApiError('INTERNAL_ERROR', 'GOOGLE_CLIENT_ID is not configured');
    return value;
  }

  private getGoogleClientSecret() {
    const value = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!value) throw new ApiError('INTERNAL_ERROR', 'GOOGLE_CLIENT_SECRET is not configured');
    return value;
  }

  private getRedirectUri() {
    return this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI') ?? `${this.getApiOrigin()}/api/v1/integrations/google/callback`;
  }

  private getFrontendBaseUrl() {
    return this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
  }

  private getApiOrigin() {
    const frontendBase = this.getFrontendBaseUrl();
    if (frontendBase.includes('localhost:3000')) {
      return 'http://localhost:3001';
    }
    const apiBase = this.config.get<string>('API_BASE_URL');
    if (apiBase) {
      return apiBase.replace(/\/api\/v1\/?$/, '');
    }
    return 'http://localhost:3001';
  }

  private mapGoogleOAuthError(error: unknown, fallback: string) {
    const message = this.extractGoogleErrorMessage(error);
    if (message.toLowerCase().includes('redirect_uri')) {
      return new ApiError('INTERNAL_ERROR', `Invalid redirect_uri: ${message}`);
    }
    return new ApiError('INTERNAL_ERROR', `${fallback}: ${message}`);
  }

  private extractGoogleErrorMessage(error: unknown) {
    if (error instanceof ApiError) return error.message;
    if (error instanceof Error && error.message) return error.message;
    if (typeof error === 'object' && error !== null) {
      const anyError = error as { response?: { data?: unknown }; message?: string; error?: string; error_description?: string };
      if (typeof anyError.error_description === 'string' && anyError.error_description) {
        return anyError.error ? `${anyError.error}: ${anyError.error_description}` : anyError.error_description;
      }
      if (typeof anyError.error === 'string' && anyError.error) return anyError.error;
      const responseData = anyError.response?.data;
      if (typeof responseData === 'string' && responseData) return responseData;
      if (responseData && typeof responseData === 'object') {
        const maybeError = responseData as { error?: string; error_description?: string };
        if (maybeError.error_description) return maybeError.error ? `${maybeError.error}: ${maybeError.error_description}` : maybeError.error_description;
        if (maybeError.error) return maybeError.error;
      }
      if (typeof anyError.message === 'string' && anyError.message) return anyError.message;
    }
    return 'Unknown Google OAuth error';
  }
}
