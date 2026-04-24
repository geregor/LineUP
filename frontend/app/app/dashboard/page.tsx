'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { ScheduleEntry, Task, WeeklyAnalytics } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import styles from './page.module.scss';

function fmtMinutes(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h}ч`;
  return `${h}ч ${m}мин`;
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function startOfWeek(d: Date) {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diff);
  mon.setHours(0, 0, 0, 0);
  return mon;
}

const ENTRY_COLORS: Record<string, { bg: string; accent: string; light?: boolean }> = {
  task:       { bg: '#5B6CF9', accent: '#4454D8' },
  time_block: { bg: '#8B5CF6', accent: '#7C3AED' },
  buffer:     { bg: '#E5E7EB', accent: '#D1D5DB', light: true },
  break:      { bg: '#E5E7EB', accent: '#D1D5DB', light: true },
};

const PRIORITY_COLORS: Record<number, string> = { 1: '#E53E3E', 2: '#D97706', 3: '#38A169' };
const DAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const START_H = 6;
const END_H = 22;
const ROW_H = 52;

function SummaryCard({ icon, bg, fg, title, value, sub, progress }: {
  icon: React.ReactNode; bg: string; fg: string;
  title: string; value: string; sub: string; progress?: number;
}) {
  return (
    <div className={styles.summaryCard}>
      <div className={styles.summaryIcon} style={{ background: bg }}>
        <span style={{ color: fg, display: 'flex' }}>{icon}</span>
      </div>
      <div className={styles.summaryLabel}>{title}</div>
      <div className={styles.summaryValue}>{value}</div>
      <div className={styles.summarySub}>{sub}</div>
      {progress != null && (
        <div className={styles.summaryBar}>
          <div className={styles.summaryBarFill} style={{
            width: `${progress}%`,
            background: progress > 80 ? 'var(--error)' : progress > 60 ? 'var(--warning)' : 'var(--primary)',
          }}/>
        </div>
      )}
    </div>
  );
}

function CalendarBlock({ entry, top, height }: { entry: ScheduleEntry; top: number; height: number }) {
  const tone = ENTRY_COLORS[entry.entryType] ?? ENTRY_COLORS.task;
  const textColor = tone.light ? '#374151' : '#fff';
  const h = Math.max(20, height - 2);
  return (
    <div className={styles.calBlock} style={{
      top: top + 1, height: h,
      background: tone.bg,
      borderLeft: `3px solid ${tone.accent}`,
      outline: tone.light ? `1px dashed ${tone.accent}` : undefined,
    }}>
      {h >= 28 && (
        <div className={styles.calBlockTitle} style={{ color: textColor }}>
          {entry.entryType === 'task' ? 'Задача' : 'Блок'}
        </div>
      )}
      {h >= 44 && (
        <div className={styles.calBlockTime} style={{ color: tone.light ? '#6B7280' : 'rgba(255,255,255,0.75)' }}>
          {fmtTime(entry.startTime)}–{fmtTime(entry.endTime)}
        </div>
      )}
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const prioColor = PRIORITY_COLORS[task.priority] ?? '#A3A3A3';
  const statusLabel = task.status === 'done' ? 'Выполнено' : task.status === 'in_progress' ? 'В работе' : 'Ожидает';
  const statusColor = task.status === 'done' ? '#38A169' : task.status === 'in_progress' ? '#5B6CF9' : '#D97706';
  const deadline = task.deadline ? new Date(task.deadline).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : null;
  return (
    <div className={styles.taskCard}>
      <div className={styles.taskCardTop}>
        <div className={styles.taskDot} style={{ background: prioColor }}/>
        {deadline && <span className={styles.taskDeadline}>до {deadline}</span>}
      </div>
      <div className={styles.taskTitle}>{task.title}</div>
      <div className={styles.taskMeta}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
        {fmtMinutes(task.durationMin)}
      </div>
      <span className={styles.taskStatus} style={{ color: statusColor, background: statusColor + '18' }}>
        {statusLabel}
      </span>
    </div>
  );
}

export default function DashboardPage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { scheduleApi, analyticsApi, tasksApi } = useApiFactory();
  const useCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);

  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [analytics, setAnalytics] = useState<WeeklyAnalytics | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildMsg, setRebuildMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const now = useMemo(() => new Date(), []);
  const weekStart = useMemo(() => startOfWeek(now), [now]);
  const from = useMemo(() => weekStart.toISOString(), [weekStart]);
  const to = useMemo(() => {
    const d = new Date(weekStart); d.setDate(d.getDate() + 7); return d.toISOString();
  }, [weekStart]);

  // Redirect to onboarding if not yet completed
  useEffect(() => {
    if (!authorized) return;
    if (!AuthStore.isOnboarded()) {
      router.replace('/onboarding');
    }
  }, [authorized, router]);

  useEffect(() => {
    if (!authorized || !AuthStore.isOnboarded()) return;
    void Promise.all([
      useCase.getWeek(from, to).then((r) => setEntries(r.entries)).catch(() => null),
      analyticsApi.getWeeklySummary(from, to).then(setAnalytics).catch(() => null),
      tasksApi.list().then((r) => setTasks(r.items)).catch(() => null),
    ]).finally(() => setLoading(false));
  }, [authorized, from, to, useCase, analyticsApi, tasksApi]);

  async function handleRebuild() {
    setRebuilding(true); setRebuildMsg(null);
    try {
      const res = await useCase.rebuild(from, to, 'compress', 30);
      setRebuildMsg(`Готово: ${res.updatedEntries} записей, пропущено ${res.skippedTasks}`);
      const refreshed = await useCase.getWeek(from, to);
      setEntries(refreshed.entries);
    } catch { setRebuildMsg('Ошибка перестроения'); }
    finally { setRebuilding(false); }
  }

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d;
  });
  const todayIdx = (() => { const d = now.getDay(); return d === 0 ? 6 : d - 1; })();
  const nowH = now.getHours() + now.getMinutes() / 60;

  function entriesForDay(dayDate: Date) {
    return entries.filter((e) => {
      const d = new Date(e.startTime);
      return d.getFullYear() === dayDate.getFullYear() && d.getMonth() === dayDate.getMonth() && d.getDate() === dayDate.getDate();
    });
  }

  function entryPos(e: ScheduleEntry) {
    const s = new Date(e.startTime); const en = new Date(e.endTime);
    const sH = s.getHours() + s.getMinutes() / 60;
    const eH = en.getHours() + en.getMinutes() / 60;
    return {
      top: (Math.max(sH, START_H) - START_H) * ROW_H,
      height: (Math.min(eH, END_H) - Math.max(sH, START_H)) * ROW_H,
    };
  }

  if (!authorized || loading) return <DashboardSkeleton />;

  const loadIndex = analytics?.loadIndex ?? Math.min(100, entries.length * 6);
  const freeMin = analytics?.freeMinutes ?? 0;
  const dayLoads = analytics?.days ?? [];

  const busiestDayLabel = (() => {
    if (!analytics?.busiestDay) return '—';
    return new Date(analytics.busiestDay).toLocaleDateString('ru-RU', { weekday: 'long' });
  })();
  const busiestLoad = analytics ? Math.max(...(analytics.days ?? []).map((d) => d.loadIndex), 0) : 0;

  const unplaced = tasks.filter((t) => t.status === 'pending' && t.scheduledMinutes === 0).slice(0, 5);
  const upcoming = tasks
    .filter((t) => t.status !== 'done' && t.status !== 'cancelled')
    .sort((a, b) => (!a.deadline ? 1 : !b.deadline ? -1 : new Date(a.deadline).getTime() - new Date(b.deadline).getTime()))
    .slice(0, 6);

  return (
    <div className={styles.page}>
      {/* Summary */}
      <div className={styles.summaryRow}>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>}
          bg="var(--primary-tint)" fg="var(--primary)" title="Загруженность недели"
          value={`${loadIndex}%`} sub="Нагрузка на текущую неделю" progress={loadIndex}/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>}
          bg="#ECFDF5" fg="#38A169" title="Свободное время"
          value={freeMin > 0 ? fmtMinutes(freeMin) : '—'} sub="На этой неделе"/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>}
          bg="#FFFBEB" fg="#D97706" title="Задач на неделе"
          value={String(tasks.filter((t) => t.status !== 'cancelled').length)}
          sub={`${tasks.filter((t) => t.status === 'done').length} выполнено · ${tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress').length} в процессе`}/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>}
          bg="#FFF5F5" fg="#E53E3E" title="Самый загруженный день"
          value={busiestDayLabel} sub={busiestLoad > 0 ? `${busiestLoad}% загруженность` : 'Нет данных'}/>
      </div>

      {/* Calendar + unplaced */}
      <div className={styles.calRow}>
        <div className={styles.calCard}>
          {/* Day headers */}
          <div className={styles.calHeader}>
            <div className={styles.calTimeGutter}/>
            {weekDays.map((d, i) => (
              <div key={i} className={styles.calDayHead}>
                <div className={styles.calDayName}>{DAY_LABELS[i]}</div>
                <div className={`${styles.calDayNum}${i === todayIdx ? ' ' + styles.calDayNumToday : ''}`}>{d.getDate()}</div>
              </div>
            ))}
          </div>

          {/* Scrollable grid */}
          <div className={styles.calGridWrap}>
            <div className={styles.calGrid}>
              <div className={styles.calTimeGutter}>
                {Array.from({ length: END_H - START_H }).map((_, i) => (
                  <div key={i} className={styles.calHourLabel} style={{ height: ROW_H }}>
                    {String(START_H + i).padStart(2, '0')}:00
                  </div>
                ))}
              </div>
              {weekDays.map((d, di) => (
                <div key={di} className={`${styles.calDayCol}${di === todayIdx ? ' ' + styles.calDayColToday : ''}`}
                  style={{ height: (END_H - START_H) * ROW_H }}>
                  {Array.from({ length: END_H - START_H }).map((_, hi) => (
                    <div key={hi} className={`${styles.calHourRow}${hi % 2 === 1 ? ' ' + styles.calHourRowAlt : ''}`} style={{ height: ROW_H }}/>
                  ))}
                  {entriesForDay(d).map((e) => {
                    const { top, height } = entryPos(e);
                    return height > 0 ? <CalendarBlock key={e.id} entry={e} top={top} height={height}/> : null;
                  })}
                  {di === todayIdx && nowH >= START_H && nowH <= END_H && (
                    <div className={styles.nowLine} style={{ top: (nowH - START_H) * ROW_H }}>
                      <div className={styles.nowDot}/>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Load bars */}
          <div className={styles.loadBars}>
            <div className={styles.calTimeGutter}/>
            {weekDays.map((_, i) => {
              const load = dayLoads[i]?.loadIndex ?? 0;
              const hot = load > 80;
              return (
                <div key={i} className={styles.loadBarWrap}>
                  <div className={styles.loadBarTrack}>
                    <div className={styles.loadBarFill} style={{
                      height: `${load}%`,
                      background: hot ? 'var(--error)' : 'linear-gradient(180deg,#818BFA,#5B6CF9)',
                    }}/>
                  </div>
                  {load > 0 && <span className={styles.loadBarPct} style={{ color: hot ? 'var(--error)' : 'var(--primary)' }}>{load}%</span>}
                </div>
              );
            })}
          </div>
        </div>

        {/* Unplaced */}
        <div className={styles.unplacedCard}>
          <div className={styles.unplacedHeader}>
            <span className={styles.unplacedTitle}>Не запланировано</span>
            <span className={styles.unplacedBadge}>{unplaced.length}</span>
          </div>
          {unplaced.length === 0
            ? <div className={styles.unplacedEmpty}>Все задачи запланированы ✓</div>
            : unplaced.map((t) => (
              <div key={t.id} className={styles.unplacedItem}>
                <div className={styles.unplacedDot} style={{ background: PRIORITY_COLORS[t.priority] ?? '#A3A3A3' }}/>
                <div className={styles.unplacedInfo}>
                  <div className={styles.unplacedName}>{t.title}</div>
                  <span className={styles.unplacedDur}>{fmtMinutes(t.durationMin)}</span>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ flexShrink: 0, color: 'var(--text-muted)' }}><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>
              </div>
            ))
          }
        </div>
      </div>

      {/* Rebuild */}
      <div className={styles.rebuildStrip}>
        <button className={styles.rebuildBtn} onClick={() => void handleRebuild()} disabled={rebuilding}>
          {rebuilding
            ? <><svg width="16" height="16" viewBox="0 0 24 24" style={{ animation: 'lineup-spin 0.8s linear infinite', flexShrink: 0 }}><circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="3"/><path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></svg>Перестраиваем...</>
            : <><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>Перестроить расписание</>}
        </button>
        {rebuildMsg && <span className={styles.rebuildMsg}>{rebuildMsg}</span>}
      </div>

      {/* Upcoming */}
      {upcoming.length > 0 && (
        <div className={styles.upcomingSection}>
          <div className={styles.upcomingHeader}>
            <span className={styles.upcomingSectionTitle}>Ближайшие задачи</span>
            <Link className={styles.upcomingSeeAll} href="/app/planner">Смотреть все →</Link>
          </div>
          <div className={styles.upcomingRow}>
            {upcoming.map((t) => <TaskCard key={t.id} task={t}/>)}
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  const card = (
    <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '20px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minWidth: 160 }}>
      <Sk w={44} h={44} radius={12} />
      <Sk w="55%" h={12} />
      <Sk w="40%" h={22} radius={8} />
      <Sk w="70%" h={11} />
      <Sk h={4} radius={4} style={{ marginTop: 4 }} />
    </div>
  );
  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {card}{card}{card}{card}
      </div>
      <div style={{ display: 'flex', gap: 16 }}>
        <div style={{ flex: 3, background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '16px', minHeight: 400 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Sk h={12} w="60%" style={{ margin: '0 auto' }} />
                <Sk h={18} w={28} radius={14} style={{ margin: '0 auto' }} />
                <Sk h={52} radius={6} />
                <Sk h={36} radius={6} />
                <Sk h={68} radius={6} />
              </div>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '16px', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 180 }}>
          <Sk w="60%" h={14} />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sk w={8} h={8} radius={4} style={{ flexShrink: 0 }} />
              <Sk h={12} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
