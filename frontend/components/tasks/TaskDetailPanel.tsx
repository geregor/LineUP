'use client';

import { FormEvent, useEffect, useState } from 'react';
import { TaskDetail, TaskSubtask } from '@/types/api';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { getStatusAfterDoneToggle, isTaskOverdue } from '@/lib/task-status';
import styles from './TaskDetailPanel.module.scss';

interface Props {
  taskId: string;
  useCase: TasksUseCase;
  onClose: () => void;
  onEdit: (task: TaskDetail) => void;
  onDelete: (id: string) => void;
  onTaskUpdated: () => void;
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  pending:     { label: 'Ожидает',       cls: 'statusPending' },
  scheduled:   { label: 'Запланирована', cls: 'statusScheduled' },
  in_progress: { label: 'В процессе',    cls: 'statusInProgress' },
  done:        { label: 'Выполнено',     cls: 'statusDone' },
  cancelled:   { label: 'Отменена',      cls: 'statusCancelled' },
};

const PRIORITY_META: Record<number, { label: string; cls: string }> = {
  1: { label: 'Низкий',  cls: 'priorityLow' },
  2: { label: 'Средний', cls: 'priorityMed' },
  3: { label: 'Высокий', cls: 'priorityHigh' },
};

const STATUS_COLORS: Record<string, string> = {
  pending:     '#94A3B8',
  scheduled:   '#2563EB',
  in_progress: '#D97706',
  done:        '#059669',
  cancelled:   '#CBD5E1',
};

function fmtDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

function isOverdue(deadline: string | null, status: string) {
  return isTaskOverdue({ deadline, status });
}

