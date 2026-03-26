import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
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
      preferredStart: body.preferredStart ? new Date(body.preferredStart) : undefined,
    });
    return toTaskResponse(task);
  }

  @Get()
  @ApiOperation({ summary: 'Получить список задач' })
  @ApiQuery({ name: 'status', required: false, enum: TaskStatus })
  @ApiQuery({ name: 'from', required: false, description: 'Дата от (ISO 8601)' })
  @ApiQuery({ name: 'to', required: false, description: 'Дата до (ISO 8601)' })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  @ApiOkResponse({ description: 'Список задач', type: TaskListResponseDto })
  async list(
    @Req() req: AuthedRequest,
    @Query('status') status?: TaskStatus,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const page = Math.max(1, Number(pageRaw ?? 1));
    const limit = Math.min(100, Math.max(1, Number(limitRaw ?? 20)));

    const [items, total] = await this.tasks.list(userId, {
      status,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      page,
      limit,
    });

    return {
      items: items.map(toTaskListItem),
      meta: { page, limit, total },
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Получить задачу по id' })
  @ApiOkResponse({ description: 'Детали задачи', type: TaskResponseDto })
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const task = await this.tasks.getById(userId, id);
    return toTaskResponse(task);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить задачу' })
  @ApiOkResponse({ description: 'Задача обновлена', type: TaskUpdateResponseDto })
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: UpdateTaskDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const data: any = { ...body };
    if (body.deadline !== undefined) data.deadline = body.deadline === null ? null : new Date(body.deadline);
    if (body.preferredStart !== undefined) {
      data.preferredStart = body.preferredStart === null ? null : new Date(body.preferredStart);
    }

    const res = await this.tasks.update(userId, id, data);
    if (res.count === 0) throw new ApiError('NOT_FOUND', 'Task not found');

    const updated = await this.tasks.getById(userId, id);
    return {
      id: updated.id,
      ...(body.status !== undefined ? { status: updated.status } : {}),
      ...(body.priority !== undefined ? { priority: updated.priority } : {}),
      ...(body.title !== undefined ? { title: updated.title } : {}),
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
}
