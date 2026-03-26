import { AuthStore } from '@/lib/auth-store';
import { config } from '@/lib/config';

export class HttpClient {
  constructor(private readonly token?: string | null) {}

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'GET' });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    const response = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
    });

    if (!response.ok) {
      const text = await response.text();
      if (response.status === 401 && typeof window !== 'undefined') {
        AuthStore.clear();
        window.location.href = '/login';
      }
      throw new Error(text || `HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  }
}
