'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';

export default function GoogleAuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const accessToken = params.get('accessToken');
    const refreshToken = params.get('refreshToken');

    if (accessToken && refreshToken) {
      AuthStore.setTokens({ accessToken, refreshToken });
      router.replace('/app/dashboard');
      return;
    }

    router.replace('/login');
  }, [router]);

  return <div style={{ padding: 24 }}>Завершаем вход через Google...</div>;
}
