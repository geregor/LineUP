'use client';

import { useMemo, useState } from 'react';
import { useApiFactory } from '@/hooks/use-api-factory';
import { getReadableApiError } from '@/lib/api-error';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import styles from './AutoPlanPrompt.module.scss';

type AutoPlanPromptKind = 'task' | 'timeBlock' | 'displaced';

type Props = {
  open: boolean;
  kind: AutoPlanPromptKind;
  onClose: () => void;
  onCompleted?: () => void | Promise<void>;
};

export function AutoPlanPrompt({ open, kind, onClose, onCompleted }: Props) {
  const { scheduleApi } = useApiFactory();
  const scheduleUseCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  async function runAutoPlan() {
    setRunning(true);
    setMessage(null);

    try {
      const from = new Date();
      from.setSeconds(0, 0);
      const to = new Date(from);
      to.setDate(to.getDate() + 7);

      const result = await scheduleUseCase.rebuild(
        from.toISOString(),
        to.toISOString(),
        'compress',
        30,
      );

      setMessage(`Готово: записей ${result.updatedEntries}, конфликтов ${result.skippedTasks}.`);
      await onCompleted?.();
      window.setTimeout(onClose, 2200);
    } catch (error) {
      setMessage(getReadableApiError(error, 'Не удалось запустить автопланирование.'));
    } finally {
      setRunning(false);
    }
  }

  const title =
    kind === 'timeBlock'
      ? 'Блок времени создан'
      : kind === 'displaced'
        ? 'Есть вытесненные задачи'
        : 'Задача создана';
  const text =
    kind === 'timeBlock'
      ? 'Можно сразу перестроить расписание с учетом нового ограничения.'
      : kind === 'displaced'
        ? 'Точное время сохранено, а пересекающиеся автоматические задачи ожидают нового размещения.'
        : 'Можно сразу перестроить расписание и найти для задачи свободное время.';

  return (
    <div className={styles.prompt} role="status" aria-live="polite">
      <div className={styles.content}>
        <span className={styles.title}>{title}</span>
        <p className={styles.text}>{text}</p>
      </div>

      <button type="button" className={styles.action} disabled={running} onClick={() => void runAutoPlan()}>
        {running ? 'Планируем...' : 'Запустить автопланирование'}
      </button>

      <button type="button" className={styles.close} onClick={onClose} aria-label="Закрыть подсказку">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>

      {message && <p className={styles.message}>{message}</p>}
    </div>
  );
}
