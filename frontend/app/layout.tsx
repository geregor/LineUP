import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { GoogleAuthProvider } from '@/components/providers/GoogleAuthProvider';
import PwaRegister from '@/components/PwaRegister';
import './globals.scss';

const montserrat = localFont({
  src: [
    { path: '../public/fonts/montserrat-latin-wght-normal.woff2', style: 'normal', weight: '100 900' },
    { path: '../public/fonts/montserrat-latin-wght-italic.woff2', style: 'italic', weight: '100 900' },
    { path: '../public/fonts/montserrat-cyrillic-wght-normal.woff2', style: 'normal', weight: '100 900' },
    { path: '../public/fonts/montserrat-cyrillic-wght-italic.woff2', style: 'italic', weight: '100 900' },
  ],
  variable: '--font-montserrat',
});

export const metadata: Metadata = {
  title: 'LineUP',
  description: 'Планирование задач, расписания и анализ недельной загрузки',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){var AUTH=['/login','/register','/reset-password','/forgot-password','/verify-email'];if(AUTH.some(function(p){return location.pathname.startsWith(p);}))return;var t=localStorage.getItem('lineup_theme')||'light';var dark=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(dark)document.documentElement.setAttribute('data-theme','dark');})();` }} />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#5B6CF9" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
      </head>
      <body className={montserrat.variable}>
        <GoogleAuthProvider>{children}</GoogleAuthProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
