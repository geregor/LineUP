'use client';

const ACCESS_TOKEN_KEY = 'lineup_access_token';
const REFRESH_TOKEN_KEY = 'lineup_refresh_token';
const ONBOARDED_KEY = 'lineup_onboarded';
const USER_ID_KEY = 'lineup_user_id';

export class AuthStore {
  static setAccessToken(token: string) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  }

  static setRefreshToken(token: string) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(REFRESH_TOKEN_KEY, token);
  }

  static setTokens(tokens: { accessToken: string; refreshToken: string }, userId?: string) {
    this.setAccessToken(tokens.accessToken);
    this.setRefreshToken(tokens.refreshToken);
    if (userId) this.setUserId(userId);
  }

  static setUserId(userId: string) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(USER_ID_KEY, userId);
  }

  static getUserId(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(USER_ID_KEY);
  }

  static getAccessToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  static getRefreshToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  static clear() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_ID_KEY);
  }

  static setOnboarded() {
    if (typeof window === 'undefined') return;
    localStorage.setItem(ONBOARDED_KEY, '1');
  }

  static isOnboarded(): boolean {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  }

  static clearOnboarded() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(ONBOARDED_KEY);
  }
}
