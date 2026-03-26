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

  function logout() {
    AuthStore.clear();
    router.push('/login');
  }

  return (
    <div className={styles.page}>
      <h1>Profile</h1>
      <section className={styles.card}>
        <p>Name: {user?.name ?? '-'}</p>
        <p>Email: {user?.email ?? '-'}</p>
        <p>Timezone: {user?.timezone ?? '-'}</p>
        <button onClick={logout}>Logout</button>
      </section>
    </div>
  );
}
