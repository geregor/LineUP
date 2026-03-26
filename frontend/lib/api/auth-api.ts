import { HttpClient } from '@/lib/http-client';
import { AuthResponse, User } from '@/types/api';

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

  me() {
    return this.client.get<User>('/users/me');
  }
}
