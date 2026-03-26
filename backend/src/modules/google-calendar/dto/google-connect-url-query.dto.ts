import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class GoogleConnectUrlQueryDto {
  @ApiPropertyOptional({ example: '/app/profile' })
  @IsOptional()
  @IsString()
  returnPath?: string;
}
