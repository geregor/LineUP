import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Егор Герасименко' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Europe/Moscow' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @ApiPropertyOptional({ example: 24, description: 'За сколько часов до дедлайна отправлять напоминание' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  notificationHoursBefore?: number;

  @ApiPropertyOptional({ example: '07:00:00', description: 'HH:mm:ss' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}:\d{2}$/)
  preferredDayStart?: string;

  @ApiPropertyOptional({ example: '22:00:00', description: 'HH:mm:ss' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}:\d{2}$/)
  preferredDayEnd?: string;
}

