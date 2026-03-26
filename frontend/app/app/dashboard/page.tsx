'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { ScheduleEntry } from '@/types/api';
import styles from './page.module.scss';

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
    const res = await useCase.rebuild(from, to, 'priority', 30);
    setMessage(
      `Rebuild: strategy=${res.strategy}, entries=${res.updatedEntries}, skipped=${res.skippedTasks}, recs=${res.generatedRecommendations}`,
    );
  }

  return (
    <div className={styles.page}>
      <h1>Dashboard</h1>
      <div className={styles.row}>
        <section className={styles.card}>
          <h3>Week timeline</h3>
          <p>Entries loaded: {entries.length}</p>
          <button onClick={() => void handleRebuild()}>Rebuild schedule</button>
          {message && <p className={styles.muted}>{message}</p>}
        </section>
        <section className={styles.card}>
          <h3>Load indicator</h3>
          <p>Prototype mode: visual feedback only</p>
          <div className={styles.bar}>
            <span style={{ width: `${Math.min(100, entries.length * 8)}%` }} />
          </div>
        </section>
      </div>
    </div>
  );
}
