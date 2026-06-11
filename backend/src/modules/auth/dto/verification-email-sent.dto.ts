import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VerificationEmailSentDto {
  @ApiProperty({ example: 'Verification email sent' })
  message!: string;

  @ApiPropertyOptional({ example: 'http://localhost:3000/verify-email#token=...' })
  devVerifyUrl?: string;
}
