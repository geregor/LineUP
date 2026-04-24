'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { Task } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import styles from './page.module.scss';

/* ─── helpers ─────────────────────────────────────────────────── */

type StatusFilter = 'all' | 'active' | 'done' | 'cancelled';
type SortKey = 'createdAt' | 'deadline' | 'priority';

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

function isOverdue(task: Task) {
  if (!task.deadline) return false;
  if (task.status === 'done' || task.status === 'cancelled') return false;
  return new Date(task.deadline) < new Date();
}

function toDatetimeLocal(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDateLocal(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toISOString().slice(0, 10);
}

const FORM_DEFAULTS = {
  title: '', description: '', deadline: '', preferredStart: '',
  durationMin: 60, priority: 2, complexity: 2, isSplitAllowed: false,
};

/* ─── component ───────────────────────────────────────────────── */

export default function TasksPage() {
  const authorized = useAuthGuard();
  const { tasksApi } = useApiFactory();
  const useCase = useMemo(() => new TasksUseCase(tasksApi), [tasksApi]);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<0 | 1 | 2 | 3>(0);
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fDeadline, setFDeadline] = useState('');
  const [fPreferredStart, setFPreferredStart] = useState('');
  const [fDuration, setFDuration] = useState(60);
  const [fPriority, setFPriority] = useState(2);
  const [fComplexity, setFComplexity] = useState(2);
  const [fSplit, setFSplit] = useState(false);

  const [deletingIds, setDeletingIds] = useState<string[] | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  useEffect(() => {
    if (!authorized) return;
    void load();
  }, [authorized]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await useCase.list();
      setTasks(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить задачи');
    } finally {
      setLoading(false);
    }
  }

  const filtered = useMemo(() => {
    let list = [...tasks];

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((t) => t.title.toLowerCase().includes(q) || (t.description ?? '').toLowerCase().includes(q));
    }

    if (statusFilter === 'active') {
      list = list.filter((t) => ['pending', 'scheduled', 'in_progress'].includes(t.status));
    } else if (statusFilter === 'done') {
      list = list.filter((t) => t.status === 'done');
    } else if (statusFilter === 'cancelled') {
      list = list.filter((t) => t.status === 'cancelled');
    }

    if (priorityFilter > 0) list = list.filter((t) => t.priority === priorityFilter);

    list.sort((a, b) => {
      let va: number, vb: number;
      if (sortKey === 'deadline') {
        va = a.deadline ? new Date(a.deadline).getTime() : Infinity;
        vb = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      } else if (sortKey === 'priority') {
        va = a.priority; vb = b.priority;
      } else {
        va = new Date(a.createdAt).getTime(); vb = new Date(b.createdAt).getTime();
      }
      return sortDir === 'asc' ? va - vb : vb - va;
    });

    return list;
  }, [tasks, search, statusFilter, priorityFilter, sortKey, sortDir]);

  const stats = useMemo(() => ({
    total: tasks.length,
    active: tasks.filter((t) => ['pending', 'scheduled', 'in_progress'].includes(t.status)).length,
    done: tasks.filter((t) => t.status === 'done').length,
    overdue: tasks.filter(isOverdue).length,
  }), [tasks]);

  function toggleSelect(id: string) {
    setSelected((prev) => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  function toggleSelectAll() {
    setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map((t) => t.id)));
  }

  function openCreate() {
    setEditingTask(null);
    setFTitle(''); setFDesc(''); setFDeadline(''); setFPreferredStart('');
    setFDuration(60); setFPriority(2); setFComplexity(2); setFSplit(false);
    setFormError(null); setShowModal(true);
  }

  function openEdit(task: Task) {
    setEditingTask(task);
    setFTitle(task.title);
    setFDesc(task.description ?? '');
    setFDeadline(toDateLocal(task.deadline));
    setFPreferredStart(toDatetimeLocal(task.preferredStart));
    setFDuration(task.durationMin);
    setFPriority(task.priority);
    setFComplexity(task.complexity);
    setFSplit(task.isSplitAllowed);
    setFormError(null); setShowModal(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!fTitle.trim()) return;
    setFormSaving(true); setFormError(null);
    try {
      const payload = {
        title: fTitle.trim(),
        description: fDesc.trim() || undefined,
        deadline: fDeadline ? new Date(`${fDeadline}T23:59:59`).toISOString() : undefined,
        preferredStart: fPreferredStart ? new Date(fPreferredStart).toISOString() : undefined,
        durationMin: fDuration,
        priority: fPriority,
        complexity: fComplexity,
        isSplitAllowed: fSplit,
      };
      if (editingTask) {
        await useCase.update(editingTask.id, payload);
      } else {
        await useCase.create(payload);
      }
      setShowModal(false);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Не удалось сохранить задачу');
    } finally {
      setFormSaving(false);
    }
  }

  async function markDone(id: string) {
    try {
      await useCase.markDone(id);
      setTasks((prev) => prev.map((t) => t.id === id ? { ...t, status: 'done' } : t));
    } catch { /* ignore */ }
  }

  async function confirmDelete() {
    if (!deletingIds) return;
    setDeleteLoading(true);
    try {
      await Promise.all(deletingIds.map((id) => useCase.remove(id)));
      setTasks((prev) => prev.filter((t) => !deletingIds.includes(t.id)));
      setSelected((prev) => { const s = new Set(prev); deletingIds.forEach((id) => s.delete(id)); return s; });
      setDeletingIds(null);
    } catch { /* ignore */ } finally {
      setDeleteLoading(false);
    }
  }

  const allSelected = filtered.length > 0 && selected.size === filtered.length;

  /* ─── render ─────────────────────────────────────────────── */
  return (
    <div className={styles.page}>

      {/* ── Top bar ── */}
      <div className={styles.topBar}>
        <h1 className={styles.topBarTitle}>Задачи</h1>
        <div className={styles.spacer} />
        <div className={styles.searchWrap}>
          <svg className={styles.searchIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input
            className={styles.searchInput}
            type="text"
            placeholder="Поиск..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className={styles.searchClear} onClick={() => setSearch('')} type="button">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>
        <button className={styles.newBtn} onClick={openCreate} type="button">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
          Новая задача
        </button>
      </div>

      <div className={styles.content}>

        {/* ── Stats ── */}
        <div className={styles.statsRow}>
          {[
            { value: stats.total, label: 'Всего', mod: '' },
            { value: stats.active, label: 'Активных', mod: styles.statActive },
            { value: stats.done, label: 'Выполнено', mod: styles.statDone },
            { value: stats.overdue, label: 'Просрочено', mod: stats.overdue > 0 ? styles.statOverdue : '' },
          ].map(({ value, label, mod }) => (
            <div key={label} className={styles.statCard}>
              <span className={`${styles.statValue}${mod ? ' ' + mod : ''}`}>{value}</span>
              <span className={styles.statLabel}>{label}</span>
            </div>
          ))}
        </div>

        {/* ── Filter bar ── */}
        <div className={styles.filterBar}>
          <div className={styles.statusTabs}>
            {(['all', 'active', 'done', 'cancelled'] as StatusFilter[]).map((s) => (
              <button
                key={s}
                type="button"
                className={`${styles.statusTab}${statusFilter === s ? ' ' + styles.statusTabActive : ''}`}
                onClick={() => setStatusFilter(s)}
              >
                {s === 'all' ? 'Все' : s === 'active' ? 'Активные' : s === 'done' ? 'Выполненные' : 'Отменённые'}
              </button>
            ))}
          </div>

          <div className={styles.filterRight}>
            <div className={styles.priorityFilter}>
              {([0, 3, 2, 1] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`${styles.priorityBtn}${priorityFilter === p ? ' ' + styles.priorityBtnActive : ''}${p > 0 ? ' ' + styles[`priorityBtn${p}`] : ''}`}
                  onClick={() => setPriorityFilter(p)}
                >
                  {p === 0 ? 'Любой' : PRIORITY_META[p].label}
                </button>
              ))}
            </div>

            <select
              className={styles.sortSelect}
              value={`${sortKey}_${sortDir}`}
              onChange={(e) => {
                const [k, d] = e.target.value.split('_') as [SortKey, 'asc' | 'desc'];
                setSortKey(k); setSortDir(d);
              }}
            >
              <option value="createdAt_desc">Новые сначала</option>
              <option value="createdAt_asc">Старые сначала</option>
              <option value="deadline_asc">Дедлайн ↑</option>
              <option value="deadline_desc">Дедлайн ↓</option>
              <option value="priority_desc">Высокий приоритет</option>
              <option value="priority_asc">Низкий приоритет</option>
            </select>
          </div>
        </div>

        {/* ── Bulk bar ── */}
        {selected.size > 0 && (
          <div className={styles.bulkBar}>
            <span className={styles.bulkCount}>{selected.size} выбрано</span>
            <button type="button" className={styles.bulkDeleteBtn} onClick={() => setDeletingIds([...selected])}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
              Удалить
            </button>
            <button type="button" className={styles.bulkCancelBtn} onClick={() => setSelected(new Set())}>Отменить</button>
          </div>
        )}

        {/* ── Error ── */}
        {error && <div className={styles.errorBanner}>{error}</div>}

        {/* ── Table ── */}
        <div className={styles.tableWrap}>
          {loading ? (
            <TasksSkeleton />
          ) : filtered.length === 0 ? (
            <div className={styles.emptyState}>
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className={styles.emptyIcon}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              <p className={styles.emptyTitle}>{tasks.length === 0 ? 'Задач пока нет' : 'Ничего не найдено'}</p>
              <p className={styles.emptySub}>
                {tasks.length === 0 ? 'Создайте первую задачу, чтобы начать планировать' : 'Попробуйте изменить фильтры или поисковый запрос'}
              </p>
              {tasks.length === 0 && (
                <button className={styles.newBtn} onClick={openCreate} type="button" style={{ marginTop: 16 }}>
                  Создать задачу
                </button>
              )}
            </div>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.thCheck}>
                    <input type="checkbox" className={styles.checkbox} checked={allSelected} onChange={toggleSelectAll} />
                  </th>
                  <th className={styles.thTitle}>Задача</th>
                  <th className={styles.thStatus}>Статус</th>
                  <th className={styles.thPriority}>Приоритет</th>
                  <th className={styles.thDeadline}>Дедлайн</th>
                  <th className={styles.thDuration}>Длительность</th>
                  <th className={styles.thActions} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((task) => {
                  const overdue = isOverdue(task);
                  const done = task.status === 'done';
                  const sm = STATUS_META[task.status] ?? { label: task.status, cls: 'statusPending' };
                  const pm = PRIORITY_META[task.priority] ?? { label: String(task.priority), cls: 'priorityMed' };

                  return (
                    <tr key={task.id} className={`${styles.row}${done ? ' ' + styles.rowDone : ''}${selected.has(task.id) ? ' ' + styles.rowSelected : ''}`}>
                      <td className={styles.tdCheck}>
                        <input type="checkbox" className={styles.checkbox} checked={selected.has(task.id)} onChange={() => toggleSelect(task.id)} />
                      </td>
                      <td className={styles.tdTitle}>
                        <span className={styles.taskTitle}>{task.title}</span>
                        {task.description && <span className={styles.taskDesc}>{task.description}</span>}
                        {overdue && <span className={styles.overdueTag}>просрочено</span>}
                      </td>
                      <td className={styles.tdStatus}>
                        <span className={`${styles.statusBadge} ${styles[sm.cls]}`}>{sm.label}</span>
                      </td>
                      <td className={styles.tdPriority}>
                        <span className={`${styles.priorityBadge} ${styles[pm.cls]}`}>{pm.label}</span>
                      </td>
                      <td className={`${styles.tdDeadline}${overdue ? ' ' + styles.tdDeadlineOverdue : ''}`}>
                        {fmtDate(task.deadline)}
                      </td>
                      <td className={styles.tdDuration}>{fmtDuration(task.durationMin)}</td>
                      <td className={styles.tdActions}>
                        <div className={styles.actions}>
                          {!done && (
                            <button type="button" className={styles.actionBtn} title="Выполнено" onClick={() => void markDone(task.id)}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                            </button>
                          )}
                          <button type="button" className={styles.actionBtn} title="Редактировать" onClick={() => openEdit(task)}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                          </button>
                          <button type="button" className={`${styles.actionBtn} ${styles.actionBtnDelete}`} title="Удалить" onClick={() => setDeletingIds([task.id])}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {!loading && filtered.length > 0 && (
          <div className={styles.tableFooter}>
            Показано {filtered.length} из {tasks.length} задач
          </div>
        )}
      </div>

      {/* ── Create / Edit Modal ── */}
      {showModal && (
        <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>{editingTask ? 'Редактировать задачу' : 'Новая задача'}</h2>
              <button type="button" className={styles.modalClose} onClick={() => setShowModal(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>

            <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
              {formError && <div className={styles.formError}>{formError}</div>}

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Название *</label>
                <input className={styles.formInput} type="text" value={fTitle} onChange={(e) => setFTitle(e.target.value)} placeholder="Что нужно сделать?" required autoFocus />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Описание</label>
                <textarea className={styles.formTextarea} value={fDesc} onChange={(e) => setFDesc(e.target.value)} placeholder="Детали задачи (необязательно)" rows={3} />
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Приоритет</label>
                  <div className={styles.segmented}>
                    {([1, 2, 3] as const).map((p) => (
                      <button key={p} type="button" className={`${styles.segBtn}${fPriority === p ? ' ' + styles.segBtnActive : ''} ${styles[`segP${p}`]}`} onClick={() => setFPriority(p)}>
                        {PRIORITY_META[p].label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Сложность</label>
                  <div className={styles.segmented}>
                    {([1, 2, 3] as const).map((c) => (
                      <button key={c} type="button" className={`${styles.segBtn}${fComplexity === c ? ' ' + styles.segBtnActive : ''}`} onClick={() => setFComplexity(c)}>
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
                  <input className={styles.formInput} type="date" value={fDeadline} onChange={(e) => setFDeadline(e.target.value)} />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Желаемое начало</label>
                <input className={styles.formInput} type="datetime-local" value={fPreferredStart} onChange={(e) => setFPreferredStart(e.target.value)} />
              </div>

              <label className={styles.checkLabel}>
                <input type="checkbox" className={styles.checkInput} checked={fSplit} onChange={(e) => setFSplit(e.target.checked)} />
                Разрешить разбивку на части
              </label>

              <div className={styles.formActions}>
                <button type="button" className={styles.cancelBtn} onClick={() => setShowModal(false)}>Отмена</button>
                <button type="submit" className={styles.saveBtn} disabled={formSaving || !fTitle.trim()}>
                  {formSaving ? 'Сохраняем...' : editingTask ? 'Сохранить' : 'Создать'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirm ── */}
      {deletingIds && (
        <div className={styles.overlay}>
          <div className={styles.confirmModal}>
            <div className={styles.confirmIcon}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <h3 className={styles.confirmTitle}>
              {deletingIds.length === 1 ? 'Удалить задачу?' : `Удалить ${deletingIds.length} задач?`}
            </h3>
            <p className={styles.confirmText}>Это действие необратимо.</p>
            <div className={styles.confirmActions}>
              <button type="button" className={styles.cancelBtn} onClick={() => setDeletingIds(null)} disabled={deleteLoading}>Отмена</button>
              <button type="button" className={styles.deleteBtn} onClick={() => void confirmDelete()} disabled={deleteLoading}>
                {deleteLoading ? 'Удаляем...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TasksSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
          <Sk w={16} h={16} radius={4} style={{ flexShrink: 0 }} />
          <div style={{ flex: 3, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Sk w="50%" h={13} />
            <Sk w="30%" h={10} />
          </div>
          <Sk w={80} h={22} radius={20} style={{ flexShrink: 0 }} />
          <Sk w={64} h={22} radius={20} style={{ flexShrink: 0 }} />
          <Sk w={70} h={13} style={{ flexShrink: 0 }} />
          <Sk w={52} h={13} style={{ flexShrink: 0 }} />
          <Sk w={24} h={24} radius={6} style={{ flexShrink: 0 }} />
        </div>
      ))}
    </div>
  );
}
