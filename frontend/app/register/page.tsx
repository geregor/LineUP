'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const response = await useCase.register(name, email, password);
      AuthStore.setTokens(response.tokens);
      router.push('/app/dashboard');
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось создать аккаунт.'));
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1>Создание аккаунта</h1>
        <label className={styles.label} htmlFor="register-name">
          Имя
        </label>
        <input
          id="register-name"
          className={styles.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Имя"
          required
        />
        <label className={styles.label} htmlFor="register-email">
          Почта
        </label>
        <input
          id="register-email"
          className={styles.input}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Почта"
          required
        />
        <label className={styles.label} htmlFor="register-password">
          Пароль
        </label>
        <input
          id="register-password"
          className={styles.input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль"
          required
        />
        <button className={styles.button} type="submit">
          Зарегистрироваться
        </button>

        {error && <div className={styles.error}>{error}</div>}
        <p>
          Уже есть аккаунт? <Link href="/login">Войти</Link>
        </p>
      </form>
    </div>
  );
}
