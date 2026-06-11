import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { ApiError } from '../common/errors';
import { UsersService } from './users.service';
import { UpdateMeDto } from './dto/update-me.dto';
import { toUserResponse } from './user.mapper';
import { UserMeUpdateResponseDto, UserResponseDto } from './dto/user-response.dto';

type AuthedRequest = Request & { user?: { userId: string; email: string } };

@ApiTags('Users')
@ApiBearerAuth('bearer')
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Информация о текущем пользователе' })
  @ApiOkResponse({ description: 'Профиль текущего пользователя', type: UserResponseDto })
  async me(@Req() req: AuthedRequest) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    const user = await this.users.findById(userId);
    if (!user) throw new ApiError('UNAUTHORIZED', 'Unauthorized');
    return toUserResponse(user);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Обновить профиль текущего пользователя' })
  @ApiOkResponse({ description: 'Профиль обновлен', type: UserMeUpdateResponseDto })
  async updateMe(@Req() req: AuthedRequest, @Body() body: UpdateMeDto) {
    const userId = req.user?.userId;
    if (!userId) throw new ApiError('UNAUTHORIZED', 'Unauthorized');

    const preferredDayStart = body.preferredDayStart ? parseTimeToUtcDate(body.preferredDayStart) : undefined;
    const preferredDayEnd = body.preferredDayEnd ? parseTimeToUtcDate(body.preferredDayEnd) : undefined;

    if (preferredDayStart && preferredDayEnd) {
      const startMin = preferredDayStart.getUTCHours() * 60 + preferredDayStart.getUTCMinutes();
      const endMin = preferredDayEnd.getUTCHours() * 60 + preferredDayEnd.getUTCMinutes();
      if (endMin <= startMin) {
        throw new ApiError('VALIDATION_ERROR', 'Конец рабочего дня должен быть позже начала');
      }
      if (endMin - startMin < 15) {
        throw new ApiError('VALIDATION_ERROR', 'Рабочий интервал должен быть не меньше 15 минут');
      }
    }

    const updated = await this.users.updateMe(userId, {
      name: body.name,
      timezone: body.timezone,
      notificationsEnabled: body.notificationsEnabled,
      preferredDayStart,
      preferredDayEnd,
    });

    return {
      id: updated.id,
      name: updated.name,
      timezone: updated.timezone,
      notificationsEnabled: updated.notificationsEnabled,
      preferredDayStart: toUserResponse(updated).preferredDayStart,
      preferredDayEnd: toUserResponse(updated).preferredDayEnd,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}

function parseTimeToUtcDate(hms: string): Date {
  const [hh, mm, ss] = hms.split(':').map((x) => Number(x));
  if (
    !Number.isInteger(hh) || !Number.isInteger(mm) || !Number.isInteger(ss) ||
    hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59
  ) {
    throw new ApiError('VALIDATION_ERROR', 'Некорректное значение времени');
  }
  return new Date(Date.UTC(1970, 0, 1, hh, mm, ss));
}
