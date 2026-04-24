'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function ForgotPasswordPage() {
  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await useCase.requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось начать сброс пароля.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <Link className={styles.backLink} href="/login">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 18l-6-6 6-6"/>
        </svg>
        Вернуться ко входу
      </Link>

      <div className={styles.center}>
        <div className={styles.card}>
          {!sent ? (
            <>
              <div className={styles.iconCircle}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#5B6CF9" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>
                </svg>
              </div>
              <h1 className={styles.heading}>Восстановление пароля</h1>
              <p className={styles.description}>
                Введите почту вашего аккаунта. Мы отправим ссылку для сброса пароля.
              </p>
              <form onSubmit={onSubmit} className={styles.form}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="forgot-email">Почта</label>
                  <input
                    id="forgot-email"
                    className={styles.input}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                {error && (
                  <div className={styles.error}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
                    </svg>
                    {error}
                  </div>
                )}
                <button className={styles.submitBtn} type="submit" disabled={loading}>
                  {loading ? (
                    <>
                      <svg width="16" height="16" viewBox="0 0 24 24" style={{ animation: 'lineup-spin 0.8s linear infinite', flexShrink: 0 }}>
                        <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="3"/>
                        <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
                      </svg>
                      Отправляем...
                    </>
                  ) : 'Отправить ссылку'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className={styles.iconCircleSuccess}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#38A169" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>
                </svg>
              </div>
              <h1 className={styles.heading}>Письмо отправлено</h1>
              <p className={styles.description}>
                Проверьте почту и перейдите по ссылке для сброса пароля. Письмо может прийти в течение нескольких минут.
              </p>
              <Link className={styles.submitBtn} href="/login" style={{ textAlign: 'center', textDecoration: 'none' }}>
                Вернуться ко входу
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
