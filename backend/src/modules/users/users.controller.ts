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

    const preferredDayStart = body.preferredDayStart
      ? parseTimeToUtcDate(body.preferredDayStart)
      : body.preferredDayStart === undefined
        ? undefined
        : null;
    const preferredDayEnd = body.preferredDayEnd
      ? parseTimeToUtcDate(body.preferredDayEnd)
      : body.preferredDayEnd === undefined
        ? undefined
        : null;

    const updated = await this.users.updateMe(userId, {
      name: body.name,
      timezone: body.timezone,
      notificationsEnabled: body.notificationsEnabled,
      notificationHoursBefore: body.notificationHoursBefore,
      preferredDayStart,
      preferredDayEnd,
    });

    return {
      id: updated.id,
      name: updated.name,
      timezone: updated.timezone,
      notificationsEnabled: updated.notificationsEnabled,
      notificationHoursBefore: updated.notificationHoursBefore,
      preferredDayStart: toUserResponse(updated).preferredDayStart,
      preferredDayEnd: toUserResponse(updated).preferredDayEnd,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}

function parseTimeToUtcDate(hms: string): Date {
  const [hh, mm, ss] = hms.split(':').map((x) => Number(x));
  return new Date(Date.UTC(1970, 0, 1, hh, mm, ss));
}
