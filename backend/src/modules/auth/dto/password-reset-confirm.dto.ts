import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class PasswordResetConfirmDto {
  @ApiProperty({ example: 'egor@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'NewStrongPass!123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: 'NewStrongPass!123', minLength: 8 })
  @IsString()
  @MinLength(8)
  passwordConfirm!: string;
}
