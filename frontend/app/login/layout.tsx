import type { Metadata } from 'next';
import { AuthLightTheme } from '@/components/auth/AuthLightTheme';

export const metadata: Metadata = {
  title: 'Вход в аккаунт',
  description: 'Войдите в LineUP — умный планировщик задач и расписания.',
  openGraph: {
    title: 'Вход в LineUP',
    description: 'Войдите в LineUP — умный планировщик задач и расписания.',
  },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <AuthLightTheme>{children}</AuthLightTheme>;
}
