import { AuthApi } from '@/lib/api/auth-api';

export class AuthUseCase {
  constructor(private readonly authApi: AuthApi) {}

  login(email: string, password: string) {
    return this.authApi.login({ email, password });
  }

  register(name: string, email: string, password: string) {
    return this.authApi.register({ name, email, password });
  }

  loginWithGoogle(idToken: string) {
    return this.authApi.google({ idToken });
  }

  requestPasswordReset(email: string) {
    return this.authApi.requestPasswordReset({ email });
  }

  confirmPasswordReset(email: string, password: string, passwordConfirm: string) {
    return this.authApi.confirmPasswordReset({ email, password, passwordConfirm });
  }
}
