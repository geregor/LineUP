'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function ResetPasswordPage() {
  const router = useRouter();
  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);
  const [email, setEmail] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('email') ?? '';
  });
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await useCase.confirmPasswordReset(email, password, passwordConfirm);
      router.push('/login');
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось обновить пароль.'));
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1>Новый пароль</h1>
        <p className={styles.muted}>Подтверди новый пароль дважды. После сохранения можно снова войти в аккаунт.</p>

        <label className={styles.label} htmlFor="reset-email">
          Почта
        </label>
        <input
          id="reset-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Почта"
          required
        />

        <label className={styles.label} htmlFor="reset-password">
          Новый пароль
        </label>
        <input
          id="reset-password"
          className={styles.input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Новый пароль"
          required
        />

        <label className={styles.label} htmlFor="reset-password-confirm">
          Повтори пароль
        </label>
        <input
          id="reset-password-confirm"
          className={styles.input}
          type="password"
          value={passwordConfirm}
          onChange={(e) => setPasswordConfirm(e.target.value)}
          placeholder="Повтори пароль"
          required
        />

        <button className={styles.button} type="submit">
          Сменить пароль
        </button>

        {error && <div className={styles.error}>{error}</div>}

        <p>
          <Link href="/login">Вернуться ко входу</Link>
        </p>
      </form>
    </div>
  );
}
