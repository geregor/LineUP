'use client';

import { AuthStore } from '@/lib/auth-store';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export function useAuthGuard() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const token = AuthStore.getAccessToken();
    if (!token) {
      setAuthorized(false);
      router.replace('/login');
      return;
    }
    setAuthorized(true);
  }, [router]);

  return authorized;
}
