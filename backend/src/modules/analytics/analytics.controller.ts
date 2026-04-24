import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { AnalyticsService } from './analytics.service';
import { WeeklyAnalyticsResponseDto } from './dto/weekly-analytics.dto';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Analytics')
@ApiBearerAuth('bearer')
@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('weekly-summary')
  @ApiOperation({ summary: 'Получить недельную аналитику пользователя' })
  @ApiQuery({ name: 'from', required: true, description: 'Начало периода (ISO 8601)' })
  @ApiQuery({ name: 'to', required: true, description: 'Конец периода (ISO 8601)' })
  @ApiQuery({ name: 'tz', required: false, description: 'Смещение часового пояса клиента в минутах (например, +180 для UTC+3)' })
  @ApiOkResponse({ description: 'Сводная аналитика за неделю', type: WeeklyAnalyticsResponseDto })
  async getWeeklySummary(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('tz') tz?: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!from || !to) throw new ApiError('VALIDATION_ERROR', 'Missing from/to query params');

    const tzOffsetMin = tz !== undefined ? parseInt(tz, 10) : 0;
    return this.analytics.getWeeklySummary(userId, new Date(from), new Date(to), isNaN(tzOffsetMin) ? 0 : tzOffsetMin);
  }
}
