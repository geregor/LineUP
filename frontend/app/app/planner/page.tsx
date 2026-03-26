'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { TimeBlocksUseCase } from '@/use-cases/time-blocks-use-case';
import { ScheduleUseCase } from '@/use-cases/schedule-use-case';
import { ScheduleEntry, Task, TimeBlock } from '@/types/api';
import styles from './page.module.scss';

type PlannerItemKind = 'task' | 'timeBlock';
type PlannerViewMode = 'week' | 'agenda';
type FormType = 'task' | 'timeBlock';
type ScheduleMode = 'priority' | 'break_optimized';

type PlannerItem = {
  kind: PlannerItemKind;
  id: string;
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
  title: string;
  start: Date;
  end: Date;
  color: string;
  meta: string;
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

function taskColor(priority: number) {
  if (priority >= 3) return '#111111';
  if (priority === 2) return '#5B5B5B';
  return '#A0A0A0';
}

export default function PlannerPage() {
  const authorized = useAuthGuard();
  const { tasksApi, timeBlocksApi, scheduleApi } = useApiFactory();
  const tasksUseCase = new TasksUseCase(tasksApi);
  const timeBlocksUseCase = new TimeBlocksUseCase(timeBlocksApi);
  const scheduleUseCase = new ScheduleUseCase(scheduleApi);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [blocks, setBlocks] = useState<TimeBlock[]>([]);
  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [planMessage, setPlanMessage] = useState('');

  const [viewMode, setViewMode] = useState<PlannerViewMode>('week');
  const [formType, setFormType] = useState<FormType>('task');
  const [showForm, setShowForm] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPreferredStart, setTaskPreferredStart] = useState('');
  const [taskDuration, setTaskDuration] = useState(60);
  const [taskPriority, setTaskPriority] = useState(3);
  const [taskDeadline, setTaskDeadline] = useState('');

  const [blockTitle, setBlockTitle] = useState('');
  const [blockDescription, setBlockDescription] = useState('');
  const [blockType, setBlockType] = useState('study');
  const [blockStart, setBlockStart] = useState('');
  const [blockEnd, setBlockEnd] = useState('');
  const [blockRepeatRule, setBlockRepeatRule] = useState('');
  const [blockColor, setBlockColor] = useState('#DADADA');
  const [blockIsFixed, setBlockIsFixed] = useState(true);

  const [planFrom, setPlanFrom] = useState('');
  const [planTo, setPlanTo] = useState('');
  const [timelineDay, setTimelineDay] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('priority');
  const [breakDurationMin, setBreakDurationMin] = useState(30);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  async function loadScheduleRange(fromDate = planFrom, toDate = planTo) {
    if (!fromDate || !toDate) return;
    const fromIso = new Date(`${fromDate}T00:00:00`).toISOString();
    const toIso = new Date(`${toDate}T23:59:59`).toISOString();
    const range = await scheduleUseCase.getWeek(fromIso, toIso);
    setScheduleEntries(range.entries);
  }

  async function reload(fromDate = planFrom, toDate = planTo) {
    const [taskRes, blockRes] = await Promise.all([tasksUseCase.list(), timeBlocksUseCase.list()]);
    setTasks(taskRes.items);
    setBlocks(blockRes.items);
    await loadScheduleRange(fromDate, toDate);
  }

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

  async function createTask(e: FormEvent) {
    e.preventDefault();
    await tasksUseCase.create({
      title: taskTitle,
      description: taskDescription || undefined,
      preferredStart: taskPreferredStart ? new Date(taskPreferredStart).toISOString() : undefined,
      durationMin: taskDuration,
      priority: taskPriority,
      complexity: 3,
      isSplitAllowed: false,
      deadline: taskDeadline ? new Date(taskDeadline).toISOString() : undefined,
    });
    setTaskTitle('');
    setTaskDescription('');
    setTaskPreferredStart('');
    setTaskDuration(60);
    setTaskPriority(3);
    setTaskDeadline('');
    setShowForm(false);
    await reload();
  }

  async function createTimeBlock(e: FormEvent) {
    e.preventDefault();
    if (!blockStart || !blockEnd) return;
    await timeBlocksUseCase.create({
      title: blockTitle,
      description: blockDescription || undefined,
      color: blockColor || undefined,
      type: blockType,
      startTime: new Date(blockStart).toISOString(),
      endTime: new Date(blockEnd).toISOString(),
      repeatRule: blockRepeatRule || undefined,
      isFixed: blockIsFixed,
      isActive: true,
    });
    setBlockTitle('');
    setBlockDescription('');
    setBlockStart('');
    setBlockEnd('');
    setBlockRepeatRule('');
    setBlockColor('#DADADA');
    setBlockIsFixed(true);
    setShowForm(false);
    await reload();
  }

  async function markTaskDone(taskId: string) {
    try {
      await tasksUseCase.markDone(taskId);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  async function deleteTask(taskId: string) {
    try {
      await tasksUseCase.remove(taskId);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  async function deleteTimeBlock(blockId: string) {
    try {
      await timeBlocksUseCase.remove(blockId);
      await reload();
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  async function runAutoPlan() {
    if (!planFrom || !planTo) return;
    try {
      const fromIso = new Date(`${planFrom}T00:00:00`).toISOString();
      const toIso = new Date(`${planTo}T23:59:59`).toISOString();
      const rebuild = await scheduleUseCase.rebuild(fromIso, toIso, scheduleMode, breakDurationMin);
      await loadScheduleRange(planFrom, planTo);
      setPlanMessage(
        `Rebuild done: strategy=${rebuild.strategy}, updated=${rebuild.updatedEntries}, skipped=${rebuild.skippedTasks}, conflicts=${rebuild.conflicts.join(', ') || 'none'}`,
      );
    } catch (err) {
      setPlanMessage(String(err));
    }
  }

  const plannerItems = useMemo<PlannerItem[]>(() => {
    const taskItems = tasks.map<PlannerItem>((task) => ({
      kind: 'task',
      id: task.id,
      title: task.title,
      meta: `Task • priority ${task.priority} • ${task.durationMin} min${task.deadline ? ` • deadline ${formatTime(task.deadline)}` : ''}`,
      at: task.preferredStart ?? task.deadline,
    }));

    const blockItems = blocks.map<PlannerItem>((block) => ({
      kind: 'timeBlock',
      id: block.id,
      title: block.title,
      meta: `TimeBlock • ${block.type} • ${formatTime(block.startTime)}-${formatTime(block.endTime)}`,
      at: block.startTime,
    }));

    return [...taskItems, ...blockItems].sort((a, b) => {
      if (!a.at && !b.at) return 0;
      if (!a.at) return 1;
      if (!b.at) return -1;
      return new Date(a.at).getTime() - new Date(b.at).getTime();
    });
  }, [tasks, blocks]);

  const groupedPlannerItems = useMemo<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    const map = new Map<string, DayGroup>();
    for (const item of plannerItems) {
      const key = item.at ? toLocalDateKey(item.at) : 'no-date';
      const title = item.at
        ? new Date(item.at).toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' })
        : 'No date';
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
    const result: DayGroup[] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const key = toLocalDateKey(cursor);
      result.push({
        key,
        title: cursor.toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' }),
        items: plannerItems.filter((item) => item.at && toLocalDateKey(item.at) === key),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return result;
  }, [planFrom, planTo, plannerItems]);

  const undatedItems = useMemo(() => plannerItems.filter((item) => !item.at), [plannerItems]);

  const timelineEvents = useMemo<TimelineEvent[]>(() => {
    const dayEntries = scheduleEntries.filter((entry) => toLocalDateKey(entry.startTime) === timelineDay);

    if (dayEntries.length > 0) {
      return dayEntries
        .map((entry) => {
          if (entry.entryType === 'time_block' && entry.timeBlockId) {
            const block = blocks.find((item) => item.id === entry.timeBlockId);
            if (!block) return null;
            return {
              id: entry.id,
              title: block.title,
              start: new Date(entry.startTime),
              end: new Date(entry.endTime),
              color: block.color || '#D8D8D8',
              meta: `${block.type} • ${formatTime(entry.startTime)}-${formatTime(entry.endTime)}`,
            };
          }

          if (entry.entryType === 'task' && entry.taskId) {
            const task = tasks.find((item) => item.id === entry.taskId);
            if (!task) return null;
            return {
              id: entry.id,
              title: task.title,
              start: new Date(entry.startTime),
              end: new Date(entry.endTime),
              color: taskColor(task.priority),
              meta: `priority ${task.priority} • ${task.durationMin} min`,
            };
          }

          return null;
        })
        .filter((event): event is TimelineEvent => !!event);
    }

    const rawEvents: TimelineEvent[] = [];

    for (const block of blocks) {
      if (toLocalDateKey(block.startTime) !== timelineDay) continue;
      rawEvents.push({
        id: `block-${block.id}`,
        title: block.title,
        start: new Date(block.startTime),
        end: new Date(block.endTime),
        color: block.color || '#D8D8D8',
        meta: `${block.type} • ${formatTime(block.startTime)}-${formatTime(block.endTime)}`,
      });
    }

    for (const task of tasks) {
      if (!task.preferredStart || toLocalDateKey(task.preferredStart) !== timelineDay) continue;
      const start = new Date(task.preferredStart);
      const end = new Date(start.getTime() + task.durationMin * 60000);
      rawEvents.push({
        id: `task-${task.id}`,
        title: task.title,
        start,
        end,
        color: taskColor(task.priority),
        meta: `priority ${task.priority} • ${task.durationMin} min`,
      });
    }

    return rawEvents.sort((left, right) => left.start.getTime() - right.start.getTime());
  }, [blocks, scheduleEntries, tasks, timelineDay]);

  const timelineHours = useMemo(
    () => Array.from({ length: 24 }, (_, index) => `${String(index).padStart(2, '0')}:00`),
    [],
  );

  useEffect(() => {
    const container = timelineScrollRef.current;
    if (!container) return;

    if (timelineEvents.length === 0) {
      container.scrollTop = 0;
      return;
    }

    const firstEvent = [...timelineEvents].sort((left, right) => left.start.getTime() - right.start.getTime())[0];
    const minutesFromStart = firstEvent.start.getHours() * 60 + firstEvent.start.getMinutes();
    const totalHeight = container.scrollHeight - container.clientHeight;
    const targetOffset = Math.max(0, (minutesFromStart / 1440) * container.scrollHeight - 96);
    container.scrollTop = Math.min(totalHeight, targetOffset);
  }, [timelineDay, timelineEvents]);

  return (
    <div className={styles.page}>
      <section className={styles.header}>
        <div>
          <h1>Planner</h1>
          <p className={styles.muted}>Tasks now support a preferred start. Auto-plan works in priority and break-aware modes.</p>
        </div>
        <div className={styles.topActions}>
          <div className={styles.segment}>
            <button type="button" className={viewMode === 'week' ? styles.segmentActive : ''} onClick={() => setViewMode('week')}>
              Week
            </button>
            <button type="button" className={viewMode === 'agenda' ? styles.segmentActive : ''} onClick={() => setViewMode('agenda')}>
              Agenda
            </button>
          </div>
          <button type="button" className={styles.createBtn} onClick={() => setShowForm((value) => !value)}>
            {showForm ? 'Close form' : 'Add item'}
          </button>
        </div>
      </section>

      <section className={styles.autoPlan}>
        <h3>Auto-planning</h3>
        <div className={styles.autoRow}>
          <div>
            <label htmlFor="plan-from">From</label>
            <input id="plan-from" type="date" value={planFrom} onChange={(e) => setPlanFrom(e.target.value)} />
          </div>
          <div>
            <label htmlFor="plan-to">To</label>
            <input id="plan-to" type="date" value={planTo} onChange={(e) => setPlanTo(e.target.value)} />
          </div>
          <div>
            <label htmlFor="plan-strategy">Mode</label>
            <select id="plan-strategy" value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}>
              <option value="priority">Priority first</option>
              <option value="break_optimized">Break aware</option>
            </select>
          </div>
          <div>
            <label htmlFor="plan-break">Break (min)</label>
            <input
              id="plan-break"
              type="number"
              min={15}
              max={360}
              step={15}
              value={breakDurationMin}
              onChange={(e) => setBreakDurationMin(Number(e.target.value))}
              disabled={scheduleMode !== 'break_optimized'}
            />
          </div>
          <button type="button" onClick={() => void runAutoPlan()}>
            Run auto-plan
          </button>
        </div>
        {planMessage && <p className={styles.planMessage}>{planMessage}</p>}
      </section>

      {showForm && (
        <section className={styles.formPane}>
          <div className={styles.segment}>
            <button type="button" className={formType === 'task' ? styles.segmentActive : ''} onClick={() => setFormType('task')}>
              Task
            </button>
            <button type="button" className={formType === 'timeBlock' ? styles.segmentActive : ''} onClick={() => setFormType('timeBlock')}>
              Time Block
            </button>
          </div>

          {formType === 'task' ? (
            <form className={styles.formGrid} onSubmit={createTask}>
              <label htmlFor="planner-task-title">Task title</label>
              <input id="planner-task-title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Task 1" required />
              <label htmlFor="planner-task-desc">Description</label>
              <textarea id="planner-task-desc" value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} rows={3} placeholder="Short context" />
              <div className={styles.inline2}>
                <div>
                  <label htmlFor="planner-task-start">Preferred start</label>
                  <input id="planner-task-start" type="datetime-local" value={taskPreferredStart} onChange={(e) => setTaskPreferredStart(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="planner-task-deadline">Deadline</label>
                  <input id="planner-task-deadline" type="datetime-local" value={taskDeadline} onChange={(e) => setTaskDeadline(e.target.value)} />
                </div>
              </div>
              <div className={styles.inline3}>
                <div>
                  <label htmlFor="planner-task-duration">Duration (min)</label>
                  <input id="planner-task-duration" type="number" min={15} step={15} value={taskDuration} onChange={(e) => setTaskDuration(Number(e.target.value))} required />
                </div>
                <div>
                  <label htmlFor="planner-task-priority">Priority</label>
                  <select id="planner-task-priority" value={taskPriority} onChange={(e) => setTaskPriority(Number(e.target.value))}>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </div>
                <div className={styles.hintBox}>
                  <span>Placement rule</span>
                  <strong>Movable until deadline</strong>
                </div>
              </div>
              <button type="submit">Save task</button>
            </form>
          ) : (
            <form className={styles.formGrid} onSubmit={createTimeBlock}>
              <label htmlFor="planner-block-title">Block title</label>
              <input id="planner-block-title" value={blockTitle} onChange={(e) => setBlockTitle(e.target.value)} placeholder="Sleep / Free time / Work" required />
              <label htmlFor="planner-block-desc">Description</label>
              <textarea id="planner-block-desc" value={blockDescription} onChange={(e) => setBlockDescription(e.target.value)} rows={3} placeholder="Short context" />
              <div className={styles.inline3}>
                <div>
                  <label htmlFor="planner-block-type">Block type</label>
                  <select id="planner-block-type" value={blockType} onChange={(e) => setBlockType(e.target.value)}>
                    <option value="sleep">sleep</option>
                    <option value="work">work</option>
                    <option value="study">study</option>
                    <option value="meeting">meeting</option>
                    <option value="personal">personal</option>
                    <option value="sport">sport</option>
                    <option value="other">other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="planner-block-color">Block color</label>
                  <input id="planner-block-color" type="color" value={blockColor} onChange={(e) => setBlockColor(e.target.value)} />
                </div>
                <label className={styles.checkbox}>
                  <input type="checkbox" checked={blockIsFixed} onChange={(e) => setBlockIsFixed(e.target.checked)} />
                  Fixed block
                </label>
              </div>
              <div className={styles.inline2}>
                <div>
                  <label htmlFor="planner-block-start">Start</label>
                  <input id="planner-block-start" type="datetime-local" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="planner-block-end">End</label>
                  <input id="planner-block-end" type="datetime-local" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} required />
                </div>
              </div>
              <label htmlFor="planner-block-repeat">Repeat rule</label>
              <input id="planner-block-repeat" value={blockRepeatRule} onChange={(e) => setBlockRepeatRule(e.target.value)} placeholder="FREQ=DAILY or FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" />
              <button type="submit">Save block</button>
            </form>
          )}
        </section>
      )}

      <section className={styles.timelinePanel}>
        <div className={styles.timelineHeader}>
          <div>
            <h3>Day timeline</h3>
            <p className={styles.muted}>24 hours, 15-minute grid. Fixed and scheduled items are rendered in one vertical view.</p>
          </div>
          <div>
            <label htmlFor="timeline-day">Day</label>
            <input id="timeline-day" type="date" value={timelineDay} onChange={(e) => setTimelineDay(e.target.value)} />
          </div>
        </div>
        <div className={styles.timelineLegend}>
          <span><i className={styles.legendTaskHigh} /> Priority 3 task</span>
          <span><i className={styles.legendTaskMid} /> Priority 2 task</span>
          <span><i className={styles.legendTaskLow} /> Priority 1 task</span>
          <span><i className={styles.legendBlock} /> Time block</span>
        </div>
        <div ref={timelineScrollRef} className={styles.timelineViewport}>
          <div className={styles.dayTimeline}>
          <div className={styles.hourLabels}>
            {timelineHours.map((hour) => (
              <div key={hour} className={styles.hourLabel}>
                {hour}
              </div>
            ))}
          </div>
          <div className={styles.timelineGrid}>
            {Array.from({ length: 96 }, (_, index) => (
              <div key={index} className={index % 4 === 0 ? styles.slotHour : styles.slotQuarter} />
            ))}
            <div className={styles.timelineEvents}>
              {timelineEvents.map((event) => {
                const minutesFromStart = event.start.getHours() * 60 + event.start.getMinutes();
                const durationMinutes = Math.max(15, Math.round((event.end.getTime() - event.start.getTime()) / 60000));
                return (
                  <article
                    key={event.id}
                    className={styles.timelineEvent}
                    style={{
                      top: `${(minutesFromStart / 1440) * 100}%`,
                      height: `${(durationMinutes / 1440) * 100}%`,
                      background: event.color,
                      color: event.color === '#111111' ? '#FFFFFF' : '#111111',
                    }}
                  >
                    <strong>{event.title}</strong>
                    <span>{`${formatTime(event.start)}-${formatTime(event.end)}`}</span>
                    <small>{event.meta}</small>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </section>

      {viewMode === 'week' ? (
        <section className={styles.weekBoard}>
          <h3>Weekly board</h3>
          <div className={styles.weekGrid}>
            {weekDays.map((day) => (
              <section key={day.key} className={styles.weekDay}>
                <header>{day.title}</header>
                <div className={styles.weekDayList}>
                  {day.items.map((item) => (
                    <article key={`${item.kind}-${item.id}`} className={`${styles.weekItem} ${item.kind === 'task' ? styles.task : styles.block}`}>
                      <strong>{item.title}</strong>
                      <small>{item.meta}</small>
                      {item.at && <small>{formatTime(item.at)}</small>}
                      {item.kind === 'task' && (
                        <div className={styles.actions}>
                          <button type="button" onClick={() => void markTaskDone(item.id)}>
                            Done
                          </button>
                          <button type="button" className={styles.danger} onClick={() => void deleteTask(item.id)}>
                            Delete
                          </button>
                        </div>
                      )}
                      {item.kind === 'timeBlock' && (
                        <div className={styles.actions}>
                          <button type="button" className={styles.danger} onClick={() => void deleteTimeBlock(item.id)}>
                            Delete block
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                  {day.items.length === 0 && <p className={styles.empty}>No items</p>}
                </div>
              </section>
            ))}
          </div>
          {undatedItems.length > 0 && (
            <section className={styles.undated}>
              <h4>No date</h4>
              <div className={styles.dayItems}>
                {undatedItems.map((item) => (
                  <article key={`${item.kind}-${item.id}`} className={`${styles.item} ${item.kind === 'task' ? styles.task : styles.block}`}>
                    <h4>{item.title}</h4>
                    <p>{item.meta}</p>
                    {item.kind === 'task' && (
                      <div className={styles.actions}>
                        <button type="button" onClick={() => void markTaskDone(item.id)}>
                          Done
                        </button>
                        <button type="button" className={styles.danger} onClick={() => void deleteTask(item.id)}>
                          Delete
                        </button>
                      </div>
                    )}
                    {item.kind === 'timeBlock' && (
                      <div className={styles.actions}>
                        <button type="button" className={styles.danger} onClick={() => void deleteTimeBlock(item.id)}>
                          Delete block
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </section>
      ) : (
        <section className={styles.timeline}>
          <h3>Weekly plan feed</h3>
          <div className={styles.list}>
            {groupedPlannerItems.map((group) => (
              <div key={group.key} className={styles.dayGroup}>
                <h4 className={styles.dayTitle}>{group.title}</h4>
                <div className={styles.dayItems}>
                  {group.items.map((item) => (
                    <article key={`${item.kind}-${item.id}`} className={`${styles.item} ${item.kind === 'task' ? styles.task : styles.block}`}>
                      <h4>{item.title}</h4>
                      <p>{item.meta}</p>
                      {item.at && <p className={styles.timeMark}>{formatTime(item.at)}</p>}
                      {item.kind === 'task' && (
                        <div className={styles.actions}>
                          <button type="button" onClick={() => void markTaskDone(item.id)}>
                            Done
                          </button>
                          <button type="button" className={styles.danger} onClick={() => void deleteTask(item.id)}>
                            Delete
                          </button>
                        </div>
                      )}
                      {item.kind === 'timeBlock' && (
                        <div className={styles.actions}>
                          <button type="button" className={styles.danger} onClick={() => void deleteTimeBlock(item.id)}>
                            Delete block
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            ))}
            {plannerItems.length === 0 && <p className={styles.empty}>No items yet</p>}
          </div>
        </section>
      )}

      <section className={styles.timeline}>
        <h3>Scheduled slots (ScheduleEntry)</h3>
        <div className={styles.list}>
          {scheduleEntries.map((entry) => (
            <article key={entry.id} className={styles.item}>
              <h4>
                {entry.entryType} • {entry.status}
              </h4>
              <p>
                {new Date(entry.startTime).toLocaleString('ru-RU')} - {new Date(entry.endTime).toLocaleString('ru-RU')}
              </p>
              <p>source: {entry.source}</p>
            </article>
          ))}
          {scheduleEntries.length === 0 && <p className={styles.empty}>No slots yet. Run auto-plan to fill ScheduleEntry.</p>}
        </div>
      </section>
    </div>
  );
}
