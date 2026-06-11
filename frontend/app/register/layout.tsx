import type { Metadata } from 'next';
import { AuthLightTheme } from '@/components/auth/AuthLightTheme';

export const metadata: Metadata = {
  title: 'Регистрация',
  description: 'Создайте аккаунт в LineUP — умном планировщике задач и расписания.',
  openGraph: {
    title: 'Регистрация в LineUP',
    description: 'Создайте аккаунт в LineUP — умном планировщике задач и расписания.',
  },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <AuthLightTheme>{children}</AuthLightTheme>;
}
