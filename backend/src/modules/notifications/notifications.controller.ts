import { Controller, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

type AuthedRequest = Request & { user?: { userId: string; email: string } };

@ApiTags('Notifications')
@ApiBearerAuth('bearer')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Post('test')
  @ApiOperation({ summary: 'Отправить тестовое email-уведомление на свою почту' })
  @ApiOkResponse({ schema: { example: { success: true } } })
  async sendTest(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true, notificationsEnabled: true },
    });
    if (!user) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!user.notificationsEnabled) {
      throw new ApiError('VALIDATION_ERROR', 'Уведомления отключены в настройках профиля.');
    }

    await this.notifications.sendTestEmail({ to: user.email, userName: user.name });
    return { success: true as const };
  }
}
