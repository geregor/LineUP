import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class VerifyEmailDto {
  @ApiProperty({ example: '7c3d2f3a...' })
  @IsString()
  @IsNotEmpty()
  token!: string;
}
