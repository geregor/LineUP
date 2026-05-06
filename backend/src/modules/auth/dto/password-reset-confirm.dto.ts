import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class PasswordResetConfirmDto {
  @ApiProperty({ example: 'abc123...hex64chars' })
  @IsString()
  token!: string;

  @ApiProperty({ example: 'NewStrongPass!123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: 'NewStrongPass!123', minLength: 8 })
  @IsString()
  @MinLength(8)
  passwordConfirm!: string;
}
