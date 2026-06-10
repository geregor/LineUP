'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApiFactory } from '@/hooks/use-api-factory';
import { getReadableApiError } from '@/lib/api-error';
import styles from './OnboardingWizard.module.scss';

const TOTAL_STEPS = 4;

function todayAt(hour: number, minute = 0): string {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function tomorrowAt(hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

type Props = { onComplete: () => void };

export function OnboardingWizard({ onComplete }: Props) {
  const router = useRouter();
  const { usersApi, tasksApi, timeBlocksApi, scheduleApi } = useApiFactory();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Step 1
  const [dayStart, setDayStart] = useState('09:00');
  const [dayEnd, setDayEnd] = useState('20:00');

  // Step 2
  const [taskTitle, setTaskTitle] = useState('');
  const [durationMin, setDurationMin] = useState(60);
  const [priority, setPriority] = useState(2);

  // Step 3
  const [sleepStart, setSleepStart] = useState(todayAt(23, 0));
  const [sleepEnd, setSleepEnd] = useState(tomorrowAt(7, 0));

  function advance() {
    setError('');
    setStep((s) => s + 1);
  }

  async function handleStep1(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await usersApi.update({ preferredDayStart: `${dayStart}:00`, preferredDayEnd: `${dayEnd}:00` });
      advance();
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось сохранить настройки. Попробуйте ещё раз.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleStep2(e: FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) { setError('Введите название задачи'); return; }
    setLoading(true);
    setError('');
    try {
      await tasksApi.create({ title: taskTitle.trim(), durationMin, priority, complexity: 2, isSplitAllowed: false });
    } catch {
      // non-blocking — allow continuing
    } finally {
      setLoading(false);
      advance();
    }
  }

  async function handleStep3(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const existing = await timeBlocksApi.list().catch(() => ({ items: [] as { type: string }[] }));
      const hasSleep = existing.items?.some((b) => b.type === 'sleep');
      if (!hasSleep) {
        await timeBlocksApi.create({
          title: 'Сон',
          type: 'sleep',
          startTime: new Date(sleepStart).toISOString(),
          endTime: new Date(sleepEnd).toISOString(),
          repeatRule: 'FREQ=DAILY',
          isFixed: true,
          isActive: true,
          availabilityMode: 'blocks_time',
        });
      }
      advance();
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось создать блок сна. Попробуйте ещё раз.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleRebuild() {
    setLoading(true);
    setError('');
    try {
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const to = new Date(from);
      to.setDate(to.getDate() + 7);
      await scheduleApi.rebuild(from.toISOString(), to.toISOString(), 'compress', 15);
      onComplete();
      router.push('/app/planner');
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось сгенерировать расписание. Попробуйте позже.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        {/* Progress dots */}
        <div className={styles.progress}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <span
              key={i}
              className={`${styles.dot}${i + 1 === step ? ' ' + styles.dotActive : ''}${i + 1 < step ? ' ' + styles.dotDone : ''}`}
            />
          ))}
        </div>

        {step === 1 && (
          <form onSubmit={handleStep1}>
            <p className={styles.stepTitle}>Когда вы обычно работаете?</p>
            <p className={styles.stepSub}>Это поможет планировщику не ставить задачи слишком рано или поздно.</p>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="ob-day-start">Начало дня</label>
                <input
                  id="ob-day-start"
                  type="time"
                  className={styles.formInput}
                  value={dayStart}
                  onChange={(e) => setDayStart(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="ob-day-end">Конец дня</label>
                <input
                  id="ob-day-end"
                  type="time"
                  className={styles.formInput}
                  value={dayEnd}
                  onChange={(e) => setDayEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            {error && <div className={styles.error}>{error}</div>}
            <button type="submit" className={styles.nextBtn} disabled={loading}>
              {loading ? 'Сохранение...' : 'Далее →'}
            </button>
            <button type="button" className={styles.skipLink} onClick={onComplete}>
              Пропустить настройку
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleStep2}>
            <p className={styles.stepTitle}>Добавьте свою первую задачу</p>
            <p className={styles.stepSub}>Введите любую задачу, которую нужно выполнить.</p>
            <div className={styles.formGroup}>
              <label className={styles.formLabel} htmlFor="ob-task-title">Название задачи</label>
              <input
                id="ob-task-title"
                type="text"
                className={styles.formInput}
                placeholder="Например: Написать отчёт"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                required
              />
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="ob-duration">Длительность (мин)</label>
                <input
                  id="ob-duration"
                  type="number"
                  className={styles.formInput}
                  min={15}
                  max={480}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Приоритет</label>
                <div className={styles.segmented}>
                  {[1, 2, 3].map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`${styles.segBtn}${priority === p ? ' ' + styles.segBtnActive : ''}`}
                      onClick={() => setPriority(p)}
                    >
                      {p === 1 ? 'Низкий' : p === 2 ? 'Средний' : 'Высокий'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {error && <div className={styles.error}>{error}</div>}
            <button type="submit" className={styles.nextBtn} disabled={loading}>
              {loading ? 'Сохранение...' : 'Далее →'}
            </button>
            <button type="button" className={styles.skipLink} onClick={onComplete}>
              Пропустить настройку
            </button>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleStep3}>
            <p className={styles.stepTitle}>Когда вы спите?</p>
            <p className={styles.stepSub}>Планировщик не будет ставить задачи на это время.</p>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="ob-sleep-start">Начало сна</label>
                <input
                  id="ob-sleep-start"
                  type="datetime-local"
                  className={styles.formInput}
                  value={sleepStart}
                  onChange={(e) => setSleepStart(e.target.value)}
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel} htmlFor="ob-sleep-end">Конец сна</label>
                <input
                  id="ob-sleep-end"
                  type="datetime-local"
                  className={styles.formInput}
                  value={sleepEnd}
                  onChange={(e) => setSleepEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            {error && <div className={styles.error}>{error}</div>}
            <button type="submit" className={styles.nextBtn} disabled={loading}>
              {loading ? 'Сохранение...' : 'Далее →'}
            </button>
            <button type="button" className={styles.skipLink} onClick={onComplete}>
              Пропустить настройку
            </button>
          </form>
        )}

        {step === 4 && (
          <div>
            <p className={styles.stepTitle}>Готово! Создадим расписание?</p>
            <p className={styles.stepSub}>Планировщик автоматически расставит задачи в свободное время.</p>
            {error && <div className={styles.error}>{error}</div>}
            <button className={styles.bigBtn} disabled={loading} onClick={handleRebuild} type="button">
              {loading ? 'Генерация...' : '🗓 Сгенерировать расписание'}
            </button>
            <button type="button" className={styles.laterLink} onClick={onComplete}>
              Сделаю это позже
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
