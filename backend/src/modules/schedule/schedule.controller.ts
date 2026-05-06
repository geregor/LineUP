import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { ScheduleService } from './schedule.service';
import { RebuildScheduleDto } from './dto/rebuild-schedule.dto';
import { ScheduleEntryUpdateResponseDto, ScheduleRebuildResponseDto, ScheduleResponseDto } from './dto/schedule-response.dto';
import {
  CreateScheduleSnapshotDto,
  ScheduleSnapshotDto,
  ScheduleSnapshotListResponseDto,
  ScheduleSnapshotRestoreResponseDto,
} from './dto/schedule-snapshot.dto';
import { UpdateScheduleEntryDto } from './dto/update-schedule-entry.dto';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Schedule')
@ApiBearerAuth('bearer')
@Controller('schedule')
@UseGuards(JwtAuthGuard)
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get('export')
  @ApiOperation({ summary: 'Экспорт расписания в iCal' })
  @ApiQuery({ name: 'format', required: true, example: 'ical' })
  @ApiQuery({ name: 'from', required: true, description: 'Начало периода (ISO 8601)' })
  @ApiQuery({ name: 'to', required: true, description: 'Конец периода (ISO 8601)' })
  async exportICal(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    if (!from || !to) throw new ApiError('VALIDATION_ERROR', 'Missing from/to query params');

    const ical = await this.schedule.exportICal(userId, new Date(from), new Date(to));
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lineup-schedule.ics"');
    res.send(ical);
  }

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
      body.strategy === 'priority' ? 'compress' : body.strategy ?? 'compress',
      body.breakDurationMin ?? 15,
    );
  }

  @Patch('entries/:id')
  @ApiOperation({ summary: 'Обновить размещение элемента расписания' })
  @ApiOkResponse({ description: 'Элемент расписания обновлен', type: ScheduleEntryUpdateResponseDto })
  async updateEntry(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: UpdateScheduleEntryDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const entry = await this.schedule.updateEntry(userId, id, {
      startTime: body.startTime ? new Date(body.startTime) : undefined,
      endTime: body.endTime ? new Date(body.endTime) : undefined,
    });

    return {
      entry: {
        id: entry.id,
        entryType: entry.entryType,
        taskId: entry.taskId,
        timeBlockId: entry.timeBlockId,
        startTime: entry.startTime.toISOString(),
        endTime: entry.endTime.toISOString(),
        status: entry.status,
        source: entry.source,
        isLocked: entry.isLocked,
      },
    };
  }

  @Post('snapshots')
  @ApiOperation({ summary: 'Сохранить текущую версию расписания' })
  @ApiOkResponse({ description: 'Версия расписания сохранена', type: ScheduleSnapshotDto })
  async saveSnapshot(@Req() req: AuthedRequest, @Body() body: CreateScheduleSnapshotDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    return this.schedule.saveSnapshot(userId, body.createdByAction ?? 'manual_snapshot');
  }

  @Get('snapshots')
  @ApiOperation({ summary: 'Получить список сохраненных версий расписания' })
  @ApiOkResponse({ description: 'Список версий расписания', type: ScheduleSnapshotListResponseDto })
  async listSnapshots(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const items = await this.schedule.listSnapshots(userId);
    return { items };
  }

  @Post('snapshots/:id/restore')
  @ApiOperation({ summary: 'Восстановить сохраненную версию расписания' })
  @ApiOkResponse({ description: 'Версия расписания восстановлена', type: ScheduleSnapshotRestoreResponseDto })
  async restoreSnapshot(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    return this.schedule.restoreSnapshot(userId, id);
  }
}
