'use client';

import { useAuthGuard } from '@/hooks/use-auth-guard';
import styles from './page.module.scss';

const mockRules = [
  'Перенести низкоприоритетную задачу на свободный вечер',
  'Разбить длинную задачу на 3 слота по 60 минут',
  'Добавить буфер 30 минут между блоками',
];

export default function RecommendationsPage() {
  useAuthGuard();
  return (
    <div className={styles.page}>
      <h1>Рекомендации</h1>
      <div className={styles.list}>
        {mockRules.map((rule) => (
          <article className={styles.card} key={rule}>
            <p>{rule}</p>
            <button>Применить</button>
          </article>
        ))}
      </div>
    </div>
  );
}
