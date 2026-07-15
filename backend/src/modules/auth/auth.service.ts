import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { ApiError } from '../common/errors';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma, User } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
  ) {}

  async register(input: {
    email: string;
    password: string;
    name: string;
    timezone?: string;
  }): Promise<{ message: string; devVerifyUrl?: string }> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) throw new ApiError('CONFLICT', 'Email already in use');

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.users.create({
      email: input.email,
      passwordHash,
      name: input.name,
      timezone: input.timezone,
    });

    const verifyUrl = await this.issueVerificationEmail(user);
    const exposeDevLink = this.config.get<string>('DEV_EXPOSE_AUTH_LINKS') === 'true';
    return {
      message: 'Verification email sent',
      ...(exposeDevLink ? { devVerifyUrl: verifyUrl } : {}),
    };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: User; tokens: { accessToken: string; refreshToken: string } }> {
    const user = await this.users.findByEmail(input.email);
    if (!user) throw new ApiError('UNAUTHORIZED', 'Invalid credentials');

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) throw new ApiError('UNAUTHORIZED', 'Invalid credentials');
    if (!user.isVerified) throw new ApiError('FORBIDDEN', 'Email not verified');

    const tokens = await this.issueTokens({ userId: user.id, email: user.email });
    return { user, tokens };
  }

  async refresh(input: { refreshToken: string }): Promise<{ accessToken: string; refreshToken: string }> {
    const secret = this.config.get<string>('JWT_REFRESH_SECRET') ?? 'dev_refresh_secret';

    let payload: { sub: string; email: string };
    try {
      payload = await this.jwt.verifyAsync<{ sub: string; email: string }>(input.refreshToken, { secret });
    } catch {
      throw new ApiError('UNAUTHORIZED', 'Invalid refresh token');
    }

    const tokenHash = this.hashToken(input.refreshToken);
    const stored = await this.prisma.refreshToken.findFirst({ where: { tokenHash } });

    if (!stored || stored.expiresAt < new Date()) {
      // Токен отсутствует или истёк — возможная атака повторного воспроизведения; отзываем все токены пользователя
      if (stored) await this.prisma.refreshToken.deleteMany({ where: { userId: payload.sub } });
      throw new ApiError('UNAUTHORIZED', 'Invalid refresh token');
    }

    // Ротация: удаляем использованный токен и выдаём новую пару
    await this.prisma.refreshToken.delete({ where: { id: stored.id } });
    return this.issueTokens({ userId: payload.sub, email: payload.email });
  }

  async logout(input: { refreshToken: string }): Promise<{ success: true }> {
    const tokenHash = this.hashToken(input.refreshToken);
    await this.prisma.refreshToken.deleteMany({ where: { tokenHash } });
    return { success: true };
  }

  async requestPasswordReset(input: { email: string }): Promise<{ success: true }> {
    const user = await this.users.findByEmail(input.email);
    // Всегда возвращаем успех — иначе перебором можно узнать зарегистрированные email
    if (!user) return { success: true };

    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: this.hashToken(rawToken),
        passwordResetTokenExpiry: new Date(Date.now() + 3_600_000), // 1 hour
      },
    });

    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    await this.notificationsService.sendPasswordResetEmail({
      to: user.email,
      userName: user.name,
      resetUrl: `${frontendUrl}/reset-password#token=${rawToken}`,
    });

    return { success: true };
  }

  async verifyEmail(input: { token: string }): Promise<{ user: User; tokens: { accessToken: string; refreshToken: string } }> {
    const tokenHash = this.hashToken(input.token);
    const record = await this.prisma.user.findFirst({ where: { verifyTokenHash: tokenHash } });

    if (!record || !record.verifyTokenExpiry || record.verifyTokenExpiry < new Date()) {
      if (record) {
        await this.prisma.user.update({
          where: { id: record.id },
          data: { verifyTokenHash: null, verifyTokenExpiry: null },
        });
      }
      throw new ApiError('UNAUTHORIZED', 'Invalid or expired verification link');
    }

    const [user, tokens] = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: record.id },
        data: { isVerified: true, verifyTokenHash: null, verifyTokenExpiry: null },
      });

      return [
        updatedUser,
        await this.issueTokens({ userId: updatedUser.id, email: updatedUser.email }, tx),
      ] as const;
    });

    return { user, tokens };
  }

  async resendVerification(input: { email: string }): Promise<{ success: true }> {
    const user = await this.users.findByEmail(input.email);
    if (!user || user.isVerified) return { success: true };

    await this.issueVerificationEmail(user);
    return { success: true };
  }

  async confirmPasswordReset(input: { token: string; password: string; passwordConfirm: string }): Promise<{ success: true }> {
    if (input.password !== input.passwordConfirm) {
      throw new ApiError('VALIDATION_ERROR', 'Passwords do not match');
    }

    const tokenHash = this.hashToken(input.token);
    const record = await this.prisma.user.findFirst({ where: { passwordResetTokenHash: tokenHash } });

    if (!record || !record.passwordResetTokenExpiry || record.passwordResetTokenExpiry < new Date()) {
      if (record) {
        await this.prisma.user.update({
          where: { id: record.id },
          data: { passwordResetTokenHash: null, passwordResetTokenExpiry: null },
        });
      }
      throw new ApiError('UNAUTHORIZED', 'Invalid or expired reset token');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    await Promise.all([
      this.prisma.user.update({
        where: { id: record.id },
        data: { passwordHash, passwordResetTokenHash: null, passwordResetTokenExpiry: null },
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId: record.id } }),
    ]);

    return { success: true };
  }

  async loginWithGoogle(input: { idToken: string }): Promise<{ user: User; tokens: { accessToken: string; refreshToken: string } }> {
    const googleClientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!googleClientId) throw new ApiError('INTERNAL_ERROR', 'GOOGLE_CLIENT_ID is not configured');

    const oauthClient = new OAuth2Client(googleClientId);
    let payload: { email?: string; name?: string; sub?: string } | undefined;
    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken: input.idToken,
        audience: googleClientId,
      });
      payload = ticket.getPayload() as any;
    } catch {
      throw new ApiError('UNAUTHORIZED', 'Invalid Google token');
    }

    if (!payload?.email) throw new ApiError('UNAUTHORIZED', 'Google token has no email');

    let user = await this.users.findByEmail(payload.email);
    if (!user) {
      const passwordHash = await bcrypt.hash(`google_${payload.sub ?? payload.email}`, 10);
      user = await this.users.create({
        email: payload.email,
        passwordHash,
        name: payload.name ?? payload.email.split('@')[0],
        timezone: 'Europe/Moscow',
        isVerified: true,
      });
    } else if (!user.isVerified) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { isVerified: true },
      });
    }

    const tokens = await this.issueTokens({ userId: user.id, email: user.email });
    return { user, tokens };
  }

  async issueTokensForUser(input: { userId: string; email: string }) {
    return this.issueTokens(input);
  }

  private async issueTokens(input: {
    userId: string;
    email: string;
  }, prisma: PrismaService | Prisma.TransactionClient = this.prisma): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = await this.jwt.signAsync({ sub: input.userId, email: input.email });

    const refreshSecret = this.config.get<string>('JWT_REFRESH_SECRET') ?? 'dev_refresh_secret';
    const refreshExpiresIn = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '30d';
    const refreshToken = await this.jwt.signAsync(
      { sub: input.userId, email: input.email },
      { secret: refreshSecret, expiresIn: refreshExpiresIn as any },
    );

    const expiresAt = this.parseExpiresIn(refreshExpiresIn);
    await prisma.refreshToken.create({
      data: {
        userId: input.userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async issueVerificationEmail(user: User): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        verifyTokenHash: this.hashToken(rawToken),
        verifyTokenExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    const verifyUrl = `${frontendUrl}/verify-email#token=${rawToken}`;

    await this.notificationsService.sendVerificationEmail({
      to: user.email,
      userName: user.name,
      verifyUrl,
    });
    return verifyUrl;
  }

  private parseExpiresIn(expiresIn: string): Date {
    const units: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    const match = expiresIn.match(/^(\d+)([smhd])$/);
    if (!match) return new Date(Date.now() + 30 * 86400 * 1000);
    return new Date(Date.now() + parseInt(match[1]) * (units[match[2]] ?? 86400) * 1000);
  }
}
