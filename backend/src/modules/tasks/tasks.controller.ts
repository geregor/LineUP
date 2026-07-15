import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { TaskStatus } from '@prisma/client';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { toTaskListItem, toTaskResponse } from './task.mapper';
import { TasksService } from './tasks.service';
import { SuccessResponseDto } from '../common/dto/success-response.dto';
import { TaskListResponseDto, TaskResponseDto, TaskUpdateResponseDto } from './dto/task-response.dto';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Tasks')
@ApiBearerAuth('bearer')
@Controller('tasks')
@UseGuards(JwtAuthGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @ApiOperation({ summary: 'Создать задачу' })
  @ApiCreatedResponse({ description: 'Задача создана', type: TaskResponseDto })
  async create(@Req() req: AuthedRequest, @Body() body: CreateTaskDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const task = await this.tasks.create(userId, {
      ...body,
      deadline: body.deadline ? new Date(body.deadline) : undefined,
      actualStart: body.actualStart ? new Date(body.actualStart) : undefined,
    });
    return toTaskResponse(task as any);
  }

  @Get()
  @ApiOperation({ summary: 'Получить список задач' })
  @ApiQuery({ name: 'status', required: false, enum: TaskStatus })
  @ApiQuery({ name: 'from', required: false, description: 'Дата от (ISO 8601)' })
  @ApiQuery({ name: 'to', required: false, description: 'Дата до (ISO 8601)' })
  @ApiQuery({ name: 'cursor', required: false, description: 'ID последней задачи предыдущей страницы' })
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  @ApiQuery({ name: 'tagId', required: false, description: 'Фильтр по тегу' })
  @ApiOkResponse({ description: 'Список задач', type: TaskListResponseDto })
  async list(
    @Req() req: AuthedRequest,
    @Query('status') status?: TaskStatus,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limitRaw?: string,
    @Query('tagId') tagId?: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const limit = Math.min(100, Math.max(1, Number(limitRaw ?? 50)));

    const result = await this.tasks.list(userId, {
      status,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      cursor: cursor || undefined,
      limit,
      tagId: tagId || undefined,
    });

    return {
      items: result.items.map(toTaskListItem),
      nextCursor: result.nextCursor,
      meta: { limit, total: result.total },
    };
  }

  @Get('export')
  @ApiOperation({ summary: 'Экспорт задач в CSV' })
  @ApiQuery({ name: 'format', required: true, example: 'csv' })
  async exportCSV(@Req() req: AuthedRequest, @Res() res: Response) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const csv = await this.tasks.exportCSV(userId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lineup-tasks.csv"');
    res.send('﻿' + csv);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Получить задачу по id' })
  @ApiOkResponse({ description: 'Детали задачи', type: TaskResponseDto })
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const task = await this.tasks.getById(userId, id);
    return toTaskResponse(task as any);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить задачу' })
  @ApiOkResponse({ description: 'Задача обновлена', type: TaskUpdateResponseDto })
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: UpdateTaskDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const { deadline: rawDeadline, actualStart: rawActualStart, ...rest } = body;
    const data = {
      ...rest,
      ...(rawDeadline !== undefined ? { deadline: rawDeadline === null ? null : new Date(rawDeadline) } : {}),
      ...(rawActualStart !== undefined ? { actualStart: rawActualStart === null ? null : new Date(rawActualStart) } : {}),
    };

    const res = await this.tasks.update(userId, id, data);
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');

    const updated = await this.tasks.getById(userId, id);
    return {
      id: updated.id,
      ...(body.status !== undefined ? { status: updated.status } : {}),
      ...(body.priority !== undefined ? { priority: updated.priority } : {}),
      ...(body.title !== undefined ? { title: updated.title } : {}),
      displacedTasksCount: res.displacedTasksCount ?? 0,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить задачу' })
  @ApiOkResponse({ description: 'Задача удалена', type: SuccessResponseDto })
  async delete(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tasks.delete(userId, id);
  }

  @Get(':id/subtasks')
  @ApiOperation({ summary: 'Получить подзадачи' })
  async listSubtasks(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const subtasks = await this.tasks.listSubtasks(userId, id);
    return { items: subtasks.map(toTaskListItem) };
  }

  @Post(':id/dependencies')
  @ApiOperation({ summary: 'Добавить зависимость' })
  async addDependency(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { dependsOnId: string },
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tasks.addDependency(id, body.dependsOnId, userId);
  }

  @Delete(':id/dependencies/:dependsOnId')
  @ApiOperation({ summary: 'Удалить зависимость' })
  async removeDependency(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('dependsOnId') dependsOnId: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tasks.removeDependency(id, dependsOnId, userId);
  }
}
