import { ApiProperty } from '@nestjs/swagger';

export class TokensDto {
  @ApiProperty({ example: '<jwt>' })
  accessToken!: string;

  @ApiProperty({ example: '<jwt>' })
  refreshToken!: string;
}

export class AuthUserDto {
  @ApiProperty({ example: 'd8b4fca9-004f-4860-8b97-7f72f4b31bb2' })
  id!: string;

  @ApiProperty({ example: 'egor@example.com' })
  email!: string;

  @ApiProperty({ example: 'Егор' })
  name!: string;

  @ApiProperty({ example: 'Europe/Moscow' })
  timezone!: string;

  @ApiProperty({ example: true })
  notificationsEnabled!: boolean;

  @ApiProperty({ example: '07:00:00', nullable: true })
  preferredDayStart!: string | null;

  @ApiProperty({ example: '22:00:00', nullable: true })
  preferredDayEnd!: string | null;

  @ApiProperty({ example: '2026-03-15T09:00:00Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-03-15T09:00:00Z' })
  updatedAt!: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty({ type: TokensDto })
  tokens!: TokensDto;
}

export class RefreshResponseDto {
  @ApiProperty({ type: TokensDto })
  tokens!: TokensDto;
}
