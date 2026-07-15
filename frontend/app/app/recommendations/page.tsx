'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sk } from '@/components/ui/Skeleton';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
import { PlanningImpact, Recommendation } from '@/types/api';
import { RecommendationsUseCase } from '@/use-cases/recommendations-use-case';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { getReadableApiError } from '@/lib/api-error';
import styles from './page.module.scss';

function toDateInputValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const LAST_PLANNING_IMPACT_KEY = 'lineup:last-planning-impact';

function rememberPlanningImpact(source: string, impact: PlanningImpact) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LAST_PLANNING_IMPACT_KEY, JSON.stringify({ source, createdAt: new Date().toISOString(), ...impact }));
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

const TYPE_CONFIG: Record<string, { label: string; bg: string; text: string; border: string; accent: string }> = {
  move_task:      { label: 'Перенос задачи',           bg: 'var(--primary-tint)',          text: 'var(--primary)',  border: 'rgba(91,108,249,0.25)',  accent: 'var(--primary)' },
  add_buffer:     { label: 'Добавление буфера',        bg: 'rgba(217,119,6,0.1)',           text: 'var(--warning)', border: 'rgba(217,119,6,0.3)',    accent: 'var(--warning)' },
  reduce_load:    { label: 'Снижение нагрузки',        bg: 'rgba(229,62,62,0.08)',          text: 'var(--error)',   border: 'rgba(229,62,62,0.3)',    accent: 'var(--error)' },
  reschedule_day: { label: 'Встраивание в расписание', bg: 'rgba(56,161,105,0.1)',          text: 'var(--success)', border: 'rgba(56,161,105,0.3)',   accent: 'var(--success)' },
  split_task:     { label: 'Разбивка задачи',          bg: 'rgba(139,92,246,0.1)',          text: '#8B5CF6',        border: 'rgba(139,92,246,0.3)',   accent: '#8B5CF6' },
};

const PRIORITY_CONFIG: Record<number, { bg: string; text: string; label: string }> = {
  1: { bg: 'rgba(229,62,62,0.1)',  text: 'var(--error)',   label: '● Высокий' },
  2: { bg: 'rgba(217,119,6,0.1)', text: 'var(--warning)', label: '● Средний' },
  3: { bg: 'var(--surface-alt)',  text: 'var(--text-sec)', label: '● Низкий' },
};

function getTypeConfig(type: string) {
  return TYPE_CONFIG[type] ?? { label: type, bg: 'var(--primary-tint)', text: 'var(--primary)', border: 'transparent', accent: 'var(--primary)' };
}

type RecommendationStatus = 'new' | 'applied' | 'stale' | 'blocked';

const STATUS_CONFIG: Record<RecommendationStatus, { label: string; className: string }> = {
  new: { label: 'Новая', className: 'statusNew' },
  applied: { label: 'Применена', className: 'statusApplied' },
  stale: { label: 'Устарела', className: 'statusStale' },
  blocked: { label: 'Нельзя применить автоматически', className: 'statusBlocked' },
};

const TYPE_ORDER = ['reduce_load', 'reschedule_day', 'add_buffer', 'move_task', 'split_task'];

function getCtaPath(item: Recommendation): string | null {
  if (item.affectedTasks.length > 0) return null;
  if (item.type === 'add_buffer') return '/app/planner?newBlock=personal';
  if (item.type === 'reduce_load' && item.targetDate) return `/app/planner?date=${item.targetDate.slice(0, 10)}`;
  if (item.type === 'reschedule_day' && item.taskId) return `/app/tasks?editTask=${item.taskId}`;
  return null;
}

function getApplyLabel(item: Recommendation): string {
  if (!getCtaPath(item)) return 'Применить';
  if (item.type === 'add_buffer') return 'Создать блок отдыха';
  if (item.type === 'reduce_load') return 'Открыть в планировщике';
  if (item.type === 'reschedule_day') return 'Открыть задачу';
  return 'Применить';
}

function getRecommendationStatus(item: Recommendation, stale: boolean): RecommendationStatus {
  if (item.status) return 'applied';
  if (item.affectedTasks.length === 0 && item.type !== 'split_task' && !getCtaPath(item)) return 'blocked';
  if (stale) return 'stale';
  return 'new';
}

function groupRecommendations(items: Recommendation[]) {
  return TYPE_ORDER
    .map((type) => ({ type, items: items.filter((item) => item.type === type) }))
    .filter((group) => group.items.length > 0)
    .concat(
      items
        .filter((item) => !TYPE_ORDER.includes(item.type))
        .reduce<{ type: string; items: Recommendation[] }[]>((groups, item) => {
          const existing = groups.find((group) => group.type === item.type);
          if (existing) existing.items.push(item);
          else groups.push({ type: item.type, items: [item] });
          return groups;
        }, []),
    );
}

