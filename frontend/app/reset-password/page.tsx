'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

function pwStrength(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++;
  return Math.min(s, 4);
}

const STRENGTH_COLORS = ['#E53E3E', '#D97706', '#CA8A04', '#38A169'];
const STRENGTH_LABELS = ['', 'Слабый', 'Средний', 'Хороший', 'Сильный'];

export default function ResetPasswordPage() {
  const router = useRouter();
  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  }, []);
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  if (token === null) return null;

  const strength = pwStrength(password);
  const matchState = !passwordConfirm ? null : password === passwordConfirm ? 'match' : 'mismatch';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await useCase.confirmPasswordReset(token ?? '', password, passwordConfirm);
      setDone(true);
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось обновить пароль.'));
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
          {!token ? (
            <>
              <div className={styles.iconCircle}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#E53E3E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
                </svg>
              </div>
              <h1 className={styles.heading}>Ссылка недействительна</h1>
              <p className={styles.description}>
                Используйте ссылку из письма для сброса пароля. Ссылки действительны 1 час.
              </p>
              <Link className={styles.submitBtn} href="/forgot-password" style={{ textAlign: 'center', textDecoration: 'none' }}>
                Запросить новую ссылку
              </Link>
            </>
          ) : !done ? (
            <>
              <div className={styles.iconCircle}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#5B6CF9" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </div>
              <h1 className={styles.heading}>Новый пароль</h1>
              <p className={styles.description}>
                Придумайте новый пароль для вашего аккаунта. После сохранения вы сможете снова войти.
              </p>
              <form onSubmit={onSubmit} className={styles.form}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="reset-password">Новый пароль</label>
                  <input
                    id="reset-password"
                    className={styles.input}
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Минимум 8 символов"
                    required
                  />
                  {password && (
                    <div className={styles.strength}>
                      <div className={styles.strengthBars}>
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className={styles.strengthBar}
                            style={{ background: i < strength ? STRENGTH_COLORS[strength - 1] : 'var(--border)' }} />
                        ))}
                      </div>
                      <span style={{ fontSize: 11, color: strength > 0 ? STRENGTH_COLORS[strength - 1] : 'var(--text-sec)' }}>
                        Надёжность: {STRENGTH_LABELS[strength]}
                      </span>
                    </div>
                  )}
                </div>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="reset-password-confirm">Подтвердите пароль</label>
                  <input
                    id="reset-password-confirm"
                    className={`${styles.input}${matchState === 'mismatch' ? ' ' + styles.inputError : ''}`}
                    type="password"
                    autoComplete="new-password"
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(e.target.value)}
                    placeholder="Повторите пароль"
                    required
                  />
                  {matchState === 'mismatch' && (
                    <span className={styles.fieldError}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>
                      </svg>
                      Пароли не совпадают
                    </span>
                  )}
                  {matchState === 'match' && (
                    <span className={styles.fieldSuccess}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>
                      </svg>
                      Пароли совпадают
                    </span>
                  )}
                </div>

                {error && (
                  <div className={styles.error}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
                    </svg>
                    {error}
                  </div>
                )}

                <button className={styles.submitBtn} type="submit" disabled={loading || matchState === 'mismatch'}>
                  {loading ? (
                    <>
                      <svg width="16" height="16" viewBox="0 0 24 24" style={{ animation: 'lineup-spin 0.8s linear infinite', flexShrink: 0 }}>
                        <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="3"/>
                        <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
                      </svg>
                      Сохраняем...
                    </>
                  ) : 'Сохранить пароль'}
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
              <h1 className={styles.heading}>Пароль изменён</h1>
              <p className={styles.description}>Вы можете войти с новым паролем</p>
              <button className={styles.submitBtn} onClick={() => router.push('/login')}>
                Войти в аккаунт
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
