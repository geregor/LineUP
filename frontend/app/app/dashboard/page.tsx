'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { ScheduleEntry } from '@/types/api';
import styles from './page.module.scss';

function describeMode(mode: string) {
  if (mode === 'compress') return 'сжатие расписания';
  if (mode === 'break_optimized') return 'учет перерывов';
  return mode;
}

export default function DashboardPage() {
  const authorized = useAuthGuard();
  const { scheduleApi } = useApiFactory();
  const useCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);

  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [message, setMessage] = useState<string>('');

  const from = useMemo(() => new Date(Date.now() - 24 * 3600 * 1000).toISOString(), []);
  const to = useMemo(() => new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(), []);

  useEffect(() => {
    if (!authorized) return;
    void useCase
      .getWeek(from, to)
      .then((res) => setEntries(res.entries))
      .catch((err) => setMessage(String(err)));
  }, [authorized, from, to, useCase]);

  async function handleRebuild() {
    const res = await useCase.rebuild(from, to, 'compress', 30);
    setMessage(
      `Перестроение: режим=${describeMode(res.strategy)}, записей=${res.updatedEntries}, пропущено=${res.skippedTasks}, рекомендаций=${res.generatedRecommendations}`,
    );
  }

  return (
    <div className={styles.page}>
      <h1>Панель</h1>
      <div className={styles.row}>
        <section className={styles.card}>
          <h3>Недельная шкала</h3>
          <p>Загружено записей: {entries.length}</p>
          <button onClick={() => void handleRebuild()}>Перестроить расписание</button>
          {message && <p className={styles.muted}>{message}</p>}
        </section>
        <section className={styles.card}>
          <h3>Индикатор нагрузки</h3>
          <p>Прототипный режим: только визуальная обратная связь</p>
          <div className={styles.bar}>
            <span style={{ width: `${Math.min(100, entries.length * 8)}%` }} />
          </div>
        </section>
      </div>
    </div>
  );
}
