import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RefreshDto {
  @ApiProperty({ example: '<jwt>' })
  @IsString()
  refreshToken!: string;
}

