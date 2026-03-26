'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import { User } from '@/types/api';
import styles from './page.module.scss';

export default function ProfilePage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { authApi } = useApiFactory();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (!authorized) return;
    void authApi.me().then(setUser).catch(() => null);
  }, [authorized, authApi]);

  async function logout() {
    const refreshToken = AuthStore.getRefreshToken();
    try {
      if (refreshToken) {
        await authApi.logout({ refreshToken });
      }
    } catch {
      // Ignore logout transport errors and clear local session anyway.
    } finally {
      AuthStore.clear();
      router.push('/login');
    }
  }

  return (
    <div className={styles.page}>
      <h1>Профиль</h1>
      <section className={styles.card}>
        <p>Имя: {user?.name ?? '-'}</p>
        <p>Почта: {user?.email ?? '-'}</p>
        <p>Часовой пояс: {user?.timezone ?? '-'}</p>
        <button onClick={logout}>Выйти</button>
      </section>
    </div>
  );
}
