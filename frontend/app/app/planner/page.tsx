'use client';

import { FormEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useSyncStatus } from '@/components/layout/sync-status';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { TimeBlocksUseCase } from '@/use-cases/time-blocks-use-case';
import { TagsUseCase } from '@/use-cases/tags-use-case';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { GoogleCalendarUseCase } from '@/use-cases/google-calendar-use-case';
import { GoogleCalendarStatus, PlanningImpact, ScheduleConflictDetail, ScheduleEntry, ScheduleSnapshot, Tag, Task, TimeBlock } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import CreateTaskModal from '@/components/tasks/CreateTaskModal';
import { AutoPlanPrompt } from '@/components/planning/AutoPlanPrompt';
import { BLOCK_COLOR_PRESETS, normalizeHexColor, toRepeatRule, fromRepeatRule } from '@/lib/time-block-utils';
import { getReadableApiError } from '@/lib/api-error';
import { useTheme } from '@/contexts/theme-context';
import { getStatusAfterDoneToggle } from '@/lib/task-status';
import styles from './page.module.scss';

type PlannerItemKind = 'task' | 'timeBlock' | 'googleEvent';
type PlannerViewMode = 'week' | 'day' | 'agenda';
type FormType = 'task' | 'timeBlock';
type ScheduleMode = 'compress' | 'break_optimized';

const LAST_PLANNING_IMPACT_KEY = 'lineup:last-planning-impact';

function rememberPlanningImpact(source: string, impact: PlanningImpact) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LAST_PLANNING_IMPACT_KEY, JSON.stringify({ source, createdAt: new Date().toISOString(), ...impact }));
}

type PlannerItem = {
  kind: PlannerItemKind;
  id: string;
  sourceId: string;
  title: string;
  meta: string;
  at: string | null;
  endAt?: string | null;
};

type DayGroup = {
  key: string;
  title: string;
  items: PlannerItem[];
};

type TimelineEvent = {
  id: string;
  sourceId: string;
  scheduleEntryId: string | null;
  kind: PlannerItemKind;
  source: string;
  title: string;
  start: Date;
  end: Date;
  color: string;
  meta: string;
};

type TimelineDragMode = 'move' | 'resize-start' | 'resize-end';

type TimelinePreview = {
  start: Date;
  end: Date;
};

type TimelineDragState = {
  eventId: string;
  taskId: string;
  scheduleEntryId: string | null;
  mode: TimelineDragMode;
  initialClientY: number;
  initialStart: Date;
  initialEnd: Date;
  blockedReason: string | null;
};

type TimelineGuide = {
  top: string;
  label: string;
  isLimited?: boolean;
  message?: string;
};

const SLOT_MINUTES = 15;
const DAY_MINUTES = 24 * 60;
function isGoogleCalendarSource(source: string | null | undefined) {
  if (!source) return false;
  return ['google', 'google_calendar', 'external', 'calendar'].includes(source.toLowerCase());
}

function isGoogleCalendarEvent(event: Pick<TimelineEvent, 'source' | 'kind'>) {
  return event.kind === 'googleEvent' || isGoogleCalendarSource(event.source);
}

type QuarterDateTimeFieldProps = {
  dateId: string;
  timeId: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabledTimes?: Set<string>;
};

