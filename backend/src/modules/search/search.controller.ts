import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { SearchService } from './search.service';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Search')
@ApiBearerAuth('bearer')
@Controller('search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({ summary: 'Глобальный поиск задач и блоков времени' })
  @ApiQuery({ name: 'q', required: true, description: 'Поисковый запрос (минимум 2 символа)' })
  async search(@Req() req: AuthedRequest, @Query('q') q?: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.searchService.search(userId, q ?? '');
  }
}
