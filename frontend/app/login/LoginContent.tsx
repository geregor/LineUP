'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { config } from '@/lib/config';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import { AuthLeft } from '@/components/auth/AuthLeft';
import styles from './page.module.scss';

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialError =
    searchParams.get('error') === 'email_not_verified'
      ? 'Подтвердите email перед входом в аккаунт. Если письмо не пришло, запросите новую ссылку подтверждения.'
      : null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await useCase.login(email, password);
      AuthStore.setTokens(response.tokens, response.user.id);
      router.push('/app/dashboard');
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось выполнить вход.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <AuthLeft />
      <div className={styles.right}>
        <form className={styles.card} onSubmit={onSubmit}>
          <h1 className={styles.heading}>Добро пожаловать</h1>
          <p className={styles.subheading}>Войдите в аккаунт LineUP</p>

          <a
            className={styles.googleBtn}
            href={`${config.apiBaseUrl}/integrations/google/start?mode=login`}
          >
            <GoogleG />
            Войти через Google и Календарь
          </a>

          <div className={styles.divider}>
            <span className={styles.dividerLine} />
            <span className={styles.dividerText}>или</span>
            <span className={styles.dividerLine} />
          </div>

          <div className={styles.fields}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="login-email">Почта</label>
              <input
                id="login-email"
                className={`${styles.input}${error ? ' ' + styles.inputError : ''}`}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div className={styles.field}>
              <div className={styles.labelRow}>
                <label className={styles.label} htmlFor="login-password">Пароль</label>
                <Link className={styles.forgotLink} href="/forgot-password">Забыли пароль?</Link>
              </div>
              <input
                id="login-password"
                className={`${styles.input}${error ? ' ' + styles.inputError : ''}`}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>
          </div>

          {error && (
            <div className={styles.error}>
              <AlertIcon />
              {error}
            </div>
          )}

          <button className={styles.submitBtn} type="submit" disabled={loading}>
            {loading ? <><Spinner />Входим...</> : 'Войти'}
          </button>

          <p className={styles.switchText}>
            Нет аккаунта?{' '}
            <Link className={styles.switchLink} href="/register">Зарегистрироваться</Link>
          </p>
        </form>
      </div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3A12 12 0 0 1 12 24 12 12 0 0 1 24 12c3 0 5.7 1.1 7.8 3l5.7-5.7C33.9 6 29.2 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20c10.3 0 19.2-7.5 19.2-20 0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 18.9 12 24 12c3 0 5.7 1.1 7.8 3l5.7-5.7C33.9 6 29.2 4 24 4 16.3 4 9.7 8.4 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 12.7 28l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2c-.4.4 6.6-4.8 6.6-14.8 0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" style={{ animation: 'lineup-spin 0.8s linear infinite', flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