function formatPercent(value: number | null) {
  if (value === null || Number.isNaN(value)) return '0%';
  return `${Number(value.toFixed(2))}%`;
}

function buildConcreteReason(item: Recommendation) {
  const impact = item.impact;
  const primaryDay = formatDay(impact.primaryDayDate);
  const secondaryDay = formatDay(impact.secondaryDayDate);

  if (primaryDay && secondaryDay && impact.primaryDayLoadBefore !== null && impact.secondaryDayLoadBefore !== null) {
    return `${primaryDay} загружен на ${formatPercent(impact.primaryDayLoadBefore)}, а ${secondaryDay} — на ${formatPercent(impact.secondaryDayLoadBefore)}. После применения: ${primaryDay} ${formatPercent(impact.primaryDayLoadAfter)}, ${secondaryDay} ${formatPercent(impact.secondaryDayLoadAfter)}.`;
  }

  if (primaryDay && impact.primaryDayLoadBefore !== null && impact.primaryDayLoadAfter !== null) {
    return `${primaryDay}: нагрузка изменится с ${formatPercent(impact.primaryDayLoadBefore)} до ${formatPercent(impact.primaryDayLoadAfter)}. Конфликты: ${impact.conflictsBefore} → ${impact.conflictsAfter}.`;
  }

  if (impact.conflictsBefore !== impact.conflictsAfter) {
    return `Количество конфликтов изменится с ${impact.conflictsBefore} до ${impact.conflictsAfter}. Нагрузка недели: ${formatPercent(impact.weekLoadBefore)} → ${formatPercent(impact.weekLoadAfter)}.`;
  }

  return item.reason ?? 'Система нашла изменение, которое может улучшить структуру расписания.';
}

