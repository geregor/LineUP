'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GoogleLogin } from '@react-oauth/google';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const googleEnabled = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const response = await useCase.login(email, password);
      AuthStore.setTokens(response.tokens);
      router.push('/app/dashboard');
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось выполнить вход.'));
    }
  }

  async function onGoogleToken(idToken: string) {
    setError(null);
    try {
      const response = await useCase.loginWithGoogle(idToken);
      AuthStore.setTokens(response.tokens);
      router.push('/app/dashboard');
    } catch (err) {
      setError(`Ошибка входа через Google: ${getReadableApiError(err, 'Авторизация не выполнена.')}`);
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1>Вход в LineUP</h1>
        <label className={styles.label} htmlFor="login-email">
          Почта
        </label>
        <input
          id="login-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Почта"
          required
        />
        <label className={styles.label} htmlFor="login-password">
          Пароль
        </label>
        <input
          id="login-password"
          className={styles.input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль"
          required
        />
        <button className={styles.button} type="submit">
          Войти
        </button>

        {googleEnabled ? (
          <div className={styles.google}>
            <GoogleLogin
              onSuccess={(credentialResponse) => {
                if (credentialResponse.credential) {
                  void onGoogleToken(credentialResponse.credential);
                }
              }}
              onError={() => setError('Ошибка входа через Google')}
            />
          </div>
        ) : (
          <p className={styles.muted}>Вход через Google отключен: укажи `NEXT_PUBLIC_GOOGLE_CLIENT_ID`</p>
        )}

        {error && <div className={styles.error}>{error}</div>}
        <p>
          <Link href="/forgot-password">Забыли пароль?</Link>
        </p>
        <p>
          Нет аккаунта? <Link href="/register">Зарегистрироваться</Link>
        </p>
      </form>
    </div>
  );
}
