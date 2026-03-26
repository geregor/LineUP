import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EntryType, Prisma, TimeBlockType } from '@prisma/client';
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
  sourceType: 'time_block' | 'schedule_entry';
  sourceId: string;
  summary: string;
  description: string;
  start: string;
  end: string;
  timeZone: string;
  recurrence?: string[];
  colorId?: string;
};

@Injectable()
export class GoogleCalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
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
        });
      }

      await this.upsertIntegration(user.id, googleUser, tokens);

      const appTokens = await this.auth.issueTokensForUser({ userId: user.id, email: user.email });
      const frontendBase = this.getFrontendBaseUrl();
      const params = new URLSearchParams({
        accessToken: appTokens.accessToken,
        refreshToken: appTokens.refreshToken,
        googleCalendarConnected: 'true',
      });
      return `${frontendBase}/auth/google/callback?${params.toString()}`;
    }

    if (!state.userId) {
      throw new ApiError('VALIDATION_ERROR', 'Missing user context for Google Calendar connect');
    }

    await this.upsertIntegration(state.userId, googleUser, tokens);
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
      // Ignore revoke transport failures in MVP.
    }

    await this.prisma.$transaction([
      this.prisma.googleCalendarEventLink.deleteMany({ where: { userId } }),
      this.prisma.googleIntegration.delete({ where: { userId } }),
    ]);

    return { success: true as const };
  }

  async syncCalendar(userId: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration || !integration.isCalendarConnected) {
      throw new ApiError('VALIDATION_ERROR', 'Google Calendar is not connected');
    }

    const accessToken = await this.ensureAccessToken(userId);
    const calendarId = integration.calendarId;

    const [user, timeBlocks, scheduleEntries, existingLinks] = await Promise.all([
      this.users.findById(userId),
      this.prisma.timeBlock.findMany({ where: { userId, isActive: true }, orderBy: { startTime: 'asc' } }),
      this.prisma.scheduleEntry.findMany({
        where: { userId, entryType: EntryType.task },
        include: { task: true },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.googleCalendarEventLink.findMany({ where: { userId } }),
    ]);

    const timeZone = user?.timezone ?? 'Europe/Moscow';

    const items: SyncItem[] = [
      ...timeBlocks.map((block) => ({
        sourceType: 'time_block' as const,
        sourceId: block.id,
        summary: block.title,
        description: [block.description, `Тип блока: ${block.type}`].filter(Boolean).join('\n'),
        start: block.startTime.toISOString(),
        end: block.endTime.toISOString(),
        timeZone,
        recurrence: block.repeatRule ? [`RRULE:${block.repeatRule}`] : undefined,
        colorId: this.mapColorToGoogleColorId(block.color, block.type),
      })),
      ...scheduleEntries.filter((entry) => entry.task).map((entry) => ({
        sourceType: 'schedule_entry' as const,
        sourceId: entry.id,
        summary: entry.task!.title,
        description: [
          entry.task!.description ?? '',
          `Приоритет: ${entry.task!.priority}`,
          `Статус: ${entry.task!.status}`,
        ].filter(Boolean).join('\n'),
        start: entry.startTime.toISOString(),
        end: entry.endTime.toISOString(),
        timeZone,
      })),
    ];

    const existingMap = new Map(existingLinks.map((link) => [`${link.sourceType}:${link.sourceId}`, link]));
    const currentKeys = new Set(items.map((item) => `${item.sourceType}:${item.sourceId}`));

    let created = 0;
    let updated = 0;
    let deleted = 0;
    const upsertedLinks: Prisma.GoogleCalendarEventLinkCreateManyInput[] = [];
    const updatedLinkIds: string[] = [];

    for (const item of items) {
      const link = existingMap.get(`${item.sourceType}:${item.sourceId}`);
      const eventBody = this.toGoogleEventBody(item);

      if (link) {
        await this.googleRequest(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(link.googleEventId)}`, {
          method: 'PUT',
          body: JSON.stringify(eventBody),
        });
        updated += 1;
        updatedLinkIds.push(link.id);
        continue;
      }

      const createdEvent = await this.googleRequest<{ id: string }>(
        accessToken,
        `/calendars/${encodeURIComponent(calendarId)}/events`,
        {
          method: 'POST',
          body: JSON.stringify(eventBody),
        },
      );

      created += 1;
      upsertedLinks.push({
        id: randomUUID(),
        userId,
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        googleEventId: createdEvent.id,
        calendarId,
        lastSyncedAt: new Date(),
      });
    }

    for (const link of existingLinks) {
      if (currentKeys.has(`${link.sourceType}:${link.sourceId}`)) continue;
      try {
        await this.googleRequest(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(link.googleEventId)}`, {
          method: 'DELETE',
        });
      } catch {
        // Ignore already-deleted Google events.
      }
      deleted += 1;
    }

    const now = new Date();
    await this.prisma.$transaction([
      ...(upsertedLinks.length > 0 ? [this.prisma.googleCalendarEventLink.createMany({ data: upsertedLinks })] : []),
      ...(updatedLinkIds.length > 0
        ? updatedLinkIds.map((id) =>
            this.prisma.googleCalendarEventLink.update({ where: { id }, data: { lastSyncedAt: now } }),
          )
        : []),
      ...(existingLinks.some((link) => !currentKeys.has(`${link.sourceType}:${link.sourceId}`))
        ? [
            this.prisma.googleCalendarEventLink.deleteMany({
              where: {
                userId,
                OR: existingLinks
                  .filter((link) => !currentKeys.has(`${link.sourceType}:${link.sourceId}`))
                  .map((link) => ({ id: link.id })),
              },
            }),
          ]
        : []),
      this.prisma.googleIntegration.update({ where: { userId }, data: { lastSyncedAt: now } }),
    ]);

    return {
      created,
      updated,
      deleted,
      syncedAt: now.toISOString(),
    };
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

  private mapColorToGoogleColorId(color: string | null, type: TimeBlockType) {
    if (type === TimeBlockType.sleep) return '1';
    if (type === TimeBlockType.personal) return '2';
    if (type === TimeBlockType.work) return '7';
    if (!color) return undefined;
    return '5';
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
    return this.config.get<string>('FRONTEND_BASE_URL') ?? 'http://localhost:3000';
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