export default function TaskDetailPanel({ taskId, useCase, onClose, onEdit, onDelete, onTaskUpdated }: Props) {
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskSaving, setSubtaskSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [taskStatusSaving, setTaskStatusSaving] = useState(false);
  const [removingDepId, setRemovingDepId] = useState<string | null>(null);

  async function fetchTask() {
    setLoading(true);
    try {
      const t = await useCase.getDetail(taskId);
      setTask(t);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchTask();
  }, [taskId]);

  async function handleSubtaskToggle(subtask: TaskSubtask) {
    if (!task) return;
    const newStatus = subtask.status === 'done' ? 'pending' : 'done';
    setTogglingId(subtask.id);
    try {
      await useCase.update(subtask.id, { status: newStatus });
      setTask((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          subtasks: prev.subtasks.map((s) =>
            s.id === subtask.id ? { ...s, status: newStatus, completedAt: newStatus === 'done' ? new Date().toISOString() : null } : s,
          ),
          completedSubtasksCount: prev.subtasks.filter((s) =>
            s.id === subtask.id ? newStatus === 'done' : s.status === 'done',
          ).length,
        };
      });
      onTaskUpdated();
    } finally {
      setTogglingId(null);
    }
  }

  async function handleAddSubtask(e: FormEvent) {
    e.preventDefault();
    if (!task || !subtaskTitle.trim()) return;
    setSubtaskSaving(true);
    try {
      const created = await useCase.create({
        title: subtaskTitle.trim(),
        parentId: task.id,
      });
      setTask((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          subtasks: [...prev.subtasks, {
            id: created.id,
            title: created.title,
            status: created.status,
            priority: created.priority,
            durationMin: created.durationMin,
            completedAt: created.completedAt,
          }],
          subtasksCount: prev.subtasksCount + 1,
        };
      });
      setSubtaskTitle('');
      onTaskUpdated();
    } finally {
      setSubtaskSaving(false);
    }
  }

  async function handleRemoveDependency(dependsOnId: string) {
    if (!task) return;
    setRemovingDepId(dependsOnId);
    try {
      await useCase.removeDependency(task.id, dependsOnId);
      setTask((prev) => {
        if (!prev) return prev;
        return { ...prev, dependencies: prev.dependencies.filter((d) => d.dependsOnId !== dependsOnId) };
      });
    } finally {
      setRemovingDepId(null);
    }
  }

  async function handleTaskDoneToggle() {
    if (!task || taskStatusSaving) return;
    const previous = task.status;
    const newStatus = getStatusAfterDoneToggle(task);
    setTaskStatusSaving(true);
    setTask((prev) => prev ? { ...prev, status: newStatus, completedAt: newStatus === 'done' ? new Date().toISOString() : null } : prev);
    try {
      await useCase.update(task.id, { status: newStatus });
      onTaskUpdated();
    } catch (error) {
      setTask((prev) => prev ? { ...prev, status: previous, completedAt: task.completedAt } : prev);
      throw error;
    } finally {
      setTaskStatusSaving(false);
    }
  }

  const sm = task ? (STATUS_META[task.status] ?? { label: task.status, cls: 'statusPending' }) : null;
  const pm = task ? (PRIORITY_META[task.priority] ?? { label: String(task.priority), cls: 'priorityMed' }) : null;
  const completedCount = task?.subtasks.filter((s) => s.status === 'done').length ?? 0;
  const totalCount = task?.subtasks.length ?? 0;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const overdue = task ? isOverdue(task.deadline, task.status) : false;

  const PRIO_DOT_COLOR: Record<number, string> = { 3: 'var(--error)', 2: 'var(--warning)', 1: 'var(--success)' };
  const PRIO_TEXT_COLOR: Record<number, string> = { 3: 'var(--error)', 2: 'var(--warning)', 1: 'var(--success)' };

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <aside className={styles.panel}>
        {loading || !task ? (
          <div className={styles.loadingNote}>Загрузка...</div>
        ) : (
          <>
            {/* Mobile drag handle */}
            <div className={styles.mobileHandle} />

            {/* Mobile sheet header */}
            <div className={styles.mobileSheetHeader}>
              <div style={{ width: 32 }} />
              <span className={styles.mobileSheetTitle}>Детали задачи</span>
              <button className={styles.closeBtn} onClick={onClose} type="button" aria-label="Закрыть">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>

            {/* Desktop header */}
            <div className={styles.header}>
              <div className={styles.headerInfo}>
                <div className={styles.title}>{task.title}</div>
                <div className={styles.meta}>
                  {sm && <span className={`${styles.badge} ${styles[sm.cls]}`}>{sm.label}</span>}
                  {pm && <span className={`${styles.badge} ${styles[pm.cls]}`}>{pm.label}</span>}
                </div>
              </div>
              <button className={styles.closeBtn} onClick={onClose} type="button" aria-label="Закрыть">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>

            <div className={styles.body}>
              {/* Mobile: title first, then priority badge */}
              <div className={styles.mobileTitle}>{task.title}</div>
              {pm && (
                <div className={styles.mobilePriorityBadge} style={{ color: PRIO_TEXT_COLOR[task.priority] }}>
                  <span className={styles.mobilePriorityDot} style={{ background: PRIO_DOT_COLOR[task.priority] }}/>
                  {pm.label} приоритет
                </div>
              )}

              {task.description && <p className={styles.desc}>{task.description}</p>}

              <div className={styles.infoGrid}>
                <div className={styles.infoCell}>
                  <div className={styles.infoCellLabel}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                    Дедлайн
                  </div>
                  <div className={`${styles.infoCellValue}${overdue ? ' ' + styles.infoCellValueOverdue : ''}`}>
                    {fmtDate(task.deadline)}
                  </div>
                </div>
                <div className={styles.infoCell}>
                  <div className={styles.infoCellLabel}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    Длительность
                  </div>
                  <div className={styles.infoCellValue}>{fmtDuration(task.durationMin)}</div>
                </div>
                <div className={styles.infoCell}>
                  <div className={styles.infoCellLabel}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    Создана
                  </div>
                  <div className={styles.infoCellValue}>{fmtDate(task.createdAt)}</div>
                </div>
                <div className={styles.infoCell}>
                  <div className={styles.infoCellLabel}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                    Статус
                  </div>
                  <div className={styles.infoCellValue}>{sm?.label ?? '—'}</div>
                </div>
              </div>

              {/* Subtasks */}
              <div className={styles.section}>
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionTitle}>Подзадачи {totalCount > 0 ? `· ${completedCount} / ${totalCount}` : ''}</span>
                </div>

                {totalCount > 0 && (
                  <div className={styles.progressBar}>
                    <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
                  </div>
                )}

                {task.subtasks.map((subtask) => (
                  <div
                    key={subtask.id}
                    className={`${styles.subtaskItem}${togglingId === subtask.id ? ' ' + styles.subtaskItemToggling : ''}`}
                    onClick={() => void handleSubtaskToggle(subtask)}
                  >
                    <div className={`${styles.subtaskCircle}${subtask.status === 'done' ? ' ' + styles.subtaskCircleDone : ''}`}>
                      {subtask.status === 'done' && (
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 6 9 17l-5-5"/>
                        </svg>
                      )}
                    </div>
                    <span className={`${styles.subtaskTitle}${subtask.status === 'done' ? ' ' + styles.subtaskTitleDone : ''}`}>
                      {subtask.title}
                    </span>
                  </div>
                ))}

                {task.status !== 'done' && task.status !== 'cancelled' && (
                  <form className={styles.addSubtaskForm} onSubmit={(e) => void handleAddSubtask(e)}>
                    <input
                      className={styles.addSubtaskInput}
                      type="text"
                      placeholder="Добавить подзадачу..."
                      value={subtaskTitle}
                      onChange={(e) => setSubtaskTitle(e.target.value)}
                      maxLength={200}
                    />
                    <button
                      type="submit"
                      className={styles.addSubtaskBtn}
                      disabled={subtaskSaving || !subtaskTitle.trim()}
                    >
                      {subtaskSaving ? '...' : 'Добавить'}
                    </button>
                  </form>
                )}

                {totalCount === 0 && task.status !== 'done' && task.status !== 'cancelled' && (
                  <div className={styles.emptyNote}>Подзадач нет</div>
                )}
              </div>

              {/* Tags */}
              {task.tags && task.tags.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <span className={styles.sectionTitle}>Теги</span>
                  </div>
                  <div className={styles.tagsSection}>
                    {task.tags.map((tag) => (
                      <span key={tag.id} className={styles.tagPill} style={tag.color ? { background: tag.color + '22', color: tag.color } : {}}>
                        #{tag.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Dependencies */}
              {task.dependencies.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <span className={styles.sectionTitle}>Зависимости</span>
                    <span className={styles.sectionCount}>{task.dependencies.length}</span>
                  </div>

                  {task.dependencies.map((dep) => {
                    const depSm = STATUS_META[dep.dependsOn.status];
                    return (
                      <div key={dep.id} className={styles.depItem}>
                        <span
                          className={styles.depDot}
                          style={{ background: STATUS_COLORS[dep.dependsOn.status] ?? '#94A3B8' }}
                        />
                        <span className={styles.depTitle}>{dep.dependsOn.title}</span>
                        <span className={styles.depStatus}>{depSm?.label ?? dep.dependsOn.status}</span>
                        <button
                          type="button"
                          className={styles.depRemoveBtn}
                          disabled={removingDepId === dep.dependsOnId}
                          onClick={() => void handleRemoveDependency(dep.dependsOnId)}
                          aria-label="Удалить зависимость"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={styles.footer}>
              <button
                type="button"
                className={`${styles.footerBtn} ${styles.footerBtnEdit}`}
                onClick={() => onEdit(task)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                Изменить
              </button>
              <button
                type="button"
                className={`${styles.footerBtn} ${task.status === 'done' ? styles.footerBtnUndoDone : styles.footerBtnDone}`}
                onClick={() => void handleTaskDoneToggle()}
                disabled={taskStatusSaving || task.status === 'cancelled'}
              >
                {task.status === 'done' ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                )}
                {task.status === 'done' ? 'Вернуть в работу' : 'Выполнено'}
              </button>
              <button
                type="button"
                className={`${styles.footerBtn} ${styles.footerBtnDelete}`}
                onClick={() => onDelete(task.id)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                Удалить
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
