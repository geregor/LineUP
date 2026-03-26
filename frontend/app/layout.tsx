import type { Metadata } from 'next';
import { Montserrat } from 'next/font/google';
import { GoogleAuthProvider } from '@/components/providers/GoogleAuthProvider';
import './globals.scss';

const montserrat = Montserrat({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-montserrat',
});

export const metadata: Metadata = {
  title: 'LineUP',
  description: 'Планирование задач, расписания и анализ недельной загрузки',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className={montserrat.variable}>
        <GoogleAuthProvider>{children}</GoogleAuthProvider>
      </body>
    </html>
  );
}
