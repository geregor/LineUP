import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { CreateTimeBlockDto } from './dto/create-time-block.dto';
import { UpdateTimeBlockDto } from './dto/update-time-block.dto';
import { toTimeBlockListItem, toTimeBlockResponse } from './time-block.mapper';
import { TimeBlocksService } from './time-blocks.service';
import { SuccessResponseDto } from '../common/dto/success-response.dto';
import {
  TimeBlockListResponseDto,
  TimeBlockResponseDto,
  TimeBlockUpdateResponseDto,
} from './dto/time-block-response.dto';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('TimeBlocks')
@ApiBearerAuth('bearer')
@Controller('time-blocks')
@UseGuards(JwtAuthGuard)
export class TimeBlocksController {
  constructor(private readonly timeBlocks: TimeBlocksService) {}

  @Get()
  @ApiOperation({ summary: 'Список временных блоков пользователя' })
  @ApiQuery({ name: 'from', required: false, description: 'Дата от (ISO 8601)' })
  @ApiQuery({ name: 'to', required: false, description: 'Дата до (ISO 8601)' })
  @ApiQuery({ name: 'isActive', required: false, example: true })
  @ApiOkResponse({ description: 'Список временных блоков', type: TimeBlockListResponseDto })
  async list(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('isActive') isActiveRaw?: string,
  ) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const isActive =
      isActiveRaw === undefined ? undefined : isActiveRaw === 'true' || isActiveRaw === '1';

    const items = await this.timeBlocks.list(userId, {
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      isActive,
    });
    return { items: items.map(toTimeBlockListItem) };
  }

  @Post()
  @ApiOperation({ summary: 'Создать временной блок' })
  @ApiCreatedResponse({ description: 'Временной блок создан', type: TimeBlockResponseDto })
  async create(@Req() req: AuthedRequest, @Body() body: CreateTimeBlockDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const tb = await this.timeBlocks.create(userId, {
      ...body,
      startTime: new Date(body.startTime),
      endTime: new Date(body.endTime),
    });
    return toTimeBlockResponse(tb);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Получить временной блок по id' })
  @ApiOkResponse({ description: 'Детали временного блока', type: TimeBlockResponseDto })
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const tb = await this.timeBlocks.getById(userId, id);
    return toTimeBlockResponse(tb);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить временной блок' })
  @ApiOkResponse({ description: 'Временной блок обновлен', type: TimeBlockUpdateResponseDto })
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: UpdateTimeBlockDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const data: any = { ...body };
    if (body.startTime !== undefined) data.startTime = new Date(body.startTime);
    if (body.endTime !== undefined) data.endTime = new Date(body.endTime);

    const updated = await this.timeBlocks.update(userId, id, data);
    return {
      id: updated.id,
      ...(body.title !== undefined ? { title: updated.title } : {}),
      ...(body.isFixed !== undefined ? { isFixed: updated.isFixed } : {}),
      ...(body.repeatRule !== undefined ? { repeatRule: updated.repeatRule } : {}),
      ...(body.availabilityMode !== undefined ? { availabilityMode: updated.availabilityMode } : {}),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить временной блок' })
  @ApiOkResponse({ description: 'Временной блок удален', type: SuccessResponseDto })
  async delete(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.timeBlocks.delete(userId, id);
  }
}
