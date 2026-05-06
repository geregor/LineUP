import { IsString, MaxLength } from 'class-validator';

export class SubscribePushDto {
  @IsString()
  @MaxLength(500)
  endpoint!: string;

  @IsString()
  @MaxLength(512)
  p256dh!: string;

  @IsString()
  @MaxLength(256)
  auth!: string;
}
