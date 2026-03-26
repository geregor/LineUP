import { HttpClient } from '@/lib/http-client';
import { AuthResponse, SuccessResponse, User } from '@/types/api';

export class AuthApi {
  constructor(private readonly client: HttpClient) {}

  register(input: { email: string; password: string; name: string; timezone?: string }) {
    return this.client.post<AuthResponse>('/auth/register', input);
  }

  login(input: { email: string; password: string }) {
    return this.client.post<AuthResponse>('/auth/login', input);
  }

  google(input: { idToken: string }) {
    return this.client.post<AuthResponse>('/auth/google', input);
  }

  refresh(input: { refreshToken: string }) {
    return this.client.post<{ tokens: { accessToken: string; refreshToken: string } }>('/auth/refresh', input);
  }

  logout(input: { refreshToken: string }) {
    return this.client.post<{ success: true }>('/auth/logout', input);
  }

  requestPasswordReset(input: { email: string }) {
    return this.client.post<SuccessResponse>('/auth/password-reset/request', input);
  }

  confirmPasswordReset(input: { email: string; password: string; passwordConfirm: string }) {
    return this.client.post<SuccessResponse>('/auth/password-reset/confirm', input);
  }

  me() {
    return this.client.get<User>('/users/me');
  }
}
