'use client';

import { FormEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useSyncStatus } from '@/components/layout/sync-status';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { TimeBlocksUseCase } from '@/use-cases/time-blocks-use-case';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { ScheduleEntry, ScheduleSnapshot, Task, TimeBlock } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import styles from './page.module.scss';

type PlannerItemKind = 'task' | 'timeBlock';
type PlannerViewMode = 'week' | 'agenda';
type FormType = 'task' | 'timeBlock';
type ScheduleMode = 'compress' | 'break_optimized';

type PlannerItem = {
  kind: PlannerItemKind;
  id: string;
  sourceId: string;
  title: string;
  meta: string;
  at: string | null;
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
};

type TimelineGuide = {
  top: string;
  label: string;
};

const SLOT_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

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

function taskColor(priority: number) {
  if (priority >= 3) return '#111111';
  if (priority === 2) return '#5B5B5B';
  return '#A0A0A0';
}

function toRepeatRule(value: string) {
  switch (value) {
    case 'daily':
      return 'FREQ=DAILY';
    case 'weekdays':
      return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekly':
      return 'FREQ=WEEKLY';
    default:
      return undefined;
  }
}

function fromRepeatRule(value: string | null) {
  switch (value) {
    case 'FREQ=DAILY':
      return 'daily';
    case 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR':
      return 'weekdays';
    case 'FREQ=WEEKLY':
      return 'weekly';
    default:
      return 'none';
  }
}

function normalizeHexColor(value: string) {
  const normalized = value.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(normalized)) return normalized;
  return '#DADADA';
}

const BLOCK_COLOR_PRESETS = [
  '#5B6CF9', '#0EA5E9', '#8B5CF6', '#EC4899',
  '#F59E0B', '#10B981', '#EF4444', '#6B7280',
  '#0284C7', '#DB2777', '#D97706', '#059669',
  '#4B5563', '#111111', '#DADADA',
];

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
  return 'С учетом перерывов';
}