function toLocalDateKey(value: string | Date) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTime(value: string | Date) {
  return new Date(value).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDateTime(value: string | Date) {
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatTimelineTime(value: string | Date) {
  const date = new Date(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours} h ${minutes} min`;
}

function formatDurationMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function formatScheduledTaskDuration(entryStart: string | Date, entryEnd: string | Date, taskDurationMin: number) {
  const scheduledMinutes = Math.max(
    SLOT_MINUTES,
    Math.round((new Date(entryEnd).getTime() - new Date(entryStart).getTime()) / 60000),
  );
  const scheduledLabel = formatDurationMinutes(scheduledMinutes);
  if (scheduledMinutes === taskDurationMin) return scheduledLabel;
  return `${scheduledLabel} из ${formatDurationMinutes(taskDurationMin)}`;
}

function translateBlockType(value: string) {
  switch (value) {
    case 'sleep':
      return 'сон';
    case 'work':
      return 'работа';
    case 'study':
      return 'учеба';
    case 'meeting':
      return 'встреча';
    case 'personal':
      return 'личное';
    case 'sport':
      return 'спорт';
    case 'other':
      return 'другое';
    default:
      return value;
  }
}

function describeAvailabilityMode(value: TimeBlock['availabilityMode'] | undefined) {
  switch (value) {
    case 'blocks_time':
      return 'Блокирует задачи';
    case 'allows_tasks':
      return 'Рабочая зона';
    default:
      return 'Только визуально';
  }
}

function translateTaskPriority(value: number) {
  if (value >= 3) return 'Высокий';
  if (value === 2) return 'Средний';
  return 'Низкий';
}

function describeRepeatRule(rule: string | null | undefined) {
  if (!rule) return 'Без повтора';
  if (rule === 'FREQ=DAILY') return 'Каждый день';
  if (rule === 'FREQ=WEEKLY') return 'Каждую неделю';
  if (rule === 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR') return 'По будням';
  return rule;
}

function translateConflictReason(code: string) {
  switch (code) {
    case 'NO_FREE_SLOT':
      return 'Нет свободного окна';
    case 'DEADLINE_TOO_EARLY':
      return 'Слишком ранний дедлайн';
    case 'DURATION_TOO_LONG':
      return 'Слишком длинная задача';
    case 'BLOCKED_BY_FIXED_TIME':
      return 'Мешает фиксированное время';
    case 'DEPENDENCY_NOT_DONE':
      return 'Не выполнена зависимость';
    case 'OUTSIDE_WORK_HOURS':
      return 'Вне доступного времени';
    default:
      return 'Конфликт планирования';
  }
}

function translateScheduleValue(value: string) {
  switch (value) {
    case 'task':
      return 'задача';
    case 'time_block':
      return 'временной блок';
    case 'planned':
      return 'запланировано';
    case 'manual':
      return 'вручную';
    case 'system':
      return 'система';
    case 'recommendation':
      return 'рекомендация';
    default:
      return value;
  }
}

function taskColor(priority: number, isDark: boolean) {
  if (isDark) {
    if (priority >= 3) return '#5C6BC0';
    if (priority === 2) return '#3A7BD5';
    return '#2E8B6E';
  }
  if (priority >= 3) return '#4F46E5';
  if (priority === 2) return '#0284C7';
  return '#16A34A';
}

function contrastTextColor(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '#111111' : '#FFFFFF';
}


function hexToRgba(hex: string, alpha: number): string {
  const normalized = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : '#6B7280';
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function extractRuleValue(rule: string, key: string) {
  const match = rule.split(';').find((part) => part.startsWith(`${key}=`));
  return match ? match.slice(key.length + 1) : null;
}

function listDayKeysBetween(fromDate: string, toDate: string) {
  if (!fromDate || !toDate) return [] as string[];
  const keys: string[] = [];
  const cursor = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);
  while (cursor <= end) {
    keys.push(toLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

function matchesRepeatRule(rule: string | null, occurrenceDate: Date, baseStart: Date) {
  if (!rule) return false;
  const freq = extractRuleValue(rule, 'FREQ');
  const byDay = extractRuleValue(rule, 'BYDAY');

  if (freq === 'DAILY') return true;

  if (freq === 'WEEKLY') {
    if (byDay) {
      const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
      return byDay.split(',').includes(weekdays[occurrenceDate.getDay()]);
    }
    return occurrenceDate.getDay() === baseStart.getDay();
  }

  return false;
}

function buildBlockSegmentsForDay(block: TimeBlock, dayKey: string) {
  const dayStart = new Date(`${dayKey}T00:00:00`);
  const dayEnd = new Date(`${dayKey}T23:59:59.999`);
  const baseStart = new Date(block.startTime);
  const baseEnd = new Date(block.endTime);
  const durationMs = baseEnd.getTime() - baseStart.getTime();
  const segments: Array<{ start: Date; end: Date }> = [];

  if (!block.repeatRule) {
    if (intersectsDay(baseStart, baseEnd, dayStart, dayEnd)) {
      segments.push(clipToDay(baseStart, baseEnd, dayStart, dayEnd));
    }
    return segments;
  }

  for (const offset of [-1, 0]) {
    const occurrenceDate = new Date(dayStart);
    occurrenceDate.setDate(occurrenceDate.getDate() + offset);

    if (!matchesRepeatRule(block.repeatRule, occurrenceDate, baseStart)) continue;

    const occurrenceStart = new Date(occurrenceDate);
    occurrenceStart.setHours(
      baseStart.getHours(),
      baseStart.getMinutes(),
      baseStart.getSeconds(),
      baseStart.getMilliseconds(),
    );

    const occurrenceEnd = new Date(occurrenceStart.getTime() + durationMs);
    if (intersectsDay(occurrenceStart, occurrenceEnd, dayStart, dayEnd)) {
      segments.push(clipToDay(occurrenceStart, occurrenceEnd, dayStart, dayEnd));
    }
  }

  return segments.sort((left, right) => left.start.getTime() - right.start.getTime());
}

function intersectsDay(start: Date, end: Date, dayStart: Date, dayEnd: Date) {
  return start < dayEnd && end > dayStart;
}

function clipToDay(start: Date, end: Date, dayStart: Date, dayEnd: Date) {
  return {
    start: start < dayStart ? dayStart : start,
    end: end > dayEnd ? dayEnd : end,
  };
}

function toDateInputValue(value: string) {
  if (!value) return '';
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toTimeInputValue(value: string) {
  if (!value) return '00:00';
  const date = new Date(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const quarterMinute = Math.floor(Number(minutes) / 15) * 15;
  return `${hours}:${String(quarterMinute).padStart(2, '0')}`;
}

function mergeDateAndTime(dateValue: string, timeValue: string) {
  if (!dateValue) return '';
  return `${dateValue}T${timeValue}`;
}

const quarterTimeOptions = Array.from({ length: 96 }, (_, index) => {
  const hours = String(Math.floor(index / 4)).padStart(2, '0');
  const minutes = String((index % 4) * 15).padStart(2, '0');
  return `${hours}:${minutes}`;
});

function getTimelineVisualInsetMinutes(durationMinutes: number) {
  return Math.min(5, Math.max(0, Math.floor((durationMinutes - 4) / 2)));
}

function getTaskTimelineInsetMinutes(durationMinutes: number) {
  return Math.min(5, Math.max(2, Math.floor((durationMinutes - 10) / 2)));
}

function snapMinutes(value: number) {
  return Math.round(value / SLOT_MINUTES) * SLOT_MINUTES;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function describeScheduleMode(mode: ScheduleMode) {
  if (mode === 'compress') return 'Сжатие расписания';
  return 'С учётом перерывов';
}

function calculateDisabledTaskStartTimes(blocks: TimeBlock[], dateValue: string, durationMin: number) {
  if (!dateValue) return new Set<string>();

  const disabled = new Set<string>();
  const blockedSegments = blocks
    .filter((block) => block.isActive && block.availabilityMode === 'blocks_time')
    .flatMap((block) => buildBlockSegmentsForDay(block, dateValue));

  if (blockedSegments.length === 0) return disabled;

  for (const option of quarterTimeOptions) {
    const start = new Date(`${dateValue}T${option}:00`);
    const end = new Date(start.getTime() + Math.max(SLOT_MINUTES, durationMin) * 60000);
    const intersectsBlocked = blockedSegments.some((segment) => start < segment.end && end > segment.start);
    if (intersectsBlocked) {
      disabled.add(option);
    }
  }

  return disabled;
}

function QuarterDateTimeField({ dateId, timeId, value, onChange, required, disabledTimes }: QuarterDateTimeFieldProps) {
  const dateValue = toDateInputValue(value);
  const timeValue = toTimeInputValue(value);

  return (
    <div className={styles.dateTimeField}>
      <div className={styles.dateFieldWrap}>
        <input
          id={dateId}
          type="date"
          className={styles.dateField}
          value={dateValue}
          onChange={(e) => onChange(mergeDateAndTime(e.target.value, timeValue))}
          required={required}
        />
      </div>
      <div className={styles.timeFieldWrap}>
        <select
          id={timeId}
          className={styles.timeField}
          value={timeValue}
          onChange={(e) => onChange(mergeDateAndTime(dateValue, e.target.value))}
          disabled={!dateValue}
        >
          {quarterTimeOptions.map((option) => (
            <option key={option} value={option} disabled={option !== timeValue && disabledTimes?.has(option)}>
              {option}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/* ─── Mobile planner view ─────────────────────────────── */

const WEEK_DOW_RU = ['вс','пн','вт','ср','чт','пт','сб'];

function MobilePlannerSkeleton() {
  return (
    <div className={styles.mobilePlannerPage}>
      <div className={styles.mobilePlannerHeader}>
        <Sk w={22} h={22} radius={4} />
        <Sk w={120} h={18} />
        <Sk w={32} h={32} radius={8} />
      </div>
      <div className={styles.mobilePlannerWeekScroller}>
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '8px 0' }}>
            <Sk w={16} h={10} />
            <Sk w={28} h={28} radius={14} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '16px' }}>
        {[80, 120, 60, 100].map((h, i) => (
          <Sk key={i} w="100%" h={h} radius={10} />
        ))}
      </div>
    </div>
  );
}

function MobilePlannerView({
  timelineDay, setTimelineDay, timelineEvents, conflictTasks, conflictDetails, tasks, blocks, planMessage,
  latestSnapshot, savingVersion, restoringVersion,
  onAdd, onCompress, onSaveVersion, onRestoreVersion, onGenerateRecommendations, onEditTask, onMarkTaskDone, onDeleteTask, onEditTimeBlock, now,
}: {
  timelineDay: string;
  setTimelineDay: (d: string) => void;
  timelineEvents: TimelineEvent[];
  conflictTasks: Task[];
  conflictDetails: ScheduleConflictDetail[];
  tasks: Task[];
  blocks: TimeBlock[];
  planMessage: string;
  latestSnapshot: ScheduleSnapshot | null;
  savingVersion: boolean;
  restoringVersion: boolean;
  onAdd: () => void;
  onCompress: () => void;
  onSaveVersion: () => void;
  onRestoreVersion: () => void;
  onGenerateRecommendations: () => void;
  onEditTask: (taskId: string) => void;
  onMarkTaskDone: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onEditTimeBlock: (blockId: string) => void;
  now: Date;
}) {
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [showConflicts, setShowConflicts] = useState(false);
  const conflictDetailsRef = useRef<HTMLDivElement | null>(null);

  const weekDays = useMemo(() => {
    const anchor = timelineDay ? new Date(`${timelineDay}T12:00:00`) : new Date();
    const todayKey = toLocalDateKey(new Date());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(anchor);
      d.setDate(anchor.getDate() - 3 + i);
      const key = toLocalDateKey(d);
      return { key, dow: WEEK_DOW_RU[d.getDay()], date: d.getDate(), isToday: key === todayKey, isSelected: key === timelineDay };
    });
  }, [timelineDay]);

  const selectedEvent = timelineEvents.find((event) => event.id === selectedEventId) ?? null;
  const selectedTask = selectedEvent?.kind === 'task' ? tasks.find((task) => task.id === selectedEvent.sourceId) ?? null : null;
  const selectedBlock = selectedEvent?.kind === 'timeBlock' ? blocks.find((block) => block.id === selectedEvent.sourceId) ?? null : null;
  const selectedDuration = selectedEvent
    ? Math.max(SLOT_MINUTES, Math.round((selectedEvent.end.getTime() - selectedEvent.start.getTime()) / 60000))
    : 0;

  function revealConflicts() {
    setShowConflicts(true);
    window.setTimeout(() => {
      conflictDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
  }

  return (
    <div className={styles.mobilePlannerPage}>
      {/* Header */}
      <div className={styles.mobilePlannerHeader}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
        <span className={styles.mobilePlannerTitle}>Планировщик</span>
        <Link href="/app/time-blocks" className={styles.mobilePlannerBlocksLink}>Блоки →</Link>
        <button type="button" className={styles.mobilePlannerAddBtn} onClick={onAdd} aria-label="Добавить">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>

      <div className={styles.mobilePlannerActionBar}>
        <button type="button" className={styles.mobilePlannerCompressBtn} onClick={onCompress}>
          Сжать расписание
        </button>
        <span className={conflictTasks.length > 0 ? styles.mobilePlannerStatusWarn : styles.mobilePlannerStatusOk}>
          {conflictTasks.length > 0 ? `${conflictTasks.length} конфликт` : 'Конфликтов нет'}
        </span>
      </div>
      {planMessage && <div className={styles.mobilePlannerPlanStatus}>{planMessage}</div>}

      <div className={styles.mobilePlannerVersionCard}>
        <div>
          <strong>Версия расписания</strong>
          <span>
            {latestSnapshot
              ? `${new Date(latestSnapshot.createdAt).toLocaleString('ru-RU')} · ${latestSnapshot.itemsCount} записей`
              : 'Сохранённых версий пока нет'}
          </span>
        </div>
        <div className={styles.mobilePlannerVersionActions}>
          <button type="button" onClick={onSaveVersion} disabled={savingVersion}>
            {savingVersion ? 'Сохраняем…' : 'Сохранить'}
          </button>
          <button type="button" onClick={onRestoreVersion} disabled={restoringVersion || !latestSnapshot}>
            {restoringVersion ? 'Восстановление…' : 'Восстановить'}
          </button>
        </div>
      </div>

      {/* Week scroller */}
      <div className={styles.mobilePlannerWeekScroller}>
        {weekDays.map((d) => (
          <button key={d.key} type="button"
            className={`${styles.mobilePlannerWeekDay}${d.isSelected ? ' ' + styles.mobilePlannerWeekDaySelected : ''}${d.isToday && !d.isSelected ? ' ' + styles.mobilePlannerWeekDayToday : ''}`}
            onClick={() => setTimelineDay(d.key)}>
            <span className={styles.mobilePlannerWeekDow}>{d.dow}</span>
            <span className={styles.mobilePlannerWeekNum}>{d.date}</span>
          </button>
        ))}
      </div>

      {/* Conflict banner */}
      {conflictTasks.length > 0 && (
        <div className={styles.mobilePlannerConflict}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span>{conflictTasks.length} конфликт{conflictTasks.length > 1 ? 'а' : ''} в расписании</span>
          <button type="button" className={styles.mobilePlannerConflictResolve} onClick={revealConflicts}>Решить →</button>
        </div>
      )}

      {/* Event list */}
      <div className={styles.mobilePlannerEvents}>
        {showConflicts && conflictTasks.length > 0 && (
          <div ref={conflictDetailsRef} className={styles.mobilePlannerConflictDetails}>
            <div className={styles.mobilePlannerConflictTitle}>Неразмещённые задачи</div>
            {(conflictDetails.length > 0 ? conflictDetails : conflictTasks.map((task) => ({
              taskId: task.id,
              taskTitle: task.title,
              durationMin: task.durationMin,
              deadline: task.deadline,
              reasonCode: 'NO_FREE_SLOT' as const,
              humanReason: 'Задачу не удалось встроить в текущее расписание.',
              possibleActions: ['Изменить параметры задачи', 'Запустить сжатие расписания'],
            }))).map((conflict) => (
              <div key={conflict.taskId} className={styles.mobilePlannerConflictTask}>
                <div>
                  <strong>{conflict.taskTitle}</strong>
                  <em>{translateConflictReason(conflict.reasonCode)}</em>
                  <span>{conflict.humanReason}</span>
                </div>
                <button type="button" onClick={() => onEditTask(conflict.taskId)}>Изменить</button>
              </div>
            ))}
            <button type="button" className={styles.mobilePlannerRecommendBtn} onClick={onGenerateRecommendations}>
              Сформировать рекомендацию
            </button>
          </div>
        )}

        {timelineEvents.length === 0 ? (
          <div className={styles.mobilePlannerEmpty}>
            <p>Нет событий на этот день</p>
            <button type="button" onClick={onAdd}>+ Добавить</button>
          </div>
        ) : timelineEvents.map((event) => {
          const isBlock = event.kind === 'timeBlock';
          const isGoogleEvent = isGoogleCalendarEvent(event);
          const isConflict = conflictTasks.some((t) => t.id === event.sourceId);
          const timeStr = `${String(event.start.getHours()).padStart(2,'0')}:${String(event.start.getMinutes()).padStart(2,'0')}–${String(event.end.getHours()).padStart(2,'0')}:${String(event.end.getMinutes()).padStart(2,'0')}`;
          return (
            <div key={event.id}
              className={`${styles.mobilePlannerEventCard}${isBlock ? ' ' + styles.mobilePlannerEventBlock : ' ' + styles.mobilePlannerEventTask}${isGoogleEvent ? ' ' + styles.mobilePlannerEventGoogle : ''}${isConflict ? ' ' + styles.mobilePlannerEventConflict : ''}`}
              style={isBlock && !isConflict ? { background: event.color + '20', borderLeftColor: event.color } : {}}
              onClick={() => setSelectedEventId(event.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setSelectedEventId(event.id);
              }}
            >
              <div className={styles.mobilePlannerEventTime}>{timeStr}</div>
              <div className={styles.mobilePlannerEventBody}>
                <span className={styles.mobilePlannerEventTitle}>{event.title}</span>
                {isGoogleEvent && <span className={styles.mobilePlannerGoogleTag}>Google</span>}
                {isConflict && <span className={styles.mobilePlannerConflictTag}>конфл.</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* FAB */}
      <button type="button" className={styles.mobilePlannerFab} onClick={onAdd}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
      </button>

      {selectedEvent && (
        <div className={styles.mobilePlannerSheetBackdrop} onClick={() => setSelectedEventId(null)}>
          <section className={styles.mobilePlannerSheet} onClick={(e) => e.stopPropagation()}>
            <div className={styles.mobilePlannerSheetHandle} />
            <div className={styles.mobilePlannerSheetHead}>
              <div>
                <span className={styles.mobilePlannerSheetKind}>
                  {selectedEvent.kind === 'task' ? 'Задача' : isGoogleCalendarEvent(selectedEvent) ? 'Google Calendar' : 'Блок времени'}
                </span>
                <h3>{selectedEvent.title}</h3>
              </div>
              <button type="button" onClick={() => setSelectedEventId(null)} aria-label="Закрыть">×</button>
            </div>
            <div className={styles.mobilePlannerSheetGrid}>
              <div>
                <span>Время</span>
                <strong>{`${formatTime(selectedEvent.start)}–${formatTime(selectedEvent.end)}`}</strong>
              </div>
              <div>
                <span>Длительность</span>
                <strong>{formatDurationMinutes(selectedTask?.durationMin ?? selectedDuration)}</strong>
              </div>
              {selectedTask && (
                <>
                  <div>
                    <span>Статус</span>
                    <strong>{
                      selectedTask.status === 'done' ? 'Выполнено' :
                      selectedTask.status === 'in_progress' ? 'В процессе' :
                      selectedTask.status === 'scheduled' ? 'Запланировано' :
                      selectedTask.status === 'cancelled' ? 'Отменено' : 'Ожидает'
                    }</strong>
                  </div>
                  <div>
                    <span>Приоритет</span>
                    <strong>{translateTaskPriority(selectedTask.priority)} · P{selectedTask.priority}</strong>
                  </div>
                </>
              )}
              {selectedBlock && (
                <>
                  <div>
                    <span>Тип</span>
                    <strong>{translateBlockType(selectedBlock.type)}</strong>
                  </div>
                  <div>
                    <span>Повтор</span>
                    <strong>{describeRepeatRule(selectedBlock.repeatRule)}</strong>
                  </div>
                </>
              )}
            </div>
            {selectedTask && (
              <div className={styles.mobilePlannerSheetActions}>
                <button type="button" onClick={() => { onEditTask(selectedTask.id); setSelectedEventId(null); }}>Изменить</button>
                <button type="button" onClick={() => { onMarkTaskDone(selectedTask.id); setSelectedEventId(null); }}>
                  {selectedTask.status === 'done' ? 'Вернуть в работу' : 'Выполнено'}
                </button>
                <button
                  type="button"
                  className={styles.mobilePlannerSheetDanger}
                  onClick={() => {
                    if (window.confirm('Удалить задачу?')) {
                      onDeleteTask(selectedTask.id);
                      setSelectedEventId(null);
                    }
                  }}
                >
                  Удалить
                </button>
              </div>
            )}
            {selectedBlock && (
              <div className={styles.mobilePlannerSheetActions}>
                <button type="button" onClick={() => { onEditTimeBlock(selectedBlock.id); setSelectedEventId(null); }}>Изменить блок</button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function PlannerPage() {
  const authorized = useAuthGuard();
  const searchParams = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { setSyncing } = useSyncStatus();
  const { tasksApi, timeBlocksApi, tagsApi, scheduleApi, recommendationsApi, googleCalendarApi } = useApiFactory();
  const { refresh: refreshBadge } = useRecommendationsBadge();
  const tasksUseCase = useMemo(() => new TasksUseCase(tasksApi), [tasksApi]);
  const timeBlocksUseCase = useMemo(() => new TimeBlocksUseCase(timeBlocksApi), [timeBlocksApi]);
  const tagsUseCase = useMemo(() => new TagsUseCase(tagsApi), [tagsApi]);
  const scheduleUseCase = useMemo(() => new ScheduleUseCase(scheduleApi), [scheduleApi]);
  const googleCalendarUseCase = useMemo(() => new GoogleCalendarUseCase(googleCalendarApi), [googleCalendarApi]);

  const [initialLoading, setInitialLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [blocks, setBlocks] = useState<TimeBlock[]>([]);
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [snapshots, setSnapshots] = useState<ScheduleSnapshot[]>([]);
  const [planMessage, setPlanMessage] = useState('');
  const [lastConflictTitles, setLastConflictTitles] = useState<string[]>([]);
  const [conflictDetails, setConflictDetails] = useState<ScheduleConflictDetail[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<GoogleCalendarStatus | null>(null);
  const [showCalendarSyncOffer, setShowCalendarSyncOffer] = useState(false);
  const [calendarSyncMessage, setCalendarSyncMessage] = useState('');
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [versionAction, setVersionAction] = useState<'save' | 'restore' | null>(null);

  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTaskForModal, setEditingTaskForModal] = useState<Task | null>(null);
  const [autoPlanPrompt, setAutoPlanPrompt] = useState<'task' | 'timeBlock' | 'displaced' | null>(null);

  const [viewMode, setViewMode] = useState<PlannerViewMode>('week');
  const [formType, setFormType] = useState<FormType>('task');
  const [showForm, setShowForm] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPreferredStart, setTaskPreferredStart] = useState('');
  const [taskDuration, setTaskDuration] = useState(60);
  const [taskPriority, setTaskPriority] = useState(3);
  const [taskDeadline, setTaskDeadline] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  const [blockTitle, setBlockTitle] = useState('');
  const [blockDescription, setBlockDescription] = useState('');
  const [blockType, setBlockType] = useState('study');
  const [blockStart, setBlockStart] = useState('');
  const [blockEnd, setBlockEnd] = useState('');
  const [blockRepeatRule, setBlockRepeatRule] = useState('none');
  const [blockColor, setBlockColor] = useState('#DADADA');
  const [blockColorOpen, setBlockColorOpen] = useState(false);
  const [blockIsFixed, setBlockIsFixed] = useState(true);
  const [blockAvailabilityMode, setBlockAvailabilityMode] = useState<TimeBlock['availabilityMode']>('visual_only');
  const [editingTimeBlockId, setEditingTimeBlockId] = useState<string | null>(null);

  const [planFrom, setPlanFrom] = useState('');
  const [planTo, setPlanTo] = useState('');
  const [exportingICal, setExportingICal] = useState(false);
  const [timelineDay, setTimelineDay] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('compress');
  const [breakDurationMin, setBreakDurationMin] = useState(30);
  const [now, setNow] = useState(() => new Date());
  const [dragPreview, setDragPreview] = useState<Record<string, TimelinePreview>>({});
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dragGuide, setDragGuide] = useState<TimelineGuide | null>(null);
  const [timelineNotice, setTimelineNotice] = useState('');
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineGridRef = useRef<HTMLDivElement | null>(null);
  const conflictPanelRef = useRef<HTMLDivElement | null>(null);
  const scheduleLoadVersionRef = useRef(0);
  const centeredTimelineDayRef = useRef<string | null>(null);
  const dragStateRef = useRef<TimelineDragState | null>(null);
  const dragPreviewRef = useRef<Record<string, TimelinePreview>>({});

  function showTimelineNotice(message: string) {
    setTimelineNotice(message);
    window.setTimeout(() => {
      setTimelineNotice((current) => (current === message ? '' : current));
    }, 4500);
  }

  async function loadScheduleRange(fromDate = planFrom, toDate = planTo) {
    if (!fromDate || !toDate) return;
    const fromIso = new Date(`${fromDate}T00:00:00`).toISOString();
    const toIso = new Date(`${toDate}T23:59:59`).toISOString();
    const version = ++scheduleLoadVersionRef.current;
    setSyncing(true);
    const range = await scheduleUseCase.getWeek(fromIso, toIso);
    if (scheduleLoadVersionRef.current !== version) return;
    setScheduleEntries(range.entries);
    setSyncing(false);
  }

  async function reload(fromDate = planFrom, toDate = planTo) {
    setSyncing(true);
    try {
      const [taskRes, blockRes, snapshotRes, statusRes] = await Promise.all([
        tasksUseCase.list(),
        timeBlocksUseCase.list(),
        scheduleUseCase.listSnapshots(),
        googleCalendarUseCase.status().catch(() => null),
      ]);
      const fullBlocks = await Promise.all(
        blockRes.items.map(async (block) => {
          try {
            return await timeBlocksUseCase.get(block.id);
          } catch {
            return block;
          }
        }),
      );
      setTasks(taskRes.items);
      setBlocks(fullBlocks);
      setSnapshots(snapshotRes.items);
      if (statusRes) setCalendarStatus(statusRes);
      await loadScheduleRange(fromDate, toDate);
    } finally {
      setSyncing(false);
      setInitialLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const dateParam = searchParams.get('date');
    const anchor = dateParam ? new Date(`${dateParam}T12:00:00`) : new Date();
    const start = new Date(anchor);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 0);
    const from = toLocalDateKey(start);
    const to = toLocalDateKey(end);
    setPlanFrom(from);
    setPlanTo(to);
    setTimelineDay(from);
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setViewMode('agenda');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!authorized || !planFrom || !planTo) return;
    void reload(planFrom, planTo).catch((err) => setPlanMessage(getReadableApiError(err, 'Не удалось загрузить планировщик.')));
    tagsUseCase.list().then(setAllTags).catch(() => {});
  }, [authorized, planFrom, planTo]);

  function resetTaskForm() {
    setTaskTitle('');
    setTaskDescription('');
    setTaskPreferredStart('');
    setTaskDuration(60);
    setTaskPriority(3);
    setTaskDeadline('');
    setEditingTaskId(null);
  }

  function resetTimeBlockForm() {
    setBlockTitle('');
    setBlockDescription('');
    setBlockType('study');
    setBlockStart('');
    setBlockEnd('');
    setBlockRepeatRule('none');
    setBlockColor('#DADADA');
    setBlockIsFixed(true);
    setBlockAvailabilityMode('visual_only');
    setEditingTimeBlockId(null);
  }

  function closeForm() {
    setShowForm(false);
    setEditingTaskId(null);
    setEditingTimeBlockId(null);
  }

  async function createTask(e: FormEvent) {
    e.preventDefault();
    if (taskDuration < 1) {
      setPlanMessage('Длительность задачи должна быть больше 0.');
      return;
    }
    if (taskPreferredStart && taskDeadline && new Date(taskPreferredStart) >= new Date(taskDeadline)) {
      setPlanMessage('Точное время начала должно быть раньше дедлайна.');
      return;
    }
    const payload = {
      title: taskTitle,
      description: taskDescription || null,
      actualStart: taskPreferredStart ? new Date(taskPreferredStart).toISOString() : null,
      durationMin: taskDuration,
      priority: taskPriority,
      complexity: 3,
      isSplitAllowed: false,
      deadline: taskDeadline ? new Date(taskDeadline).toISOString() : null,
    };
    try {
      const createdTask = !editingTaskId;
      setSyncing(true);
      if (editingTaskId) {
        const result = await tasksUseCase.update(editingTaskId, payload);
        if (result.displacedTasksCount > 0) setAutoPlanPrompt('displaced');
      } else {
        await tasksUseCase.create({
          title: payload.title,
          description: payload.description ?? undefined,
          actualStart: payload.actualStart ?? undefined,
          durationMin: payload.durationMin,
          priority: payload.priority,
          complexity: payload.complexity,
          isSplitAllowed: payload.isSplitAllowed,
          deadline: payload.deadline ?? undefined,
        });
      }

      resetTaskForm();
      setShowForm(false);
      await reload();
      if (createdTask) setAutoPlanPrompt('task');
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось сохранить задачу.'));
    } finally {
      setSyncing(false);
    }
  }

  async function createTimeBlock(e: FormEvent) {
    e.preventDefault();
    if (!blockStart || !blockEnd) return;
    if (new Date(blockStart) >= new Date(blockEnd)) {
      setPlanMessage('Время начала блока должно быть раньше времени конца.');
      return;
    }
    const payload = {
      title: blockTitle,
      description: blockDescription || undefined,
      color: normalizeHexColor(blockColor),
      type: blockType,
      startTime: new Date(blockStart).toISOString(),
      endTime: new Date(blockEnd).toISOString(),
      repeatRule: toRepeatRule(blockRepeatRule),
      isFixed: blockIsFixed,
      isActive: true,
      availabilityMode: blockAvailabilityMode,
    };

    try {
      const createdBlock = !editingTimeBlockId;
      setSyncing(true);
      if (editingTimeBlockId) {
        await timeBlocksUseCase.update(editingTimeBlockId, payload);
      } else {
        await timeBlocksUseCase.create(payload);
      }

      resetTimeBlockForm();
      setShowForm(false);
      await reload();
      if (createdBlock) setAutoPlanPrompt('timeBlock');
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось сохранить блок.'));
    } finally {
      setSyncing(false);
    }
  }

  async function beginEditTimeBlock(blockId: string) {
    try {
      const block = await timeBlocksUseCase.get(blockId);
      setSelectedItem(null);
      setFormType('timeBlock');
      setShowForm(true);
      setEditingTimeBlockId(block.id);
      setBlockTitle(block.title);
      setBlockDescription(block.description ?? '');
      setBlockType(block.type);
      setBlockStart(block.startTime);
      setBlockEnd(block.endTime);
      setBlockRepeatRule(fromRepeatRule(block.repeatRule));
      setBlockColor(normalizeHexColor(block.color ?? '#DADADA'));
      setBlockIsFixed(block.isFixed);
      setBlockAvailabilityMode(block.availabilityMode ?? 'visual_only');
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось загрузить блок для редактирования.'));
    }
  }

  async function beginEditTask(taskId: string) {
    try {
      const task = await tasksUseCase.get(taskId);
      setEditingTaskForModal(task as Task);
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось загрузить задачу для редактирования.'));
    }
  }

  async function markTaskDone(taskId: string) {
    try {
      setSyncing(true);
      const task = tasks.find((item) => item.id === taskId);
      await tasksUseCase.update(taskId, {
        status: task ? getStatusAfterDoneToggle(task) : 'done',
      });
      await reload();
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось изменить статус задачи.'));
    } finally {
      setSyncing(false);
    }
  }

  function taskDoneActionLabel(taskId: string) {
    return tasks.find((item) => item.id === taskId)?.status === 'done'
      ? 'Вернуть в работу'
      : 'Выполнено';
  }

  async function deleteTask(taskId: string) {
    try {
      setSyncing(true);
      await tasksUseCase.remove(taskId);
      await reload();
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось удалить задачу.'));
    } finally {
      setSyncing(false);
    }
  }

  async function deleteTimeBlock(blockId: string) {
    try {
      setSyncing(true);
      await timeBlocksUseCase.remove(blockId);
      await reload();
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось удалить блок времени.'));
    } finally {
      setSyncing(false);
    }
  }

  async function persistTaskTimelineChange(
    taskId: string,
    scheduleEntryId: string | null,
    nextStart: Date,
    nextEnd: Date,
  ) {
    const durationMin = Math.max(SLOT_MINUTES, Math.round((nextEnd.getTime() - nextStart.getTime()) / 60000));
    const actualStart = nextStart.toISOString();
    const endTime = nextEnd.toISOString();

    try {
      setSyncing(true);
      await Promise.all([
        tasksUseCase.update(taskId, {
          actualStart,
          durationMin,
        }),
        ...(scheduleEntryId
          ? [
              scheduleUseCase.updateEntry(scheduleEntryId, {
                startTime: actualStart,
                endTime,
              }),
            ]
          : []),
      ]);

      if (editingTaskId === taskId) {
        setTaskPreferredStart(actualStart);
        setTaskDuration(durationMin);
      }

      await reload();
    } catch (err) {
      const message = getReadableApiError(err, 'Не удалось изменить время задачи.');
      setPlanMessage(message);
      showTimelineNotice(message);
      await reload();
    } finally {
      dragPreviewRef.current = {};
      setDragPreview({});
      setDraggingEventId(null);
      setDragGuide(null);
      setSyncing(false);
    }
  }

  function beginTaskTimelineInteraction(
    e: ReactPointerEvent<HTMLElement>,
    event: TimelineEvent,
    mode: TimelineDragMode,
  ) {
    e.preventDefault();
    e.stopPropagation();

    const grid = timelineGridRef.current;
    if (!grid) return;

    dragStateRef.current = {
      eventId: event.id,
      taskId: event.sourceId,
      scheduleEntryId: event.scheduleEntryId,
      mode,
      initialClientY: e.clientY,
      initialStart: new Date(event.start),
      initialEnd: new Date(event.end),
      blockedReason: null,
    };
    setDraggingEventId(event.id);
    setTimelineNotice('');
    setDragGuide({
      top: `${((mode === 'resize-end' ? event.end.getHours() * 60 + event.end.getMinutes() : event.start.getHours() * 60 + event.start.getMinutes()) / DAY_MINUTES) * 100}%`,
      label: formatTimelineTime(mode === 'resize-end' ? event.end : event.start),
    });
    const nextPreview = {
      [event.id]: {
        start: new Date(event.start),
        end: new Date(event.end),
      },
    };
    dragPreviewRef.current = nextPreview;
    setDragPreview(nextPreview);
  }

  useEffect(() => {
    function handlePointerMove(e: PointerEvent) {
      const state = dragStateRef.current;
      const grid = timelineGridRef.current;
      if (!state || !grid) return;

      const gridRect = grid.getBoundingClientRect();
      if (gridRect.height <= 0) return;

      const deltaMinutes = snapMinutes(((e.clientY - state.initialClientY) / gridRect.height) * DAY_MINUTES);
      const dayStart = new Date(`${timelineDay}T00:00:00`).getTime();
      const dayEnd = new Date(`${timelineDay}T24:00:00`).getTime();
      const originalStart = state.initialStart.getTime();
      const originalEnd = state.initialEnd.getTime();
      const durationMs = originalEnd - originalStart;
      const minDurationMs = SLOT_MINUTES * 60000;
      const deltaMs = deltaMinutes * 60000;

      let nextStartMs = originalStart;
      let nextEndMs = originalEnd;
      let blockedReason: string | null = null;

      if (state.mode === 'move') {
        const rawStartMs = originalStart + deltaMs;
        if (rawStartMs < dayStart) {
          blockedReason = 'Нельзя переместить задачу раньше начала дня';
        } else if (rawStartMs > dayEnd - durationMs) {
          blockedReason = 'Задача должна полностью помещаться в выбранный день';
        }
        nextStartMs = clamp(rawStartMs, dayStart, dayEnd - durationMs);
        nextEndMs = nextStartMs + durationMs;
      } else if (state.mode === 'resize-start') {
        const rawStartMs = originalStart + deltaMs;
        if (rawStartMs < dayStart) {
          blockedReason = 'Нельзя поставить начало раньше начала дня';
        } else if (rawStartMs > originalEnd - minDurationMs) {
          blockedReason = `Минимальная длительность задачи — ${SLOT_MINUTES} минут`;
        }
        nextStartMs = clamp(rawStartMs, dayStart, originalEnd - minDurationMs);
      } else {
        const rawEndMs = originalEnd + deltaMs;
        if (rawEndMs < originalStart + minDurationMs) {
          blockedReason = `Минимальная длительность задачи — ${SLOT_MINUTES} минут`;
        } else if (rawEndMs > dayEnd) {
          blockedReason = 'Задача должна полностью помещаться в выбранный день';
        }
        nextEndMs = clamp(rawEndMs, originalStart + minDurationMs, dayEnd);
      }
      state.blockedReason = blockedReason;

      const nextPreview = {
        [state.eventId]: {
          start: new Date(nextStartMs),
          end: new Date(nextEndMs),
        },
      };
      dragPreviewRef.current = nextPreview;
      setDragPreview(nextPreview);
      const guideMinutes =
        state.mode === 'resize-end'
          ? new Date(nextEndMs).getHours() * 60 + new Date(nextEndMs).getMinutes()
          : new Date(nextStartMs).getHours() * 60 + new Date(nextStartMs).getMinutes();
      setDragGuide({
        top: `${(guideMinutes / DAY_MINUTES) * 100}%`,
        label: formatTimelineTime(state.mode === 'resize-end' ? new Date(nextEndMs) : new Date(nextStartMs)),
        isLimited: Boolean(blockedReason),
        message: blockedReason ?? undefined,
      });
    }

    function handlePointerUp() {
      const state = dragStateRef.current;
      if (!state) return;

      const preview = dragPreviewRef.current[state.eventId];
      dragStateRef.current = null;

      if (!preview) {
        setDraggingEventId(null);
        setDragGuide(null);
        return;
      }

      const changed =
        preview.start.getTime() !== state.initialStart.getTime() ||
        preview.end.getTime() !== state.initialEnd.getTime();

      if (!changed) {
        if (state.blockedReason) {
          setPlanMessage(state.blockedReason);
          showTimelineNotice(state.blockedReason);
        }
        dragPreviewRef.current = {};
        setDragPreview({});
        setDraggingEventId(null);
        setDragGuide(null);
        return;
      }

      void persistTaskTimelineChange(state.taskId, state.scheduleEntryId, preview.start, preview.end);
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [editingTaskId, scheduleUseCase, tasksUseCase, timelineDay]);

  async function runAutoPlan() {
    if (!planFrom || !planTo) return;
    try {
      setSyncing(true);
      setVersionAction('save');
      const fromIso = new Date(`${planFrom}T00:00:00`).toISOString();
      const toIso = new Date(`${planTo}T23:59:59`).toISOString();
      const snapshot = await scheduleUseCase.saveSnapshot('before_rebuild');
      setSnapshots([snapshot]);
      const rebuild = await scheduleUseCase.rebuild(fromIso, toIso, scheduleMode, breakDurationMin);
      const [range, taskRes] = await Promise.all([
        scheduleUseCase.getWeek(fromIso, toIso),
        tasksUseCase.list(),
      ]);
      setScheduleEntries(range.entries);
      setTasks(taskRes.items);
      const timeBlockEntries = range.entries.filter((entry) => entry.entryType === 'time_block').length;
      const taskEntries = range.entries.filter((entry) => entry.entryType === 'task').length;
      const conflictText = rebuild.conflicts.length > 0 ? rebuild.conflicts.join(', ') : 'нет';
      setLastConflictTitles(rebuild.conflicts);
      setConflictDetails(rebuild.conflictDetails ?? []);
      if (rebuild.planningImpact) rememberPlanningImpact(describeScheduleMode(rebuild.strategy), rebuild.planningImpact);
      setPlanMessage(
        `Перед перестроением сохранена версия расписания: ${new Date(snapshot.createdAt).toLocaleString('ru-RU')} · ${snapshot.itemsCount} записей. ${describeScheduleMode(rebuild.strategy)}: размещено задач ${taskEntries}, учтено блоков времени ${timeBlockEntries}, всего записей ${range.entries.length}, не размещено ${rebuild.skippedTasks}, конфликты: ${conflictText}.`,
      );
      setShowCalendarSyncOffer(Boolean(calendarStatus?.connected));
      setCalendarSyncMessage('');
      recommendationsApi.generate(fromIso, toIso, true).then(() => refreshBadge()).catch(() => {});
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось перестроить расписание.'));
    } finally {
      setVersionAction(null);
      setSyncing(false);
    }
  }

  async function syncPlannedChangesToGoogleCalendar() {
    setSyncingCalendar(true);
    setCalendarSyncMessage('');
    try {
      const result = await googleCalendarUseCase.syncCalendar();
      const status = await googleCalendarUseCase.status();
      setCalendarStatus(status);
      setShowCalendarSyncOffer(false);
      setCalendarSyncMessage(`Google Calendar обновлён: создано ${result.created}, обновлено ${result.updated}, удалено ${result.deleted}.`);
    } catch (error) {
      setCalendarSyncMessage(getReadableApiError(error, 'Не удалось синхронизировать Google Calendar.'));
    } finally {
      setSyncingCalendar(false);
    }
  }
  async function generateConflictRecommendations() {
    if (!planFrom || !planTo) return;
    try {
      setSyncing(true);
      const fromIso = new Date(`${planFrom}T00:00:00`).toISOString();
      const toIso = new Date(`${planTo}T23:59:59`).toISOString();
      await recommendationsApi.generate(fromIso, toIso, true);
      await refreshBadge();
      setPlanMessage('Рекомендации по конфликтам сформированы. Откройте раздел «Советы».');
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось сформировать рекомендации.'));
    } finally {
      setSyncing(false);
    }
  }

  async function saveCurrentVersion() {
    try {
      setSyncing(true);
      setVersionAction('save');
      const snapshot = await scheduleUseCase.saveSnapshot('manual_snapshot');
      setPlanMessage(`Текущая версия расписания сохранена: ${new Date(snapshot.createdAt).toLocaleString('ru-RU')} · ${snapshot.itemsCount} записей.`);
      await reload();
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось сохранить версию расписания.'));
    } finally {
      setVersionAction(null);
      setSyncing(false);
    }
  }

  async function restoreLatestVersion() {
    const latestSnapshot = snapshots[0];
    if (!latestSnapshot) return;

    try {
      setSyncing(true);
      setVersionAction('restore');
      const restored = await scheduleUseCase.restoreSnapshot(latestSnapshot.id);
      setPlanMessage(
        `Восстановлена сохранённая версия расписания от ${new Date(restored.createdAt).toLocaleString('ru-RU')}: ${restored.restoredEntries} записей.`,
      );
      await reload();
    } catch (err) {
      setPlanMessage(getReadableApiError(err, 'Не удалось восстановить версию расписания.'));
    } finally {
      setVersionAction(null);
      setSyncing(false);
    }
  }

  const plannerItems = useMemo<PlannerItem[]>(() => {
    const scheduledTaskItems = scheduleEntries
      .filter((entry) => entry.entryType === 'task' && entry.taskId)
      .map<PlannerItem | null>((entry) => {
        const task = tasks.find((item) => item.id === entry.taskId);
        if (!task) return null;
        return {
          kind: 'task',
          id: entry.id,
          sourceId: task.id,
          title: task.title,
          meta: `Задача • приоритет ${task.priority} • ${formatTime(entry.startTime)}-${formatTime(entry.endTime)} • ${formatScheduledTaskDuration(entry.startTime, entry.endTime, task.durationMin)}${task.deadline ? ` • дедлайн ${formatTime(task.deadline)}` : ''}`,
          at: entry.startTime,
          endAt: entry.endTime,
        };
      })
      .filter((item): item is PlannerItem => !!item);

    const scheduledTaskIds = new Set(scheduledTaskItems.map((item) => item.sourceId));

    const fallbackTaskItems = tasks
      .filter((task) => !scheduledTaskIds.has(task.id) && task.status !== 'done' && task.status !== 'cancelled')
      .map<PlannerItem>((task) => ({
        kind: 'task',
        id: task.id,
        sourceId: task.id,
        title: task.title,
        meta: `${task.actualStart ? 'Точное время не размещено • ' : ''}Задача • приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}${task.deadline ? ` • дедлайн ${formatTime(task.deadline)}` : ''}`,
        at: task.actualStart ?? null,
        endAt: task.actualStart ? new Date(new Date(task.actualStart).getTime() + task.durationMin * 60000).toISOString() : null,
      }));

    const dayKeys = listDayKeysBetween(planFrom, planTo);
    const blockItems = blocks.filter((block) => block.isActive).flatMap<PlannerItem>((block) =>
      dayKeys.flatMap((dayKey) =>
        buildBlockSegmentsForDay(block, dayKey).map((segment) => ({
          kind: 'timeBlock',
          id: `${block.id}-${segment.start.toISOString()}`,
          sourceId: block.id,
          title: block.title,
          meta: `Блок • ${translateBlockType(block.type)} • ${formatTime(segment.start)}-${formatTime(segment.end)}`,
          at: segment.start.toISOString(),
          endAt: segment.end.toISOString(),
        })),
      ),
    );

    return [...scheduledTaskItems, ...fallbackTaskItems, ...blockItems].sort((a, b) => {
      if (!a.at && !b.at) return 0;
      if (!a.at) return 1;
      if (!b.at) return -1;
      return new Date(a.at).getTime() - new Date(b.at).getTime();
    });
  }, [tasks, blocks, planFrom, planTo, scheduleEntries]);

  const groupedPlannerItems = useMemo<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    const map = new Map<string, DayGroup>();
    for (const item of plannerItems) {
      const key = item.at ? toLocalDateKey(item.at) : 'no-date';
      const title = item.at
        ? new Date(item.at).toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' })
        : 'Без даты';
      if (!map.has(key)) {
        const group: DayGroup = { key, title, items: [] };
        map.set(key, group);
        groups.push(group);
      }
      map.get(key)!.items.push(item);
    }
    return groups;
  }, [plannerItems]);

  const weekDays = useMemo(() => {
    if (!planFrom || !planTo) return [] as DayGroup[];
    const start = new Date(`${planFrom}T00:00:00`);
    const end = new Date(`${planTo}T23:59:59`);
    const taskItems = plannerItems.filter((item) => item.kind === 'task');
    const result: DayGroup[] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const key = toLocalDateKey(cursor);
      result.push({
        key,
        title: cursor.toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' }),
        items: taskItems.filter((item) => item.at && toLocalDateKey(item.at) === key),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return result;
  }, [planFrom, planTo, plannerItems]);

  const undatedItems = useMemo(
    () => plannerItems.filter((item) => item.kind === 'task' && !item.at),
    [plannerItems],
  );

  const unplacedTasks = useMemo(
    () => tasks.filter((task) =>
      task.status === 'pending'
      && task.scheduledMinutes === 0,
    ),
    [tasks],
  );

  const conflictTasks = useMemo(() => {
    const byId = new Map<string, Task>();

    for (const task of unplacedTasks) {
      byId.set(task.id, task);
    }

    if (conflictDetails.length > 0) {
      const idSet = new Set(conflictDetails.map((conflict) => conflict.taskId));
      for (const task of tasks) {
        if (idSet.has(task.id) && task.status !== 'done' && task.status !== 'cancelled') {
          byId.set(task.id, task);
        }
      }
    }

    if (lastConflictTitles.length > 0) {
      const titleSet = new Set(lastConflictTitles);
      for (const task of tasks) {
        if (titleSet.has(task.title) && task.status !== 'done' && task.status !== 'cancelled') {
          byId.set(task.id, task);
        }
      }
    }

    return Array.from(byId.values());
  }, [conflictDetails, lastConflictTitles, tasks, unplacedTasks]);

  const displayedConflictDetails = useMemo<ScheduleConflictDetail[]>(() => {
    const byTaskId = new Map(conflictDetails.map((conflict) => [conflict.taskId, conflict]));

    for (const task of conflictTasks) {
      if (byTaskId.has(task.id)) continue;

      byTaskId.set(task.id, {
        taskId: task.id,
        taskTitle: task.title,
        durationMin: task.durationMin,
        deadline: task.deadline,
        reasonCode: 'NO_FREE_SLOT',
        humanReason: task.actualStart
          ? `У задачи указано точное время ${formatDateTime(task.actualStart)}, но она ещё не встроена в расписание. Запустите сжатие расписания или измените точное время.`
          : 'Задача создана, но пока не имеет места в расписании. Запустите сжатие расписания или задайте точное время начала.',
        possibleActions: task.actualStart
          ? ['Проверить точное время начала', 'Запустить сжатие расписания', 'Изменить длительность или дедлайн']
          : ['Запустить сжатие расписания', 'Задать точное время начала', 'Изменить длительность или дедлайн'],
      });
    }

    return Array.from(byTaskId.values());
  }, [conflictDetails, conflictTasks]);

  useEffect(() => {
    if (searchParams.get('focus') !== 'conflicts') return;
    if (initialLoading || conflictTasks.length === 0) return;

    const handle = window.setTimeout(() => {
      conflictPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);

    return () => window.clearTimeout(handle);
  }, [conflictTasks.length, initialLoading, searchParams]);

  useEffect(() => {
    const blockParam = searchParams.get('newBlock');
    if (!blockParam || initialLoading) return;
    resetTimeBlockForm();
    setBlockType(blockParam);
    setFormType('timeBlock');
    setShowForm(true);
  }, [initialLoading, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const taskPreferredStartDisabledTimes = useMemo(() => {
    const dateValue = toDateInputValue(taskPreferredStart);
    return calculateDisabledTaskStartTimes(blocks, dateValue, taskDuration);
  }, [blocks, taskPreferredStart, taskDuration]);

  const timelineEvents = useMemo<TimelineEvent[]>(() => {
    if (!timelineDay) return [];

    const dayStart = new Date(`${timelineDay}T00:00:00`);
    const dayEnd = new Date(`${timelineDay}T23:59:59.999`);
    const dayEntries = scheduleEntries.filter((entry) =>
      intersectsDay(new Date(entry.startTime), new Date(entry.endTime), dayStart, dayEnd),
    );

    const rawEvents: TimelineEvent[] = [];
    const scheduledTaskIds = new Set<string>();
    const renderedBlockSegments = new Set<string>();
    const blockSegmentKey = (blockId: string, start: Date, end: Date) =>
      `${blockId}:${start.toISOString()}:${end.toISOString()}`;

    for (const entry of dayEntries) {
      const clipped = clipToDay(new Date(entry.startTime), new Date(entry.endTime), dayStart, dayEnd);

      if (entry.entryType === 'time_block' && entry.timeBlockId) {
        const block = blocks.find((item) => item.id === entry.timeBlockId);
        if (!block) continue;
        renderedBlockSegments.add(blockSegmentKey(block.id, clipped.start, clipped.end));
        rawEvents.push({
          id: entry.id,
          sourceId: block.id,
          scheduleEntryId: entry.id,
          kind: 'timeBlock',
          source: entry.source,
          title: block.title,
          start: clipped.start,
          end: clipped.end,
          color: block.color || '#D8D8D8',
          meta: translateBlockType(block.type),
        });
        continue;
      }

      if (entry.entryType === 'task' && entry.taskId) {
        const task = tasks.find((item) => item.id === entry.taskId);
        if (!task) continue;
        scheduledTaskIds.add(task.id);
        rawEvents.push({
          id: entry.id,
          sourceId: task.id,
          scheduleEntryId: entry.id,
          kind: 'task',
          source: entry.source,
          title: task.title,
          start: clipped.start,
          end: clipped.end,
          color: taskColor(task.priority, isDark),
          meta: `приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}`,
        });
      }
    }

    for (const task of tasks.filter((item) =>
      !scheduledTaskIds.has(item.id) &&
      item.status !== 'done' &&
      item.status !== 'cancelled' &&
      item.actualStart
    )) {
      const start = new Date(task.actualStart!);
      const end = new Date(start.getTime() + task.durationMin * 60000);
      if (!intersectsDay(start, end, dayStart, dayEnd)) continue;

      const clipped = clipToDay(start, end, dayStart, dayEnd);
      rawEvents.push({
        id: `preferred-${task.id}`,
        sourceId: task.id,
        scheduleEntryId: null,
        kind: 'task',
        source: 'preferred',
        title: task.title,
        start: clipped.start,
        end: clipped.end,
        color: taskColor(task.priority, isDark),
        meta: `ожидает планирования • приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}`,
      });
    }

    for (const block of blocks.filter((b) => b.isActive)) {
      for (const segment of buildBlockSegmentsForDay(block, timelineDay)) {
        const clipped = clipToDay(segment.start, segment.end, dayStart, dayEnd);
        const key = blockSegmentKey(block.id, clipped.start, clipped.end);
        if (renderedBlockSegments.has(key)) continue;
        rawEvents.push({
          id: `block-${block.id}-${clipped.start.toISOString()}`,
          sourceId: block.id,
          scheduleEntryId: null,
          kind: 'timeBlock',
          source: 'manual',
          title: block.title,
          start: clipped.start,
          end: clipped.end,
          color: block.color || '#D8D8D8',
          meta: translateBlockType(block.type),
        });
      }
    }

    return rawEvents.sort((left, right) => left.start.getTime() - right.start.getTime());
  }, [blocks, scheduleEntries, tasks, timelineDay, isDark]);

  const renderedTimelineEvents = useMemo(
    () =>
      timelineEvents.map((event) => {
        const preview = dragPreview[event.id];
        if (!preview) return event;
        return {
          ...event,
          start: preview.start,
          end: preview.end,
        };
      }),
    [dragPreview, timelineEvents],
  );

  // Виртуализация по скроллу: рендерим только события в видимой области таймлайна
  const [visibleMinutes, setVisibleMinutes] = useState({ start: 0, end: 1440 });

  const updateVisibleMinutes = useCallback(() => {
    const scroll = timelineScrollRef.current;
    const grid = timelineGridRef.current;
    if (!scroll || !grid || grid.clientHeight === 0) return;
    const buffer = 90; // 90 min render buffer above/below viewport
    const startMin = Math.max(0, (scroll.scrollTop / grid.clientHeight) * 1440 - buffer);
    const endMin = Math.min(1440, ((scroll.scrollTop + scroll.clientHeight) / grid.clientHeight) * 1440 + buffer);
    setVisibleMinutes((prev) => {
      if (Math.abs(prev.start - startMin) < 15 && Math.abs(prev.end - endMin) < 15) return prev;
      return { start: startMin, end: endMin };
    });
  }, []);

  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    updateVisibleMinutes();
    el.addEventListener('scroll', updateVisibleMinutes, { passive: true });
    return () => el.removeEventListener('scroll', updateVisibleMinutes);
  }, [updateVisibleMinutes, timelineDay]);

  const visibleTimelineEvents = useMemo(
    () =>
      renderedTimelineEvents.filter((event) => {
        const startMin = event.start.getHours() * 60 + event.start.getMinutes();
        const endMin = event.end.getHours() * 60 + event.end.getMinutes();
        return endMin > visibleMinutes.start && startMin < visibleMinutes.end;
      }),
    [renderedTimelineEvents, visibleMinutes],
  );

  const timelineHours = useMemo(
    () => Array.from({ length: 24 }, (_, index) => `${String(index).padStart(2, '0')}:00`),
    [],
  );

  const latestSnapshot = snapshots[0] ?? null;
  const [showSlots, setShowSlots] = useState(false);
  const [selectedItem, setSelectedItem] = useState<{ kind: PlannerItemKind; sourceId: string } | null>(null);

  const nowIndicator = useMemo(() => {
    if (timelineDay !== toLocalDateKey(now)) return null;
    const minutesFromStart = now.getHours() * 60 + now.getMinutes();
    return {
      top: `${(minutesFromStart / 1440) * 100}%`,
      label: formatTime(now),
    };
  }, [now, timelineDay]);

  const timelineDayLabel = useMemo(() => {
    if (!timelineDay) return '';
    return new Date(`${timelineDay}T12:00:00`).toLocaleDateString('ru-RU', {
      weekday: 'long', day: 'numeric', month: 'long',
    });
  }, [timelineDay]);

  function prevDay() {
    const d = new Date(`${timelineDay}T00:00:00`);
    d.setDate(d.getDate() - 1);
    setTimelineDay(toLocalDateKey(d));
  }
  function nextDay() {
    const d = new Date(`${timelineDay}T00:00:00`);
    d.setDate(d.getDate() + 1);
    setTimelineDay(toLocalDateKey(d));
  }

  useEffect(() => {
    const container = timelineScrollRef.current;
    if (!container) return;

    if (centeredTimelineDayRef.current === timelineDay) return;

    const totalHeight = container.scrollHeight - container.clientHeight;
    const isToday = timelineDay === toLocalDateKey(now);

    if (isToday) {
      const minutesFromStart = now.getHours() * 60 + now.getMinutes();
      const targetOffset = (minutesFromStart / 1440) * container.scrollHeight - container.clientHeight / 2;
      container.scrollTop = Math.max(0, Math.min(totalHeight, targetOffset));
      centeredTimelineDayRef.current = timelineDay;
      return;
    }

    if (renderedTimelineEvents.length === 0) {
      container.scrollTop = 0;
      centeredTimelineDayRef.current = timelineDay;
      return;
    }

    const firstEvent = [...renderedTimelineEvents].sort((left, right) => left.start.getTime() - right.start.getTime())[0];
    const minutesFromStart = firstEvent.start.getHours() * 60 + firstEvent.start.getMinutes();
    const targetOffset = (minutesFromStart / 1440) * container.scrollHeight - container.clientHeight / 2;
    container.scrollTop = Math.max(0, Math.min(totalHeight, targetOffset));
    centeredTimelineDayRef.current = timelineDay;
  }, [now, timelineDay, renderedTimelineEvents]);

  if (!authorized || initialLoading) return (
    <>
      <MobilePlannerSkeleton />
      <PlannerSkeleton />
    </>
  );

  const inspectedTask = selectedItem?.kind === 'task' ? tasks.find((t) => t.id === selectedItem.sourceId) ?? null : null;
  const inspectedBlock = selectedItem?.kind === 'timeBlock' ? blocks.find((b) => b.id === selectedItem.sourceId) ?? null : null;
  const showInspector = !!selectedItem && !showForm;

  return (
    <>
    <MobilePlannerView
      timelineDay={timelineDay}
      setTimelineDay={setTimelineDay}
      timelineEvents={timelineEvents}
      conflictTasks={conflictTasks}
      conflictDetails={displayedConflictDetails}
      tasks={tasks}
      blocks={blocks}
      planMessage={planMessage}
      latestSnapshot={latestSnapshot}
      savingVersion={versionAction === 'save'}
      restoringVersion={versionAction === 'restore'}
      onAdd={() => setShowCreateModal(true)}
      onCompress={() => void runAutoPlan()}
      onSaveVersion={() => void saveCurrentVersion()}
      onRestoreVersion={() => void restoreLatestVersion()}
      onGenerateRecommendations={() => void generateConflictRecommendations()}
      onEditTask={(taskId) => void beginEditTask(taskId)}
      onMarkTaskDone={(taskId) => void markTaskDone(taskId)}
      onDeleteTask={(taskId) => void deleteTask(taskId)}
      onEditTimeBlock={(blockId) => void beginEditTimeBlock(blockId)}
      now={now}
    />
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Планировщик</div>
        <div className={styles.spacer} />
        <div className={styles.pillToggle}>
          <button type="button" className={viewMode === 'day' ? styles.pillActive : ''} onClick={() => setViewMode('day')}>День</button>
          <button type="button" className={viewMode === 'week' ? styles.pillActive : ''} onClick={() => setViewMode('week')}>Неделя</button>
          <button type="button" className={viewMode === 'agenda' ? styles.pillActive : ''} onClick={() => setViewMode('agenda')}>Лента</button>
        </div>
        <button
          type="button"
          className={styles.secBtn}
          disabled={exportingICal || !planFrom || !planTo}
          onClick={async () => {
            setExportingICal(true);
            try {
              await scheduleApi.exportICal(
                new Date(`${planFrom}T00:00:00`).toISOString(),
                new Date(`${planTo}T23:59:59`).toISOString(),
              );
            } finally {
              setExportingICal(false);
            }
          }}
        >
          {exportingICal ? 'Скачивается...' : 'Экспорт .ics'}
        </button>
        <button type="button" className={styles.primaryBtn} onClick={() => setShowCreateModal(true)}>
          + Добавить
        </button>
      </div>

      {/* ── Scrollable content ── */}
      <div className={styles.content}>
        {/* Auto-plan card */}
        <div className={styles.autoPlanCard}>
          <div className={styles.cardTopRow}>
            <div className={styles.cardTitle}>Автопланирование</div>
            <div className={styles.cardHint}>Настройте диапазон и режим, затем нажмите «Запустить»</div>
          </div>
          <div className={styles.snapshotRow}>
            <button type="button" className={styles.secBtn} onClick={() => void saveCurrentVersion()}>
              Сохранить версию
            </button>
            <button type="button" className={styles.secBtn} onClick={() => void restoreLatestVersion()} disabled={!latestSnapshot}>
              Восстановить последнюю сохранённую версию расписания
            </button>
            {latestSnapshot && (
              <span className={styles.snapshotChip}>
                Последняя сохранённая версия расписания: {new Date(latestSnapshot.createdAt).toLocaleString('ru-RU')} · {latestSnapshot.itemsCount} записей
              </span>
            )}
          </div>
          <div className={`${styles.autoRow} ${scheduleMode === 'break_optimized' ? styles.autoRowBreak : styles.autoRowCompress}`}>
            <div className={styles.autoField}>
              <label className={styles.autoLabel} htmlFor="plan-from">С</label>
              <input id="plan-from" className={styles.dateField} type="date" value={planFrom} onChange={(e) => setPlanFrom(e.target.value)} />
            </div>
            <div className={styles.autoField}>
              <label className={styles.autoLabel} htmlFor="plan-to">По</label>
              <input id="plan-to" className={styles.dateField} type="date" value={planTo} onChange={(e) => setPlanTo(e.target.value)} />
            </div>
            <div className={styles.autoField}>
              <label className={styles.autoLabel} htmlFor="plan-strategy">Режим</label>
              <select id="plan-strategy" className={styles.formSelect} value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}>
                <option value="compress">Сжатие расписания</option>
                <option value="break_optimized">С учётом перерывов</option>
              </select>
            </div>
            {scheduleMode === 'break_optimized' && (
              <div className={styles.autoField}>
                <label className={styles.autoLabel} htmlFor="plan-break">Перерыв (мин)</label>
                <input id="plan-break" className={styles.formInput} type="number" min={15} max={360} step={15} value={breakDurationMin} onChange={(e) => setBreakDurationMin(Number(e.target.value))} />
              </div>
            )}
            <button type="button" className={styles.primaryBtn} style={{ alignSelf: 'flex-end' }} onClick={() => void runAutoPlan()}>
              ▶ Запустить
            </button>
          </div>
          {planMessage && <div className={styles.planResult}>{planMessage}</div>}
          {(showCalendarSyncOffer || calendarSyncMessage) && (
            <div className={styles.calendarSyncOffer}>
              <div>
                <strong>Google Calendar</strong>
                <span>{calendarSyncMessage || 'Расписание изменилось. Синхронизируйте изменения с Google Calendar.'}</span>
              </div>
              {showCalendarSyncOffer && (
                <button type="button" className={styles.secBtn} onClick={() => void syncPlannedChangesToGoogleCalendar()} disabled={syncingCalendar}>
                  {syncingCalendar ? 'Синхронизация...' : 'Синхронизировать изменения'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Conflict banner */}
        {conflictTasks.length > 0 && (
          <div ref={conflictPanelRef} className={styles.conflictBanner}>
            <div className={styles.conflictBannerHead}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <span className={styles.conflictBannerTitle}>Неразмещённые задачи</span>
              <span className={styles.conflictCount}>{conflictTasks.length}</span>
            </div>
            <p className={styles.conflictSubtext}>Эти задачи не удалось встроить в расписание. Измените длительность, дедлайн или точное время начала.</p>
            <div className={styles.conflictItems}>
              {displayedConflictDetails.map((conflict) => (
                <div key={conflict.taskId} className={styles.conflictItem}>
                  <span className={styles.conflictDot} />
                  <div className={styles.conflictItemBody}>
                    <span className={styles.conflictItemTitle}>{conflict.taskTitle}</span>
                    <span className={styles.conflictReasonChip}>{translateConflictReason(conflict.reasonCode)}</span>
                    <span className={styles.conflictItemMeta}>
                      {formatDurationMinutes(conflict.durationMin)}
                      {conflict.deadline ? ` · дедлайн ${formatTime(conflict.deadline)}` : ''}
                    </span>
                    <p>{conflict.humanReason}</p>
                    <ul>
                      {conflict.possibleActions.map((action) => <li key={action}>{action}</li>)}
                    </ul>
                  </div>
                  <div className={styles.conflictItemActions}>
                    <button type="button" className={styles.conflictEditLink} onClick={() => void beginEditTask(conflict.taskId)}>Изменить задачу</button>
                    <button type="button" className={styles.conflictEditLink} onClick={() => void runAutoPlan()} disabled={versionAction === 'save'}>Сжать расписание</button>
                    <button type="button" className={styles.conflictEditLink} onClick={() => void generateConflictRecommendations()}>Сформировать рекомендацию</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main row: content + form pane */}
        <div className={styles.mainRow}>
          <div className={styles.mainCol}>
            {/* Daily timeline — only in day mode */}
            <div className={styles.timelineCard} style={viewMode !== 'day' ? { display: 'none' } : undefined}>
              <div className={styles.timelineHead}>
                <div>
                  <div className={styles.cardTitle}>Дневная шкала</div>
                  <div className={styles.cardHint}>24 часа · сетка 15 мин · перетащи блок чтобы перенести</div>
                </div>
                <div className={styles.timelineControls}>
                  {viewMode === 'day' ? (
                    <div className={styles.dayNav}>
                      <button type="button" className={styles.dayNavBtn} onClick={prevDay} aria-label="Предыдущий день">‹</button>
                      <span className={styles.dayNavLabel}>{timelineDayLabel}</span>
                      <button type="button" className={styles.dayNavBtn} onClick={nextDay} aria-label="Следующий день">›</button>
                    </div>
                  ) : (
                    <input className={styles.dateField} type="date" value={timelineDay} onChange={(e) => setTimelineDay(e.target.value)} style={{ width: 160 }} />
                  )}
                  <div className={styles.timelineLegend}>
                    <span><i className={styles.legendTaskHigh} /> П3</span>
                    <span><i className={styles.legendTaskMid} /> П2</span>
                    <span><i className={styles.legendTaskLow} /> П1</span>
                    <span><i className={styles.legendBlock} /> Блок</span>
                    <span><i className={styles.legendGoogle} /> Google</span>
                  </div>
                </div>
              </div>
              <div ref={timelineScrollRef} className={styles.timelineViewport}>
                <div className={styles.dayTimeline}>
                  <div className={styles.hourLabels}>
                    {timelineHours.map((hour) => (
                      <div key={hour} className={styles.hourLabel}>{hour}</div>
                    ))}
                  </div>
                  <div ref={timelineGridRef} className={styles.timelineGrid}>
                    {Array.from({ length: 96 }, (_, index) => (
                      <div key={index} className={index % 4 === 0 ? styles.slotHour : styles.slotQuarter} />
                    ))}
                    <div className={styles.timelineEvents}>
                      {nowIndicator && (
                        <>
                          <div className={styles.nowLine} style={{ top: nowIndicator.top }} />
                          <span className={styles.nowLabel} style={{ top: nowIndicator.top }}>{nowIndicator.label}</span>
                        </>
                      )}
                      {dragGuide && (
                        <div
                          className={`${styles.dragGuideLine}${dragGuide.isLimited ? ' ' + styles.dragGuideLineLimited : ''}`}
                          style={{ top: dragGuide.top }}
                        >
                          <span className={styles.dragGuideLabel}>
                            {dragGuide.message ? `${dragGuide.label} · ${dragGuide.message}` : dragGuide.label}
                          </span>
                        </div>
                      )}
                      {timelineNotice && (
                        <div className={styles.timelineNotice} role="status" aria-live="polite">
                          {timelineNotice}
                        </div>
                      )}
                      {visibleTimelineEvents.map((event) => {
                        const minutesFromStart = event.start.getHours() * 60 + event.start.getMinutes();
                        const durationMinutes = Math.max(15, Math.round((event.end.getTime() - event.start.getTime()) / 60000));
                        const visualInsetMinutes = event.kind === 'task' ? getTaskTimelineInsetMinutes(durationMinutes) : getTimelineVisualInsetMinutes(durationMinutes);
                        const visualTopMinutes = minutesFromStart + visualInsetMinutes;
                        const visualHeightMinutes = Math.max(4, durationMinutes - visualInsetMinutes * 2);
                        return (
                          <article
                            key={event.id}
                            className={[
                              styles.timelineEvent,
                              event.kind === 'task' ? styles.timelineTask : styles.timelineBlock,
                              isGoogleCalendarEvent(event) ? styles.timelineGoogleEvent : '',
                              draggingEventId === event.id ? styles.timelineEventDragging : '',
                              event.kind === 'timeBlock' && event.meta === 'personal' ? styles.timelinePersonalBlock : '',
                              selectedItem?.sourceId === event.sourceId && event.kind === 'task' ? styles.timelineTaskSelected : '',
                              selectedItem?.sourceId === event.sourceId && event.kind === 'timeBlock' ? styles.timelineBlockSelected : '',
                            ].filter(Boolean).join(' ')}
                            style={{
                              top: `${(visualTopMinutes / 1440) * 100}%`,
                              height: `${(visualHeightMinutes / 1440) * 100}%`,
                              background: isGoogleCalendarEvent(event)
                                ? 'var(--surface)'
                                : event.kind === 'timeBlock'
                                  ? hexToRgba(event.color, isDark ? 0.18 : 0.2)
                                  : event.color,
                              color: isGoogleCalendarEvent(event)
                                ? 'var(--text)'
                                : event.kind === 'timeBlock'
                                  ? 'var(--text)'
                                  : contrastTextColor(event.color),
                              borderColor: event.kind === 'timeBlock' ? event.color : undefined,
                              borderLeftColor: event.kind === 'timeBlock' ? event.color : undefined,
                            }}
                            onClick={() => setSelectedItem({ kind: event.kind, sourceId: event.sourceId })}
                          >
                            {event.kind === 'task' && (
                              <>
                                <button type="button" className={`${styles.resizeHandle} ${styles.resizeHandleTop}`} onPointerDown={(e) => beginTaskTimelineInteraction(e, event, 'resize-start')} aria-label="Изменить начало задачи" title="Изменить начало" />
                                <button type="button" className={`${styles.resizeHandle} ${styles.resizeHandleBottom}`} onPointerDown={(e) => beginTaskTimelineInteraction(e, event, 'resize-end')} aria-label="Изменить конец задачи" title="Изменить конец" />
                              </>
                            )}
                            {event.kind === 'timeBlock' && (
                              <div className={styles.eventActions}>
                                <button type="button" onClick={() => beginEditTimeBlock(event.sourceId)}>Изменить</button>
                              </div>
                            )}
                            {event.kind === 'task' && (
                              <div className={styles.eventActions}>
                                <button type="button" className={styles.dragHandleButton} onPointerDown={(e) => beginTaskTimelineInteraction(e, event, 'move')} aria-label="Переместить задачу" title="Переместить задачу">
                                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M7 1L5 3h4L7 1Z M7 13l2-2H5l2 2Z M1 7l2 2V5L1 7Z M13 7l-2-2v4l2-2Z" fill="currentColor"/>
                                    <line x1="7" y1="2" x2="7" y2="12" stroke="currentColor" strokeWidth="1.2"/>
                                    <line x1="2" y1="7" x2="12" y2="7" stroke="currentColor" strokeWidth="1.2"/>
                                  </svg>
                                </button>
                                <button type="button" onClick={() => void markTaskDone(event.sourceId)}>{taskDoneActionLabel(event.sourceId)}</button>
                                <button type="button" onClick={() => void beginEditTask(event.sourceId)}>Изменить</button>
                              </div>
                            )}
                            <strong>{event.title}</strong>
                            {isGoogleCalendarEvent(event) && <small className={styles.googleEventBadge}>Google Calendar</small>}
                            <span>{`${formatTime(event.start)}–${formatTime(event.end)}`}</span>
                            {event.kind === 'task' ? (
                              <>
                                <small>{`П${tasks.find((t) => t.id === event.sourceId)?.priority ?? ''}`}</small>
                                <small>{formatDurationMinutes(tasks.find((t) => t.id === event.sourceId)?.durationMin ?? durationMinutes)}</small>
                              </>
                            ) : (
                              <small>{event.meta}</small>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Week board or Agenda */}
            {viewMode !== 'day' && (viewMode === 'week' ? (
              <div>
                <div className={styles.boardHead}>
                  <div className={styles.cardTitle}>Недельная доска</div>
                </div>
                <div className={styles.weekGrid}>
                  {weekDays.map((day) => {
                    const isToday = day.key === new Date().toISOString().slice(0, 10);
                    return (
                      <div key={day.key} className={styles.weekDay}>
                        <div className={`${styles.weekDayHeader}${isToday ? ' ' + styles.today : ''}`}>
                          <span className={styles.weekDayLabel}>{day.title}</span>
                          <span className={styles.weekDayCount}>{day.items.length}</span>
                        </div>
                        <div className={styles.weekDayBody}>
                          {day.items.length === 0 ? (
                            <div className={styles.emptyDay}>Нет задач</div>
                          ) : day.items.map((item) => (
                            <div
                              key={`${item.kind}-${item.id}`}
                              className={`${styles.weekItem}${selectedItem?.sourceId === item.sourceId ? ' ' + styles.weekItemSelected : ''}`}
                              onClick={() => setSelectedItem({ kind: item.kind, sourceId: item.sourceId })}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') setSelectedItem({ kind: item.kind, sourceId: item.sourceId });
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                <div className={styles.weekItemDot} style={{ background: item.kind === 'task' ? '#5B6CF9' : '#6B7280', marginTop: 5 }} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <strong>{item.title}</strong>
                                  {item.at && <small>{formatTime(item.at)}</small>}
                                </div>
                              </div>
                              <div className={styles.actions}>
                                {item.kind === 'task' && (
                                  <>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); void beginEditTask(item.sourceId); }}>Изменить</button>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); void markTaskDone(item.sourceId); }}>{taskDoneActionLabel(item.sourceId)}</button>
                                    <button type="button" className={styles.danger} onClick={(e) => { e.stopPropagation(); void deleteTask(item.sourceId); }}>Удалить</button>
                                  </>
                                )}
                                {item.kind === 'timeBlock' && (
                                  <>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); beginEditTimeBlock(item.sourceId); }}>Изменить</button>
                                    <button type="button" className={styles.danger} onClick={(e) => { e.stopPropagation(); void deleteTimeBlock(item.sourceId); }}>Удалить</button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {undatedItems.length > 0 && (
                  <div className={styles.undatedSection}>
                    <div className={styles.cardTitle} style={{ marginBottom: 10 }}>Без даты ({undatedItems.length})</div>
                    <div className={styles.undatedList}>
                      {undatedItems.map((item) => (
                        <div key={`${item.kind}-${item.id}`} className={styles.undatedChip}>
                          <span className={styles.undatedChipDot} style={{ background: '#5B6CF9' }} />
                          <span>{item.title}</span>
                          <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--text-sec)', fontSize: 12 }} onClick={() => void beginEditTask(item.sourceId)}>Изменить</button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className={styles.agendaSection}>
                <div className={styles.cardTitle} style={{ marginBottom: 12 }}>Недельная лента</div>
                {groupedPlannerItems.map((group) => (
                  <div key={group.key} className={styles.dayGroup}>
                    <div className={styles.dayGroupHeader}>
                      <span className={styles.dayGroupLabel}>
                        {group.title}
                        <span className={styles.dayGroupCount}>{group.items.length}</span>
                      </span>
                    </div>
                    <div className={styles.dayItems}>
                      {group.items.map((item) => (
                        <div
                          key={`${item.kind}-${item.id}`}
                          className={`${styles.agendaItem}${selectedItem?.sourceId === item.sourceId ? ' ' + styles.agendaItemSelected : ''}`}
                          onClick={() => setSelectedItem({ kind: item.kind, sourceId: item.sourceId })}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') setSelectedItem({ kind: item.kind, sourceId: item.sourceId });
                          }}
                        >
                          <div className={styles.agendaTime}>
                            <div className={styles.agendaTimeStart}>{item.at ? formatTime(item.at) : '–'}</div>
                            {item.endAt && <div className={styles.agendaTimeEnd}>{formatTime(item.endAt)}</div>}
                          </div>
                          <div className={styles.agendaBody}>
                            <div className={styles.agendaTitle}>{item.title}</div>
                            <div className={styles.agendaMeta}>{item.meta}</div>
                          </div>
                          <div className={styles.agendaActions}>
                            {item.kind === 'task' && (
                              <>
                                <button type="button" style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit' }} onClick={(e) => { e.stopPropagation(); void beginEditTask(item.sourceId); }}>Изменить</button>
                                <button type="button" style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit', color: 'var(--success)' }} onClick={(e) => { e.stopPropagation(); void markTaskDone(item.sourceId); }}>{taskDoneActionLabel(item.sourceId)}</button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {plannerItems.length === 0 && <p className={styles.empty}>Пока нет элементов</p>}
              </div>
            ))}

            {/* Debug: schedule slots (collapsed by default) */}
            <div className={styles.slotsSection}>
              <button type="button" className={styles.slotsToggle} onClick={() => setShowSlots(!showSlots)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: showSlots ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}><path d="M6 9l6 6 6-6"/></svg>
                Технические записи расписания ({scheduleEntries.length})
              </button>
              {showSlots && (
                <div style={{ marginTop: 10 }}>
                  {scheduleEntries.map((entry) => (
                    <div key={entry.id} className={styles.slotRow}>
                      <span className={`${styles.slotChip}${entry.entryType === 'time_block' ? ' ' + styles.slotChipBlock : ''}`}>
                        {entry.entryType === 'task' ? 'TASK' : 'BLOCK'}
                      </span>
                      <span className={`${styles.slotStatus} ${
                        entry.status === 'planned'
                          ? styles.slotStatusPlanned
                          : entry.status === 'done'
                            ? styles.slotStatusDone
                            : styles.slotStatusPending
                      }`}>
                        {translateScheduleValue(entry.status)}
                      </span>
                      <span className={styles.slotTime}>{new Date(entry.startTime).toLocaleString('ru-RU')} – {new Date(entry.endTime).toLocaleString('ru-RU')}</span>
                      <span className={styles.slotSource}>{translateScheduleValue(entry.source)}</span>
                    </div>
                  ))}
                  {scheduleEntries.length === 0 && <p className={styles.empty}>Пока нет слотов. Запусти автопланирование.</p>}
                </div>
              )}
            </div>
          </div>

          {/* Inspector pane */}
          {showInspector && (
            <div className={styles.inspectorPane}>
              <div className={styles.formPaneHead}>
                <h3>{inspectedTask ? inspectedTask.title : inspectedBlock ? inspectedBlock.title : ''}</h3>
                <button type="button" className={styles.formCloseBtn} onClick={() => setSelectedItem(null)}>✕</button>
              </div>

              {inspectedTask && (
                <div className={styles.inspectorBody}>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Статус</span>
                    <span className={styles.inspectorValue}>{
                      inspectedTask.status === 'done' ? 'Выполнено' :
                      inspectedTask.status === 'in_progress' ? 'В процессе' :
                      inspectedTask.status === 'scheduled' ? 'Запланировано' :
                      inspectedTask.status === 'cancelled' ? 'Отменено' : 'Ожидает'
                    }</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Приоритет</span>
                    <span className={styles.inspectorValue}>
                      {translateTaskPriority(inspectedTask.priority)} · P{inspectedTask.priority}
                    </span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Длительность</span>
                    <span className={styles.inspectorValue}>{formatDurationMinutes(inspectedTask.durationMin)}</span>
                  </div>
                  {inspectedTask.deadline && (
                    <div className={styles.inspectorRow}>
                      <span className={styles.inspectorLabel}>Дедлайн</span>
                      <span className={styles.inspectorValue}>{new Date(inspectedTask.deadline).toLocaleDateString('ru-RU')}</span>
                    </div>
                  )}
                  {inspectedTask.actualStart && (
                    <div className={styles.inspectorRow}>
                      <span className={styles.inspectorLabel}>Начало</span>
                      <span className={styles.inspectorValue}>{formatTime(inspectedTask.actualStart)}</span>
                    </div>
                  )}
                  <div className={styles.inspectorActions}>
                    <button type="button" className={styles.inspectorBtnPrimary} onClick={() => void beginEditTask(inspectedTask.id)}>Изменить</button>
                    <button type="button" className={styles.inspectorBtnSuccess} onClick={() => void markTaskDone(inspectedTask.id)}>
                      {inspectedTask.status === 'done' ? 'Вернуть в работу' : 'Выполнено'}
                    </button>
                    <button type="button" className={styles.inspectorBtnDanger} onClick={() => { void deleteTask(inspectedTask.id); setSelectedItem(null); }}>Удалить</button>
                  </div>
                </div>
              )}

              {inspectedBlock && (
                <div className={styles.inspectorBody}>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Тип</span>
                    <span className={styles.inspectorValue}>{translateBlockType(inspectedBlock.type)}</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Режим</span>
                    <span className={styles.inspectorValue}>{inspectedBlock.isFixed ? 'Фиксированный' : 'Гибкий'}</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Повтор</span>
                    <span className={styles.inspectorValue}>{describeRepeatRule(inspectedBlock.repeatRule)}</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Занятость</span>
                    <span className={styles.inspectorValue}>{describeAvailabilityMode(inspectedBlock.availabilityMode)}</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Начало</span>
                    <span className={styles.inspectorValue}>{formatTime(inspectedBlock.startTime)}</span>
                  </div>
                  <div className={styles.inspectorRow}>
                    <span className={styles.inspectorLabel}>Конец</span>
                    <span className={styles.inspectorValue}>{formatTime(inspectedBlock.endTime)}</span>
                  </div>
                  <div className={styles.inspectorActions}>
                    <button type="button" className={styles.inspectorBtnPrimary} onClick={() => beginEditTimeBlock(inspectedBlock.id)}>Изменить</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Empty inspector hint */}
          {!showInspector && !showForm && (
            <div className={styles.inspectorHint}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.3 }}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <span>Выберите элемент в расписании</span>
            </div>
          )}

        </div>
      </div>
    </div>

    {showCreateModal && (
      <CreateTaskModal
        tasks={tasks}
        allTags={allTags}
        tagsApi={tagsApi}
        tasksUseCase={tasksUseCase}
        timeBlocksUseCase={timeBlocksUseCase}
        onTaskSaved={() => void reload()}
        onTimeBlockSaved={() => void reload()}
        onTaskCreated={() => setAutoPlanPrompt('task')}
        onTimeBlockCreated={() => setAutoPlanPrompt('timeBlock')}
        onScheduleDisplaced={() => setAutoPlanPrompt('displaced')}
        onTagCreated={(tag) => setAllTags((prev) => [...prev, tag].sort((a, b) => a.name.localeCompare(b.name)))}
        onClose={() => setShowCreateModal(false)}
      />
    )}
    {editingTaskForModal && (
      <CreateTaskModal
        tasks={tasks}
        allTags={allTags}
        tagsApi={tagsApi}
        tasksUseCase={tasksUseCase}
        timeBlocksUseCase={timeBlocksUseCase}
        editingTask={editingTaskForModal}
        onTaskSaved={() => { void reload(); setEditingTaskForModal(null); }}
        onTimeBlockSaved={() => void reload()}
        onTagCreated={(tag) => setAllTags((prev) => [...prev, tag].sort((a, b) => a.name.localeCompare(b.name)))}
        onClose={() => setEditingTaskForModal(null)}
      />
    )}
    <AutoPlanPrompt
      open={autoPlanPrompt !== null}
      kind={autoPlanPrompt ?? 'task'}
      onClose={() => setAutoPlanPrompt(null)}
      onCompleted={reload}
    />
    {showForm && formType === 'timeBlock' && (
      <div className={styles.tbModalOverlay}>
        <div className={styles.tbModal}>
          <div className={styles.tbModalHeader}>
            <h3 className={styles.tbModalTitle}>{editingTimeBlockId ? 'Редактировать блок' : 'Новый блок'}</h3>
            <button type="button" className={styles.formCloseBtn} onClick={closeForm}>✕</button>
          </div>
          <form className={styles.tbModalBody} onSubmit={createTimeBlock}>
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="planner-block-title">Название</label>
              <input id="planner-block-title" className={styles.formInput} value={blockTitle} onChange={(e) => setBlockTitle(e.target.value)} placeholder="Сон / Работа / Спорт" required />
            </div>
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="planner-block-desc">Описание</label>
              <textarea id="planner-block-desc" className={styles.formTextarea} value={blockDescription} onChange={(e) => setBlockDescription(e.target.value)} rows={2} placeholder="Краткий контекст" />
            </div>
            <div className={styles.tbModalRow}>
              <div className={styles.formField}>
                <label className={styles.formLabel} htmlFor="planner-block-type">Тип</label>
                <select id="planner-block-type" className={styles.formSelect} value={blockType} onChange={(e) => setBlockType(e.target.value)}>
                  <option value="sleep">сон</option>
                  <option value="work">работа</option>
                  <option value="study">учеба</option>
                  <option value="meeting">встреча</option>
                  <option value="personal">личное</option>
                  <option value="sport">спорт</option>
                  <option value="other">другое</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label className={styles.formLabel} htmlFor="planner-block-repeat">Повтор</label>
                <select id="planner-block-repeat" className={styles.formSelect} value={blockRepeatRule} onChange={(e) => setBlockRepeatRule(e.target.value)}>
                  <option value="none">Без повтора</option>
                  <option value="daily">Каждый день</option>
                  <option value="weekdays">По будням</option>
                  <option value="weekly">Каждую неделю</option>
                </select>
              </div>
            </div>
            <div className={styles.tbModalRow}>
              <div className={styles.formField}>
                <label className={styles.formLabel} htmlFor="planner-block-start">Начало</label>
                <QuarterDateTimeField dateId="planner-block-start" timeId="planner-block-start-time" value={blockStart} onChange={setBlockStart} required />
              </div>
              <div className={styles.formField}>
                <label className={styles.formLabel} htmlFor="planner-block-end">Конец</label>
                <QuarterDateTimeField dateId="planner-block-end" timeId="planner-block-end-time" value={blockEnd} onChange={setBlockEnd} required />
              </div>
            </div>
            <div className={styles.tbModalRow}>
              <div className={styles.formField} style={{ flex: 1 }}>
                <label className={styles.formLabel} htmlFor="planner-block-color">Цвет</label>
                <div className={styles.colorPickerWrap}>
                  <button
                    type="button"
                    className={styles.colorPickerTrigger}
                    onClick={() => setBlockColorOpen((o) => !o)}
                  >
                    <span className={styles.colorPickerDot} style={{ background: blockColor }} />
                    <span>{blockColor.toUpperCase()}</span>
                  </button>
                  {blockColorOpen && (
                    <>
                      <div className={styles.colorPickerBackdrop} onClick={() => setBlockColorOpen(false)} />
                      <div className={styles.colorPickerPopup}>
                        {BLOCK_COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`${styles.colorSwatch} ${blockColor.toUpperCase() === preset.toUpperCase() ? styles.colorSwatchActive : ''}`}
                            style={{ background: preset }}
                            onClick={() => { setBlockColor(preset); setBlockColorOpen(false); }}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
              <label className={styles.tbModalCheckbox}>
                <input type="checkbox" checked={blockIsFixed} onChange={(e) => setBlockIsFixed(e.target.checked)} />
                Фиксированный
              </label>
            </div>
            <div className={styles.formField}>
              <label className={styles.formLabel} htmlFor="planner-block-availability">Влияние на задачи</label>
              <select
                id="planner-block-availability"
                className={styles.formSelect}
                value={blockAvailabilityMode}
                onChange={(e) => setBlockAvailabilityMode(e.target.value as TimeBlock['availabilityMode'])}
              >
                <option value="visual_only">Не блокирует задачи</option>
                <option value="blocks_time">Блокирует задачи</option>
                <option value="allows_tasks">Рабочая зона без расширения рабочего времени</option>
              </select>
            </div>
            <button type="submit" className={styles.primaryBtn}>
              {editingTimeBlockId ? 'Обновить блок' : 'Сохранить блок'}
            </button>
          </form>
        </div>
      </div>
    )}
    </>
  );
}

function PlannerSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 24px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <Sk w={120} h={18} />
        <div style={{ flex: 1 }} />
        <Sk w={140} h={32} radius={20} />
        <Sk w={100} h={36} radius={8} />
      </div>
      <div style={{ margin: '16px 24px', background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Sk w={120} h={14} />
          <Sk w={80} h={30} radius={8} />
          <Sk w={80} h={30} radius={8} />
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Sk w={130} h={36} radius={8} />
          <Sk w={130} h={36} radius={8} />
          <Sk w={160} h={36} radius={8} />
          <Sk w={110} h={36} radius={8} style={{ marginLeft: 'auto' }} />
        </div>
      </div>
      <div style={{ flex: 1, margin: '0 24px 24px', background: 'var(--surface)', borderRadius: 'var(--radius)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', padding: '10px 0 10px 44px' }}>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <Sk w={24} h={11} />
              <Sk w={28} h={28} radius={14} />
            </div>
          ))}
        </div>
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          <div style={{ width: 44, flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} style={{ height: 52, display: 'flex', alignItems: 'flex-start', paddingTop: 4, justifyContent: 'center' }}>
                <Sk w={28} h={10} />
              </div>
            ))}
          </div>
          {Array.from({ length: 7 }).map((_, di) => (
            <div key={di} style={{ flex: 1, position: 'relative', padding: '4px 4px 0' }}>
              {di % 2 === 0 && <Sk h={52} radius={6} style={{ position: 'absolute', top: 12, left: 4, right: 4 }} />}
              {di % 3 === 0 && <Sk h={80} radius={6} style={{ position: 'absolute', top: di === 0 ? 72 : 24, left: 4, right: 4 }} />}
              {di % 2 === 1 && <Sk h={36} radius={6} style={{ position: 'absolute', top: 40, left: 4, right: 4 }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}







