import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { GenerateRecommendationsDto } from './dto/generate-recommendations.dto';
import { RecommendationApplyResponseDto, RecommendationListResponseDto } from './dto/recommendation-response.dto';
import { RecommendationsService } from './recommendations.service';

type AuthedRequest = Request & { user?: { userId: string } };

@ApiTags('Recommendations')
@ApiBearerAuth('bearer')
@Controller('recommendations')
@UseGuards(JwtAuthGuard)
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  @Get('count')
  @ApiOperation({ summary: 'Количество активных (не применённых) рекомендаций' })
  @ApiOkResponse({ schema: { example: { count: 3 } } })
  async count(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const count = await this.recommendations.countActive(userId);
    return { count };
  }

  @Get()
  @ApiOperation({ summary: 'Получить список рекомендаций' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiOkResponse({ type: RecommendationListResponseDto })
  async list(@Req() req: AuthedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const items = await this.recommendations.list(userId, from ? new Date(from) : undefined, to ? new Date(to) : undefined);
    return { items };
  }

  @Post('generate')
  @ApiOperation({ summary: 'Сгенерировать рекомендации для текущего расписания' })
  @ApiCreatedResponse({ type: RecommendationListResponseDto })
  async generate(@Req() req: AuthedRequest, @Body() body: GenerateRecommendationsDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const items = await this.recommendations.generate(userId, new Date(body.from), new Date(body.to), body.forceRefresh ?? false);
    return { items };
  }

  @Post(':id/apply')
  @ApiOperation({ summary: 'Применить рекомендацию к расписанию' })
  @ApiOkResponse({ type: RecommendationApplyResponseDto })
  async apply(@Req() req: AuthedRequest, @Param('id') id: string) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return this.recommendations.apply(userId, id);
  }
}
