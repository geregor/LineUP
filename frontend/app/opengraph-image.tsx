import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'LineUP — умный планировщик задач';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #0F1117 0%, #1a1d2e 100%)',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 32 }}>
          <div
            style={{
              width: 80,
              height: 80,
              borderRadius: 20,
              background: '#5B6CF9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 40,
              fontWeight: 800,
              color: '#fff',
            }}
          >
            L
          </div>
          <span style={{ fontSize: 64, fontWeight: 800, color: '#fff', letterSpacing: -2 }}>
            LineUP
          </span>
        </div>
        <p style={{ fontSize: 28, color: '#a0a8d0', margin: 0, textAlign: 'center', maxWidth: 700 }}>
          Умный планировщик задач и расписания
        </p>
        <div style={{ display: 'flex', gap: 16, marginTop: 48 }}>
          {['Планирование', 'Расписание', 'Аналитика'].map((tag) => (
            <div
              key={tag}
              style={{
                padding: '8px 20px',
                borderRadius: 999,
                border: '1px solid #5B6CF9',
                color: '#5B6CF9',
                fontSize: 20,
              }}
            >
              {tag}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
