import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  create(input: { email: string; passwordHash: string; name: string; timezone?: string; isVerified?: boolean }) {
    return this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        name: input.name,
        timezone: input.timezone,
        isVerified: input.isVerified,
      },
    });
  }

  updateMe(userId: string, input: Partial<{ name: string; timezone: string; notificationsEnabled: boolean; notificationHoursBefore: number; preferredDayStart: Date | null; preferredDayEnd: Date | null }>) {
    return this.prisma.user.update({
      where: { id: userId },
      data: input,
    });
  }

  updatePasswordByEmail(email: string, passwordHash: string) {
    return this.prisma.user.update({
      where: { email },
      data: { passwordHash },
    });
  }
}
