'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { UsersApi } from '@/lib/api/users-api';
import { TasksApi } from '@/lib/api/tasks-api';
import { ScheduleApi } from '@/lib/api/schedule-api';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { ScheduleRebuildResult } from '@/types/api';
import styles from './page.module.scss';

/* ─── helpers ─────────────────────────────────────────────── */
function startOfWeek(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  mon.setHours(0, 0, 0, 0);
  return mon;
}

type TaskDraft = { title: string; durationMin: number; priority: number };

const DURATION_OPTIONS = [
  { label: '15 мин', value: 15 },
  { label: '30 мин', value: 30 },
  { label: '1 час', value: 60 },
  { label: '1.5 ч', value: 90 },
  { label: '2 ч', value: 120 },
  { label: '3 ч', value: 180 },
];

/* ─── Step indicators ─────────────────────────────────────── */
function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div className={styles.stepDots}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={
            i + 1 === current
              ? styles.dotActive
              : i + 1 < current
              ? styles.dotDone
              : styles.dot
          }
        />
      ))}
    </div>
  );
}

/* ─── Page ────────────────────────────────────────────────── */
export default function OnboardingPage() {
  const authorized = useAuthGuard();
  const router = useRouter();

  const usersApi = useMemo(() => new UsersApi(new HttpClient()), []);
  const tasksApi = useMemo(() => new TasksApi(new HttpClient()), []);
  const scheduleApi = useMemo(() => new ScheduleApi(new HttpClient()), []);

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 state
  const [dayStart, setDayStart] = useState('09:00');
  const [dayEnd, setDayEnd] = useState('18:00');

  // Step 2 state
  const [taskDrafts, setTaskDrafts] = useState<TaskDraft[]>([
    { title: '', durationMin: 60, priority: 3 },
  ]);

  // Step 3 state
  const [rebuildResult, setRebuildResult] = useState<ScheduleRebuildResult | null>(null);

  // Redirect if already onboarded
  useEffect(() => {
    if (!authorized) return;
    if (AuthStore.isOnboarded()) {
      router.replace('/app/dashboard');
    }
  }, [authorized, router]);

  /* ── Step 1: save working hours ─────────────────────────── */
  async function handleStep1(e: FormEvent) {
    e.preventDefault();
    if (dayStart >= dayEnd) {
      setError('Время начала должно быть раньше окончания рабочего дня.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await usersApi.update({
        preferredDayStart: `${dayStart}:00`,
        preferredDayEnd: `${dayEnd}:00`,
      });
      setStep(2);
    } catch {
      setError('Не удалось сохранить настройки. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  }

  /* ── Step 2: create tasks ───────────────────────────────── */
  function updateDraft(index: number, field: keyof TaskDraft, value: string | number) {
    setTaskDrafts((prev) =>
      prev.map((d, i) => (i === index ? { ...d, [field]: value } : d)),
    );
  }

  function addDraft() {
    if (taskDrafts.length >= 3) return;
    setTaskDrafts((prev) => [...prev, { title: '', durationMin: 60, priority: 3 }]);
  }

  function removeDraft(index: number) {
    setTaskDrafts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleStep2(e: FormEvent) {
    e.preventDefault();
    const valid = taskDrafts.filter((t) => t.title.trim());
    setError(null);
    setLoading(true);
    try {
      await Promise.all(
        valid.map((t) =>
          tasksApi.create({
            title: t.title.trim(),
            durationMin: t.durationMin,
            priority: t.priority,
            complexity: 3,
            isSplitAllowed: false,
          }),
        ),
      );
      setStep(3);
    } catch {
      setError('Не удалось создать задачи. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  }

  function skipStep2() {
    setError(null);
    finish();
  }

  /* ── Step 3: run rebuild ────────────────────────────────── */
  async function handleRebuild() {
    const now = new Date();
    const from = startOfWeek(now);
    const to = new Date(from);
    to.setDate(to.getDate() + 6);
    to.setHours(23, 59, 59, 999);

    setError(null);
    setLoading(true);
    try {
      const result = await scheduleApi.rebuild(from.toISOString(), to.toISOString(), 'compress', 30);
      setRebuildResult(result);
    } catch {
      setError('Не удалось запустить планирование. Можно сделать это позже в планировщике.');
    } finally {
      setLoading(false);
    }
  }

  function finish() {
    AuthStore.setOnboarded();
    router.push('/app/dashboard');
  }

  if (!authorized) return null;

  return (
    <div className={styles.page}>
      {/* Logo */}
      <div className={styles.logo}>
        <span className={styles.logoLine}>Line</span>
        <span className={styles.logoUp}>UP</span>
      </div>

      <div className={styles.card}>
        <StepDots current={step} total={3} />

        {/* ── STEP 1 ── */}
        {step === 1 && (
          <form onSubmit={handleStep1} className={styles.stepBody}>
            <div className={styles.stepIcon}>🕘</div>
            <h1 className={styles.stepTitle}>Настройте рабочий день</h1>
            <p className={styles.stepDesc}>
              Укажите, когда начинается и заканчивается ваш типичный рабочий день.
              Планировщик будет размещать задачи только в это время.
            </p>

            <div className={styles.timeRow}>
              <div className={styles.timeField}>
                <label className={styles.fieldLabel}>Начало дня</label>
                <input
                  className={styles.timeInput}
                  type="time"
                  value={dayStart}
                  onChange={(e) => setDayStart(e.target.value)}
                  required
                />
              </div>
              <div className={styles.timeSep}>—</div>
              <div className={styles.timeField}>
                <label className={styles.fieldLabel}>Конец дня</label>
                <input
                  className={styles.timeInput}
                  type="time"
                  value={dayEnd}
                  onChange={(e) => setDayEnd(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className={styles.workHint}>
              Свободное время: {calcFreeHours(dayStart, dayEnd)} ч в день
            </div>

            {error && <div className={styles.errorBox}>{error}</div>}

            <button type="submit" className={styles.primaryBtn} disabled={loading}>
              {loading ? 'Сохраняем…' : 'Продолжить →'}
            </button>
          </form>
        )}

        {/* ── STEP 2 ── */}
        {step === 2 && (
          <form onSubmit={handleStep2} className={styles.stepBody}>
            <div className={styles.stepIcon}>📋</div>
            <h1 className={styles.stepTitle}>Добавьте задачи на неделю</h1>
            <p className={styles.stepDesc}>
              Добавьте до трёх задач, которые нужно выполнить на этой неделе.
              Планировщик сам найдёт для них время.
            </p>

            <div className={styles.taskList}>
              {taskDrafts.map((draft, i) => (
                <div key={i} className={styles.taskRow}>
                  <div className={styles.taskRowNum}>{i + 1}</div>
                  <input
                    className={styles.taskInput}
                    placeholder="Название задачи…"
                    value={draft.title}
                    onChange={(e) => updateDraft(i, 'title', e.target.value)}
                    autoFocus={i === taskDrafts.length - 1 && i > 0}
                  />
                  <select
                    className={styles.taskSelect}
                    value={draft.durationMin}
                    onChange={(e) => updateDraft(i, 'durationMin', Number(e.target.value))}
                  >
                    {DURATION_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <select
                    className={`${styles.taskSelect} ${styles.prioritySelect}`}
                    value={draft.priority}
                    onChange={(e) => updateDraft(i, 'priority', Number(e.target.value))}
                  >
                    <option value={3}>🟢 П3</option>
                    <option value={2}>🟡 П2</option>
                    <option value={1}>🔴 П1</option>
                  </select>
                  {taskDrafts.length > 1 && (
                    <button
                      type="button"
                      className={styles.removeBtn}
                      onClick={() => removeDraft(i)}
                      aria-label="Удалить задачу"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>

            {taskDrafts.length < 3 && (
              <button type="button" className={styles.addBtn} onClick={addDraft}>
                + Добавить ещё задачу
              </button>
            )}

            {error && <div className={styles.errorBox}>{error}</div>}

            <div className={styles.btnRow}>
              <button type="button" className={styles.ghostBtn} onClick={skipStep2}>
                Пропустить
              </button>
              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={loading || taskDrafts.every((t) => !t.title.trim())}
              >
                {loading ? 'Создаём…' : 'Продолжить →'}
              </button>
            </div>
          </form>
        )}

        {/* ── STEP 3 ── */}
        {step === 3 && (
          <div className={styles.stepBody}>
            {!rebuildResult ? (
              <>
                <div className={styles.stepIcon}>⚡</div>
                <h1 className={styles.stepTitle}>Запустим планирование</h1>
                <p className={styles.stepDesc}>
                  Автопланировщик расставит ваши задачи по свободным слотам в течение недели,
                  учитывая приоритеты и рабочие часы.
                </p>

                <div className={styles.weekPreview}>
                  <span className={styles.weekLabel}>Текущая неделя</span>
                  <span className={styles.weekRange}>{formatWeekRange()}</span>
                </div>

                {error && <div className={styles.errorBox}>{error}</div>}

                <div className={styles.btnRow}>
                  <button type="button" className={styles.ghostBtn} onClick={finish}>
                    Пропустить
                  </button>
                  <button
                    type="button"
                    className={`${styles.primaryBtn} ${styles.runBtn}`}
                    onClick={handleRebuild}
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <span className={styles.spinner} />
                        Планируем…
                      </>
                    ) : (
                      '▶ Запустить автопланирование'
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className={styles.successIcon}>✓</div>
                <h1 className={styles.stepTitle}>Готово!</h1>
                <p className={styles.stepDesc}>Расписание на эту неделю составлено.</p>

                <div className={styles.resultGrid}>
                  <div className={styles.resultCell}>
                    <div className={styles.resultNum}>{rebuildResult.updatedEntries}</div>
                    <div className={styles.resultLabel}>слотов размещено</div>
                  </div>
                  {rebuildResult.skippedTasks > 0 && (
                    <div className={styles.resultCell}>
                      <div className={`${styles.resultNum} ${styles.resultNumWarn}`}>
                        {rebuildResult.skippedTasks}
                      </div>
                      <div className={styles.resultLabel}>задач не вошло</div>
                    </div>
                  )}
                  {rebuildResult.generatedRecommendations > 0 && (
                    <div className={styles.resultCell}>
                      <div className={`${styles.resultNum} ${styles.resultNumPrimary}`}>
                        {rebuildResult.generatedRecommendations}
                      </div>
                      <div className={styles.resultLabel}>рекомендаций</div>
                    </div>
                  )}
                </div>

                <button type="button" className={`${styles.primaryBtn} ${styles.finishBtn}`} onClick={finish}>
                  Открыть дашборд →
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className={styles.footer}>
        {step > 1 && !rebuildResult && (
          <button type="button" className={styles.backLink} onClick={() => { setStep(step - 1); setError(null); }}>
            ← Назад
          </button>
        )}
        <span className={styles.footerStep}>Шаг {step} из 3</span>
      </div>
    </div>
  );
}

/* ─── Helpers ─────────────────────────────────────────────── */
function calcFreeHours(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const total = (eh * 60 + em) - (sh * 60 + (sm ?? 0));
  return Math.max(0, Math.round(total / 60 * 10) / 10);
}

function formatWeekRange(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
  return `${fmt(mon)} — ${fmt(sun)}`;
}
