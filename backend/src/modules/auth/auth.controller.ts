import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshDto } from './dto/refresh.dto';
import { LogoutDto } from './dto/logout.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { PasswordResetRequestDto } from './dto/password-reset-request.dto';
import { PasswordResetConfirmDto } from './dto/password-reset-confirm.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { toUserResponse } from '../users/user.mapper';
import { AuthResponseDto, RefreshResponseDto } from './dto/tokens.dto';
import { SuccessResponseDto } from '../common/dto/success-response.dto';
import { VerificationEmailSentDto } from './dto/verification-email-sent.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ auth: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Регистрация нового пользователя' })
  @ApiCreatedResponse({ description: 'Письмо с подтверждением отправлено', type: VerificationEmailSentDto })
  async register(@Body() body: RegisterDto) {
    return this.auth.register(body);
  }

  @Post('login')
  @UseGuards(ThrottlerGuard)
  @Throttle({ auth: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Логин пользователя' })
  @ApiOkResponse({ description: 'Успешный вход', type: AuthResponseDto })
  async login(@Body() body: LoginDto) {
    const result = await this.auth.login(body);
    return { user: toUserResponse(result.user), tokens: result.tokens };
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Обновление access/refresh токенов' })
  @ApiOkResponse({ description: 'Набор токенов обновлён', type: RefreshResponseDto })
  async refresh(@Body() body: RefreshDto) {
    const tokens = await this.auth.refresh(body);
    return { tokens };
  }

  @Post('logout')
  @ApiOperation({ summary: 'Выход пользователя (инвалидировать refresh token на клиенте)' })
  @ApiOkResponse({ description: 'Успешный выход', type: SuccessResponseDto })
  async logout(@Body() body: LogoutDto) {
    return await this.auth.logout({ refreshToken: body.refreshToken });
  }

  @Post('google')
  @ApiOperation({ summary: 'Вход через Google ID token' })
  @ApiOkResponse({ description: 'Успешный вход через Google', type: AuthResponseDto })
  async google(@Body() body: GoogleLoginDto) {
    const result = await this.auth.loginWithGoogle(body);
    return { user: toUserResponse(result.user), tokens: result.tokens };
  }

  @Post('password-reset/request')
  @UseGuards(ThrottlerGuard)
  @Throttle({ auth: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Запросить сброс пароля по email' })
  @ApiOkResponse({ description: 'Email найден, можно переходить к смене пароля', type: SuccessResponseDto })
  async requestPasswordReset(@Body() body: PasswordResetRequestDto) {
    return await this.auth.requestPasswordReset(body);
  }

  @Post('password-reset/confirm')
  @ApiOperation({ summary: 'Сменить пароль по email' })
  @ApiOkResponse({ description: 'Пароль успешно изменен', type: SuccessResponseDto })
  async confirmPasswordReset(@Body() body: PasswordResetConfirmDto) {
    return await this.auth.confirmPasswordReset({
      token: body.token,
      password: body.password,
      passwordConfirm: body.passwordConfirm,
    });
  }

  @Post('verify-email')
  @ApiOperation({ summary: 'Подтвердить email по токену из письма' })
  @ApiOkResponse({ description: 'Email подтвержден, пользователь авторизован', type: AuthResponseDto })
  async verifyEmail(@Body() body: VerifyEmailDto) {
    const result = await this.auth.verifyEmail(body);
    return { user: toUserResponse(result.user), tokens: result.tokens };
  }

  @Post('verify-email/resend')
  @UseGuards(ThrottlerGuard)
  @Throttle({ auth: { ttl: 60_000, limit: 3 } })
  @ApiOperation({ summary: 'Повторно отправить письмо для подтверждения email' })
  @ApiOkResponse({ description: 'Письмо отправлено при необходимости', type: SuccessResponseDto })
  async resendVerification(@Body() body: ResendVerificationDto) {
    return this.auth.resendVerification(body);
  }
}