function formatTimeRange(start: string | null, end: string | null) {
  if (!start || !end) return 'Не размещена';
  return `${new Date(start).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}–${new Date(end).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

// ─── Mobile view ────────────────────────────────────────────────────────────

function MobileRecommendationsView({
  items,
  loading,
  generating,
  genState,
  fromDate,
  toDate,
  setFromDate,
  setToDate,
  applyingId,
  banner,
  stale,
  onGenerate,
  onApply,
  onRestore,
  rollbackSnapshotByRecommendation,
  restoringId,
}: {
  items: Recommendation[];
  loading: boolean;
  generating: boolean;
  genState: 'default' | 'loading' | 'success';
  fromDate: string;
  toDate: string;
  setFromDate: (v: string) => void;
  setToDate: (v: string) => void;
  applyingId: string | null;
  banner: { text: string; type: 'success' | 'error' } | null;
  stale: boolean;
  onGenerate: () => void;
  onApply: (id: string) => void;
  onRestore: (id: string) => void;
  rollbackSnapshotByRecommendation: Record<string, string>;
  restoringId: string | null;
}) {
  const newCount = items.filter((item) => !item.status).length;
  const appliedCount = items.filter((item) => item.status).length;
  const bestImpact = items.reduce((max, item) => Math.max(max, Math.abs(item.impact.weekLoadBefore - item.impact.weekLoadAfter)), 0);

  return (
    <div className={styles.mobilePage}>
      {/* Header */}
      <div className={styles.mobileHeader}>
        <div style={{ width: 36 }} />
        <span className={styles.mobileTitle}>Рекомендации</span>
        <button
          className={styles.mobileHeaderBtn}
          onClick={onGenerate}
          disabled={generating}
          title="Обновить"
        >
          <IconRefresh size={20} spinning={genState === 'loading'} />
        </button>
      </div>

      <section className={styles.mobileHero}>
        <div>
          <span>Интеллектуальные советы</span>
          <strong>{newCount} активных</strong>
          <em>Система анализирует план и предлагает изменения с измеримым эффектом.</em>
        </div>
        <div className={styles.mobileHeroBadge}>
          <b>{bestImpact.toFixed(1)}%</b>
          <small>макс. эффект</small>
        </div>
      </section>

      <div className={styles.mobileStatsRow}>
        <span><b>{items.length}</b> всего</span>
        <span><b>{appliedCount}</b> применено</span>
        <span><b>{stale ? 'Да' : 'Нет'}</b> пересчёт</span>
      </div>

      {/* Date pickers */}
      <div className={styles.mobileDateRow}>
        <div className={styles.mobileDateGroup}>
          <span className={styles.mobileDateLabel}>С</span>
          <input className={styles.mobileDateInput} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div className={styles.mobileDateGroup}>
          <span className={styles.mobileDateLabel}>По</span>
          <input className={styles.mobileDateInput} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      {/* Generate button */}
      <div className={styles.mobileGenRow}>
        <GenButton state={genState} onClick={onGenerate} disabled={generating} fullWidth />
      </div>

      {/* Banner */}
      {banner && (
        <div className={`${styles.mobileBanner} ${banner.type === 'success' ? styles.mobileBannerSuccess : styles.mobileBannerError}`}>
          {banner.type === 'success' ? <IconCheckCircle size={16} /> : <IconXCircle size={16} />}
          {banner.text}
        </div>
      )}
      {stale && (
        <div className={`${styles.mobileBanner} ${styles.mobileBannerStale}`}>
          <IconZap size={15} />
          <span style={{ flex: 1 }}>Расписание изменилось</span>
          <button className={styles.mobileStaleBannerBtn} onClick={onGenerate} disabled={generating}>
            Пересчитать
          </button>
        </div>
      )}

      {/* List */}
      <div className={styles.mobileBody}>
        {loading && items.length === 0 ? (
          <MobileRecSkeleton />
        ) : items.length === 0 ? (
          <MobileEmptyState onGenerate={onGenerate} disabled={generating} />
        ) : (
          <div className={styles.mobileList}>
            {groupRecommendations(items).map((group) => {
              const cfg = getTypeConfig(group.type);
              return (
                <section key={group.type} className={styles.mobileGroup}>
                  <div className={styles.mobileGroupTitle}>{cfg.label}</div>
                  {group.items.map((item) => (
                    <MobileRecCard
                      key={item.id}
                      item={item}
                      stale={stale}
                      applyingId={applyingId}
                      restoringId={restoringId}
                      rollbackSnapshotId={rollbackSnapshotByRecommendation[item.id] ?? null}
                      onApply={onApply}
                      onRestore={onRestore}
                    />
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function MobileRecCard({
  item,
  stale,
  applyingId,
  restoringId,
  rollbackSnapshotId,
  onApply,
  onRestore,
}: {
  item: Recommendation;
  stale: boolean;
  applyingId: string | null;
  restoringId: string | null;
  rollbackSnapshotId: string | null;
  onApply: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const tc = getTypeConfig(item.type);
  const pc = PRIORITY_CONFIG[item.priority] ?? PRIORITY_CONFIG[2];
  const isApplying = applyingId === item.id;
  const loadDelta = item.impact.weekLoadAfter - item.impact.weekLoadBefore;
  const conflictDelta = item.impact.conflictsAfter - item.impact.conflictsBefore;
  const primaryDay = formatDay(item.impact.primaryDayDate);
  const status = getRecommendationStatus(item, stale);
  const statusCfg = STATUS_CONFIG[status];

  return (
    <div
      className={`${styles.mobileCard} ${item.status ? styles.mobileCardApplied : ''}`}
      style={{ '--accent': tc.accent } as React.CSSProperties}
    >
      <div className={styles.mobileCardAccent} />

      {/* Badges */}
      <div className={styles.mobileCardBadges}>
        <span className={styles.typeBadge} style={{ background: tc.bg, color: tc.text, border: `1px solid ${tc.border}` }}>
          {tc.label}
        </span>
        <span className={styles.priorityBadge} style={{ background: pc.bg, color: pc.text }}>
          {pc.label}
        </span>
        <span className={`${styles.statusBadge} ${styles[statusCfg.className]}`}>{statusCfg.label}</span>
      </div>

      {/* Date */}
      {item.targetDate && (
        <div className={styles.mobileCardDate}>
          <IconCalendar size={11} />
          {formatDay(item.targetDate)}
        </div>
      )}

      {/* Title + description */}
      <div className={`${styles.mobileCardTitle} ${item.status ? styles.dimmed : ''}`}>{item.title}</div>
      <div className={`${styles.mobileCardDesc} ${item.status ? styles.dimmed : ''}`}>{item.description}</div>
      <div className={`${styles.mobileSpecificReason} ${item.status ? styles.dimmed : ''}`}>{buildConcreteReason(item)}</div>
      <RecommendationPreview item={item} compact />

      {/* Impact strip — 2×2 grid */}
      <div className={`${styles.mobileImpact} ${item.status ? styles.dimmed : ''}`}>
        <div className={styles.mobileImpactCell}>
          <div className={styles.mobileImpactArrow}>
            <span>{item.impact.weekLoadBefore}%</span>
            <IconArrowRight size={11} />
            <span style={{ color: loadDelta < 0 ? 'var(--success)' : loadDelta > 0 ? 'var(--error)' : 'var(--text)' }}>
              {item.impact.weekLoadAfter}%
            </span>
          </div>
          <div className={styles.mobileImpactLabel}>Нагрузка</div>
        </div>
        <div className={styles.mobileImpactCell}>
          <div className={styles.mobileImpactArrow}>
            <span>{item.impact.conflictsBefore}</span>
            <IconArrowRight size={11} />
            <span style={{ color: conflictDelta < 0 ? 'var(--success)' : conflictDelta > 0 ? 'var(--error)' : 'var(--text)' }}>
              {item.impact.conflictsAfter}
            </span>
          </div>
          <div className={styles.mobileImpactLabel}>Конфликты</div>
        </div>
        {item.impact.movedMinutes > 0 && (
          <div className={styles.mobileImpactCell}>
            <div className={styles.mobileImpactValue}>{formatMinutes(item.impact.movedMinutes)}</div>
            <div className={styles.mobileImpactLabel}>Перемещается</div>
          </div>
        )}
        {item.impact.freedMinutes > 0 && (
          <div className={styles.mobileImpactCell}>
            <div className={styles.mobileImpactValue} style={{ color: 'var(--success)' }}>{formatMinutes(item.impact.freedMinutes)}</div>
            <div className={styles.mobileImpactLabel}>Освобождается</div>
          </div>
        )}
        {primaryDay && item.impact.primaryDayLoadBefore !== null && (
          <div className={styles.mobileImpactCell}>
            <div className={styles.mobileImpactArrow}>
              <span>{item.impact.primaryDayLoadBefore}%</span>
              <IconArrowRight size={11} />
              <span style={{ color: (item.impact.primaryDayLoadAfter ?? 0) < (item.impact.primaryDayLoadBefore ?? 0) ? 'var(--success)' : 'var(--error)' }}>
                {item.impact.primaryDayLoadAfter}%
              </span>
            </div>
            <div className={styles.mobileImpactLabel}>{primaryDay}</div>
          </div>
        )}
      </div>

      {/* Apply / Applied */}
      {item.status ? (
        <div className={styles.mobileAppliedActions}>
          <div className={styles.mobileAppliedPill}>
            <IconCheck size={14} />
            Применено
          </div>
          {rollbackSnapshotId && (
            <button className={styles.mobileRestoreBtn} onClick={() => onRestore(item.id)} disabled={restoringId === item.id}>
              {restoringId === item.id ? 'Восстановление…' : 'Восстановить версию расписания'}
            </button>
          )}
        </div>
      ) : isApplying ? (
        <button className={`${styles.mobileApplyBtn} ${styles.mobileApplyBtnLoading}`} disabled>
          <IconSpinner size={15} />
          Применение…
        </button>
      ) : (
        <button className={styles.mobileApplyBtn} onClick={() => onApply(item.id)}>
          <IconArrowRight size={15} />
          {getApplyLabel(item)}
        </button>
      )}
    </div>
  );
}

function MobileEmptyState({ onGenerate, disabled }: { onGenerate: () => void; disabled: boolean }) {
  return (
    <div className={styles.mobileEmpty}>
      <div className={styles.mobileEmptyIcon}>
        <IconSparkles size={48} />
      </div>
      <div className={styles.mobileEmptyTitle}>Рекомендаций пока нет</div>
      <div className={styles.mobileEmptyText}>
        Выберите диапазон дат и нажмите «Сформировать»
      </div>
    </div>
  );
}

function MobileRecSkeleton() {
  const card = (
    <div className={styles.mobileSkelCard}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <Sk w={110} h={24} radius={20} />
        <Sk w={88} h={24} radius={20} />
      </div>
      <Sk w="65%" h={16} />
      <div style={{ height: 6 }} />
      <Sk w="90%" h={12} />
      <Sk w="75%" h={12} />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Sk w="50%" h={36} />
        <Sk w="50%" h={36} />
      </div>
      <Sk w="100%" h={44} radius={10} />
    </div>
  );
  return <div className={styles.mobileList}>{card}{card}</div>;
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function RecommendationsPage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { recommendationsApi, scheduleApi } = useApiFactory();
  const useCase = useMemo(() => new RecommendationsUseCase(recommendationsApi), [recommendationsApi]);
  const scheduleUseCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);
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
  const [generating, setGenerating] = useState(false);
  const [genState, setGenState] = useState<'default' | 'loading' | 'success'>('default');
  const [error, setError] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [stale, setStale] = useState(false);
  const [rollbackSnapshotByRecommendation, setRollbackSnapshotByRecommendation] = useState<Record<string, string>>({});
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const groupedItems = useMemo(() => groupRecommendations(items), [items]);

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
      .catch((err) => setError(getReadableApiError(err, 'Не удалось загрузить рекомендации.')))
      .finally(() => setLoading(false));
  }, [authorized, useCase, refreshBadge]);

  async function generateRecommendations() {
    setGenerating(true);
    setGenState('loading');
    setBanner(null);
    setError(null);
    setStale(false);
    try {
      const response = await useCase.generate(
        new Date(`${fromDate}T00:00:00`).toISOString(),
        new Date(`${toDate}T23:59:59.999`).toISOString(),
        true,
      );
      setItems(response.items);
      setRollbackSnapshotByRecommendation({});
      setGenState('success');
      setBanner({ text: `Сформировано рекомендаций: ${response.items.length}`, type: 'success' });
      refreshBadge();
      setTimeout(() => setGenState('default'), 2500);
    } catch (err) {
      setGenState('default');
      setError(getReadableApiError(err, 'Не удалось сформировать рекомендации.'));
    } finally {
      setGenerating(false);
    }
  }

  async function applyRecommendation(id: string) {
    setApplyingId(id);
    setBanner(null);
    try {
      const response = await useCase.apply(id);
      setItems((current) => {
        const updated = current.map((item) => (item.id === id ? response.recommendation : item));
        const hasUnapplied = updated.some((item) => !item.status);
        if (hasUnapplied) setStale(true);
        return updated;
      });
      if (response.rollbackSnapshotId) {
        setRollbackSnapshotByRecommendation((current) => ({ ...current, [id]: response.rollbackSnapshotId! }));
      }
      rememberPlanningImpact('Рекомендация', {
        weekLoadBefore: response.recommendation.impact.weekLoadBefore,
        weekLoadAfter: response.recommendation.impact.weekLoadAfter,
        conflictsBefore: response.recommendation.impact.conflictsBefore,
        conflictsAfter: response.recommendation.impact.conflictsAfter,
        freeMinutesBefore: response.recommendation.impact.freeMinutesBefore,
        freeMinutesAfter: response.recommendation.impact.freeMinutesAfter,
        movedTasks: response.appliedMutations,
      });
      setError(null);
      refreshBadge();
      const ctaPath = getCtaPath(response.recommendation);
      if (ctaPath) {
        router.push(ctaPath);
        return;
      }
      setBanner({ text: `Рекомендация применена: изменений ${response.appliedMutations}`, type: 'success' });
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось применить рекомендацию.'));
    } finally {
      setApplyingId(null);
    }
  }


  async function restoreRecommendation(id: string) {
    const snapshotId = rollbackSnapshotByRecommendation[id];
    if (!snapshotId) return;
    setRestoringId(id);
    setBanner(null);
    try {
      const result = await scheduleUseCase.restoreSnapshot(snapshotId);
      setRollbackSnapshotByRecommendation((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setStale(true);
      setBanner({ text: `Версия расписания восстановлена: записей ${result.restoredEntries}. Рекомендации нужно пересчитать.`, type: 'success' });
      refreshBadge();
    } catch (err) {
      setError(getReadableApiError(err, 'Не удалось восстановить версию расписания.'));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <>
    <MobileRecommendationsView
      items={items}
      loading={loading}
      generating={generating}
      genState={genState}
      fromDate={fromDate}
      toDate={toDate}
      setFromDate={setFromDate}
      setToDate={setToDate}
      applyingId={applyingId}
      banner={banner}
      stale={stale}
      onGenerate={generateRecommendations}
      onApply={applyRecommendation}
      onRestore={restoreRecommendation}
      rollbackSnapshotByRecommendation={rollbackSnapshotByRecommendation}
      restoringId={restoringId}
    />
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div>
          <div className={styles.topBarTitle}>Рекомендации</div>
          <div className={styles.topBarSub}>Персональный анализ расписания</div>
        </div>
        <div className={styles.spacer} />
        <div className={styles.dateRange}>
          <span className={styles.dateLabel}>С</span>
          <input className={styles.dateInput} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          <span className={styles.dateLabel}>По</span>
          <input className={styles.dateInput} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
        <GenButton state={genState} onClick={generateRecommendations} disabled={generating} />
      </div>

      <div className={styles.content}>
        {error && (
          <div className={styles.errorBanner}>
            <IconXCircle size={18} />
            {error}
          </div>
        )}
        {banner && !error && (
          <div className={banner.type === 'success' ? styles.successBanner : styles.errorBanner}>
            {banner.type === 'success' ? <IconCheckCircle size={18} /> : <IconXCircle size={18} />}
            {banner.text}
          </div>
        )}
        {stale && !error && (
          <div className={styles.staleBanner}>
            <IconZap size={16} />
            Расписание изменилось — пересчитать рекомендации?
            <button className={styles.staleBtn} onClick={generateRecommendations} disabled={generating}>
              Пересчитать
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <RecommendationsSkeleton />
        ) : items.length === 0 ? (
          <EmptyState onGenerate={generateRecommendations} disabled={generating} />
        ) : (
          <div className={styles.list}>
            {groupedItems.map((group) => {
              const cfg = getTypeConfig(group.type);
              return (
                <section key={group.type} className={styles.groupSection}>
                  <div className={styles.groupHeader}>
                    <span className={styles.groupAccent} style={{ background: cfg.accent }} />
                    <span>{cfg.label}</span>
                    <span className={styles.groupCount}>{group.items.length}</span>
                  </div>
                  <div className={styles.groupCards}>
                    {group.items.map((item) => (
                      <RecCard
                        key={item.id}
                        item={item}
                        stale={stale}
                        applyingId={applyingId}
                        restoringId={restoringId}
                        rollbackSnapshotId={rollbackSnapshotByRecommendation[item.id] ?? null}
                        onApply={applyRecommendation}
                        onRestore={restoreRecommendation}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
    </>
  );
}

// ─── Generate button (3 states) ────────────────────────────────────────────

function GenButton({ state, onClick, disabled, fullWidth }: { state: 'default' | 'loading' | 'success'; onClick: () => void; disabled: boolean; fullWidth?: boolean }) {
  const cls = `${styles.genBtn}${fullWidth ? ' ' + styles.genBtnFullWidth : ''}`;
  if (state === 'loading') {
    return (
      <button className={`${cls} ${styles.genBtnLoading}`} disabled>
        <IconSpinner size={15} />
        Анализируем…
      </button>
    );
  }
  if (state === 'success') {
    return (
      <button className={`${cls} ${styles.genBtnSuccess}`} disabled>
        <IconCheckCircle size={15} />
        Готово!
      </button>
    );
  }
  return (
    <button className={cls} onClick={onClick} disabled={disabled}>
      <IconZap size={15} />
      Сформировать рекомендации
    </button>
  );
}

// ─── Recommendation card ────────────────────────────────────────────────────

function RecCard({
  item,
  stale,
  applyingId,
  restoringId,
  rollbackSnapshotId,
  onApply,
  onRestore,
}: {
  item: Recommendation;
  stale: boolean;
  applyingId: string | null;
  restoringId: string | null;
  rollbackSnapshotId: string | null;
  onApply: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const tc = getTypeConfig(item.type);
  const pc = PRIORITY_CONFIG[item.priority] ?? PRIORITY_CONFIG[2];
  const isApplying = applyingId === item.id;
  const loadDelta = item.impact.weekLoadAfter - item.impact.weekLoadBefore;
  const conflictDelta = item.impact.conflictsAfter - item.impact.conflictsBefore;
  const primaryDay = formatDay(item.impact.primaryDayDate);
  const secondaryDay = formatDay(item.impact.secondaryDayDate);
  const status = getRecommendationStatus(item, stale);
  const statusCfg = STATUS_CONFIG[status];

  // Ячейки с метриками влияния рекомендации
  type MetricDef = { label: string; value?: string; from?: string; to?: string; toColor?: string };
  const metrics: MetricDef[] = [];

  metrics.push({
    label: 'Нагрузка недели',
    from: `${item.impact.weekLoadBefore}%`,
    to: `${item.impact.weekLoadAfter}%`,
    toColor: loadDelta < 0 ? 'var(--success)' : loadDelta > 0 ? 'var(--error)' : 'var(--text)',
  });

  if (item.impact.movedMinutes > 0) {
    metrics.push({ label: 'Переносится', value: formatMinutes(item.impact.movedMinutes) });
  }

  if (item.impact.freedMinutes > 0) {
    metrics.push({ label: 'Освобождается', value: formatMinutes(item.impact.freedMinutes) });
  }

  metrics.push({
    label: 'Конфликты',
    from: String(item.impact.conflictsBefore),
    to: String(item.impact.conflictsAfter),
    toColor: conflictDelta < 0 ? 'var(--success)' : conflictDelta > 0 ? 'var(--error)' : 'var(--text)',
  });

  if (primaryDay) {
    metrics.push({
      label: primaryDay,
      from: `${item.impact.primaryDayLoadBefore ?? 0}%`,
      to: `${item.impact.primaryDayLoadAfter ?? 0}%`,
      toColor: (item.impact.primaryDayLoadAfter ?? 0) < (item.impact.primaryDayLoadBefore ?? 0) ? 'var(--success)' : 'var(--error)',
    });
  }

  if (secondaryDay) {
    metrics.push({
      label: secondaryDay,
      from: `${item.impact.secondaryDayLoadBefore ?? 0}%`,
      to: `${item.impact.secondaryDayLoadAfter ?? 0}%`,
      toColor: (item.impact.secondaryDayLoadAfter ?? 0) < (item.impact.secondaryDayLoadBefore ?? 0) ? 'var(--success)' : 'var(--error)',
    });
  }

  return (
    <div
      className={`${styles.card} ${item.status ? styles.cardApplied : ''}`}
      style={{ '--accent': tc.accent } as React.CSSProperties}
    >
      {/* Left accent bar */}
      <div className={styles.accentBar} />

      {/* Header */}
      <div className={styles.cardHead}>
        <div className={styles.cardMeta}>
          <span className={styles.typeBadge} style={{ background: tc.bg, color: tc.text, border: `1px solid ${tc.border}` }}>
            {tc.label}
          </span>
          <span className={styles.priorityBadge} style={{ background: pc.bg, color: pc.text }}>
            {pc.label}
          </span>
          {item.targetDate && (
            <span className={styles.dateBadge}>
              <IconCalendar size={11} />
              {formatDay(item.targetDate)}
            </span>
          )}
          <span className={`${styles.statusBadge} ${styles[statusCfg.className]}`}>{statusCfg.label}</span>
        </div>

        {item.status ? (
          <div className={styles.appliedActions}>
            <div className={styles.appliedPill}>
              <IconCheck size={13} />
              Применено
            </div>
            {rollbackSnapshotId && (
              <button className={styles.restoreBtn} onClick={() => onRestore(item.id)} disabled={restoringId === item.id}>
                {restoringId === item.id ? 'Восстановление…' : 'Восстановить версию расписания'}
              </button>
            )}
          </div>
        ) : isApplying ? (
          <button className={`${styles.applyBtn} ${styles.applyBtnLoading}`} disabled>
            <IconSpinner size={14} />
            Применение…
          </button>
        ) : (
          <button className={styles.applyBtn} onClick={() => onApply(item.id)}>
            {getApplyLabel(item)}
            <IconArrowRight size={14} />
          </button>
        )}
      </div>

      {/* Body */}
      <div className={`${styles.cardTitle} ${item.status ? styles.dimmed : ''}`}>
        {item.title}
      </div>
      <div className={`${styles.cardDesc} ${item.status ? styles.dimmed : ''}`}>
        {item.description}
      </div>
      <div className={`${styles.cardReason} ${item.status ? styles.dimmed : ''}`}>
        <IconInfo size={13} />
        <span><strong>Почему:</strong> {buildConcreteReason(item)}</span>
      </div>

      <RecommendationPreview item={item} />

      {/* Impact strip */}
      <div className={`${styles.impactStrip} ${item.status ? styles.dimmed : ''}`}>
        <div className={styles.impactStripLabel}>Прогноз эффекта</div>
        <div className={styles.impactCells}>
          {metrics.map((m, i) => (
            <div key={i} className={`${styles.impactCell} ${i === metrics.length - 1 ? styles.impactCellLast : ''}`}>
              {m.from !== undefined ? (
                <div className={styles.impactArrow}>
                  <span>{m.from}</span>
                  <IconArrowRight size={12} />
                  <span style={{ color: m.toColor ?? 'var(--text)' }}>{m.to}</span>
                </div>
              ) : (
                <div className={styles.impactValue}>{m.value}</div>
              )}
              <div className={styles.impactLabel}>{m.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Affected tasks */}
      {item.affectedTasks.length > 0 && (
        <div className={`${styles.affected} ${item.status ? styles.dimmed : ''}`}>
          <div className={styles.affectedHeader}>
            <div className={styles.affectedTitle}>Затронутые задачи</div>
            <span className={styles.affectedCount}>{item.affectedTasks.length}</span>
          </div>
          <div className={styles.affectedScroll}>
            {item.affectedTasks.map((task) => {
              const dotColor = task.priority === 3 ? 'var(--error)' : task.priority === 2 ? 'var(--warning)' : 'var(--text-muted)';
              return (
                <div key={`${item.id}-${task.taskId}`} className={styles.taskChip}>
                  <div className={styles.taskChipHead}>
                    <span className={styles.taskChipDot} style={{ background: dotColor }} />
                    <span className={styles.taskChipName}>{task.title}</span>
                  </div>
                  <div className={styles.taskChipMeta}>
                    <IconClock size={11} />
                    <span>{formatMinutes(task.durationMin)}</span>
                    {task.currentStart && task.currentEnd && (
                      <>
                        <span className={styles.taskChipSep}>·</span>
                        <span>
                          {new Date(task.currentStart).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                          {' – '}
                          {new Date(task.currentEnd).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}


function RecommendationPreview({ item, compact }: { item: Recommendation; compact?: boolean }) {
  if (item.affectedTasks.length === 0) {
    let msg: string;
    if (item.type === 'split_task') {
      msg = 'При применении будет включена автоматическая разбивка задачи на части — алгоритм планирования сможет разместить её в расписании несколькими блоками.';
    } else if (item.type === 'add_buffer') {
      msg = 'При нажатии откроется планировщик с формой создания блока «Личное время». Добавьте регулярное время для отдыха — это снизит усталость и повысит продуктивность.';
    } else if (item.type === 'reduce_load') {
      msg = 'При нажатии откроется планировщик на перегруженный день. Перенесите часть задач на другой день вручную, чтобы снизить нагрузку.';
    } else if (item.type === 'reschedule_day' && item.taskId) {
      msg = 'При нажатии откроется карточка задачи для редактирования. Измените дедлайн или сократите длительность — тогда алгоритм сможет вписать задачу в расписание.';
    } else {
      msg = 'Автоматическое изменение не предусмотрено. Карточка объясняет проблему и возможное направление решения.';
    }
    return (
      <div className={`${styles.previewBox} ${compact ? styles.previewBoxCompact : ''}`}>
        <div className={styles.previewEmpty}>{msg}</div>
      </div>
    );
  }

  return (
    <div className={`${styles.previewBox} ${compact ? styles.previewBoxCompact : ''}`}>
      <div className={styles.previewHeader}>
        <span>Предпросмотр</span>
        <span>{item.affectedTasks.length} задач</span>
      </div>
      <div className={styles.previewGrid}>
        <div className={styles.previewColumn}>
          <div className={styles.previewColumnTitle}>Сейчас</div>
          {item.affectedTasks.map((task) => (
            <PreviewTask key={`before-${item.id}-${task.taskId}`} task={task} mode="before" />
          ))}
        </div>
        <div className={styles.previewColumn}>
          <div className={styles.previewColumnTitle}>После</div>
          {item.affectedTasks.map((task) => (
            <PreviewTask key={`after-${item.id}-${task.taskId}`} task={task} mode="after" />
          ))}
        </div>
      </div>
    </div>
  );
}

function PreviewTask({ task, mode }: { task: Recommendation['affectedTasks'][number]; mode: 'before' | 'after' }) {
  const start = mode === 'before' ? task.currentStart : task.proposedStart;
  const end = mode === 'before' ? task.currentEnd : task.proposedEnd;
  const time = formatTimeRange(start, end);
  const isMoved = task.currentStart !== task.proposedStart || task.currentEnd !== task.proposedEnd;
  const dotColor = task.priority === 3 ? 'var(--error)' : task.priority === 2 ? 'var(--warning)' : 'var(--text-muted)';

  return (
    <div className={`${styles.previewTask} ${isMoved ? styles.previewTaskMoved : ''}`}>
      <span className={styles.previewTaskDot} style={{ background: dotColor }} />
      <div className={styles.previewTaskMain}>
        <strong>{task.title}</strong>
        <span>{time} · {formatMinutes(task.durationMin)}</span>
      </div>
    </div>
  );
}

// ─── Empty state ────────────────────────────────────────────────────────────

function EmptyState({ onGenerate, disabled }: { onGenerate: () => void; disabled: boolean }) {
  return (
    <div className={styles.emptyState}>
      <div className={styles.emptyIconCircle}>
        <IconSparkles size={64} />
      </div>
      <div className={styles.emptyTitle}>Рекомендаций пока нет</div>
      <div className={styles.emptyText}>
        Персональные рекомендации на основе анализа расписания — система найдёт конфликты, перегруженные дни и предложит конкретные улучшения с прогнозом эффекта.
      </div>
      <div className={styles.emptyHint}>Выберите диапазон дат и нажмите «Сформировать»</div>
      <button className={`${styles.genBtn} ${styles.genBtnTall}`} onClick={onGenerate} disabled={disabled}>
        <IconZap size={18} />
        Сформировать рекомендации
      </button>
    </div>
  );
}

// ─── Skeleton ───────────────────────────────────────────────────────────────

function RecommendationsSkeleton() {
  const card = (
    <div className={styles.skelCard}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <Sk w={110} h={26} radius={20} />
        <Sk w={88} h={26} radius={20} />
        <Sk w={96} h={26} radius={20} />
      </div>
      <Sk w="60%" h={18} />
      <div style={{ height: 8 }} />
      <Sk w="85%" h={13} />
      <Sk w="70%" h={13} />
      <div className={styles.skelMetrics}>
        <Sk w={60} h={40} />
        <Sk w={60} h={40} />
        <Sk w={60} h={40} />
      </div>
    </div>
  );
  return (
    <div className={styles.list}>
      {card}{card}{card}
    </div>
  );
}

// ─── Icons ──────────────────────────────────────────────────────────────────

function IconZap({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function IconSparkles({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
    </svg>
  );
}

function IconArrowRight({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

function IconCheckCircle({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function IconXCircle({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
  );
}

function IconCheck({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function IconCalendar({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function IconInfo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function IconClock({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function IconSpinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'lineup-spin 0.8s linear infinite' }}>
      <line x1="12" y1="2" x2="12" y2="6" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
      <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
      <line x1="2" y1="12" x2="6" y2="12" />
      <line x1="18" y1="12" x2="22" y2="12" />
      <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
      <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
    </svg>
  );
}

function IconRefresh({ size = 16, spinning }: { size?: number; spinning?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={spinning ? { animation: 'lineup-spin 0.8s linear infinite' } : undefined}>
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  );
}
