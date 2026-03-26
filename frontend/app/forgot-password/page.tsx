'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await useCase.requestPasswordReset(email);
      router.push(`/reset-password?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось начать сброс пароля.'));
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1>Сброс пароля</h1>
        <p className={styles.muted}>Укажи почту аккаунта. После этого откроется форма смены пароля.</p>

        <label className={styles.label} htmlFor="forgot-email">
          Почта
        </label>
        <input
          id="forgot-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Почта"
          required
        />

        <button className={styles.button} type="submit">
          Продолжить
        </button>

        {error && <div className={styles.error}>{error}</div>}

        <p>
          Вспомнил пароль? <Link href="/login">Вернуться ко входу</Link>
        </p>
      </form>
    </div>
  );
}
