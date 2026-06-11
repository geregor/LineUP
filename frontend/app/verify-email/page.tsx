'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { getReadableApiError } from '@/lib/api-error';
import { AuthUseCase } from '@/use-cases/auth-use-case';
import styles from './page.module.scss';

export default function VerifyEmailPage() {
  const router = useRouter();
  const useCase = useMemo(() => new AuthUseCase(new AuthApi(new HttpClient())), []);

  const [loading, setLoading] = useState(true);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showResend, setShowResend] = useState(false);
  const [resendEmail, setResendEmail] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendDone, setResendDone] = useState(false);

  useEffect(() => {
    const hashToken = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

    if (!hashToken) {
      setError('Неверная ссылка');
      setLoading(false);
      return;
    }

    let active = true;
    (async () => {
      try {
        const response = await useCase.verifyEmail(hashToken);
        if (!active) return;
        AuthStore.setTokens(response.tokens, response.user.id);
        setVerified(true);
        AuthStore.clearOnboarded();
        router.replace('/app/dashboard');
      } catch {
        if (!active) return;
        setError('Ссылка недействительна или устарела');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [router, useCase]);

  async function onResend(e: FormEvent) {
    e.preventDefault();
    setResendLoading(true);
    setResendDone(false);
    try {
      await useCase.resendVerification(resendEmail);
      setResendDone(true);
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось отправить письмо повторно.'));
    } finally {
      setResendLoading(false);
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
          {loading ? (
            <>
              <div className={styles.iconCircle}>
                <Spinner />
              </div>
              <h1 className={styles.heading}>Подтверждаем email</h1>
              <p className={styles.description}>Проверяем ссылку и активируем аккаунт.</p>
            </>
          ) : verified ? (
            <>
              <div className={styles.iconCircleSuccess}>
                <SuccessIcon />
              </div>
              <h1 className={styles.heading}>Email подтверждён</h1>
              <p className={styles.description}>Перенаправляем в приложение.</p>
            </>
          ) : (
            <>
              <div className={styles.iconCircleError}>
                <ErrorIcon />
              </div>
              <h1 className={styles.heading}>{error ?? 'Не удалось подтвердить email'}</h1>
              <p className={styles.description}>
                Ссылка действует 24 часа. После истечения срока запросите новое письмо.
              </p>

              <div className={styles.actions}>
                <button className={styles.secondaryBtn} type="button" onClick={() => setShowResend((value) => !value)}>
                  Запросить новую ссылку
                </button>
                <Link className={styles.linkBtn} href="/login">Ко входу</Link>
              </div>

              {showResend && (
                <form className={styles.form} onSubmit={onResend}>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="resend-email">Почта</label>
                    <input
                      id="resend-email"
                      className={styles.input}
                      type="email"
                      value={resendEmail}
                      onChange={(e) => setResendEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                    />
                  </div>

                  {resendDone && (
                    <div className={styles.success}>
                      Если аккаунт существует и ещё не подтверждён, новое письмо уже отправлено.
                    </div>
                  )}

                  <button className={styles.submitBtn} type="submit" disabled={resendLoading}>
                    {resendLoading ? 'Отправляем...' : 'Отправить письмо'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" style={{ animation: 'lineup-spin 0.8s linear infinite' }}>
      <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(91,108,249,0.25)" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="#5B6CF9" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function SuccessIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#38A169" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#E53E3E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>
    </svg>
  );
}
