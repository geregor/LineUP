'use client';

import { FormEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import { AuthLeft } from '@/components/auth/AuthLeft';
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

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);

  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);
  const strength = pwStrength(password);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }

    setLoading(true);
    try {
      const response = await useCase.register(name, email, password);
      AuthStore.clear();
      AuthStore.clearOnboarded();
      setVerificationSentTo(email);
      setDevVerifyUrl(response.devVerifyUrl ?? null);
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось создать аккаунт.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <AuthLeft />
      <div className={styles.right}>
        <div className={styles.card}>
          {!verificationSentTo ? (
            <form onSubmit={onSubmit}>
              <h1 className={styles.heading}>Создать аккаунт</h1>
              <p className={styles.subheading}>Присоединяйтесь к LineUP</p>

              <div className={styles.fields}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="register-name">Имя</label>
                  <input
                    id="register-name"
                    className={styles.input}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ваше имя"
                    required
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="register-email">Почта</label>
                  <input
                    id="register-email"
                    className={styles.input}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="register-password">Пароль</label>
                  <div className={styles.passwordWrap}>
                    <input
                      id="register-password"
                      className={`${styles.input} ${styles.passwordInput}`}
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Минимум 8 символов"
                      required
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    >
                      <EyeIcon open={showPassword} />
                    </button>
                  </div>
                  {password && (
                    <div className={styles.strength}>
                      <div className={styles.strengthBars}>
                        {[0, 1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className={styles.strengthBar}
                            style={{ background: i < strength ? STRENGTH_COLORS[strength - 1] : 'var(--border)' }}
                          />
                        ))}
                      </div>
                      <span className={styles.strengthLabel} style={{ color: strength > 0 ? STRENGTH_COLORS[strength - 1] : undefined }}>
                        Надёжность: {STRENGTH_LABELS[strength]}
                      </span>
                    </div>
                  )}
                </div>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="register-confirm-password">Подтверждение пароля</label>
                  <div className={styles.passwordWrap}>
                    <input
                      id="register-confirm-password"
                      className={`${styles.input} ${styles.passwordInput}`}
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Повторите пароль"
                      required
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() => setShowConfirmPassword((value) => !value)}
                      aria-label={showConfirmPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    >
                      <EyeIcon open={showConfirmPassword} />
                    </button>
                  </div>
                </div>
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
                    Создаём аккаунт...
                  </>
                ) : 'Зарегистрироваться'}
              </button>

              <p className={styles.switchText}>
                Уже есть аккаунт?{' '}
                <Link className={styles.switchLink} href="/login">Войти</Link>
              </p>
              <p className={styles.legal}>
                Регистрируясь, вы принимаете условия использования сервиса
              </p>
            </form>
          ) : (
            <>
              <h1 className={styles.heading}>Проверьте почту</h1>
              <p className={styles.subheading}>
                Мы отправили письмо на <strong>{verificationSentTo}</strong>. Перейдите по ссылке из письма, чтобы подтвердить email.
              </p>
              {devVerifyUrl && (
                <a className={styles.submitBtn} href={devVerifyUrl}>
                  Открыть демо-ссылку подтверждения
                </a>
              )}
              <button className={styles.submitBtn} type="button" onClick={() => router.push('/login')}>
                Перейти ко входу
              </button>
              <p className={styles.legal}>
                Если письма нет во входящих, проверьте папку спам или повторите регистрацию позже.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }

  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6A3 3 0 0 0 9 12a3 3 0 0 0 4.4 2.6" />
      <path d="M9.4 5.2A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a16.9 16.9 0 0 1-3.2 4.3" />
      <path d="M6.6 6.7C4 8.6 2.5 12 2.5 12s3.5 7 9.5 7a10.8 10.8 0 0 0 4-.7" />
    </svg>
  );
}
