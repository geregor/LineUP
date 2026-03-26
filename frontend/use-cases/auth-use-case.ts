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
}
