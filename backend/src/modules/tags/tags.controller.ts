import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { IsHexColor, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { TagsService } from './tags.service';

type AuthedRequest = Request & { user?: { userId: string } };

class CreateTagDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string;
}

class UpdateTagDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string;
}

@ApiTags('Tags')
@ApiBearerAuth('bearer')
@Controller('tags')
@UseGuards(JwtAuthGuard)
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @ApiOperation({ summary: 'Получить теги пользователя' })
  list(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tags.list(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Создать тег' })
  create(@Req() req: AuthedRequest, @Body() body: CreateTagDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tags.create(userId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить тег' })
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: UpdateTagDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tags.update(userId, id, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить тег' })
  remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.tags.delete(userId, id);
  }
}
