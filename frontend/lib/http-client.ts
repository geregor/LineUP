import { AuthStore } from '@/lib/auth-store';
import { config } from '@/lib/config';

export class HttpClient {
  private static refreshPromise: Promise<string | null> | null = null;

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

  async delete<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'DELETE',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    return this.requestWithAuthRetry<T>(path, init, true);
  }

  private async requestWithAuthRetry<T>(path: string, init: RequestInit, allowRefresh: boolean): Promise<T> {
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    const accessToken = AuthStore.getAccessToken() ?? this.token;
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const response = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
    });

    if (!response.ok) {
      const text = await response.text();
      const isAuthRoute = path.startsWith('/auth/');
      const isEmailNotVerified = response.status === 403 && text.includes('"Email not verified"');
      if (response.status === 401 && allowRefresh && !isAuthRoute && typeof window !== 'undefined') {
        const refreshedAccessToken = await HttpClient.refreshAccessToken();
        if (refreshedAccessToken) {
          return this.requestWithAuthRetry<T>(path, init, false);
        }
      }

      if (isEmailNotVerified && !isAuthRoute && typeof window !== 'undefined') {
        AuthStore.clear();
        AuthStore.clearOnboarded();
        if (window.location.pathname !== '/login') {
          window.location.href = '/login?error=email_not_verified';
        }
      }

      if (response.status === 401 && typeof window !== 'undefined') {
        AuthStore.clear();
        const publicAuthRoutes = new Set(['/login', '/register']);
        if (!publicAuthRoutes.has(window.location.pathname)) {
          window.location.href = '/login';
        }
      }
      throw new Error(text || `HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  }

  private static async refreshAccessToken() {
    if (typeof window === 'undefined') return null;
    const refreshToken = AuthStore.getRefreshToken();
    if (!refreshToken) return null;

    if (!HttpClient.refreshPromise) {
      HttpClient.refreshPromise = (async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10_000);
        try {
          const response = await fetch(`${config.apiBaseUrl}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
            cache: 'no-store',
            signal: controller.signal,
          });

          if (!response.ok) {
            AuthStore.clear();
            return null;
          }

          const data = (await response.json()) as {
            tokens: { accessToken: string; refreshToken: string };
          };
          AuthStore.setTokens(data.tokens);
          return data.tokens.accessToken;
        } catch {
          AuthStore.clear();
          return null;
        } finally {
          clearTimeout(timeoutId);
          HttpClient.refreshPromise = null;
        }
      })();
    }

    return HttpClient.refreshPromise;
  }
}
