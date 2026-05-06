'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ru">
      <body style={{ fontFamily: 'sans-serif', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', margin: 0, gap: '16px' }}>
        <p style={{ color: '#374151', fontSize: '16px' }}>Что-то пошло не так. Мы уже знаем об этой проблеме.</p>
        <button
          onClick={reset}
          style={{ background: '#111', color: '#fff', border: 'none', borderRadius: '8px', padding: '10px 20px', fontSize: '14px', cursor: 'pointer' }}
        >
          Попробовать снова
        </button>
      </body>
    </html>
  );
}
