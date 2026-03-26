'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GoogleLogin } from '@react-oauth/google';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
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
      AuthStore.setAccessToken(response.tokens.accessToken);
      router.push('/app/dashboard');
    } catch (err) {
      setError(String(err));
    }
  }

  async function onGoogleToken(idToken: string) {
    setError(null);
    try {
      const response = await useCase.loginWithGoogle(idToken);
      AuthStore.setAccessToken(response.tokens.accessToken);
      router.push('/app/dashboard');
    } catch (err) {
      setError(`Google login error: ${String(err)}`);
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1>LineUP Login</h1>
        <label className={styles.label} htmlFor="login-email">
          Email
        </label>
        <input
          id="login-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="email"
          required
        />
        <label className={styles.label} htmlFor="login-password">
          Password
        </label>
        <input
          id="login-password"
          className={styles.input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="password"
          required
        />
        <button className={styles.button} type="submit">
          Sign in
        </button>

        {googleEnabled ? (
          <div className={styles.google}>
            <GoogleLogin
              onSuccess={(credentialResponse) => {
                if (credentialResponse.credential) {
                  void onGoogleToken(credentialResponse.credential);
                }
              }}
              onError={() => setError('Google login failed')}
            />
          </div>
        ) : (
          <p className={styles.muted}>Google Auth disabled: set NEXT_PUBLIC_GOOGLE_CLIENT_ID</p>
        )}

        {error && <pre className={styles.error}>{error}</pre>}
        <p>
          No account? <Link href="/register">Register</Link>
        </p>
      </form>
    </div>
  );
}
