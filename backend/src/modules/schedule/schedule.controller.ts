import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { ScheduleService } from './schedule.service';
import { RebuildScheduleDto } from './dto/rebuild-schedule.dto';
import { ScheduleRebuildResponseDto, ScheduleResponseDto } from './dto/schedule-response.dto';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Schedule')
@ApiBearerAuth('bearer')
@Controller('schedule')
@UseGuards(JwtAuthGuard)
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  @ApiOperation({ summary: 'Получить расписание пользователя за период' })
  @ApiQuery({ name: 'from', required: true, description: 'Начало периода (ISO 8601)' })
  @ApiQuery({ name: 'to', required: true, description: 'Конец периода (ISO 8601)' })
  @ApiOkResponse({ description: 'Расписание за период', type: ScheduleResponseDto })
  async get(@Req() req: AuthedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!from || !to) throw new ApiError('VALIDATION_ERROR', 'Missing from/to query params');

    const fromDate = new Date(from);
    const toDate = new Date(to);

    const entries = await this.schedule.list(userId, fromDate, toDate);
    return {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      entries: entries.map((e) => ({
        id: e.id,
        entryType: e.entryType,
        taskId: e.taskId,
        timeBlockId: e.timeBlockId,
        startTime: e.startTime.toISOString(),
        endTime: e.endTime.toISOString(),
        status: e.status,
        source: e.source,
        isLocked: e.isLocked,
      })),
    };
  }

  @Post('rebuild')
  @ApiOperation({ summary: 'Пересчитать расписание пользователя за период' })
  @ApiOkResponse({ description: 'Итог пересчета расписания', type: ScheduleRebuildResponseDto })
  async rebuild(@Req() req: AuthedRequest, @Body() body: RebuildScheduleDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const fromDate = new Date(body.from);
    const toDate = new Date(body.to);
    return this.schedule.rebuild(
      userId,
      fromDate,
      toDate,
      body.includeRecommendations ?? false,
      body.strategy ?? 'priority',
      body.breakDurationMin ?? 15,
    );
  }
}
