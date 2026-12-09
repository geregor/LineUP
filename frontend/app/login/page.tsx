import { Suspense } from 'react';
import LoginContent from './LoginContent';

// force-dynamic: статический prerender на проде отдавался битым
// (фрагмент без открывающих тегов из старого кэша сборки) — рендерим на запрос.
export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}