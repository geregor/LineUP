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
  @ApiOkResponse({ description: 'Сводная аналитика за неделю', type: WeeklyAnalyticsResponseDto })
  async getWeeklySummary(@Req() req: AuthedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!from || !to) throw new ApiError('VALIDATION_ERROR', 'Missing from/to query params');

    return this.analytics.getWeeklySummary(userId, new Date(from), new Date(to));
  }
}
