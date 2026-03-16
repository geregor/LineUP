import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { ApiError } from '../common/errors';
import { UsersService } from '../users/users.service';
import type { User } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: {
    email: string;
    password: string;
    name: string;
    timezone?: string;
  }): Promise<{ user: User; tokens: { accessToken: string; refreshToken: string } }> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) throw new ApiError('CONFLICT', 'Email already in use');

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.users.create({
      email: input.email,
      passwordHash,
      name: input.name,
      timezone: input.timezone,
    });

    const tokens = await this.issueTokens({ userId: user.id, email: user.email });
    return { user, tokens };
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: User; tokens: { accessToken: string; refreshToken: string } }> {
    const user = await this.users.findByEmail(input.email);
    if (!user) throw new ApiError('UNAUTHORIZED', 'Invalid credentials');

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) throw new ApiError('UNAUTHORIZED', 'Invalid credentials');

    const tokens = await this.issueTokens({ userId: user.id, email: user.email });
    return { user, tokens };
  }

  async refresh(input: { refreshToken: string }): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const secret = this.config.get<string>('JWT_REFRESH_SECRET') ?? 'dev_refresh_secret';
      const payload = await this.jwt.verifyAsync<{ sub: string; email: string }>(input.refreshToken, {
        secret,
      });

      const tokens = await this.issueTokens({ userId: payload.sub, email: payload.email });
      return tokens;
    } catch {
      throw new ApiError('UNAUTHORIZED', 'Invalid refresh token');
    }
  }

  async logout(): Promise<{ success: true }> {
    // MVP: refresh tokens are stateless, so logout is a no-op server-side.
    return { success: true };
  }

  private async issueTokens(input: {
    userId: string;
    email: string;
  }): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = await this.jwt.signAsync({ sub: input.userId, email: input.email } as any);

    const refreshSecret = this.config.get<string>('JWT_REFRESH_SECRET') ?? 'dev_refresh_secret';
    const refreshExpiresIn = this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '30d';
    const refreshToken = await this.jwt.signAsync(
      { sub: input.userId, email: input.email },
      { secret: refreshSecret, expiresIn: refreshExpiresIn as any },
    );

    return { accessToken, refreshToken };
  }
}

