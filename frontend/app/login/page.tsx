'use client';

import { useEffect, useState } from 'react';
import LoginContent from './LoginContent';

// force-dynamic: статический prerender на проде отдавался битым
// (фрагмент без открывающих тегов из старого кэша сборки) — рендерим на запрос.
export const dynamic = 'force-dynamic';

// Форма рендерится только на клиенте после mount: серверный HTML и первый
// клиентский рендер совпадают (оба пустые), hydration-мismatch #418 уходит,
// форма появляется сразу после загрузки JS.
export default function LoginPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) return null;
  return <LoginContent />;
}