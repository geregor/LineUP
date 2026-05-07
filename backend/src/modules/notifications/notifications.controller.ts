import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { SubscribePushDto } from './dto/subscribe-push.dto';
import { NotificationChannel, NotificationStatus, NotificationType } from '@prisma/client';

type AuthedRequest = Request & { user?: { userId: string; email: string } };

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('vapid-public-key')
  @ApiOperation({ summary: 'Получить VAPID public key для Web Push подписки' })
  getVapidPublicKey() {
    const key = this.notifications.getVapidPublicKey();
    return { key };
  }

  @Post('subscribe')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Сохранить push-подписку браузера' })
  async subscribe(@Req() req: AuthedRequest, @Body() body: SubscribePushDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    await this.notifications.savePushSubscription(userId, body);
    return { ok: true as const };
  }

  @Delete('subscribe')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Удалить push-подписку браузера' })
  async unsubscribe(@Req() req: AuthedRequest, @Body() body: { endpoint: string }) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    await this.notifications.deletePushSubscription(userId, body.endpoint);
    return { ok: true as const };
  }

  @Post('test')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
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

  @Post('test-push')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Отправить тестовое push-уведомление в текущие браузеры пользователя' })
  @ApiOkResponse({ schema: { example: { success: true, sent: 1 } } })
  async sendTestPush(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, notificationsEnabled: true },
    });
    if (!user) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!user.notificationsEnabled) {
      throw new ApiError('VALIDATION_ERROR', 'Уведомления отключены в настройках профиля.');
    }

    const sent = await this.notifications.sendPushToUser(
      userId,
      {
        title: 'LineUP: тестовое push-уведомление',
        body: `${user.name}, push-уведомления работают корректно.`,
        url: '/app/profile',
        type: NotificationType.schedule_changed,
      },
      { bypassThrottle: true },
    );

    if (sent === 0) {
      throw new ApiError('VALIDATION_ERROR', 'Нет активной push-подписки для этого браузера.');
    }

    return { success: true as const, sent };
  }

  @Get()
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Список непрочитанных in-app уведомлений' })
  async list(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const items = await this.prisma.notificationLog.findMany({
      where: {
        userId,
        channel: NotificationChannel.in_app,
        status: NotificationStatus.sent,
        readAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return { items, unreadCount: items.length };
  }

  @Post(':id/read')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Отметить уведомление как прочитанное' })
  async markRead(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const log = await this.prisma.notificationLog.findFirst({
      where: { id, userId },
    });
    if (!log) throw new ApiError('NOT_FOUND', 'Уведомление не найдено');

    await this.prisma.notificationLog.update({
      where: { id },
      data: { readAt: new Date() },
    });

    return { success: true as const };
  }

  @Post('read-all')
  @ApiBearerAuth('bearer')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Отметить все in-app уведомления как прочитанные' })
  async markAllRead(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    await this.prisma.notificationLog.updateMany({
      where: {
        userId,
        channel: NotificationChannel.in_app,
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    return { success: true as const };
  }
}
