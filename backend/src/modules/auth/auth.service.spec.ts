import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    refreshToken: { create: jest.Mock; findFirst: jest.Mock; delete: jest.Mock; deleteMany: jest.Mock };
    user: { update: jest.Mock; findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let users: { findByEmail: (email: string) => Promise<any>; create: (input: any) => Promise<any> };
  let jwt: { signAsync: (payload: any, options?: any) => Promise<string>; verifyAsync: (token: string, options?: any) => Promise<any> };
  let config: { get: (key: string) => string | undefined };
  let notifications: {
    sendVerificationEmail: (input: any) => Promise<void>;
    sendPasswordResetEmail: (input: any) => Promise<void>;
  };

  beforeEach(async () => {
    prisma = {
      refreshToken: { create: jest.fn(), findFirst: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
      user: { update: jest.fn(), findFirst: jest.fn() },
      $transaction: jest.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(prisma))),
    };

    users = {
      findByEmail: async () => null,
      create: async (input: any) => ({ id: 'user-1', email: input.email, name: input.name, passwordHash: input.passwordHash, isVerified: input.isVerified ?? false }),
    };

    jwt = {
      signAsync: async (_payload: any, options?: any) => (options?.secret ? 'refresh-token' : 'access-token'),
      verifyAsync: async () => ({ sub: 'user-1', email: 'user@example.com' }),
    };

    config = {
      get: (key: string) => {
        const values: Record<string, string> = {
          JWT_REFRESH_SECRET: 'refresh-secret',
          JWT_REFRESH_EXPIRES_IN: '30d',
          FRONTEND_URL: 'http://localhost:3000',
          GOOGLE_CLIENT_ID: 'google-client-id',
        };
        return values[key];
      },
    };

    notifications = {
      sendVerificationEmail: async () => undefined,
      sendPasswordResetEmail: async () => undefined,
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  it('register() creates user, stores verification token and sends email', async () => {
    const createSpy = jest.spyOn(users, 'create');
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);
    const sendSpy = jest.spyOn(notifications, 'sendVerificationEmail');

    const result = await service.register({
      email: 'user@example.com',
      password: 'Password123!',
      name: 'Egor',
    });

    expect(result).toEqual({ message: 'Verification email sent' });
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      email: 'user@example.com',
      name: 'Egor',
    }));
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        verifyTokenHash: expect.any(String),
        verifyTokenExpiry: expect.any(Date),
      }),
    }));
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
      to: 'user@example.com',
      userName: 'Egor',
      verifyUrl: expect.stringContaining('/verify-email#token='),
    }));
  });

  it('register() with duplicate email throws CONFLICT', async () => {
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({ id: 'existing' });

    await expect(service.register({
      email: 'user@example.com',
      password: 'Password123!',
      name: 'Egor',
    })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('login() with correct credentials returns tokens', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash,
      isVerified: true,
    });
    const createSpy = jest.spyOn(prisma.refreshToken, 'create');

    const result = await service.login({
      email: 'user@example.com',
      password: 'Password123!',
    });

    expect(result.tokens).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: 'user-1',
        tokenHash: hashToken('refresh-token'),
      }),
    }));
  });

  it('login() with wrong password throws UNAUTHORIZED', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash,
      isVerified: true,
    });

    await expect(service.login({
      email: 'user@example.com',
      password: 'WrongPassword123!',
    })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });


  it('login() with unverified email throws FORBIDDEN', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash,
      isVerified: false,
    });

    await expect(service.login({
      email: 'user@example.com',
      password: 'Password123!',
    })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('refresh() rotates token and returns new pair', async () => {
    jest.spyOn(jwt, 'verifyAsync').mockResolvedValueOnce({ sub: 'user-1', email: 'user@example.com' });
    jest.spyOn(prisma.refreshToken, 'findFirst').mockResolvedValueOnce({
      id: 'stored-refresh',
      userId: 'user-1',
      tokenHash: hashToken('old-refresh-token'),
      expiresAt: new Date(Date.now() + 60_000),
    });
    const deleteSpy = jest.spyOn(prisma.refreshToken, 'delete').mockResolvedValueOnce({ id: 'stored-refresh' } as never);
    const createSpy = jest.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({ id: 'new-refresh' } as never);
    jest.spyOn(jwt, 'signAsync')
      .mockResolvedValueOnce('new-access-token')
      .mockResolvedValueOnce('new-refresh-token');

    const result = await service.refresh({ refreshToken: 'old-refresh-token' });

    expect(deleteSpy).toHaveBeenCalledWith({ where: { id: 'stored-refresh' } });
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: 'user-1',
        tokenHash: hashToken('new-refresh-token'),
      }),
    }));
    expect(result).toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });
  });

  it('refresh() with token not in DB throws UNAUTHORIZED', async () => {
    jest.spyOn(jwt, 'verifyAsync').mockResolvedValueOnce({ sub: 'user-1', email: 'user@example.com' });
    jest.spyOn(prisma.refreshToken, 'findFirst').mockResolvedValueOnce(null);

    await expect(service.refresh({ refreshToken: 'unknown-token' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('refresh() with expired token throws UNAUTHORIZED', async () => {
    jest.spyOn(jwt, 'verifyAsync').mockResolvedValueOnce({ sub: 'user-1', email: 'user@example.com' });
    jest.spyOn(prisma.refreshToken, 'findFirst').mockResolvedValueOnce({
      id: 'stored-refresh',
      userId: 'user-1',
      tokenHash: hashToken('expired-token'),
      expiresAt: new Date(Date.now() - 60_000),
    });
    const deleteManySpy = jest.spyOn(prisma.refreshToken, 'deleteMany').mockResolvedValueOnce({ count: 1 } as never);

    await expect(service.refresh({ refreshToken: 'expired-token' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(deleteManySpy).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('refresh() with invalid JWT throws UNAUTHORIZED', async () => {
    jest.spyOn(jwt, 'verifyAsync').mockRejectedValueOnce(new Error('bad token'));

    await expect(service.refresh({ refreshToken: 'bad-token' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('logout() deletes refresh tokens by hashed token', async () => {
    const deleteManySpy = jest.spyOn(prisma.refreshToken, 'deleteMany').mockResolvedValueOnce({ count: 1 } as never);

    const result = await service.logout({ refreshToken: 'logout-token' });

    expect(result).toEqual({ success: true });
    expect(deleteManySpy).toHaveBeenCalledWith({
      where: { tokenHash: hashToken('logout-token') },
    });
  });

  it('requestPasswordReset() with unknown email returns success and does not touch DB', async () => {
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce(null);
    const updateSpy = jest.spyOn(prisma.user, 'update');

    const result = await service.requestPasswordReset({ email: 'missing@example.com' });

    expect(result).toEqual({ success: true });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('requestPasswordReset() with known email stores reset token on user', async () => {
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      name: 'Egor',
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);
    const sendSpy = jest.spyOn(notifications, 'sendPasswordResetEmail');

    const result = await service.requestPasswordReset({ email: 'user@example.com' });

    expect(result).toEqual({ success: true });
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        passwordResetTokenHash: expect.any(String),
        passwordResetTokenExpiry: expect.any(Date),
      }),
    }));
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({
      to: 'user@example.com',
      userName: 'Egor',
      resetUrl: expect.stringContaining('/reset-password#token='),
    }));
  });

  it('confirmPasswordReset() with valid token updates password, deletes token and refresh tokens', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      passwordResetTokenHash: hashToken('raw-reset-token'),
      passwordResetTokenExpiry: new Date(Date.now() + 60_000),
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);
    const deleteManySpy = jest.spyOn(prisma.refreshToken, 'deleteMany').mockResolvedValueOnce({ count: 2 } as never);

    const result = await service.confirmPasswordReset({
      token: 'raw-reset-token',
      password: 'NewPassword123!',
      passwordConfirm: 'NewPassword123!',
    });

    expect(result).toEqual({ success: true });
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        passwordHash: expect.any(String),
        passwordResetTokenHash: null,
        passwordResetTokenExpiry: null,
      }),
    }));
    expect(deleteManySpy).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('confirmPasswordReset() with mismatched passwords throws VALIDATION_ERROR', async () => {
    await expect(service.confirmPasswordReset({
      token: 'raw-reset-token',
      password: 'Password123!',
      passwordConfirm: 'Password123!diff',
    })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('confirmPasswordReset() with expired token deletes token and throws UNAUTHORIZED', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      passwordResetTokenHash: hashToken('raw-reset-token'),
      passwordResetTokenExpiry: new Date(Date.now() - 60_000),
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);

    await expect(service.confirmPasswordReset({
      token: 'raw-reset-token',
      password: 'Password123!',
      passwordConfirm: 'Password123!',
    })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { passwordResetTokenHash: null, passwordResetTokenExpiry: null },
    });
  });

  it('verifyEmail() with valid token verifies user and issues tokens', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      name: 'Egor',
      isVerified: false,
      verifyTokenHash: hashToken('verify-token'),
      verifyTokenExpiry: new Date(Date.now() + 60_000),
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      name: 'Egor',
    } as never);
    jest.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({ id: 'refresh-1' } as never);

    const result = await service.verifyEmail({ token: 'verify-token' });

    expect(result.tokens).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: { isVerified: true, verifyTokenHash: null, verifyTokenExpiry: null },
    }));
  });

  it('verifyEmail() with expired token throws UNAUTHORIZED', async () => {
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      isVerified: false,
      verifyTokenHash: hashToken('verify-token'),
      verifyTokenExpiry: new Date(Date.now() - 60_000),
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);

    await expect(service.verifyEmail({ token: 'verify-token' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { verifyTokenHash: null, verifyTokenExpiry: null },
    });
  });

  it('resendVerification() for unknown email returns success without side effects', async () => {
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce(null);
    const updateSpy = jest.spyOn(prisma.user, 'update');

    const result = await service.resendVerification({ email: 'missing@example.com' });

    expect(result).toEqual({ success: true });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('resendVerification() for unverified user stores new verification token and sends email', async () => {
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      name: 'Egor',
      isVerified: false,
      verifyTokenHash: hashToken('old-verify-token'),
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({ id: 'user-1' } as never);
    const sendSpy = jest.spyOn(notifications, 'sendVerificationEmail');

    const result = await service.resendVerification({ email: 'user@example.com' });

    expect(result).toEqual({ success: true });
    expect(updateSpy).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        verifyTokenHash: expect.any(String),
        verifyTokenExpiry: expect.any(Date),
      }),
    }));
    expect(sendSpy).toHaveBeenCalled();
  });

  it('loginWithGoogle() creates verified user on first login', async () => {
    const verifySpy = jest
      .spyOn(OAuth2Client.prototype as any, 'verifyIdToken')
      .mockImplementationOnce(async () => ({
        getPayload: () => ({ email: 'google@example.com', name: 'Google User', sub: 'google-sub' }),
      }));
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce(null);
    const createSpy = jest.spyOn(users, 'create');
    jest.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({ id: 'refresh-1' } as never);

    const result = await service.loginWithGoogle({ idToken: 'google-id-token' });

    expect(result.user.email).toBe('google@example.com');
    expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ email: 'google@example.com', isVerified: true }));
    verifySpy.mockRestore();
  });

  it('loginWithGoogle() throws UNAUTHORIZED for invalid Google token', async () => {
    const verifySpy = jest
      .spyOn(OAuth2Client.prototype as any, 'verifyIdToken')
      .mockRejectedValueOnce(new Error('invalid token'));

    await expect(service.loginWithGoogle({ idToken: 'bad-google-token' })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    verifySpy.mockRestore();
  });

  it('loginWithGoogle() returns existing user', async () => {
    const verifySpy = jest
      .spyOn(OAuth2Client.prototype as any, 'verifyIdToken')
      .mockImplementationOnce(async () => ({
        getPayload: () => ({ email: 'google@example.com', name: 'Google User', sub: 'google-sub' }),
      }));
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'google@example.com',
      name: 'Google User',
    isVerified: true,
    });
    const updateSpy = jest.spyOn(prisma.user, 'update');
    jest.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({ id: 'refresh-1' } as never);

    const result = await service.loginWithGoogle({ idToken: 'google-id-token' });

    expect(updateSpy).not.toHaveBeenCalled();
    expect(result.user.email).toBe('google@example.com');
    verifySpy.mockRestore();
  });
  it('loginWithGoogle() verifies existing unverified user', async () => {
    const verifySpy = jest
      .spyOn(OAuth2Client.prototype as any, 'verifyIdToken')
      .mockImplementationOnce(async () => ({
        getPayload: () => ({ email: 'google@example.com', name: 'Google User', sub: 'google-sub' }),
      }));
    jest.spyOn(users, 'findByEmail').mockResolvedValueOnce({
      id: 'user-1',
      email: 'google@example.com',
      name: 'Google User',
      isVerified: false,
    });
    const updateSpy = jest.spyOn(prisma.user, 'update').mockResolvedValueOnce({
      id: 'user-1',
      email: 'google@example.com',
      name: 'Google User',
      isVerified: true,
    } as never);
    jest.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({ id: 'refresh-1' } as never);

    const result = await service.loginWithGoogle({ idToken: 'google-id-token' });

    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { isVerified: true },
    });
    expect(result.user.isVerified).toBe(true);
    verifySpy.mockRestore();
  });
});

