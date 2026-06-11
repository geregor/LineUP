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

const BASE_URL = 'https://lineup-app.ru';

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: 'LineUP — умный планировщик задач',
    template: '%s | LineUP',
  },
  description:
    'LineUP помогает планировать задачи, строить недельное расписание и анализировать продуктивность. Автоматическое планирование на основе дедлайнов и приоритетов.',
  keywords: ['планировщик задач', 'расписание', 'продуктивность', 'таск-менеджер', 'тайм-менеджмент'],
  authors: [{ name: 'LineUP' }],
  creator: 'LineUP',
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  openGraph: {
    type: 'website',
    locale: 'ru_RU',
    url: BASE_URL,
    siteName: 'LineUP',
    title: 'LineUP — умный планировщик задач',
    description: 'Планируй задачи, строй расписание и анализируй продуктивность с LineUP.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LineUP — умный планировщик задач',
    description: 'Планируй задачи, строй расписание и анализируй продуктивность с LineUP.',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){var AUTH=['/login','/register','/reset-password','/forgot-password','/verify-email'];if(AUTH.some(function(p){return location.pathname.startsWith(p);}))return;var uid=localStorage.getItem('lineup_user_id');var key=uid?'lineup_theme:'+uid:'lineup_theme';var t=localStorage.getItem(key)||'light';var dark=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(dark)document.documentElement.setAttribute('data-theme','dark');else document.documentElement.removeAttribute('data-theme');})();` }} />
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
