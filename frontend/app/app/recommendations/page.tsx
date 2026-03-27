'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { Recommendation } from '@/types/api';
import { RecommendationsUseCase } from '@/use-cases/recommendations-use-case';
import styles from './page.module.scss';

function toDateInputValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} мин`;
  if (minutes === 0) return `${hours} ч`;
  return `${hours} ч ${minutes} мин`;
}

function formatDay(value: string | null) {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString('ru-RU', { weekday: 'long', day: '2-digit', month: '2-digit' });
}

function formatType(type: string) {
  switch (type) {
    case 'move_task':
      return 'Перенос задачи';
    case 'add_buffer':
      return 'Добавление буфера';
    case 'reduce_load':
      return 'Снижение нагрузки';
    case 'reschedule_day':
      return 'Встраивание в расписание';
    default:
      return type;
  }
}

export default function RecommendationsPage() {
  const authorized = useAuthGuard();
  const { recommendationsApi } = useApiFactory();
  const useCase = useMemo(() => new RecommendationsUseCase(recommendationsApi), [recommendationsApi]);
  const initialFrom = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return toDateInputValue(now);
  }, []);
  const initialTo = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    now.setDate(now.getDate() + 6);
    return toDateInputValue(now);
  }, []);

  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo);
  const [items, setItems] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  useEffect(() => {
    if (!authorized || !fromDate || !toDate) return;
    setLoading(true);
    void useCase
      .list(new Date(`${fromDate}T00:00:00`).toISOString(), new Date(`${toDate}T23:59:59.999`).toISOString())
      .then((response) => {
        setItems(response.items);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Не удалось загрузить рекомендации.'))
      .finally(() => setLoading(false));
  }, [authorized, fromDate, toDate, useCase]);

  async function generateRecommendations() {
    setLoading(true);
    setMessage(null);
    try {
      const response = await useCase.generate(
        new Date(`${fromDate}T00:00:00`).toISOString(),
        new Date(`${toDate}T23:59:59.999`).toISOString(),
        true,
      );
      setItems(response.items);
      setError(null);
      setMessage(`Сформировано рекомендаций: ${response.items.length}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сформировать рекомендации.');
    } finally {
      setLoading(false);
    }
  }

  async function applyRecommendation(id: string) {
    setApplyingId(id);
    setMessage(null);
    try {
      const response = await useCase.apply(id);
      setItems((current) => current.map((item) => (item.id === id ? response.recommendation : item)));
      setError(null);
      setMessage(`Рекомендация применена: изменений ${response.appliedMutations}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось применить рекомендацию.');
    } finally {
      setApplyingId(null);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Рекомендации</h1>
          <p className={styles.muted}>
            Система анализирует текущее расписание и предлагает конкретные изменения с измеримым эффектом.
          </p>
        </div>
        <div className={styles.controls}>
          <label>
            <span>С</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label>
            <span>По</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </label>
          <button type="button" onClick={generateRecommendations} disabled={loading}>
            {loading ? 'Обновление...' : 'Сформировать рекомендации'}
          </button>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}
      {message && <div className={styles.message}>{message}</div>}

      {items.length === 0 && !loading ? (
        <section className={styles.empty}>
          <h2>Пока нет рекомендаций</h2>
          <p>Сначала сформируй рекомендации для выбранной недели. Карточки появятся здесь вместе с прогнозом эффекта.</p>
        </section>
      ) : (
        <div className={styles.list}>
          {items.map((item) => {
            const primaryDay = formatDay(item.impact.primaryDayDate);
            const secondaryDay = formatDay(item.impact.secondaryDayDate);
            return (
              <article className={styles.card} key={item.id}>
                <div className={styles.cardTop}>
                  <div>
                    <div className={styles.badges}>
                      <span className={styles.badge}>{formatType(item.type)}</span>
                      <span className={styles.badge}>Приоритет {item.priority}</span>
                      {item.targetDate && <span className={styles.badge}>{formatDay(item.targetDate)}</span>}
                      {item.isApplied && <span className={styles.badgeApplied}>Применено</span>}
                    </div>
                    <h2>{item.title}</h2>
                    <p>{item.description}</p>
                    {item.reason && <p className={styles.reason}>{item.reason}</p>}
                  </div>
                  <button type="button" onClick={() => applyRecommendation(item.id)} disabled={item.isApplied || applyingId === item.id}>
                    {applyingId === item.id ? 'Применение...' : item.isApplied ? 'Уже применено' : 'Применить'}
                  </button>
                </div>

                <div className={styles.metrics}>
                  <div className={styles.metric}>
                    <span>Нагрузка недели</span>
                    <strong>{item.impact.weekLoadBefore}% → {item.impact.weekLoadAfter}%</strong>
                  </div>
                  <div className={styles.metric}>
                    <span>Перемещается времени</span>
                    <strong>{formatMinutes(item.impact.movedMinutes)}</strong>
                  </div>
                  <div className={styles.metric}>
                    <span>Освобождается</span>
                    <strong>{formatMinutes(item.impact.freedMinutes)}</strong>
                  </div>
                  <div className={styles.metric}>
                    <span>Конфликты</span>
                    <strong>{item.impact.conflictsBefore} → {item.impact.conflictsAfter}</strong>
                  </div>
                  {primaryDay && (
                    <div className={styles.metric}>
                      <span>{primaryDay}</span>
                      <strong>{item.impact.primaryDayLoadBefore ?? 0}% → {item.impact.primaryDayLoadAfter ?? 0}%</strong>
                    </div>
                  )}
                  {secondaryDay && (
                    <div className={styles.metric}>
                      <span>{secondaryDay}</span>
                      <strong>{item.impact.secondaryDayLoadBefore ?? 0}% → {item.impact.secondaryDayLoadAfter ?? 0}%</strong>
                    </div>
                  )}
                </div>

                {item.affectedTasks.length > 0 && (
                  <div className={styles.affected}>
                    <h3>Затронутые задачи</h3>
                    <div className={styles.affectedList}>
                      {item.affectedTasks.map((task) => (
                        <div className={styles.affectedItem} key={`${item.id}-${task.taskId}`}>
                          <strong>{task.title}</strong>
                          <span>Приоритет {task.priority}</span>
                          <span>{formatMinutes(task.durationMin)}</span>
                          {task.currentStart && task.currentEnd && (
                            <span>
                              {new Date(task.currentStart).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                              {' - '}
                              {new Date(task.currentEnd).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
