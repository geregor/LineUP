'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Tag, Task, TaskSubtask } from '@/types/api';
import { getReadableApiError } from '@/lib/api-error';

/* ─── MiniCalendar ────────────────────────────────────────── */
const CAL_MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const CAL_DAYS   = ['пн','вт','ср','чт','пт','сб','вс'];

function MiniCalendar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const today = new Date();
  const init = value ? new Date(value + 'T12:00:00') : today;
  const [vy, setVy] = useState(init.getFullYear());
  const [vm, setVm] = useState(init.getMonth());

  const selected = value ? new Date(value + 'T12:00:00') : null;
  const firstDow = (new Date(vy, vm, 1).getDay() + 6) % 7;
  const daysInMon = new Date(vy, vm + 1, 0).getDate();

  function prev() { vm === 0 ? (setVy(y => y - 1), setVm(11)) : setVm(m => m - 1); }
  function next() { vm === 11 ? (setVy(y => y + 1), setVm(0)) : setVm(m => m + 1); }

  const cells: (number | null)[] = Array(firstDow).fill(null);
  for (let d = 1; d <= daysInMon; d++) cells.push(d);

  return (
    <div className={styles.miniCal}>
      <div className={styles.miniCalNav}>
        <button type="button" className={styles.miniCalNavBtn} onClick={prev}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <span className={styles.miniCalMonth}>{CAL_MONTHS[vm]} {vy}</span>
        <button type="button" className={styles.miniCalNavBtn} onClick={next}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6"/></svg>
        </button>
      </div>
      <div className={styles.miniCalGrid}>
        {CAL_DAYS.map(d => <div key={d} className={styles.miniCalDn}>{d}</div>)}
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} />;
          const isToday = day === today.getDate() && vm === today.getMonth() && vy === today.getFullYear();
          const isSel = selected && day === selected.getDate() && vm === selected.getMonth() && vy === selected.getFullYear();
          const iso = `${vy}-${String(vm + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
          return (
            <button key={`d${i}`} type="button"
              className={`${styles.miniCalDay}${isToday ? ' ' + styles.miniCalToday : ''}${isSel ? ' ' + styles.miniCalSel : ''}`}
              onClick={() => onChange(iso)}>
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ─── DurationStepper ─────────────────────────────────────── */
const DUR_PRESETS = [15, 30, 60, 90, 120];
function fmtPreset(m: number) {
  if (m < 60) return `${m}м`;
  if (m % 60 === 0) return `${m / 60}ч`;
  return `${Math.floor(m / 60)}ч ${m % 60}м`;
}

function DurationStepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className={styles.durStepper}>
      <div className={styles.durMain}>
        <button type="button" className={styles.durBtn} onClick={() => onChange(Math.max(15, value - 15))}>−</button>
        <div className={styles.durDisplay}>
          <span className={styles.durNum}>{value}</span>
          <span className={styles.durUnit}>минут</span>
        </div>
        <button type="button" className={styles.durBtn} onClick={() => onChange(value + 15)}>+</button>
      </div>
      <div className={styles.durPresets}>
        {DUR_PRESETS.map(p => (
          <button key={p} type="button"
            className={`${styles.durPreset}${value === p ? ' ' + styles.durPresetActive : ''}`}
            onClick={() => onChange(p)}>
            {fmtPreset(p)}
          </button>
        ))}
      </div>
    </div>
  );
}

function datePart(value: string) {
  return value ? value.slice(0, 10) : '';
}

function hasTimePart(value: string) {
  return value.includes('T') && value.length >= 16;
}

function timePart(value: string) {
  return hasTimePart(value) ? value.slice(11, 16) : '';
}

function mergeLocalDateTime(date: string, time: string) {
  if (!date) return '';
  return time ? `${date}T${time}` : date;
}
import { TagsApi } from '@/lib/api/tags-api';
import { TagSelect } from '@/components/ui/TagSelect';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { TimeBlocksUseCase } from '@/use-cases/time-blocks-use-case';
import { BLOCK_COLOR_PRESETS, normalizeHexColor, toRepeatRule } from '@/lib/time-block-utils';
import styles from './CreateTaskModal.module.scss';

/* ─── helpers ─────────────────────────────────────────────── */

const REPEAT_PRESETS = [
  { label: 'Не повторяется', value: '' },
  { label: 'Ежедневно', value: 'FREQ=DAILY' },
  { label: 'По будням', value: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: 'По выходным', value: 'FREQ=WEEKLY;BYDAY=SA,SU' },
  { label: 'Еженедельно', value: 'FREQ=WEEKLY' },
  { label: 'Своё правило…', value: '__custom__' },
];

const PRIORITY_META: Record<number, { label: string }> = {
  1: { label: 'Низкий' },
  2: { label: 'Средний' },
  3: { label: 'Высокий' },
};

function toDatetimeLocal(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDeadlineLocal(iso: string | null) {
  const value = toDatetimeLocal(iso);
  if (!value) return '';
  return value.endsWith('T23:59') ? value.slice(0, 10) : value;
}

function deadlineToIso(value: string) {
  if (!value) return null;
  const localValue = hasTimePart(value) ? value : `${value}T23:59:59`;
  return new Date(localValue).toISOString();
}

/* ─── types ───────────────────────────────────────────────── */

type Tab = 'task' | 'timeBlock';

interface Props {
  tasks: Task[];
  allTags: Tag[];
  tagsApi: TagsApi;
  tasksUseCase: TasksUseCase;
  timeBlocksUseCase?: TimeBlocksUseCase;
  onTaskSaved: () => void | Promise<void>;
  onTimeBlockSaved?: () => void;
  onTaskCreated?: () => void;
  onTimeBlockCreated?: () => void;
  onScheduleDisplaced?: () => void;
  onTagCreated: (tag: Tag) => void;
  onClose: () => void;
  editingTask?: Task | null;
  initialTab?: Tab;
}

/* ─── component ───────────────────────────────────────────── */

export default function CreateTaskModal({
  tasks,
  allTags,
  tagsApi,
  tasksUseCase,
  timeBlocksUseCase,
  onTaskSaved,
  onTimeBlockSaved,
  onTaskCreated,
  onTimeBlockCreated,
  onScheduleDisplaced,
  onTagCreated,
  onClose,
  editingTask,
  initialTab = 'task',
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);

  /* task form state */
  const [fTitle, setFTitle] = useState(editingTask?.title ?? '');
  const [fDesc, setFDesc] = useState(editingTask?.description ?? '');
  const [fDeadline, setFDeadline] = useState(toDeadlineLocal(editingTask?.deadline ?? null));
  const [fPreferredStart, setFPreferredStart] = useState(toDatetimeLocal(editingTask?.actualStart ?? null));
  const [fDuration, setFDuration] = useState(editingTask?.durationMin ?? 60);
  const [fPriority, setFPriority] = useState(editingTask?.priority ?? 2);
  const [fComplexity, setFComplexity] = useState(editingTask?.complexity ?? 2);
  const [fSplit, setFSplit] = useState(editingTask?.isSplitAllowed ?? false);
  const [fParentId, setFParentId] = useState('');
  const [fTagIds, setFTagIds] = useState<string[]>(
    editingTask && 'tags' in editingTask ? (editingTask as Task & { tags: Tag[] }).tags.map((t) => t.id) : [],
  );
  const [fRepeatPreset, setFRepeatPreset] = useState(() => {
    const r = editingTask?.repeatRule ?? '';
    return REPEAT_PRESETS.find((p) => p.value === r) ? r : r ? '__custom__' : '';
  });
  const [fRepeatCustom, setFRepeatCustom] = useState(() => {
    const r = editingTask?.repeatRule ?? '';
    return REPEAT_PRESETS.find((p) => p.value === r) || !r ? '' : r;
  });
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const mobileTaskErrorRef = useRef<HTMLDivElement | null>(null);
  const desktopTaskErrorRef = useRef<HTMLDivElement | null>(null);
  const [mobileSubtasks, setMobileSubtasks] = useState<TaskSubtask[]>([]);
  const [mobileSubtasksLoading, setMobileSubtasksLoading] = useState(false);
  const [mobileSubtaskToggleId, setMobileSubtaskToggleId] = useState<string | null>(null);

  useEffect(() => {
    if (!editingTask) return;
    setFTitle(editingTask.title ?? '');
    setFDesc(editingTask.description ?? '');
    setFDeadline(toDeadlineLocal(editingTask.deadline ?? null));
    setFPreferredStart(toDatetimeLocal(editingTask.actualStart ?? null));
    setFDuration(editingTask.durationMin ?? 60);
    setFPriority(editingTask.priority ?? 2);
    setFComplexity(editingTask.complexity ?? 2);
    setFSplit(editingTask.isSplitAllowed ?? false);
    const tags = 'tags' in editingTask ? (editingTask as Task & { tags: Tag[] }).tags.map((t) => t.id) : [];
    setFTagIds(tags);
    const r = editingTask.repeatRule ?? '';
    setFRepeatPreset(REPEAT_PRESETS.find((p) => p.value === r) ? r : r ? '__custom__' : '');
    setFRepeatCustom(REPEAT_PRESETS.find((p) => p.value === r) || !r ? '' : r);
  }, [editingTask?.id]);

  useEffect(() => {
    let alive = true;

    async function loadSubtasks() {
      if (!editingTask) {
        setMobileSubtasks([]);
        return;
      }

      setMobileSubtasksLoading(true);
      try {
        const detail = await tasksUseCase.getDetail(editingTask.id);
        if (alive) setMobileSubtasks(detail.subtasks ?? []);
      } catch {
        if (alive) setMobileSubtasks([]);
      } finally {
        if (alive) setMobileSubtasksLoading(false);
      }
    }

    void loadSubtasks();
    return () => {
      alive = false;
    };
  }, [editingTask?.id]);

  async function handleMobileSubtaskToggle(subtask: TaskSubtask) {
    const nextStatus = subtask.status === 'done' ? 'pending' : 'done';
    setMobileSubtaskToggleId(subtask.id);
    setTaskError(null);
    try {
      await tasksUseCase.update(subtask.id, { status: nextStatus });
      setMobileSubtasks((prev) =>
        prev.map((item) =>
          item.id === subtask.id
            ? { ...item, status: nextStatus, completedAt: nextStatus === 'done' ? new Date().toISOString() : null }
            : item,
        ),
      );
    } catch (err) {
      setTaskError(getReadableApiError(err, 'Не удалось обновить подзадачу.'));
    } finally {
      setMobileSubtaskToggleId(null);
    }
  }

  /* time block form state */
  const [bTitle, setBTitle] = useState('');
  const [bDesc, setBDesc] = useState('');
  const [bType, setBType] = useState('study');
  const [bStart, setBStart] = useState('');
  const [bEnd, setBEnd] = useState('');
  const [bRepeat, setBRepeat] = useState('none');
  const [bColor, setBColor] = useState('#DADADA');
  const [bColorOpen, setBColorOpen] = useState(false);
  const [bIsFixed, setBIsFixed] = useState(true);
  const [bAvailabilityMode, setBAvailabilityMode] = useState<'visual_only' | 'blocks_time' | 'allows_tasks'>('visual_only');
  const [blockSaving, setBlockSaving] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  const showTabs = !!timeBlocksUseCase;

  function resolveRepeatRule(): string | null {
    if (fRepeatPreset === '') return null;
    if (fRepeatPreset === '__custom__') return fRepeatCustom.trim() || null;
    return fRepeatPreset;
  }

  async function handleTaskSubmit(e: FormEvent) {
    e.preventDefault();
    if (!fTitle.trim()) return;
    setTaskSaving(true);
    setTaskError(null);
    try {
      let createdTask = false;
      const commonPayload = {
        title: fTitle.trim(),
        durationMin: fDuration,
        priority: fPriority,
        complexity: fComplexity,
        isSplitAllowed: fSplit,
        repeatRule: resolveRepeatRule(),
        tagIds: fTagIds,
      };

      if (editingTask) {
        const payload = {
          ...commonPayload,
          description: fDesc.trim() || null,
          deadline: deadlineToIso(fDeadline),
          actualStart: fPreferredStart ? new Date(fPreferredStart).toISOString() : null,
        };
        const result = await tasksUseCase.update(editingTask.id, payload);
        if (result.displacedTasksCount > 0) onScheduleDisplaced?.();
      } else {
        const payload = {
          ...commonPayload,
          description: fDesc.trim() || undefined,
          deadline: deadlineToIso(fDeadline) ?? undefined,
          actualStart: fPreferredStart ? new Date(fPreferredStart).toISOString() : undefined,
        };
        await tasksUseCase.create({ ...payload, parentId: fParentId || null });
        createdTask = true;
      }
      await onTaskSaved();
      if (createdTask) onTaskCreated?.();
      onClose();
    } catch (err) {
      setTaskError(getReadableApiError(err, 'Не удалось сохранить задачу.'));
      window.requestAnimationFrame(() => {
        const errorNode = window.innerWidth <= 640 ? mobileTaskErrorRef.current : desktopTaskErrorRef.current;
        errorNode?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    } finally {
      setTaskSaving(false);
    }
  }

  async function handleBlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!timeBlocksUseCase || !bStart || !bEnd) return;
    if (new Date(bStart) >= new Date(bEnd)) {
      setBlockError('Время начала должно быть раньше времени конца.');
      return;
    }
    setBlockSaving(true);
    setBlockError(null);
    try {
      await timeBlocksUseCase.create({
        title: bTitle,
        description: bDesc || undefined,
        color: normalizeHexColor(bColor),
        type: bType,
        startTime: new Date(bStart).toISOString(),
        endTime: new Date(bEnd).toISOString(),
        repeatRule: toRepeatRule(bRepeat),
        isFixed: bIsFixed,
        isActive: true,
        availabilityMode: bAvailabilityMode,
      });
      onTimeBlockSaved?.();
      onTimeBlockCreated?.();
      onClose();
    } catch (err) {
      setBlockError(getReadableApiError(err, 'Не удалось создать блок.'));
    } finally {
      setBlockSaving(false);
    }
  }

  const parentCandidates = tasks.filter(
    (t) => t.subtasksCount === 0 && t.parentId === null && t.status !== 'done' && t.status !== 'cancelled',
  );

  const PRIO_COLORS: Record<number, string> = { 3: '#E53E3E', 2: '#D97706', 1: '#718096' };
  const mobileCompletedSubtasks = mobileSubtasks.filter((item) => item.status === 'done').length;
  const mobileSubtaskProgress = mobileSubtasks.length > 0
    ? Math.round((mobileCompletedSubtasks / mobileSubtasks.length) * 100)
    : 0;

  return (
    <div className={styles.overlay}>

      {/* ── Mobile full-screen sheet (task form only) ── */}
      <div className={styles.mobileSheet}>
        <div className={styles.mobileTopBar}>
          <button type="button" className={styles.mobileCancel} onClick={onClose}>Отмена</button>
          <span className={styles.mobileTopTitle}>{editingTask ? 'Редактирование' : 'Новая задача'}</span>
          <button
            type="submit"
            form="mobile-task-form"
            className={styles.mobileDone}
            disabled={taskSaving || !fTitle.trim()}
          >
            {taskSaving ? '...' : 'Готово'}
          </button>
        </div>

        <div className={styles.mobileSheetBody}>
          <form id="mobile-task-form" onSubmit={(e) => void handleTaskSubmit(e)}>
            {taskError && <div ref={mobileTaskErrorRef} className={`${styles.formError} ${styles.mobileFormError}`}>{taskError}</div>}

            <input
              className={styles.mobileTitleInput}
              type="text"
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Название задачи"
              required
            />
            <textarea
              className={styles.mobileDescInput}
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
              placeholder="Описание (необязательно)"
              rows={2}
            />

            <div className={styles.mobileSec}>
              <div className={styles.mobileSecLabel}>ДЕДЛАЙН</div>
              <MiniCalendar value={datePart(fDeadline)} onChange={(v) => setFDeadline(mergeLocalDateTime(v, timePart(fDeadline)))} />
              {fDeadline && (
                <div className={styles.mobileTimeRow}>
                  <input
                    type="time"
                    className={styles.mobileTimeInput}
                    value={timePart(fDeadline)}
                    onChange={(e) => setFDeadline(mergeLocalDateTime(datePart(fDeadline), e.target.value))}
                  />
                  {hasTimePart(fDeadline) && (
                    <button type="button" className={styles.mobileClearDate} onClick={() => setFDeadline(datePart(fDeadline))}>
                      Без времени
                    </button>
                  )}
                  <button type="button" className={styles.mobileClearDate} onClick={() => setFDeadline('')}>
                    Очистить
                  </button>
                </div>
              )}
            </div>

            <div className={styles.mobileSec}>
              <div className={styles.mobileSecLabel}>ДЛИТЕЛЬНОСТЬ</div>
              <DurationStepper value={fDuration} onChange={setFDuration} />
            </div>

            <div className={styles.mobileSec}>
              <div className={styles.mobileSecLabel}>ПРИОРИТЕТ</div>
              <div className={styles.mobilePrioRow}>
                {([1, 2, 3] as const).map((p) => (
                  <button key={p} type="button"
                    className={`${styles.mobilePrioBtn}${fPriority === p ? ' ' + styles.mobilePrioBtnActive : ''}`}
                    onClick={() => setFPriority(p)}>
                    <span className={styles.mobilePrioDot} style={{ background: PRIO_COLORS[p] }}/>
                    {PRIORITY_META[p].label}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.mobileSec}>
              <div className={styles.mobileSecLabel}>ТЕГИ</div>
              <TagSelect tags={allTags} selectedIds={fTagIds} onChange={setFTagIds} tagsApi={tagsApi} onTagCreated={onTagCreated} />
            </div>

            {editingTask && (
              <div className={styles.mobileSec}>
                <div className={styles.mobileSubtasksHead}>
                  <div>
                    <div className={styles.mobileSecLabel}>ПОДЗАДАЧИ</div>
                    <div className={styles.mobileSubtasksHint}>
                      Отметь выполненные пункты перед завершением основной задачи.
                    </div>
                  </div>
                  <span className={styles.mobileSubtasksCounter}>
                    {mobileCompletedSubtasks}/{mobileSubtasks.length}
                  </span>
                </div>

                {mobileSubtasks.length > 0 && (
                  <div className={styles.mobileSubtasksProgress}>
                    <span style={{ width: `${mobileSubtaskProgress}%` }} />
                  </div>
                )}

                {mobileSubtasksLoading ? (
                  <div className={styles.mobileSubtasksEmpty}>Загрузка подзадач...</div>
                ) : mobileSubtasks.length > 0 ? (
                  <div className={styles.mobileSubtasksList}>
                    {mobileSubtasks.map((subtask) => {
                      const done = subtask.status === 'done';
                      const toggling = mobileSubtaskToggleId === subtask.id;
                      return (
                        <button
                          key={subtask.id}
                          type="button"
                          className={`${styles.mobileSubtaskItem}${done ? ' ' + styles.mobileSubtaskItemDone : ''}`}
                          disabled={toggling}
                          onClick={() => void handleMobileSubtaskToggle(subtask)}
                        >
                          <span className={styles.mobileSubtaskCheck}>
                            {done && (
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            )}
                          </span>
                          <span>{subtask.title}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.mobileSubtasksEmpty}>У этой задачи пока нет подзадач.</div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* ── Desktop modal ── */}
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>
            {editingTask ? 'Редактировать задачу' : tab === 'timeBlock' ? 'Новый блок' : 'Новая задача'}
          </h2>
          <button type="button" className={styles.modalClose} onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {showTabs && !editingTask && (
          <div className={styles.tabs}>
            <button type="button" className={`${styles.tab}${tab === 'task' ? ' ' + styles.tabActive : ''}`} onClick={() => setTab('task')}>
              Задача
            </button>
            <button type="button" className={`${styles.tab}${tab === 'timeBlock' ? ' ' + styles.tabActive : ''}`} onClick={() => setTab('timeBlock')}>
              Временной блок
            </button>
          </div>
        )}

        <div className={styles.modalBody}>
        {tab === 'task' ? (
          <form id="task-form" className={styles.form} onSubmit={(e) => void handleTaskSubmit(e)}>
            {taskError && <div ref={desktopTaskErrorRef} className={styles.formError}>{taskError}</div>}

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Название *</label>
              <input className={styles.formInput} type="text" value={fTitle} onChange={(e) => setFTitle(e.target.value)} placeholder="Что нужно сделать?" required autoFocus />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Описание</label>
              <textarea className={styles.formTextarea} value={fDesc} onChange={(e) => setFDesc(e.target.value)} placeholder="Детали задачи (необязательно)" rows={3} />
            </div>

            {!editingTask && parentCandidates.length > 0 && (
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Родительская задача</label>
                <select className={styles.formInput} value={fParentId} onChange={(e) => setFParentId(e.target.value)}>
                  <option value="">— Без родителя —</option>
                  {parentCandidates.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Приоритет</label>
                <div className={styles.segmented}>
                  {([1, 2, 3] as const).map((p) => (
                    <button key={p} type="button"
                      className={`${styles.segBtn}${fPriority === p ? ' ' + styles.segBtnActive : ''} ${styles[`segP${p}`]}`}
                      onClick={() => setFPriority(p)}>
                      {PRIORITY_META[p].label}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Сложность</label>
                <div className={styles.segmented}>
                  {([1, 2, 3] as const).map((c) => (
                    <button key={c} type="button"
                      className={`${styles.segBtn}${fComplexity === c ? ' ' + styles.segBtnActive : ''}`}
                      onClick={() => setFComplexity(c)}>
                      {c === 1 ? 'Лёгкая' : c === 2 ? 'Средняя' : 'Сложная'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Длительность (мин)</label>
                <input className={styles.formInput} type="number" min={15} step={15} value={fDuration} onChange={(e) => setFDuration(Number(e.target.value))} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Дедлайн</label>
                <div className={styles.deadlineFields}>
                  <input
                    className={styles.formInput}
                    type="date"
                    value={datePart(fDeadline)}
                    onChange={(e) => setFDeadline(mergeLocalDateTime(e.target.value, timePart(fDeadline)))}
                  />
                  <input
                    className={styles.formInput}
                    type="time"
                    value={timePart(fDeadline)}
                    disabled={!datePart(fDeadline)}
                    onChange={(e) => setFDeadline(mergeLocalDateTime(datePart(fDeadline), e.target.value))}
                  />
                </div>
                <p className={styles.formHint}>Время можно не указывать — тогда дедлайн считается до конца выбранной даты.</p>
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Точное время начала</label>
              <input className={styles.formInput} type="datetime-local" value={fPreferredStart} onChange={(e) => setFPreferredStart(e.target.value)} />
              <p className={styles.formHint}>
                Если время указано, задача сразу попадёт в расписание. Если слот занят или вне рабочих часов, сохранение покажет конфликт.
              </p>
            </div>

            <label className={styles.checkLabel}>
              <input type="checkbox" className={styles.checkInput} checked={fSplit} onChange={(e) => setFSplit(e.target.checked)} />
              Разрешить разбивку на части
            </label>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Повтор</label>
              <select className={styles.formInput} value={fRepeatPreset} onChange={(e) => setFRepeatPreset(e.target.value)}>
                {REPEAT_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
              {fRepeatPreset === '__custom__' && (
                <input
                  className={styles.formInput}
                  style={{ marginTop: 6 }}
                  type="text"
                  value={fRepeatCustom}
                  onChange={(e) => setFRepeatCustom(e.target.value)}
                  placeholder="Например: FREQ=WEEKLY;BYDAY=MO,WE"
                  maxLength={128}
                />
              )}
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Теги</label>
              <TagSelect
                tags={allTags}
                selectedIds={fTagIds}
                onChange={setFTagIds}
                tagsApi={tagsApi}
                onTagCreated={onTagCreated}
              />
            </div>

          </form>
        ) : (
          <form id="block-form" className={styles.form} onSubmit={(e) => void handleBlockSubmit(e)}>
            {blockError && <div className={styles.formError}>{blockError}</div>}

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Название *</label>
              <input className={styles.formInput} type="text" value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Сон / Работа / Тренировка" required autoFocus />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Описание</label>
              <textarea className={styles.formTextarea} value={bDesc} onChange={(e) => setBDesc(e.target.value)} rows={3} placeholder="Краткий контекст" />
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Тип блока</label>
                <select className={styles.formInput} value={bType} onChange={(e) => setBType(e.target.value)}>
                  <option value="sleep">🌙 Сон</option>
                  <option value="work">💼 Работа</option>
                  <option value="study">📚 Учёба</option>
                  <option value="meeting">📅 Встреча</option>
                  <option value="personal">🙂 Личное</option>
                  <option value="sport">🏃 Спорт</option>
                  <option value="other">✦ Другое</option>
                </select>
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Цвет блока</label>
                <div className={styles.colorPickerWrap}>
                  <button type="button" className={styles.colorPickerTrigger} onClick={() => setBColorOpen((v) => !v)}>
                    <span className={styles.colorPickerDot} style={{ background: bColor }} />
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <path d="M6 9l6 6 6-6"/>
                    </svg>
                  </button>
                  {bColorOpen && (
                    <>
                      <div className={styles.colorPickerBackdrop} onClick={() => setBColorOpen(false)} />
                      <div className={styles.colorPickerPopup}>
                        {BLOCK_COLOR_PRESETS.map((c) => (
                          <button key={c} type="button"
                            className={`${styles.colorSwatch}${bColor === c ? ' ' + styles.colorSwatchActive : ''}`}
                            style={{ background: c }}
                            onClick={() => { setBColor(c); setBColorOpen(false); }}
                            aria-label={c}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            <label className={styles.checkLabel}>
              <input type="checkbox" className={styles.checkInput} checked={bIsFixed} onChange={(e) => setBIsFixed(e.target.checked)} />
              Фиксированный блок (нельзя сдвинуть автопланировщиком)
            </label>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Влияние на задачи</label>
              <select className={styles.formInput} value={bAvailabilityMode} onChange={(e) => setBAvailabilityMode(e.target.value as typeof bAvailabilityMode)}>
                <option value="visual_only">Не блокирует задачи</option>
                <option value="blocks_time">Блокирует задачи</option>
                <option value="allows_tasks">Рабочая зона без расширения рабочего времени</option>
              </select>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Начало *</label>
                <input className={styles.formInput} type="datetime-local" value={bStart} onChange={(e) => setBStart(e.target.value)} required />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Конец *</label>
                <input className={styles.formInput} type="datetime-local" value={bEnd} onChange={(e) => setBEnd(e.target.value)} required />
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Повторение</label>
              <select className={styles.formInput} value={bRepeat} onChange={(e) => setBRepeat(e.target.value)}>
                <option value="none">Без повтора</option>
                <option value="daily">Каждый день</option>
                <option value="weekdays">По будням</option>
                <option value="weekly">Каждую неделю</option>
              </select>
            </div>

          </form>
        )}
        </div>

        <div className={styles.formActions}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>Отмена</button>
          <button
            type="submit"
            form={tab === 'task' ? 'task-form' : 'block-form'}
            className={styles.saveBtn}
            disabled={tab === 'task' ? (taskSaving || !fTitle.trim()) : (blockSaving || !bTitle.trim())}
          >
            {tab === 'task'
              ? (taskSaving ? 'Сохраняем...' : editingTask ? 'Сохранить' : 'Создать')
              : (blockSaving ? 'Сохраняем...' : 'Создать блок')}
          </button>
        </div>
      </div>
    </div>
  );
}
