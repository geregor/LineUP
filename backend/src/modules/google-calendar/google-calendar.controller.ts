import { Controller, Get, Headers, HttpCode, HttpStatus, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { SuccessResponseDto } from '../common/dto/success-response.dto';
import { GoogleCalendarService } from './google-calendar.service';
import {
  GoogleCalendarConnectUrlDto,
  GoogleCalendarImportDto,
  GoogleCalendarStatusDto,
  GoogleCalendarSyncDto,
} from './dto/google-calendar-response.dto';
import { GoogleConnectUrlQueryDto } from './dto/google-connect-url-query.dto';

type AuthedRequest = Request & { user?: { userId: string; email: string } };

@ApiTags('Google Calendar')
@Controller('integrations/google')
export class GoogleCalendarController {
  constructor(private readonly googleCalendar: GoogleCalendarService) {}

  @Get('start')
  @ApiOperation({ summary: 'Начать Google OAuth вход с доступом к Calendar' })
  async start(@Query('mode') mode: string | undefined, @Res() res: Response) {
    const authUrl = await this.googleCalendar.buildLoginAuthUrl(mode === 'connect' ? 'connect' : 'login');
    return res.redirect(authUrl);
  }

  @Get('callback')
  @ApiOperation({ summary: 'Google OAuth callback' })
  async callback(@Query('code') code: string | undefined, @Query('state') state: string | undefined, @Res() res: Response) {
    if (!code || !state) {
      throw new ApiError('VALIDATION_ERROR', 'Google callback is missing code or state');
    }

    try {
      const redirectUrl = await this.googleCalendar.handleCallback(code, state);
      return res.redirect(redirectUrl);
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      const message =
        error instanceof Error && error.message
          ? error.message
          : typeof error === 'string'
            ? error
            : 'Unknown Google callback error';

      throw new ApiError('INTERNAL_ERROR', `Google callback failed: ${message}`);
    }
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Статус подключения Google Calendar' })
  @ApiOkResponse({ type: GoogleCalendarStatusDto })
  async status(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.googleCalendar.getStatus(userId);
  }

  @Get('connect-url')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Получить Google OAuth URL для привязки календаря' })
  @ApiOkResponse({ type: GoogleCalendarConnectUrlDto })
  async connectUrl(@Req() req: AuthedRequest, @Query() query: GoogleConnectUrlQueryDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return {
      authUrl: await this.googleCalendar.buildConnectAuthUrl(userId, query.returnPath),
    };
  }

  @Post('disconnect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Отключить Google Calendar' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async disconnect(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.googleCalendar.disconnect(userId);
  }

  @Post('calendar/sync')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Ручная синхронизация LineUP -> Google Calendar' })
  @ApiOkResponse({ type: GoogleCalendarSyncDto })
  async sync(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.googleCalendar.syncCalendar(userId);
  }

  @Post('calendar/import')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Импортировать события Google Calendar как задачи LineUP' })
  @ApiOkResponse({ type: GoogleCalendarImportDto })
  async importTasks(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.googleCalendar.importGoogleTasks(userId);
  }

  @Post('calendar/clear')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Удалить все события LineUP из Google Calendar' })
  async clear(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.googleCalendar.clearCalendar(userId);
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Google Calendar push notification webhook (internal, no auth)' })
  async webhook(
    @Headers('x-goog-channel-id') channelId: string | undefined,
    @Headers('x-goog-resource-state') resourceState: string | undefined,
  ) {
    if (!channelId || !resourceState) return;
    await this.googleCalendar.handleWebhookNotification(channelId, resourceState);
  }
}
