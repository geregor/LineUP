'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { GoogleCalendarUseCase } from '@/use-cases/google-calendar-use-case';
import { RecommendationsUseCase } from '@/use-cases/recommendations-use-case';
import { GoogleCalendarStatus, Recommendation, ScheduleEntry, ScheduleSnapshot, Task, TimeBlock, User, WeeklyAnalytics } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import styles from './page.module.scss';

const WEEK_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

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

function fmtDateTime(iso: string | null) {
  if (!iso) return 'ещё не выполнялась';
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

const SNAPSHOT_LABELS: Record<string, string> = {
  dashboard_manual_snapshot: 'Ручное сохранение',
};

function describeSnapshot(action: string) {
  return SNAPSHOT_LABELS[action] ?? action;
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

const PRIORITY_COLORS: Record<number, string> = { 3: '#E53E3E', 2: '#D97706', 1: '#718096' };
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
  const isBlock = entry.entryType === 'time_block';
  const h = Math.max(20, height - 2);
  return (
    <div className={`${styles.calBlock}${isBlock ? ' ' + styles.calBlockStatic : ''}`} style={{
      top: top + 1, height: h,
      background: isBlock ? `${tone.bg}18` : tone.bg,
      border: isBlock ? `2px dashed ${tone.accent}` : undefined,
      borderLeft: isBlock ? `2px dashed ${tone.accent}` : `3px solid ${tone.accent}`,
      outline: tone.light ? `1px dashed ${tone.accent}` : undefined,
    }}>
      {h >= 28 && (
        <div className={styles.calBlockTitle} style={{ color: isBlock ? tone.accent : tone.light ? '#374151' : '#fff' }}>
          {isBlock ? 'Блок' : 'Задача'}
        </div>
      )}
      {h >= 44 && (
        <div className={styles.calBlockTime} style={{ color: isBlock ? tone.accent : tone.light ? '#6B7280' : 'rgba(255,255,255,0.75)' }}>
          {fmtTime(entry.startTime)}–{fmtTime(entry.endTime)}
        </div>
      )}
    </div>
  );
}

function TaskCard({ task, scheduleEntry }: { task: Task; scheduleEntry?: ScheduleEntry }) {
  const prioColor = PRIORITY_COLORS[task.priority] ?? '#A3A3A3';
  const statusLabel = task.status === 'done'
    ? 'Выполнено'
    : task.status === 'in_progress'
      ? 'В работе'
      : task.status === 'scheduled'
        ? 'Запланирована'
        : 'Ожидает';
  const statusColor = task.status === 'done'
    ? '#38A169'
    : task.status === 'in_progress' || task.status === 'scheduled'
      ? '#5B6CF9'
      : '#D97706';
  const deadline = task.deadline ? new Date(task.deadline).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : null;
  const scheduledAt = scheduleEntry
    ? `${new Date(scheduleEntry.startTime).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} · ${fmtTime(scheduleEntry.startTime)}`
    : null;
  return (
    <div className={styles.taskCard}>
      <div className={styles.taskCardTop}>
        <div className={styles.taskDot} style={{ background: prioColor }}/>
        <span className={styles.taskDeadline}>
          {scheduledAt ? `в расписании ${scheduledAt}` : deadline ? `до ${deadline}` : 'без даты'}
        </span>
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

function currentOrNextEntry(entries: ScheduleEntry[], now: Date) {
  const sorted = [...entries].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const current = sorted.find((entry) => new Date(entry.startTime) <= now && new Date(entry.endTime) > now);
  if (current) return { kind: 'current' as const, entry: current };
  const next = sorted.find((entry) => new Date(entry.startTime) > now);
  if (next) return { kind: 'next' as const, entry: next };
  return null;
}

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Доброе утро,';
  if (h >= 12 && h < 18) return 'Добрый день,';
  if (h >= 18 && h < 23) return 'Добрый вечер,';
  return 'Доброй ночи,';
}

function todayLabel() {
  return new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function MobileDashboard({
  weekDays, todayIdx, dayLoads, tasks, entries, recommendations, calendarStatus, snapshotsCount,
  timeBlocks,
  onRebuild, onSaveSnapshot, onRestoreSnapshot, onSyncCalendar,
  rebuilding, savingSnapshot, restoringSnapshot, syncingCalendar, rebuildMsg, userName,
}: {
  weekDays: Date[]; todayIdx: number;
  dayLoads: { loadIndex: number }[];
  tasks: Task[]; entries: ScheduleEntry[];
  timeBlocks: TimeBlock[];
  recommendations: Recommendation[];
  calendarStatus: GoogleCalendarStatus | null;
  snapshotsCount: number;
  onRebuild: () => void;
  onSaveSnapshot: () => void;
  onRestoreSnapshot: () => void;
  onSyncCalendar: () => void;
  rebuilding: boolean;
  savingSnapshot: boolean;
  restoringSnapshot: boolean;
  syncingCalendar: boolean;
  rebuildMsg: string | null;
  userName: string;
}) {
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastIsError, setToastIsError] = useState(false);
  const [selectedDayIdx, setSelectedDayIdx] = useState(todayIdx);

  useEffect(() => {
    if (!rebuildMsg) return;
    setToastMsg(rebuildMsg);
    setToastIsError(rebuildMsg.startsWith('Ошибка'));
    setToastVisible(true);
    const t = setTimeout(() => setToastVisible(false), 4000);
    return () => clearTimeout(t);
  }, [rebuildMsg]);

  const today = weekDays[selectedDayIdx];
  const todayEntries = today ? entries.filter((e) => {
    const d = new Date(e.startTime);
    return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  }).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()) : [];

  const todayLoad = dayLoads[selectedDayIdx]?.loadIndex ?? 0;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const activeTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
  const todayScheduledCount = todayEntries.filter((e) => e.entryType === 'task').length;
  const unplacedTasks = tasks.filter((t) => t.status === 'pending' && t.scheduledMinutes === 0);
  const currentState = currentOrNextEntry(entries, new Date());
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const timeBlockById = new Map(timeBlocks.map((block) => [block.id, block]));
  const currentTask = currentState?.entry.taskId ? taskById.get(currentState.entry.taskId) : null;
  const currentTimeBlock = currentState?.entry.timeBlockId ? timeBlockById.get(currentState.entry.timeBlockId) : null;
  const activeRecommendations = recommendations.filter((r) => !r.status).slice(0, 2);

  // Приближённый расчёт свободного времени: 8-часовой рабочий день минус занятые записи
  const busyMin = todayEntries.reduce((sum, e) => {
    const diff = (new Date(e.endTime).getTime() - new Date(e.startTime).getTime()) / 60000;
    return sum + diff;
  }, 0);
  const freeMinToday = Math.max(0, 480 - busyMin);

  const ENTRY_TYPE_COLOR: Record<string, string> = {
    task: 'var(--primary)', time_block: '#8B5CF6', buffer: '#9CA3AF', break: '#9CA3AF',
  };

  return (
    <div className={styles.mobilePage}>
      <section className={styles.mobileHero}>
        <div className={styles.mobileHeroTop}>
          <div>
            <div className={styles.mobileGreetingLine}>{greeting()}</div>
            <div className={styles.mobileGreetingName}>{userName}</div>
            <div className={styles.mobileGreetingSub}>{todayLabel()}</div>
          </div>
          <div className={styles.mobileHeroLoad}>
            <span>{todayLoad}%</span>
            <small>день</small>
          </div>
        </div>

        <div className={styles.mobileNowCard}>
          <span className={styles.mobileNowLabel}>{currentState?.kind === 'current' ? 'Сейчас' : 'Дальше'}</span>
          <strong>{currentTask?.title ?? currentTimeBlock?.title ?? (currentState ? 'Блок времени' : 'Свободное окно')}</strong>
          <span>
            {currentState
              ? `${fmtTime(currentState.entry.startTime)}-${fmtTime(currentState.entry.endTime)}`
              : 'Можно добавить задачу или сжать расписание'}
          </span>
        </div>

        <div className={styles.mobileHeroActions}>
          <button type="button" onClick={onRebuild} disabled={rebuilding}>
            {rebuilding ? 'Сжимаем...' : 'Сжать'}
          </button>
          <Link href="/app/tasks">Задача</Link>
          <Link href="/app/time-blocks">Блок</Link>
        </div>
      </section>

      <div className={styles.mobileStatusGrid}>
        <div className={styles.mobileStatusCard}>
          <span>Проблемы</span>
          <strong>{unplacedTasks.length}</strong>
          <small>{unplacedTasks.length > 0 ? 'не размещено' : 'всё встроено'}</small>
        </div>
        <div className={styles.mobileStatusCard}>
          <span>Google</span>
          <strong className={calendarStatus?.connected ? styles.mobileGoogleOn : styles.mobileGoogleOff}>
            {calendarStatus?.connected ? 'ON' : 'OFF'}
          </strong>
          <small>{calendarStatus?.connected ? fmtDateTime(calendarStatus.lastSyncedAt) : 'не подключён'}</small>
        </div>
        <div className={styles.mobileStatusCard}>
          <span>Версии</span>
          <strong>{snapshotsCount}</strong>
          <small>версий</small>
        </div>
      </div>

      <div className={styles.mobileQuickRow}>
        <Link href="/app/recommendations">Советы</Link>
        <button type="button" onClick={onSaveSnapshot} disabled={savingSnapshot}>{savingSnapshot ? 'Сохраняем...' : 'Сохранить версию'}</button>
        <button type="button" onClick={onRestoreSnapshot} disabled={restoringSnapshot || snapshotsCount === 0}>{restoringSnapshot ? 'Восстановление...' : 'Восстановить'}</button>
        {calendarStatus?.connected && (
          <button type="button" onClick={onSyncCalendar} disabled={syncingCalendar}>
            {syncingCalendar ? 'Синхронизируем...' : 'Синхронизация Google'}
          </button>
        )}
      </div>

      {/* Week scroller */}
      <div className={styles.mobileSectionLabel}>
        Эта неделя
        <Link href="/app/analytics" className={styles.mobileSectionAction}>Аналитика →</Link>
      </div>
      <div className={styles.mobileWeekScroller}>
        {weekDays.map((d, i) => {
          const load = dayLoads[i]?.loadIndex ?? 0;
          const isSelected = i === selectedDayIdx;
          const isToday = i === todayIdx;
          const isOver = load > 100;
          return (
            <button
              key={i}
              className={`${styles.mobileWeekDay}${isSelected ? ' ' + styles.mobileWeekDayActive : ''}`}
              onClick={() => setSelectedDayIdx(i)}
            >
              <div className={`${styles.mobileWeekDayName}${isSelected ? ' ' + styles.mobileWeekDayNameActive : ''}${isToday && !isSelected ? ' ' + styles.mobileWeekDayNameToday : ''}`}>
                {WEEK_SHORT[i]}
              </div>
              <div className={`${styles.mobileWeekDayNum}${isToday && !isSelected ? ' ' + styles.mobileWeekDayNumToday : ''}`}>{d.getDate()}</div>
              <div className={[
                styles.mobileWeekDayLoad,
                isSelected ? styles.mobileWeekDayLoadActive : isOver ? styles.mobileWeekDayLoadOver : '',
              ].filter(Boolean).join(' ')}>
                {load}%
              </div>
              <div className={styles.mobileWeekDayBar}>
                <div className={styles.mobileWeekDayBarFill} style={{
                  width: `${Math.min(load, 100)}%`,
                  background: isSelected ? '#fff' : isOver ? 'var(--error)' : load > 90 ? 'var(--warning)' : 'var(--success)',
                }}/>
              </div>
            </button>
          );
        })}
      </div>

      {/* Metrics */}
      <div className={styles.mobileSectionLabel}>
        {selectedDayIdx === todayIdx ? 'Сегодня' : DAY_LABELS[selectedDayIdx] + ', ' + weekDays[selectedDayIdx]?.getDate()}
      </div>
      <div className={styles.mobileMetrics}>
        {/* Load */}
        <div className={styles.mobileMetricCard}>
          <div className={styles.mobileMetricIcon} style={{ background: 'rgba(217,119,6,0.12)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          </div>
          <div className={styles.mobileMetricBody}>
            <div className={styles.mobileMetricLabel}>Нагрузка дня</div>
            <div className={styles.mobileMetricValueRow}>
              <div className={styles.mobileMetricValue}>{todayLoad}%</div>
              <div className={styles.mobileMetricSub}>{fmtMinutes(busyMin)} занято</div>
            </div>
          </div>
          {todayLoad > 0 && (
            <div className={styles.mobileMetricTrend} style={{ color: todayLoad > 80 ? 'var(--error)' : 'var(--success)' }}>
              {todayLoad > 80 ? '↑' : '↓'} {todayLoad}%
            </div>
          )}
        </div>

        {/* Tasks done */}
        <div className={styles.mobileMetricCard}>
          <div className={styles.mobileMetricIcon} style={{ background: 'rgba(91,108,249,0.1)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          </div>
          <div className={styles.mobileMetricBody}>
            <div className={styles.mobileMetricLabel}>Задач выполнено</div>
            <div className={styles.mobileMetricValueRow}>
              <div className={styles.mobileMetricValue}>{doneTasks} / {activeTasks.length + doneTasks}</div>
              <div className={styles.mobileMetricSub}>осталось {activeTasks.length}</div>
            </div>
          </div>
        </div>

        {/* Free time */}
        <div className={styles.mobileMetricCard}>
          <div className={styles.mobileMetricIcon} style={{ background: 'rgba(56,161,105,0.12)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#38A169" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
          </div>
          <div className={styles.mobileMetricBody}>
            <div className={styles.mobileMetricLabel}>Свободное время</div>
            <div className={styles.mobileMetricValueRow}>
              <div className={styles.mobileMetricValue}>{fmtMinutes(freeMinToday)}</div>
              <div className={styles.mobileMetricSub}>сегодня</div>
            </div>
          </div>
        </div>
      </div>

      {unplacedTasks.length > 0 && (
        <div className={styles.mobileConflictCard}>
          <div>
            <span>Нужно внимание</span>
            <strong>{unplacedTasks[0].title}</strong>
            <small>Задача пока не попала в расписание</small>
          </div>
          <Link href="/app/planner">Решить</Link>
        </div>
      )}

      {activeRecommendations.length > 0 && (
        <>
          <div className={styles.mobileSectionLabel}>
            Рекомендации
            <Link href="/app/recommendations" className={styles.mobileSectionAction}>Все →</Link>
          </div>
          <div className={styles.mobileRecommendationList}>
            {activeRecommendations.map((rec) => (
              <Link href="/app/recommendations" key={rec.id} className={styles.mobileRecommendationCard}>
                <span>{rec.type === 'move_task' ? 'Перенос' : rec.type === 'add_buffer' ? 'Буфер' : 'Совет'}</span>
                <strong>{rec.title}</strong>
                <small>Нагрузка {rec.impact.weekLoadBefore}% → {rec.impact.weekLoadAfter}%</small>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* Selected day schedule */}
      <div className={styles.mobileSectionLabel}>
        {selectedDayIdx === todayIdx ? 'Расписание сегодня' : `Расписание — ${DAY_LABELS[selectedDayIdx]}`}
        <Link href="/app/planner" className={styles.mobileSectionAction}>Все →</Link>
      </div>
      {todayEntries.length === 0 ? (
        <div style={{ padding: '0 16px', fontSize: 14, color: 'var(--text-muted)' }}>Нет событий в этот день</div>
      ) : (
        <div className={styles.mobileScheduleList}>
          {todayEntries.slice(0, 6).map((e) => {
            const dur = Math.round((new Date(e.endTime).getTime() - new Date(e.startTime).getTime()) / 60000);
            const isTimeBlock = e.entryType === 'time_block';
            const timeBlockTitle = e.timeBlockId ? timeBlockById.get(e.timeBlockId)?.title : null;
            return (
              <div key={e.id} className={`${styles.mobileScheduleItem}${isTimeBlock ? ' ' + styles.mobileScheduleBlock : ''}`}
                style={{ borderLeftColor: ENTRY_TYPE_COLOR[e.entryType] ?? 'var(--primary)' }}>
                <div className={styles.mobileScheduleTime}>
                  <div className={styles.mobileScheduleTimeText}>{fmtTime(e.startTime)}</div>
                  <div className={styles.mobileScheduleDur}>{fmtMinutes(dur)}</div>
                </div>
                <div>
                  <div className={styles.mobileScheduleTitle}>
                    {e.entryType === 'task' ? 'Задача' : e.entryType === 'time_block' ? (timeBlockTitle ?? 'Блок времени') : 'Буфер'}
                  </div>
                  <div className={styles.mobileScheduleType}>
                    {fmtTime(e.startTime)}–{fmtTime(e.endTime)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* FAB */}
      <button className={`${styles.mobileFab}${rebuilding ? ' ' + styles.mobileFabLoading : ''}`} onClick={onRebuild} disabled={rebuilding}>
        {rebuilding ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" strokeWidth="3" strokeLinecap="round" style={{ animation: 'lineup-spin 0.7s linear infinite', flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10" stroke="rgba(255,255,255,0.3)"/>
            <path d="M22 12a10 10 0 0 0-10-10" stroke="#fff"/>
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
        )}
        {rebuilding ? 'Планируем...' : 'Запустить'}
      </button>

      {/* Toast notification */}
      {toastVisible && toastMsg && (
        <div className={`${styles.mobileToast}${toastIsError ? ' ' + styles.mobileToastError : ''}`}>
          {toastIsError ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          )}
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const authorized = useAuthGuard();
  const { authApi, scheduleApi, analyticsApi, tasksApi, timeBlocksApi, recommendationsApi, googleCalendarApi } = useApiFactory();
  const useCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);
  const recommendationsUseCase = useMemo(() => new RecommendationsUseCase(recommendationsApi), [recommendationsApi]);
  const googleCalendarUseCase = useMemo(() => new GoogleCalendarUseCase(googleCalendarApi), [googleCalendarApi]);

  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [analytics, setAnalytics] = useState<WeeklyAnalytics | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [timeBlocks, setTimeBlocks] = useState<TimeBlock[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<GoogleCalendarStatus | null>(null);
  const [snapshots, setSnapshots] = useState<ScheduleSnapshot[]>([]);
  const [rebuilding, setRebuilding] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [restoringSnapshot, setRestoringSnapshot] = useState(false);
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [applyingRecommendationId, setApplyingRecommendationId] = useState<string | null>(null);
  const [rebuildMsg, setRebuildMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const weekStart = useMemo(() => startOfWeek(new Date()), []);
  const from = useMemo(() => weekStart.toISOString(), [weekStart]);
  const to = useMemo(() => {
    const d = new Date(weekStart); d.setDate(d.getDate() + 7); return d.toISOString();
  }, [weekStart]);

  useEffect(() => {
    if (!authorized) return;
    void Promise.all([
      useCase.getWeek(from, to).then((r) => setEntries(r.entries)).catch(() => null),
      analyticsApi.getWeeklySummary(from, to).then(setAnalytics).catch(() => null),
      tasksApi.list({ limit: 100 }).then((r) => setTasks(r.items)).catch(() => null),
      timeBlocksApi.list().then((r) => setTimeBlocks(r.items)).catch(() => null),
      recommendationsUseCase.list(from, to).then((r) => setRecommendations(r.items)).catch(() => null),
      authApi.me().then(setUser).catch(() => null),
      googleCalendarUseCase.status().then(setCalendarStatus).catch(() => null),
      useCase.listSnapshots().then((r) => setSnapshots(r.items)).catch(() => null),
    ]).finally(() => setLoading(false));
  }, [authorized, from, to, useCase, analyticsApi, tasksApi, timeBlocksApi, recommendationsUseCase, googleCalendarUseCase, authApi]);

  async function refreshDashboard() {
    const [scheduleResult, analyticsResult, tasksResult, timeBlocksResult, recsResult, snapshotsResult] = await Promise.allSettled([
      useCase.getWeek(from, to),
      analyticsApi.getWeeklySummary(from, to),
      tasksApi.list({ limit: 100 }),
      timeBlocksApi.list(),
      recommendationsUseCase.list(from, to),
      useCase.listSnapshots(),
    ]);
    if (scheduleResult.status === 'fulfilled') setEntries(scheduleResult.value.entries);
    if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value);
    if (tasksResult.status === 'fulfilled') setTasks(tasksResult.value.items);
    if (timeBlocksResult.status === 'fulfilled') setTimeBlocks(timeBlocksResult.value.items);
    if (recsResult.status === 'fulfilled') setRecommendations(recsResult.value.items);
    if (snapshotsResult.status === 'fulfilled') setSnapshots(snapshotsResult.value.items);
  }

  async function handleRebuild() {
    setRebuilding(true); setRebuildMsg(null);
    try {
      const rebuildFrom = new Date();
      rebuildFrom.setSeconds(0, 0);
      const res = await useCase.rebuild(rebuildFrom.toISOString(), to, 'compress', 30);
      setRebuildMsg(`Готово: ${res.updatedEntries} записей, пропущено ${res.skippedTasks}`);
      await refreshDashboard();
    } catch { setRebuildMsg('Ошибка перестроения'); }
    finally { setRebuilding(false); }
  }

  async function handleSaveSnapshot() {
    setSavingSnapshot(true); setRebuildMsg(null);
    try {
      const snapshot = await useCase.saveSnapshot('dashboard_manual_snapshot');
      setRebuildMsg(`Версия сохранена: ${snapshot.itemsCount} элементов`);
      const list = await useCase.listSnapshots();
      setSnapshots(list.items);
    } catch {
      setRebuildMsg('Ошибка сохранения версии');
    } finally {
      setSavingSnapshot(false);
    }
  }

  async function handleRestoreLatestSnapshot() {
    const latest = snapshots[0];
    if (!latest) {
      setRebuildMsg('Нет сохранённой версии для отката');
      return;
    }
    setRestoringSnapshot(true); setRebuildMsg(null);
    try {
      const restored = await useCase.restoreSnapshot(latest.id);
      setRebuildMsg(`Восстановлена версия: ${restored.restoredEntries} элементов`);
      await refreshDashboard();
    } catch {
      setRebuildMsg('Ошибка восстановления версии');
    } finally {
      setRestoringSnapshot(false);
    }
  }

  async function handleRestoreSpecificSnapshot(id: string) {
    setRestoringSnapshot(true); setRebuildMsg(null);
    try {
      const restored = await useCase.restoreSnapshot(id);
      setRebuildMsg(`Восстановлена версия: ${restored.restoredEntries} элементов`);
      await refreshDashboard();
    } catch {
      setRebuildMsg('Ошибка восстановления версии');
    } finally {
      setRestoringSnapshot(false);
    }
  }

  async function handleSyncGoogleCalendar() {
    setSyncingCalendar(true); setRebuildMsg(null);
    try {
      const result = await googleCalendarUseCase.syncCalendar();
      setRebuildMsg(`Google Calendar: создано ${result.created}, обновлено ${result.updated}, удалено ${result.deleted}`);
      setCalendarStatus(await googleCalendarUseCase.status());
    } catch {
      setRebuildMsg('Ошибка синхронизации Google Calendar');
    } finally {
      setSyncingCalendar(false);
    }
  }

  async function handleApplyRecommendation(id: string) {
    setApplyingRecommendationId(id); setRebuildMsg(null);
    try {
      const result = await recommendationsUseCase.apply(id);
      setRebuildMsg(`Рекомендация применена: изменений ${result.appliedMutations}`);
      await refreshDashboard();
    } catch {
      setRebuildMsg('Ошибка применения рекомендации');
    } finally {
      setApplyingRecommendationId(null);
    }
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

  // Общие пропсы для мобильного дашборда
  const mobileDashboardProps = {
    weekDays,
    todayIdx,
    dayLoads,
    tasks,
    entries,
    timeBlocks,
    recommendations,
    calendarStatus,
    snapshotsCount: snapshots.length,
    onRebuild: handleRebuild,
    onSaveSnapshot: handleSaveSnapshot,
    onRestoreSnapshot: handleRestoreLatestSnapshot,
    onSyncCalendar: handleSyncGoogleCalendar,
    rebuilding,
    savingSnapshot,
    restoringSnapshot,
    syncingCalendar,
    rebuildMsg,
    userName: user?.name?.trim() || 'Пользователь',
  };

  const busiestDayLabel = (() => {
    if (!analytics?.busiestDay) return '—';
    return new Date(analytics.busiestDay).toLocaleDateString('ru-RU', { weekday: 'long' });
  })();
  const busiestLoad = analytics ? Math.max(...(analytics.days ?? []).map((d) => d.loadIndex), 0) : 0;

  const unplacedAll = tasks.filter((t) => t.status === 'pending' && t.scheduledMinutes === 0);
  const unplacedTotal = unplacedAll.length;
  const unplaced = unplacedAll.slice(0, 5);
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const nextTaskEntryByTaskId = new Map<string, ScheduleEntry>();
  for (const entry of entries
    .filter((entry) => entry.entryType === 'task' && entry.taskId && new Date(entry.endTime) >= now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())) {
    if (entry.taskId && !nextTaskEntryByTaskId.has(entry.taskId)) {
      nextTaskEntryByTaskId.set(entry.taskId, entry);
    }
  }
  const nowState = currentOrNextEntry(entries, now);
  const nowTask = nowState?.entry.taskId ? taskById.get(nowState.entry.taskId) : null;
  const todayAnalytics = analytics?.days[todayIdx] ?? null;
  const unresolvedRecommendations = recommendations.filter((item) => !item.status).slice(0, 3);
  const taskEntriesToday = todayAnalytics?.taskMinutes ?? 0;
  const fixedEntriesToday = todayAnalytics?.occupiedMinutes ?? 0;
  const upcoming = tasks
    .filter((t) => t.status !== 'done' && t.status !== 'cancelled')
    .sort((a, b) => (!a.deadline ? 1 : !b.deadline ? -1 : new Date(a.deadline).getTime() - new Date(b.deadline).getTime()))
    .slice(0, 6);

  return (
    <>
    <MobileDashboard {...mobileDashboardProps} />
    <div className={styles.page}>
      <section className={styles.commandGrid}>
        <div className={`${styles.commandCard} ${styles.nowCard}`}>
          <div className={styles.commandEyebrow}>Что сейчас</div>
          {nowState ? (
            <>
              <div className={styles.commandTitle}>
                {nowState.kind === 'current' ? 'Идёт сейчас' : 'Следующее событие'}
              </div>
              <div className={styles.nowItemTitle}>
                {nowTask?.title ?? (nowState.entry.entryType === 'time_block' ? 'Блок времени' : 'Запись расписания')}
              </div>
              <div className={styles.nowItemMeta}>
                {fmtTime(nowState.entry.startTime)}–{fmtTime(nowState.entry.endTime)}
                {nowState.kind === 'next' ? ` · ${new Date(nowState.entry.startTime).toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' })}` : ''}
              </div>
            </>
          ) : (
            <>
              <div className={styles.commandTitle}>День свободен</div>
              <p className={styles.commandText}>На сегодня больше нет событий. Можно добавить задачу или запустить сжатие расписания.</p>
            </>
          )}
        </div>

        <div className={styles.commandCard}>
          <div className={styles.commandEyebrow}>Нагрузка сегодня</div>
          <div className={styles.loadTodayRow}>
            <div className={styles.loadTodayValue}>{todayAnalytics?.loadIndex ?? 0}%</div>
            <div className={styles.loadTodayBar}>
              <div className={styles.loadTodayFill} style={{ width: `${Math.min(todayAnalytics?.loadIndex ?? 0, 100)}%` }} />
            </div>
          </div>
          <div className={styles.metricList}>
            <span>Свободно: <strong>{fmtMinutes(todayAnalytics?.freeMinutes ?? 0)}</strong></span>
            <span>Задачи: <strong>{fmtMinutes(taskEntriesToday)}</strong></span>
            <span>Блоки времени: <strong>{fmtMinutes(fixedEntriesToday)}</strong></span>
          </div>
        </div>

        <div className={styles.commandCard}>
          <div className={styles.commandEyebrow}>Проблемы</div>
          <div className={styles.problemCount}>{unplacedTotal}</div>
          <div className={styles.commandText}>
            {unplacedTotal > 0 ? 'задач пока не встроены в расписание' : 'критичных проблем расписания нет'}
          </div>
          {unplaced[0] && <div className={styles.problemHint}>Ближайшая: {unplaced[0].title}</div>}
          {unplacedTotal > 0 && (
            <Link className={styles.smallActionLink} href="/app/planner?focus=conflicts">
              Разобрать конфликт
            </Link>
          )}
        </div>

        <div className={styles.commandCard}>
          <div className={styles.commandEyebrow}>Google Calendar</div>
          <div className={calendarStatus?.connected ? styles.calendarStatusOn : styles.calendarStatusOff}>
            <span className={styles.statusDot} />
            {calendarStatus?.connected ? 'Подключён' : 'Не подключён'}
          </div>
          <div className={styles.commandText}>Последняя синхронизация: {fmtDateTime(calendarStatus?.lastSyncedAt ?? null)}</div>
          {calendarStatus?.connected ? (
            <button className={styles.smallActionBtn} onClick={() => void handleSyncGoogleCalendar()} disabled={syncingCalendar}>
              {syncingCalendar ? 'Синхронизация…' : 'Синхронизировать'}
            </button>
          ) : (
            <Link className={styles.smallActionLink} href="/app/profile">Подключить</Link>
          )}
        </div>
      </section>

      <section className={styles.quickActions}>
        <Link href="/app/tasks" className={styles.quickAction}>Создать задачу</Link>
        <Link href="/app/time-blocks" className={styles.quickAction}>Добавить блок времени</Link>
        <button className={styles.quickAction} onClick={() => void handleRebuild()} disabled={rebuilding}>Сжать расписание</button>
        <button className={styles.quickAction} onClick={() => void handleSaveSnapshot()} disabled={savingSnapshot}>Сохранить версию</button>
        <button className={styles.quickAction} onClick={() => void handleRestoreLatestSnapshot()} disabled={restoringSnapshot || snapshots.length === 0}>Восстановить последнюю сохранённую версию расписания</button>
      </section>

      <section className={styles.recommendationPanel}>
        <div className={styles.panelHeader}>
          <div>
            <div className={styles.panelTitle}>Рекомендации</div>
            <div className={styles.panelSub}>Быстрые улучшения расписания с прогнозом эффекта</div>
          </div>
          <Link href="/app/recommendations" className={styles.panelLink}>Смотреть все →</Link>
        </div>
        {unresolvedRecommendations.length === 0 ? (
          <div className={styles.emptyPanel}>Нет активных рекомендаций. Сформируй их на странице рекомендаций или после автопланирования.</div>
        ) : (
          <div className={styles.recommendationList}>
            {unresolvedRecommendations.map((item) => (
              <div key={item.id} className={styles.recommendationItem}>
                <div className={styles.recommendationBody}>
                  <div className={styles.recommendationTitle}>{item.title}</div>
                  <div className={styles.recommendationMeta}>
                    Нагрузка {item.impact.weekLoadBefore}% → {item.impact.weekLoadAfter}% · конфликты {item.impact.conflictsBefore} → {item.impact.conflictsAfter}
                  </div>
                </div>
                <button className={styles.applyRecommendationBtn} onClick={() => void handleApplyRecommendation(item.id)} disabled={applyingRecommendationId === item.id}>
                  {applyingRecommendationId === item.id ? 'Применяем…' : 'Применить'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={styles.recommendationPanel}>
        <div className={styles.panelHeader}>
          <div>
            <div className={styles.panelTitle}>Сохранённые версии расписания</div>
            <div className={styles.panelSub}>Откат к любому сохранённому состоянию расписания</div>
          </div>
          <span className={styles.versionsCount}>{snapshots.length}</span>
        </div>
        {snapshots.length === 0 ? (
          <div className={styles.emptyPanel}>Версий пока нет. Нажми «Сохранить версию», чтобы зафиксировать текущее расписание и иметь точку отката.</div>
        ) : (
          <div className={styles.versionsList}>
            {snapshots.slice(0, 6).map((s) => (
              <div key={s.id} className={styles.versionsItem}>
                <div className={styles.versionsBody}>
                  <div className={styles.versionsName}>{describeSnapshot(s.createdByAction)}</div>
                  <div className={styles.versionsMeta}>
                    {new Date(s.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {s.itemsCount} элементов
                  </div>
                </div>
                <button className={styles.applyRecommendationBtn} onClick={() => void handleRestoreSpecificSnapshot(s.id)} disabled={restoringSnapshot}>
                  {restoringSnapshot ? 'Восстанавливаем…' : 'Восстановить'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Summary */}
      <div className={styles.summaryRow}>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>}
          bg="var(--primary-tint)" fg="var(--primary)" title="Загруженность недели"
          value={`${loadIndex}%`} sub="Нагрузка на текущую неделю" progress={loadIndex}/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>}
          bg="rgba(56,161,105,0.15)" fg="#38A169" title="Свободное время"
          value={freeMin > 0 ? fmtMinutes(freeMin) : '—'} sub="На этой неделе"/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2h11"/></svg>}
          bg="rgba(217,119,6,0.15)" fg="#D97706" title="Задач всего"
          value={String(tasks.filter((t) => t.status !== 'cancelled').length)}
          sub={`${tasks.filter((t) => t.status === 'done').length} выполнено · ${unplacedTotal > 0 ? `${unplacedTotal} без слота` : 'все запланированы'}`}/>
        <SummaryCard icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>}
          bg="rgba(229,62,62,0.15)" fg="#E53E3E" title="Самый загруженный день"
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
            <span className={styles.unplacedTitle}>Без расписания</span>
            <span className={`${styles.unplacedBadge}${unplacedTotal > 0 ? ' ' + styles.unplacedBadgeWarn : ''}`}>{unplacedTotal}</span>
          </div>
          {unplacedTotal === 0
            ? <div className={styles.unplacedEmpty}>Все задачи запланированы ✓</div>
            : <>
                {unplaced.map((t) => (
                  <div key={t.id} className={styles.unplacedItem}>
                    <div className={styles.unplacedDot} style={{ background: PRIORITY_COLORS[t.priority] ?? '#A3A3A3' }}/>
                    <div className={styles.unplacedInfo}>
                      <div className={styles.unplacedName}>{t.title}</div>
                      <span className={styles.unplacedDur}>{fmtMinutes(t.durationMin)}</span>
                    </div>
                    {t.deadline && (
                      <span className={styles.unplacedDeadline}>
                        {new Date(t.deadline).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                      </span>
                    )}
                  </div>
                ))}
                {unplacedTotal > 5 && (
                  <Link href="/app/tasks" className={styles.unplacedMore}>
                    Ещё {unplacedTotal - 5} задач →
                  </Link>
                )}
              </>
          }
          {unplacedTotal > 0 && (
            <button className={styles.unplacedRebuild} onClick={() => void handleRebuild()} disabled={rebuilding}>
              {rebuilding ? 'Планируем...' : 'Запланировать автоматически'}
            </button>
          )}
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
            {upcoming.map((t) => <TaskCard key={t.id} task={t} scheduleEntry={nextTaskEntryByTaskId.get(t.id)}/>)}
          </div>
        </div>
      )}
    </div>
    </>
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
