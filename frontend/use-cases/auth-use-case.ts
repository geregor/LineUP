import { AuthApi } from '@/lib/api/auth-api';

export class AuthUseCase {
  constructor(private readonly authApi: AuthApi) {}

  login(email: string, password: string) {
    return this.authApi.login({ email, password });
  }

  register(name: string, email: string, password: string) {
    return this.authApi.register({ name, email, password });
  }

  verifyEmail(token: string) {
    return this.authApi.verifyEmail({ token });
  }

  resendVerification(email: string) {
    return this.authApi.resendVerification({ email });
  }

  requestPasswordReset(email: string) {
    return this.authApi.requestPasswordReset({ email });
  }

  confirmPasswordReset(token: string, password: string, passwordConfirm: string) {
    return this.authApi.confirmPasswordReset({ token, password, passwordConfirm });
  }
}
