import Link from 'next/link';

export default function NotFound() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg)',
      color: 'var(--text)',
      fontFamily: 'var(--font-montserrat), -apple-system, sans-serif',
      gap: '16px',
      textAlign: 'center',
      padding: '24px',
    }}>
      <div style={{ fontSize: '72px', fontWeight: 700, color: 'var(--primary)', lineHeight: 1 }}>404</div>
      <div style={{ fontSize: '20px', fontWeight: 600 }}>Страница не найдена</div>
      <div style={{ fontSize: '14px', color: 'var(--text-sec)', maxWidth: '360px' }}>
        Такой страницы не существует или она была перемещена.
      </div>
      <Link
        href="/app/dashboard"
        style={{
          marginTop: '8px',
          padding: '10px 24px',
          background: 'var(--primary)',
          color: '#fff',
          borderRadius: 'var(--radius-sm)',
          fontSize: '14px',
          fontWeight: 600,
          textDecoration: 'none',
        }}
      >
        На главную
      </Link>
    </div>
  );
}
