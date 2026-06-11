'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import styles from './page.module.scss';

type Step = 'done' | 'active' | 'pending';

function StepRow({ state, label }: { state: Step; label: string }) {
  if (state === 'done') {
    return (
      <div className={styles.step}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38A169" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>
        </svg>
        <span>{label}</span>
      </div>
    );
  }
  if (state === 'active') {
    return (
      <div className={styles.step}>
        <svg width="18" height="18" viewBox="0 0 24 24" className={styles.stepSpinner}>
          <circle cx="12" cy="12" r="10" fill="none" stroke="var(--border)" strokeWidth="3"/>
          <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round"/>
        </svg>
        <span>{label}</span>
      </div>
    );
  }
  return (
    <div className={styles.step} style={{ opacity: 0.45 }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export default function GoogleAuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const accessToken = params.get('accessToken');
    const refreshToken = params.get('refreshToken');
    const userId = params.get('userId') ?? undefined;

    if (accessToken && refreshToken) {
      AuthStore.setTokens({ accessToken, refreshToken }, userId);
      setTimeout(() => router.replace('/app/dashboard'), 800);
      return;
    }

    setError(true);
  }, [router]);

  if (error) {
    return (
      <div className={styles.page}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#E53E3E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>
        </svg>
        <p className={styles.errorTitle}>Ошибка входа через Google</p>
        <p className={styles.errorSub}>Не удалось завершить авторизацию. Попробуйте ещё раз.</p>
        <button className={styles.retryBtn} onClick={() => router.replace('/login')}>
          Попробовать снова
        </button>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <svg width="48" height="48" viewBox="0 0 24 24" className={styles.spinner}>
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--border)" strokeWidth="3"/>
        <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round"/>
      </svg>
      <p className={styles.title}>Завершаем вход</p>
      <p className={styles.sub}>Подключаем Google аккаунт...</p>
      <div className={styles.steps}>
        <StepRow state="done" label="Токен получен" />
        <StepRow state="active" label="Сохраняем данные" />
        <StepRow state="pending" label="Перенаправление" />
      </div>
    </div>
  );
}
