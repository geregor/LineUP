'use client';

import { useEffect, useMemo, useState } from 'react';
import { Sk } from '@/components/ui/Skeleton';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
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
  const datePart = value.slice(0, 10);
  const date = new Date(`${datePart}T12:00:00`);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString('ru-RU', { weekday: 'long', day: '2-digit', month: '2-digit' });
}

function formatType(type: string) {
  switch (type) {
    case 'move_task':      return 'Перенос задачи';
    case 'add_buffer':     return 'Буфер времени';
    case 'reduce_load':    return 'Снижение нагрузки';
    case 'reschedule_day': return 'Встраивание в день';
    default:               return type;
  }
}

function typeStyle(type: string) {
  switch (type) {
    case 'move_task':      return styles.typeMove;
    case 'add_buffer':     return styles.typeBuffer;
    case 'reduce_load':    return styles.typeReduce;
    case 'reschedule_day': return styles.typeReschedule;
    default:               return '';
  }
}

function priorityStyle(p: number) {
  if (p === 1) return styles.priority1;
  if (p === 3) return styles.priority3;
  return styles.priority2;
}

export default function RecommendationsPage() {
  const authorized = useAuthGuard();
  const { recommendationsApi } = useApiFactory();
  const useCase = useMemo(() => new RecommendationsUseCase(recommendationsApi), [recommendationsApi]);
  const { refresh: refreshBadge } = useRecommendationsBadge();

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
    if (!authorized) return;
    setLoading(true);
    void useCase
      .list()
      .then((response) => {
        setItems(response.items);
        setError(null);
        refreshBadge();
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Не удалось загрузить рекомендации.'))
      .finally(() => setLoading(false));
  }, [authorized, useCase, refreshBadge]);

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
      refreshBadge();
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
      refreshBadge();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось применить рекомендацию.');
    } finally {
      setApplyingId(null);
    }
  }

  return (
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Рекомендации</div>
        <div className={styles.spacer} />
        <div className={styles.dateRange}>
          <span>С</span>
          <input className={styles.dateInput} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <span>По</span>
          <input className={styles.dateInput} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
        <button type="button" className={styles.primaryBtn} onClick={generateRecommendations} disabled={loading}>
          {loading ? 'Анализируем…' : 'Сформировать'}
        </button>
      </div>

      <div className={styles.content}>
        {error && <div className={styles.errorBanner}>{error}</div>}
        {message && <div className={styles.successBanner}>{message}</div>}

        {loading && items.length === 0 ? (
          <RecommendationsSkeleton />
        ) : items.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>
              <IconSparkles size={36} color="var(--primary)" />
            </div>
            <div className={styles.emptyTitle}>Рекомендаций пока нет</div>
            <div className={styles.emptyText}>
              Нажмите «Сформировать», чтобы система проанализировала расписание и предложила конкретные улучшения с прогнозом эффекта.
            </div>
            <button type="button" className={styles.primaryBtn} onClick={generateRecommendations} disabled={loading}>
              Сформировать рекомендации
            </button>
          </div>
        ) : (
          <div className={styles.list}>
            {items.map((item) => {
              const loadDelta = item.impact.weekLoadAfter - item.impact.weekLoadBefore;
              const conflictDelta = item.impact.conflictsAfter - item.impact.conflictsBefore;
              const primaryDay = formatDay(item.impact.primaryDayDate);
              const secondaryDay = formatDay(item.impact.secondaryDayDate);
              return (
                <div key={item.id} className={`${styles.card} ${item.isApplied ? styles.cardApplied : ''}`}>
                  {/* Head row */}
                  <div className={styles.cardHead}>
                    <div className={styles.cardMeta}>
                      <span className={`${styles.typeBadge} ${typeStyle(item.type)}`}>{formatType(item.type)}</span>
                      <span className={`${styles.priorityBadge} ${priorityStyle(item.priority)}`}>
                        Приоритет {item.priority}
                      </span>
                      {item.targetDate && <span className={styles.dateBadge}>{formatDay(item.targetDate)}</span>}
                      {item.isApplied && <span className={styles.appliedBadge}>✓ Применено</span>}
                    </div>
                    <button
                      type="button"
                      className={item.isApplied ? styles.appliedBtn : styles.applyBtn}
                      onClick={() => void applyRecommendation(item.id)}
                      disabled={item.isApplied || applyingId === item.id}
                    >
                      {applyingId === item.id ? 'Применение…' : item.isApplied ? 'Применено' : 'Применить'}
                    </button>
                  </div>

                  <div className={styles.cardTitle}>{item.title}</div>
                  <div className={styles.cardDesc}>{item.description}</div>
                  {item.reason && <div className={styles.cardReason}>{item.reason}</div>}

                  {/* Impact metrics */}
                  <div className={styles.impactGrid}>
                    <div className={styles.impactCell}>
                      <div className={styles.impactLabel}>Нагрузка недели</div>
                      <div className={styles.impactValue}>
                        <span>{item.impact.weekLoadBefore}%</span>
                        <span className={styles.arrow}>→</span>
                        <span className={loadDelta < 0 ? styles.better : loadDelta > 0 ? styles.worse : ''}>
                          {item.impact.weekLoadAfter}%
                        </span>
                      </div>
                    </div>
                    <div className={styles.impactCell}>
                      <div className={styles.impactLabel}>Перенос времени</div>
                      <div className={styles.impactValue}>
                        <span>{formatMinutes(item.impact.movedMinutes)}</span>
                      </div>
                    </div>
                    <div className={styles.impactCell}>
                      <div className={styles.impactLabel}>Освобождается</div>
                      <div className={`${styles.impactValue} ${item.impact.freedMinutes > 0 ? styles.better : ''}`}>
                        <span>{formatMinutes(item.impact.freedMinutes)}</span>
                      </div>
                    </div>
                    <div className={styles.impactCell}>
                      <div className={styles.impactLabel}>Конфликты</div>
                      <div className={styles.impactValue}>
                        <span>{item.impact.conflictsBefore}</span>
                        <span className={styles.arrow}>→</span>
                        <span className={conflictDelta < 0 ? styles.better : conflictDelta > 0 ? styles.worse : ''}>
                          {item.impact.conflictsAfter}
                        </span>
                      </div>
                    </div>
                    {primaryDay && (
                      <div className={styles.impactCell}>
                        <div className={styles.impactLabel}>{primaryDay}</div>
                        <div className={styles.impactValue}>
                          <span>{item.impact.primaryDayLoadBefore ?? 0}%</span>
                          <span className={styles.arrow}>→</span>
                          <span className={(item.impact.primaryDayLoadAfter ?? 0) < (item.impact.primaryDayLoadBefore ?? 0) ? styles.better : styles.worse}>
                            {item.impact.primaryDayLoadAfter ?? 0}%
                          </span>
                        </div>
                      </div>
                    )}
                    {secondaryDay && (
                      <div className={styles.impactCell}>
                        <div className={styles.impactLabel}>{secondaryDay}</div>
                        <div className={styles.impactValue}>
                          <span>{item.impact.secondaryDayLoadBefore ?? 0}%</span>
                          <span className={styles.arrow}>→</span>
                          <span className={(item.impact.secondaryDayLoadAfter ?? 0) < (item.impact.secondaryDayLoadBefore ?? 0) ? styles.better : styles.worse}>
                            {item.impact.secondaryDayLoadAfter ?? 0}%
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Affected tasks */}
                  {item.affectedTasks.length > 0 && (
                    <div className={styles.affected}>
                      <div className={styles.affectedTitle}>Затронутые задачи</div>
                      <div className={styles.affectedList}>
                        {item.affectedTasks.map((task) => (
                          <div key={`${item.id}-${task.taskId}`} className={styles.affectedItem}>
                            <div className={styles.affectedName}>{task.title}</div>
                            <div className={styles.affectedMeta}>
                              <span>Приоритет {task.priority}</span>
                              <span>{formatMinutes(task.durationMin)}</span>
                              {task.currentStart && task.currentEnd && (
                                <span>
                                  {new Date(task.currentStart).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                                  {' – '}
                                  {new Date(task.currentEnd).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function RecommendationsSkeleton() {
  const card = (
    <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Sk w={90} h={24} radius={20} />
        <Sk w={72} h={24} radius={20} />
        <Sk w={80} h={24} radius={20} />
        <div style={{ flex: 1 }} />
        <Sk w={90} h={32} radius={8} />
      </div>
      <Sk w="60%" h={16} />
      <Sk w="90%" h={12} />
      <Sk w="75%" h={12} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 4 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} style={{ background: 'var(--bg)', borderRadius: 8, padding: '10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Sk w="70%" h={10} />
            <Sk w="50%" h={16} radius={4} />
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {card}{card}{card}
    </div>
  );
}

function IconSparkles({ size = 24, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/>
    </svg>
  );
}
