import { ApiProperty } from '@nestjs/swagger';

export class VerificationEmailSentDto {
  @ApiProperty({ example: 'Verification email sent' })
  message!: string;
}