function calculateDisabledTaskStartTimes(blocks: TimeBlock[], dateValue: string, durationMin: number) {
  if (!dateValue) return new Set<string>();

  const disabled = new Set<string>();
  const blockedSegments = blocks
    .filter((block) => block.isActive && block.isFixed)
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

export default function PlannerPage() {
  const authorized = useAuthGuard();
  const { setSyncing } = useSyncStatus();
  const { tasksApi, timeBlocksApi, scheduleApi, recommendationsApi } = useApiFactory();
  const { refresh: refreshBadge } = useRecommendationsBadge();
  const tasksUseCase = new TasksUseCase(tasksApi);
  const timeBlocksUseCase = new TimeBlocksUseCase(timeBlocksApi);
  const scheduleUseCase = new ScheduleUseCase(scheduleApi);

  const [initialLoading, setInitialLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [blocks, setBlocks] = useState<TimeBlock[]>([]);
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [snapshots, setSnapshots] = useState<ScheduleSnapshot[]>([]);
  const [planMessage, setPlanMessage] = useState('');
  const [lastConflictTitles, setLastConflictTitles] = useState<string[]>([]);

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
  const [editingTimeBlockId, setEditingTimeBlockId] = useState<string | null>(null);

  const [planFrom, setPlanFrom] = useState('');
  const [planTo, setPlanTo] = useState('');
  const [timelineDay, setTimelineDay] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('compress');
  const [breakDurationMin, setBreakDurationMin] = useState(30);
  const [now, setNow] = useState(() => new Date());
  const [dragPreview, setDragPreview] = useState<Record<string, TimelinePreview>>({});
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dragGuide, setDragGuide] = useState<TimelineGuide | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineGridRef = useRef<HTMLDivElement | null>(null);
  const centeredTimelineDayRef = useRef<string | null>(null);
  const dragStateRef = useRef<TimelineDragState | null>(null);
  const dragPreviewRef = useRef<Record<string, TimelinePreview>>({});

  async function loadScheduleRange(fromDate = planFrom, toDate = planTo) {
    if (!fromDate || !toDate) return;
    const fromIso = new Date(`${fromDate}T00:00:00`).toISOString();
    const toIso = new Date(`${toDate}T23:59:59`).toISOString();
    setSyncing(true);
    const range = await scheduleUseCase.getWeek(fromIso, toIso);
    setScheduleEntries(range.entries);
    setSyncing(false);
  }

  async function reload(fromDate = planFrom, toDate = planTo) {
    setSyncing(true);
    try {
      const [taskRes, blockRes, snapshotRes] = await Promise.all([
        tasksUseCase.list(),
        timeBlocksUseCase.list(),
        scheduleUseCase.listSnapshots(),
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
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 0);
    const from = toLocalDateKey(start);
    const to = toLocalDateKey(end);
    setPlanFrom(from);
    setPlanTo(to);
    setTimelineDay(from);
  }, []);

  useEffect(() => {
    if (!authorized || !planFrom || !planTo) return;
    void reload(planFrom, planTo).catch((err) => setPlanMessage(String(err)));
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
    setEditingTimeBlockId(null);
  }

  function openCreateForm(type: FormType = formType) {
    setFormType(type);
    if (type === 'task') {
      resetTaskForm();
    } else {
      resetTimeBlockForm();
    }
    setShowForm(true);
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
      setPlanMessage('Желаемое начало должно быть раньше дедлайна.');
      return;
    }
    const payload = {
      title: taskTitle,
      description: taskDescription || null,
      preferredStart: taskPreferredStart ? new Date(taskPreferredStart).toISOString() : null,
      durationMin: taskDuration,
      priority: taskPriority,
      complexity: 3,
      isSplitAllowed: false,
      deadline: taskDeadline ? new Date(taskDeadline).toISOString() : null,
    };
    try {
      setSyncing(true);
      if (editingTaskId) {
        await tasksUseCase.update(editingTaskId, payload);
      } else {
        await tasksUseCase.create({
          title: payload.title,
          description: payload.description ?? undefined,
          preferredStart: payload.preferredStart ?? undefined,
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
    } catch (err) {
      setPlanMessage(err instanceof Error ? err.message : 'Не удалось сохранить задачу.');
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
    };

    try {
      setSyncing(true);
      if (editingTimeBlockId) {
        await timeBlocksUseCase.update(editingTimeBlockId, payload);
      } else {
        await timeBlocksUseCase.create(payload);
      }

      resetTimeBlockForm();
      setShowForm(false);
      await reload();
    } catch (err) {
      setPlanMessage(err instanceof Error ? err.message : 'Не удалось сохранить блок.');
    } finally {
      setSyncing(false);
    }
  }

  async function beginEditTimeBlock(blockId: string) {
    try {
      const block = await timeBlocksUseCase.get(blockId);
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
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  async function beginEditTask(taskId: string) {
    try {
      const task = await tasksUseCase.get(taskId);
      setFormType('task');
      setShowForm(true);
      setEditingTaskId(task.id);
      setTaskTitle(task.title);
      setTaskDescription(task.description ?? '');
      setTaskPreferredStart(task.preferredStart ?? '');
      setTaskDuration(task.durationMin);
      setTaskPriority(task.priority);
      setTaskDeadline(task.deadline ?? '');
      setEditingTimeBlockId(null);
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  async function markTaskDone(taskId: string) {
    try {
      setSyncing(true);
      await tasksUseCase.markDone(taskId);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function deleteTask(taskId: string) {
    try {
      setSyncing(true);
      await tasksUseCase.remove(taskId);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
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
      setPlanMessage(String(err));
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
    const preferredStart = nextStart.toISOString();
    const endTime = nextEnd.toISOString();

    try {
      setSyncing(true);
      await Promise.all([
        tasksUseCase.update(taskId, {
          preferredStart,
          durationMin,
        }),
        ...(scheduleEntryId
          ? [
              scheduleUseCase.updateEntry(scheduleEntryId, {
                startTime: preferredStart,
                endTime,
              }),
            ]
          : []),
      ]);

      if (editingTaskId === taskId) {
        setTaskPreferredStart(preferredStart);
        setTaskDuration(durationMin);
      }

      await reload();
    } catch (err) {
      setPlanMessage(String(err));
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
    };
    setDraggingEventId(event.id);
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

      let nextStartMs = originalStart;
      let nextEndMs = originalEnd;

      if (state.mode === 'move') {
        nextStartMs = clamp(originalStart + deltaMinutes * 60000, dayStart, dayEnd - durationMs);
        nextEndMs = nextStartMs + durationMs;
      } else if (state.mode === 'resize-start') {
        nextStartMs = clamp(originalStart + deltaMinutes * 60000, dayStart, originalEnd - minDurationMs);
      } else {
        nextEndMs = clamp(originalEnd + deltaMinutes * 60000, originalStart + minDurationMs, dayEnd);
      }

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
      const fromIso = new Date(`${planFrom}T00:00:00`).toISOString();
      const toIso = new Date(`${planTo}T23:59:59`).toISOString();
      const rebuild = await scheduleUseCase.rebuild(fromIso, toIso, scheduleMode, breakDurationMin);
      const range = await scheduleUseCase.getWeek(fromIso, toIso);
      setScheduleEntries(range.entries);
      const timeBlockEntries = range.entries.filter((entry) => entry.entryType === 'time_block').length;
      const taskEntries = range.entries.filter((entry) => entry.entryType === 'task').length;
      const conflictText = rebuild.conflicts.length > 0 ? rebuild.conflicts.join(', ') : 'none';
      setLastConflictTitles(rebuild.conflicts);
      setPlanMessage(
        `${describeScheduleMode(rebuild.strategy)}: задач=${taskEntries}, временных блоков=${timeBlockEntries}, всего записей=${range.entries.length}, не размещено=${rebuild.skippedTasks}, конфликты=${conflictText === 'none' ? 'нет' : conflictText}`,
      );
      recommendationsApi.generate(fromIso, toIso, true).then(() => refreshBadge()).catch(() => {});
    } catch (err) {
      setPlanMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function saveCurrentVersion() {
    try {
      setSyncing(true);
      const snapshot = await scheduleUseCase.saveSnapshot('manual_snapshot');
      setPlanMessage(`Версия расписания сохранена: ${new Date(snapshot.createdAt).toLocaleString('ru-RU')}`);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    } finally {
      setSyncing(false);
    }
  }

  async function restoreLatestVersion() {
    const latestSnapshot = snapshots[0];
    if (!latestSnapshot) return;

    try {
      setSyncing(true);
      const restored = await scheduleUseCase.restoreSnapshot(latestSnapshot.id);
      setPlanMessage(
        `Восстановлена предыдущая версия расписания от ${new Date(restored.createdAt).toLocaleString('ru-RU')}`,
      );
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    } finally {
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
          meta: `Задача • приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}${task.deadline ? ` • дедлайн ${formatTime(task.deadline)}` : ''}`,
          at: entry.startTime,
        };
      })
      .filter((item): item is PlannerItem => !!item);

    const scheduledTaskIds = new Set(scheduledTaskItems.map((item) => item.sourceId));

    const fallbackTaskItems = tasks
      .filter((task) => !scheduledTaskIds.has(task.id))
      .map<PlannerItem>((task) => ({
        kind: 'task',
        id: task.id,
        sourceId: task.id,
        title: task.title,
        meta: `Задача • приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}${task.deadline ? ` • дедлайн ${formatTime(task.deadline)}` : ''}`,
        at: task.preferredStart ?? task.deadline,
      }));

    const dayKeys = listDayKeysBetween(planFrom, planTo);
    const blockItems = blocks.flatMap<PlannerItem>((block) =>
      dayKeys.flatMap((dayKey) =>
        buildBlockSegmentsForDay(block, dayKey).map((segment) => ({
          kind: 'timeBlock',
          id: `${block.id}-${segment.start.toISOString()}`,
          sourceId: block.id,
          title: block.title,
          meta: `Блок • ${translateBlockType(block.type)} • ${formatTime(segment.start)}-${formatTime(segment.end)}`,
          at: segment.start.toISOString(),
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

  const conflictTasks = useMemo(() => {
    if (lastConflictTitles.length === 0) return [] as Task[];
    const titleSet = new Set(lastConflictTitles);
    return tasks.filter((task) => titleSet.has(task.title) && task.status !== 'done' && task.status !== 'cancelled');
  }, [lastConflictTitles, tasks]);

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

    if (dayEntries.length > 0) {
      return dayEntries
        .map<TimelineEvent | null>((entry) => {
          const clipped = clipToDay(new Date(entry.startTime), new Date(entry.endTime), dayStart, dayEnd);

          if (entry.entryType === 'time_block' && entry.timeBlockId) {
            const block = blocks.find((item) => item.id === entry.timeBlockId);
            if (!block) return null;
            return {
              id: entry.id,
              sourceId: block.id,
              scheduleEntryId: entry.id,
              kind: 'timeBlock',
              title: block.title,
              start: clipped.start,
              end: clipped.end,
              color: block.color || '#D8D8D8',
              meta: translateBlockType(block.type),
            };
          }

          if (entry.entryType === 'task' && entry.taskId) {
            const task = tasks.find((item) => item.id === entry.taskId);
            if (!task) return null;
            return {
              id: entry.id,
              sourceId: task.id,
              scheduleEntryId: entry.id,
              kind: 'task',
              title: task.title,
              start: clipped.start,
              end: clipped.end,
              color: taskColor(task.priority),
              meta: `приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}`,
            };
          }

          return null;
        })
        .filter((event): event is TimelineEvent => !!event);
    }

    const rawEvents: TimelineEvent[] = [];

    for (const block of blocks) {
      for (const segment of buildBlockSegmentsForDay(block, timelineDay)) {
        rawEvents.push({
          id: `block-${block.id}-${segment.start.toISOString()}`,
          sourceId: block.id,
          scheduleEntryId: null,
          kind: 'timeBlock',
          title: block.title,
          start: segment.start,
          end: segment.end,
          color: block.color || '#D8D8D8',
          meta: translateBlockType(block.type),
        });
      }
    }

    for (const task of tasks) {
      if (!task.preferredStart) continue;
      const start = new Date(task.preferredStart);
      const end = new Date(start.getTime() + task.durationMin * 60000);
      if (!intersectsDay(start, end, dayStart, dayEnd)) continue;
      const clipped = clipToDay(start, end, dayStart, dayEnd);
      rawEvents.push({
        id: `task-${task.id}`,
        sourceId: task.id,
        scheduleEntryId: null,
        kind: 'task',
        title: task.title,
        start: clipped.start,
        end: clipped.end,
        color: taskColor(task.priority),
        meta: `приоритет ${task.priority} • ${formatDurationMinutes(task.durationMin)}`,
      });
    }

    return rawEvents.sort((left, right) => left.start.getTime() - right.start.getTime());
  }, [blocks, scheduleEntries, tasks, timelineDay]);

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

  const timelineHours = useMemo(
    () => Array.from({ length: 24 }, (_, index) => `${String(index).padStart(2, '0')}:00`),
    [],
  );

  const latestSnapshot = snapshots[0] ?? null;
  const [showSlots, setShowSlots] = useState(false);

  const nowIndicator = useMemo(() => {
    if (timelineDay !== toLocalDateKey(now)) return null;
    const minutesFromStart = now.getHours() * 60 + now.getMinutes();
    return {
      top: `${(minutesFromStart / 1440) * 100}%`,
      label: formatTime(now),
    };
  }, [now, timelineDay]);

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

  if (!authorized || initialLoading) return <PlannerSkeleton />;

  return (
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Планировщик</div>
        <div className={styles.spacer} />
        <div className={styles.pillToggle}>
          <button type="button" className={viewMode === 'week' ? styles.pillActive : ''} onClick={() => setViewMode('week')}>Неделя</button>
          <button type="button" className={viewMode === 'agenda' ? styles.pillActive : ''} onClick={() => setViewMode('agenda')}>Лента</button>
        </div>
        <button type="button" className={styles.primaryBtn} onClick={() => { if (showForm) { closeForm(); } else { openCreateForm(formType); } }}>
          + {showForm ? 'Закрыть' : 'Добавить'}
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
              Восстановить предыдущую версию
            </button>
            {latestSnapshot && (
              <span className={styles.snapshotChip}>
                Последняя версия: {new Date(latestSnapshot.createdAt).toLocaleString('ru-RU')} · {latestSnapshot.itemsCount} элементов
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
        </div>

        {/* Conflict banner */}
        {conflictTasks.length > 0 && (
          <div className={styles.conflictBanner}>
            <div className={styles.conflictBannerHead}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <span className={styles.conflictBannerTitle}>Неразмещённые задачи</span>
              <span className={styles.conflictCount}>{conflictTasks.length}</span>
            </div>
            <p className={styles.conflictSubtext}>Эти задачи не удалось встроить в расписание. Измените длительность, дедлайн или желаемое время.</p>
            <div className={styles.conflictItems}>
              {conflictTasks.map((task) => (
                <div key={task.id} className={styles.conflictItem}>
                  <span className={styles.conflictDot} />
                  <span className={styles.conflictItemTitle}>{task.title}</span>
                  <span className={styles.conflictItemMeta}>Приоритет {task.priority} · {formatDurationMinutes(task.durationMin)}{task.deadline ? ` · до ${formatTime(task.deadline)}` : ''}</span>
                  <button type="button" className={styles.conflictEditLink} onClick={() => void beginEditTask(task.id)}>Изменить →</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main row: content + form pane */}
        <div className={styles.mainRow}>
          <div className={styles.mainCol}>
            {/* Daily timeline */}
            <div className={styles.timelineCard}>
              <div className={styles.timelineHead}>
                <div>
                  <div className={styles.cardTitle}>Дневная шкала</div>
                  <div className={styles.cardHint}>24 часа · сетка 15 мин · перетащи блок чтобы перенести</div>
                </div>
                <div className={styles.timelineControls}>
                  <input className={styles.dateField} type="date" value={timelineDay} onChange={(e) => setTimelineDay(e.target.value)} style={{ width: 160 }} />
                  <div className={styles.timelineLegend}>
                    <span><i className={styles.legendTaskHigh} /> П3</span>
                    <span><i className={styles.legendTaskMid} /> П2</span>
                    <span><i className={styles.legendTaskLow} /> П1</span>
                    <span><i className={styles.legendBlock} /> Блок</span>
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
                        <div className={styles.nowLine} style={{ top: nowIndicator.top }}>
                          <span className={styles.nowLabel}>{nowIndicator.label}</span>
                        </div>
                      )}
                      {dragGuide && (
                        <div className={styles.dragGuideLine} style={{ top: dragGuide.top }}>
                          <span className={styles.dragGuideLabel}>{dragGuide.label}</span>
                        </div>
                      )}
                      {renderedTimelineEvents.map((event) => {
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
                              draggingEventId === event.id ? styles.timelineEventDragging : '',
                              event.kind === 'timeBlock' && event.meta === 'personal' ? styles.timelinePersonalBlock : '',
                            ].filter(Boolean).join(' ')}
                            style={{
                              top: `${(visualTopMinutes / 1440) * 100}%`,
                              height: `${(visualHeightMinutes / 1440) * 100}%`,
                              background: event.color,
                              color: event.color === '#111111' ? '#FFFFFF' : '#111111',
                            }}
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
                                <button type="button" className={styles.dragHandleButton} onPointerDown={(e) => beginTaskTimelineInteraction(e, event, 'move')} aria-label="Переместить задачу" title="Переместить задачу">⤢</button>
                                <button type="button" onClick={() => void markTaskDone(event.sourceId)}>Выполнено</button>
                                <button type="button" onClick={() => void beginEditTask(event.sourceId)}>Изменить</button>
                              </div>
                            )}
                            <strong>{event.title}</strong>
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
            {viewMode === 'week' ? (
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
                            <div key={`${item.kind}-${item.id}`} className={styles.weekItem}>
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
                                    <button type="button" onClick={() => void beginEditTask(item.sourceId)}>Изменить</button>
                                    <button type="button" onClick={() => void markTaskDone(item.sourceId)}>Выполнено</button>
                                    <button type="button" className={styles.danger} onClick={() => void deleteTask(item.sourceId)}>Удалить</button>
                                  </>
                                )}
                                {item.kind === 'timeBlock' && (
                                  <>
                                    <button type="button" onClick={() => beginEditTimeBlock(item.sourceId)}>Изменить</button>
                                    <button type="button" className={styles.danger} onClick={() => void deleteTimeBlock(item.sourceId)}>Удалить</button>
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
                        <div key={`${item.kind}-${item.id}`} className={styles.agendaItem}>
                          <div className={styles.agendaTime}>
                            <div className={styles.agendaTimeStart}>{item.at ? formatTime(item.at) : '–'}</div>
                          </div>
                          <div className={styles.agendaBody}>
                            <div className={styles.agendaTitle}>{item.title}</div>
                            <div className={styles.agendaMeta}>{item.meta}</div>
                          </div>
                          <div className={styles.agendaActions}>
                            {item.kind === 'task' && (
                              <>
                                <button type="button" style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit' }} onClick={() => void beginEditTask(item.sourceId)}>Изменить</button>
                                <button type="button" style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit', color: 'var(--success)' }} onClick={() => void markTaskDone(item.sourceId)}>Выполнено</button>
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
            )}

            {/* Schedule slots (collapsible) */}
            <div className={styles.slotsSection}>
              <button type="button" className={styles.slotsToggle} onClick={() => setShowSlots(!showSlots)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: showSlots ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}><path d="M6 9l6 6 6-6"/></svg>
                Запланированные слоты ({scheduleEntries.length})
              </button>
              {showSlots && (
                <div style={{ marginTop: 10 }}>
                  {scheduleEntries.map((entry) => (
                    <div key={entry.id} className={styles.slotRow}>
                      <span className={`${styles.slotChip}${entry.entryType === 'time_block' ? ' ' + styles.slotChipBlock : ''}`}>
                        {entry.entryType === 'task' ? 'TASK' : 'BLOCK'}
                      </span>
                      <span className={styles.slotStatus} style={{
                        background: entry.status === 'planned' ? '#ECFDF5' : entry.status === 'done' ? '#F0F0F0' : '#FFFBEB',
                        color: entry.status === 'planned' ? 'var(--success)' : entry.status === 'done' ? 'var(--text-sec)' : 'var(--warning)',
                      }}>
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

          {/* Form pane */}
          {showForm && (
            <div className={styles.formPane}>
              <div className={styles.formPaneHead}>
                <h3>{formType === 'task' ? (editingTaskId ? 'Редактировать задачу' : 'Новая задача') : (editingTimeBlockId ? 'Редактировать блок' : 'Новый блок')}</h3>
                <button type="button" className={styles.formCloseBtn} onClick={closeForm}>✕</button>
              </div>
              <div className={styles.pillToggle}>
                <button type="button" className={formType === 'task' ? styles.pillActive : ''} onClick={() => openCreateForm('task')}>Задача</button>
                <button type="button" className={formType === 'timeBlock' ? styles.pillActive : ''} onClick={() => openCreateForm('timeBlock')}>Временной блок</button>
              </div>

              {formType === 'task' ? (
                <form className={styles.formGrid} onSubmit={createTask}>
                  <div className={styles.formField}>
                    <label className={styles.formLabel} htmlFor="planner-task-title">Название задачи <span style={{ color: 'var(--error)' }}>*</span></label>
                    <input id="planner-task-title" className={styles.formInput} value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Например: Подготовить отчёт" required />
                  </div>
                  <div className={styles.formField}>
                    <label className={styles.formLabel} htmlFor="planner-task-desc">Описание</label>
                    <textarea id="planner-task-desc" className={styles.formTextarea} value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} rows={3} placeholder="Краткий контекст или заметки" />
                  </div>
                  <div className={styles.inline2}>
                    <div>
                      <label className={styles.formLabel} htmlFor="planner-task-start">Желаемое начало</label>
                      <QuarterDateTimeField dateId="planner-task-start" timeId="planner-task-start-time" value={taskPreferredStart} onChange={setTaskPreferredStart} disabledTimes={taskPreferredStartDisabledTimes} />
                    </div>
                    <div>
                      <label className={styles.formLabel} htmlFor="planner-task-deadline">Дедлайн</label>
                      <QuarterDateTimeField dateId="planner-task-deadline" timeId="planner-task-deadline-time" value={taskDeadline} onChange={setTaskDeadline} />
                    </div>
                  </div>
                  <div className={styles.inline2}>
                    <div className={styles.formField}>
                      <label className={styles.formLabel} htmlFor="planner-task-duration">Длительность (мин)</label>
                      <input id="planner-task-duration" className={styles.formInput} type="number" min={15} step={15} value={taskDuration} onChange={(e) => setTaskDuration(Number(e.target.value))} required />
                    </div>
                    <div className={styles.formField}>
                      <label className={styles.formLabel} htmlFor="planner-task-priority">Приоритет</label>
                      <select id="planner-task-priority" className={styles.formSelect} value={taskPriority} onChange={(e) => setTaskPriority(Number(e.target.value))}>
                        <option value={1}>● 1 — Критический</option>
                        <option value={2}>● 2 — Средний</option>
                        <option value={3}>● 3 — Низкий</option>
                      </select>
                    </div>
                  </div>
                  <div className={styles.hintBox}>
                    <span>Правило размещения</span>
                    <strong>Задача может перемещаться до дедлайна</strong>
                  </div>
                  <button type="submit" className={styles.formSubmitBtn}>{editingTaskId ? 'Сохранить изменения' : 'Создать задачу'}</button>
                </form>
              ) : (
                <form className={styles.formGrid} onSubmit={createTimeBlock}>
                  <div className={styles.formField}>
                    <label className={styles.formLabel} htmlFor="planner-block-title">Название блока <span style={{ color: 'var(--error)' }}>*</span></label>
                    <input id="planner-block-title" className={styles.formInput} value={blockTitle} onChange={(e) => setBlockTitle(e.target.value)} placeholder="Сон / Работа / Тренировка" required />
                  </div>
                  <div className={styles.formField}>
                    <label className={styles.formLabel} htmlFor="planner-block-desc">Описание</label>
                    <textarea id="planner-block-desc" className={styles.formTextarea} value={blockDescription} onChange={(e) => setBlockDescription(e.target.value)} rows={3} placeholder="Краткий контекст" />
                  </div>
                  <div className={styles.inline2} style={{ gridTemplateColumns: '1fr auto' }}>
                    <div className={styles.formField}>
                      <label className={styles.formLabel} htmlFor="planner-block-type">Тип блока</label>
                      <select id="planner-block-type" className={styles.formSelect} value={blockType} onChange={(e) => setBlockType(e.target.value)}>
                        <option value="sleep">🌙 Сон</option>
                        <option value="work">💼 Работа</option>
                        <option value="study">📚 Учёба</option>
                        <option value="meeting">📅 Встреча</option>
                        <option value="personal">🙂 Личное</option>
                        <option value="sport">🏃 Спорт</option>
                        <option value="other">✦ Другое</option>
                      </select>
                    </div>
                    <div className={styles.formField}>
                      <label className={styles.formLabel}>Цвет блока</label>
                      <div className={styles.colorPickerWrap}>
                        <button
                          type="button"
                          className={styles.colorPickerTrigger}
                          onClick={() => setBlockColorOpen((v) => !v)}
                        >
                          <span className={styles.colorPickerDot} style={{ background: blockColor }} />
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M6 9l6 6 6-6"/></svg>
                        </button>
                        {blockColorOpen && (
                          <>
                            <div className={styles.colorPickerBackdrop} onClick={() => setBlockColorOpen(false)} />
                            <div className={styles.colorPickerPopup}>
                              {BLOCK_COLOR_PRESETS.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  className={`${styles.colorSwatch} ${blockColor === c ? styles.colorSwatchActive : ''}`}
                                  style={{ background: c }}
                                  onClick={() => { setBlockColor(c); setBlockColorOpen(false); }}
                                  aria-label={c}
                                />
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <label className={styles.checkbox}>
                    <input type="checkbox" checked={blockIsFixed} onChange={(e) => setBlockIsFixed(e.target.checked)} />
                    Фиксированный блок (нельзя сдвинуть автопланировщиком)
                  </label>
                  <div className={styles.inline2}>
                    <div>
                      <label className={styles.formLabel} htmlFor="planner-block-start">Начало</label>
                      <QuarterDateTimeField dateId="planner-block-start" timeId="planner-block-start-time" value={blockStart} onChange={setBlockStart} required />
                    </div>
                    <div>
                      <label className={styles.formLabel} htmlFor="planner-block-end">Конец</label>
                      <QuarterDateTimeField dateId="planner-block-end" timeId="planner-block-end-time" value={blockEnd} onChange={setBlockEnd} required />
                    </div>
                  </div>
                  <div className={styles.formField}>
                    <label className={styles.formLabel} htmlFor="planner-block-repeat">Повторение</label>
                    <select id="planner-block-repeat" className={`${styles.formSelect} ${styles.repeatSelect}`} value={blockRepeatRule} onChange={(e) => setBlockRepeatRule(e.target.value)}>
                      <option value="none">Без повтора</option>
                      <option value="daily">Каждый день</option>
                      <option value="weekdays">По будням</option>
                      <option value="weekly">Каждую неделю</option>
                    </select>
                  </div>
                  <button type="submit" className={styles.formSubmitBtn}>{editingTimeBlockId ? 'Сохранить изменения' : 'Создать блок'}</button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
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
