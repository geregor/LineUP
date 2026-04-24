'use client';

import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html>
      <body style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#F5F5F7',
        color: '#111111',
        fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
        gap: '16px',
        textAlign: 'center',
        padding: '24px',
        margin: 0,
      }}>
        <div style={{ fontSize: '48px', lineHeight: 1 }}>⚠️</div>
        <div style={{ fontSize: '20px', fontWeight: 600 }}>Что-то пошло не так</div>
        <div style={{ fontSize: '14px', color: '#6B6B6B', maxWidth: '400px' }}>
          Произошла непредвиденная ошибка. Попробуйте перезагрузить страницу.
        </div>
        {error.digest && (
          <div style={{ fontSize: '12px', color: '#A3A3A3', fontFamily: 'monospace' }}>
            {error.digest}
          </div>
        )}
        <button
          onClick={reset}
          style={{
            marginTop: '8px',
            padding: '10px 24px',
            background: '#5B6CF9',
            color: '#fff',
            border: 'none',
            borderRadius: '10px',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Перезагрузить
        </button>
      </body>
    </html>
  );
}
