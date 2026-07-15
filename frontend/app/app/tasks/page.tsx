'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { TasksUseCase } from '@/use-cases/tasks-use-case';
import { Tag, Task, TaskDetail } from '@/types/api';
import { TagsUseCase } from '@/use-cases/tags-use-case';
import { Sk } from '@/components/ui/Skeleton';
import { TagBadge } from '@/components/ui/TagBadge';
import CreateTaskModal from '@/components/tasks/CreateTaskModal';
import { AutoPlanPrompt } from '@/components/planning/AutoPlanPrompt';
import TaskDetailPanel from '@/components/tasks/TaskDetailPanel';
import { getReadableApiError } from '@/lib/api-error';
import { getStatusAfterDoneToggle, isTaskOverdue } from '@/lib/task-status';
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
  return isTaskOverdue(task);
}


/* ─── helpers ─────────────────────────────────────────────────── */

const PRIO_COLOR: Record<number, string> = { 3: 'var(--error)', 2: 'var(--warning)', 1: 'var(--text-muted)' };

function fmtShortDate(date: Date) {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function groupByDeadline(tasks: Task[]) {
  const today = new Date(); today.setHours(0,0,0,0);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const dayAfterTomorrow = new Date(today); dayAfterTomorrow.setDate(today.getDate() + 2);

  const buckets: Record<string, Task[]> = {};
  const order: string[] = [];

  for (const t of tasks) {
    let key: string;
    if (!t.deadline) {
      key = 'no-date';
    } else {
      const d = new Date(t.deadline); d.setHours(0,0,0,0);
      if (d.getTime() === today.getTime()) key = 'today';
      else if (d.getTime() === tomorrow.getTime()) key = 'tomorrow';
      else key = d.toISOString().slice(0, 10);
    }
    if (!buckets[key]) { buckets[key] = []; order.push(key); }
    buckets[key].push(t);
  }

  const sorted = [...order].sort((a, b) => {
    const rank = (k: string) => k === 'today' ? 0 : k === 'tomorrow' ? 1 : k === 'no-date' ? 999 : 2;
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  return sorted.map((key) => {
    let label: string;
    if (key === 'today') label = `Сегодня · ${fmtShortDate(today)}`;
    else if (key === 'tomorrow') label = `Завтра · ${fmtShortDate(tomorrow)}`;
    else if (key === 'no-date') label = 'Без дедлайна';
    else label = fmtShortDate(new Date(key));
    return { label, tasks: buckets[key] };
  });
}

function MobileTaskCard({ task, onToggleDone, onClick }: { task: Task; onToggleDone: () => void; onClick: () => void }) {
  const done = task.status === 'done';
  const dotColor = PRIO_COLOR[task.priority] ?? 'var(--text-muted)';

  return (
    <div className={`${styles.mobileTaskCard}${done ? ' ' + styles.mobileTaskCardDone : ''}`} onClick={onClick}>
      <div
        className={`${styles.mobileTaskCheckbox}${done ? ' ' + styles.mobileTaskCheckboxDone : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggleDone(); }}
      >
        {done && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5"/>
          </svg>
        )}
      </div>
      <div className={styles.mobileTaskBody}>
        <div className={styles.mobileTaskTitleRow}>
          <span className={styles.mobileTaskPriorityDot} style={{ background: dotColor }}/>
          <span className={`${styles.mobileTaskTitle}${done ? ' ' + styles.mobileTaskTitleDone : ''}`}>
            {task.title}
          </span>
        </div>
        <div className={styles.mobileTaskMeta}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
          {fmtDuration(task.durationMin)}
          {task.deadline && (
            <>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span>{fmtDate(task.deadline)}</span>
            </>
          )}
        </div>
        {task.tags.length > 0 && (
          <div className={styles.mobileTaskTags}>
            {task.tags.slice(0, 3).map((tag) => (
              <span key={tag.id} className={styles.mobileTaskTag}>#{tag.name}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MobileTasksSkeleton() {
  const row = (w: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
      <Sk w={20} h={20} radius={10} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Sk w={w} h={13} />
        <Sk w="40%" h={10} />
      </div>
      <Sk w={48} h={10} />
    </div>
  );
  return (
    <div className={styles.mobilePage}>
      <div className={styles.mobileHeader}>
        <div style={{ width: 36 }} />
        <div className={styles.mobileHeaderTitle}>Задачи</div>
        <div style={{ width: 36 }} />
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
        <Sk w={48} h={28} radius={20} />
        <Sk w={80} h={28} radius={20} />
        <Sk w={72} h={28} radius={20} />
        <Sk w={64} h={28} radius={20} />
      </div>
      <div style={{ padding: '10px 16px 6px' }}><Sk w={80} h={10} /></div>
      {row('75%')}{row('55%')}{row('65%')}
      <div style={{ padding: '10px 16px 6px' }}><Sk w={100} h={10} /></div>
      {row('80%')}{row('60%')}
    </div>
  );
}

function MobileTasksView({
  tasks, filtered, stats, priorityFilter, setPriorityFilter,
  search, setSearch, loading,
  onOpenCreate, onOpenDetail, onMarkDone,
}: {
  tasks: Task[];
  filtered: Task[];
  stats: { total: number; active: number; done: number; overdue: number };
  priorityFilter: 0 | 1 | 2 | 3;
  setPriorityFilter: (v: 0 | 1 | 2 | 3) => void;
  search: string;
  setSearch: (v: string) => void;
  loading: boolean;
  onOpenCreate: () => void;
  onOpenDetail: (id: string) => void;
  onMarkDone: (id: string) => void;
}) {
  const [showSearch, setShowSearch] = useState(false);
  const groups = groupByDeadline(filtered);

  if (loading && tasks.length === 0) return <MobileTasksSkeleton />;

  const completionPercent = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
  const scheduledCount = tasks.filter((task) => task.status === 'scheduled').length;
  const nextDeadline = tasks
    .filter((task) => task.deadline && task.status !== 'done')
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())[0]?.deadline;

  const pills = [
    { value: 0 as const, label: 'Все', count: stats.total, dot: null },
    { value: 3 as const, label: 'Высокий', count: tasks.filter(t => t.priority === 3).length, dot: 'var(--error)' },
    { value: 2 as const, label: 'Средний', count: tasks.filter(t => t.priority === 2).length, dot: 'var(--warning)' },
    { value: 1 as const, label: 'Низкий', count: tasks.filter(t => t.priority === 1).length, dot: 'var(--text-muted)' },
  ];

  return (
    <div className={styles.mobilePage}>
      {/* Header */}
      <div className={styles.mobileHeader}>
        <div style={{ width: 36 }}/>
        <div className={styles.mobileHeaderTitle}>Задачи</div>
        <button
          className={`${styles.mobileIconBtn}${showSearch ? ' ' + styles.mobileIconBtnActive : ''}`}
          type="button"
          onClick={() => { setShowSearch((v) => !v); if (showSearch) setSearch(''); }}
        >
          {showSearch ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12"/>
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
          )}
        </button>
      </div>
      {showSearch && (
        <div className={styles.mobileSearchBar}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: 'var(--text-muted)' }}>
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            className={styles.mobileSearchInput}
            type="search"
            placeholder="Поиск задач..."
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className={styles.mobileSearchClear} type="button" onClick={() => setSearch('')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>
      )}

      <section className={styles.mobileSummaryCard}>
        <div className={styles.mobileSummaryTop}>
          <div>
            <span className={styles.mobileSummaryKicker}>Задачи в работе</span>
            <strong>{stats.active} активн.</strong>
          </div>
          <div className={styles.mobileSummaryPercent}>{completionPercent}%</div>
        </div>
        <div className={styles.mobileSummaryProgress}>
          <span style={{ width: `${completionPercent}%` }} />
        </div>
        <div className={styles.mobileSummaryStats}>
          <span><b>{scheduledCount}</b> в плане</span>
          <span><b>{stats.overdue}</b> просрочено</span>
          <span><b>{nextDeadline ? new Date(nextDeadline).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : '—'}</b> дедлайн</span>
        </div>
      </section>

      {/* Priority pills */}
      <div className={styles.mobilePillsRow}>
        {pills.map((p) => {
          const active = priorityFilter === p.value;
          return (
            <button
              key={p.value}
              type="button"
              className={`${styles.mobilePill}${active ? ' ' + styles.mobilePillActive : ''}`}
              onClick={() => setPriorityFilter(p.value)}
            >
              {p.dot && <span className={styles.mobilePillDot} style={{ background: active ? '#fff' : p.dot }}/>}
              {p.label}
              <span className={`${styles.mobilePillCount}${active ? ' ' + styles.mobilePillCountActive : ''}`}>
                {p.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grouped task list */}
      {groups.length === 0 ? (
        <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
          Нет задач
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.label}>
            <div className={styles.mobileGroupLabel}>{group.label}</div>
            <div className={styles.mobileTaskList}>
              {group.tasks.map((task) => (
                <MobileTaskCard
                  key={task.id}
                  task={task}
                  onToggleDone={() => onMarkDone(task.id)}
                  onClick={() => onOpenDetail(task.id)}
                />
              ))}
            </div>
          </div>
        ))
      )}

      {/* FAB */}
      <button className={styles.mobileFab} onClick={onOpenCreate} type="button">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v14M5 12h14"/>
        </svg>
      </button>
    </div>
  );
}

/* ─── component ───────────────────────────────────────────────── */

export default function TasksPage() {
  const authorized = useAuthGuard();
  const { tasksApi, tagsApi } = useApiFactory();
  const useCase = useMemo(() => new TasksUseCase(tasksApi), [tasksApi]);
  const tagsUseCase = useMemo(() => new TagsUseCase(tagsApi), [tagsApi]);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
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
  const [autoPlanPrompt, setAutoPlanPrompt] = useState<'task' | 'displaced' | null>(null);

  const [deletingIds, setDeletingIds] = useState<string[] | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [exportingCSV, setExportingCSV] = useState(false);

  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);

  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [tagFilter, setTagFilter] = useState('');

  useEffect(() => {
    if (!authorized) return;
    void load();
    tagsUseCase.list().then(setAllTags).catch(() => {});
  }, [authorized]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await useCase.list();
      setTasks(res.items);
      setNextCursor(res.nextCursor);
    } catch (e) {
      setError(getReadableApiError(e, 'Не удалось загрузить задачи.'));
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await useCase.list({ cursor: nextCursor });
      setTasks((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch {
      // Ошибка не критична — пользователь может повторить загрузку
    } finally {
      setLoadingMore(false);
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
    if (tagFilter) list = list.filter((t) => t.tags.some((tag) => tag.id === tagFilter));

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
  }, [tasks, search, statusFilter, priorityFilter, sortKey, sortDir, tagFilter]);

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
    setShowModal(true);
  }

  function openEdit(task: Task | TaskDetail) {
    setEditingTask(task as Task);
    setShowModal(true);
    setDetailTaskId(null);
  }

  async function markDone(id: string) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    const newStatus = getStatusAfterDoneToggle(task);
    setTasks((prev) => prev.map((t) => t.id === id ? { ...t, status: newStatus, completedAt: newStatus === 'done' ? new Date().toISOString() : null } : t));
    try {
      await useCase.update(id, { status: newStatus });
    } catch {
      setTasks((prev) => prev.map((t) => t.id === id ? { ...t, status: task.status, completedAt: task.completedAt } : t));
    }
  }

  async function confirmDelete() {
    if (!deletingIds) return;
    setDeleteLoading(true);
    try {
      await Promise.all(deletingIds.map((id) => useCase.remove(id)));
      setTasks((prev) => prev.filter((t) => !deletingIds.includes(t.id)));
      setSelected((prev) => { const s = new Set(prev); deletingIds.forEach((id) => s.delete(id)); return s; });
      setDeletingIds(null);
      setDetailTaskId(null);
    } catch { /* ignore */ } finally {
      setDeleteLoading(false);
    }
  }

  const allSelected = filtered.length > 0 && selected.size === filtered.length;

  const anyModalOpen = showModal || !!deletingIds;
  useKeyboardShortcuts(useMemo(() => [
    { key: 'n', description: 'Новая задача', action: openCreate, disabled: anyModalOpen },
    { key: 'Escape', description: 'Закрыть', action: () => { setShowModal(false); setDeletingIds(null); setDetailTaskId(null); }, disabled: !anyModalOpen && !detailTaskId },
  ], [anyModalOpen, detailTaskId]));

  /* ─── render ─────────────────────────────────────────────── */
  return (
    <>
    <MobileTasksView
      tasks={tasks}
      filtered={filtered}
      stats={stats}
      priorityFilter={priorityFilter}
      setPriorityFilter={setPriorityFilter}
      search={search}
      setSearch={setSearch}
      loading={loading}
      onOpenCreate={openCreate}
      onOpenDetail={setDetailTaskId}
      onMarkDone={(id) => void markDone(id)}
    />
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
        <button
          className={styles.exportBtn}
          title="Экспорт CSV"
          disabled={exportingCSV}
          onClick={async () => {
            setExportingCSV(true);
            try { await tasksApi.exportCSV(); } finally { setExportingCSV(false); }
          }}
          type="button"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </button>
        <button className={styles.newBtn} onClick={openCreate} type="button">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
          Новая задача
          <kbd className={styles.kbdHint}>N</kbd>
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

            {allTags.length > 0 && (
              <select
                className={styles.sortSelect}
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="">Все теги</option>
                {allTags.map((tag) => (
                  <option key={tag.id} value={tag.id}>{tag.name}</option>
                ))}
              </select>
            )}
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
                  const hasSubtasks = task.subtasksCount > 0;

                  return (
                    <tr key={task.id} className={`${styles.row}${done ? ' ' + styles.rowDone : ''}${selected.has(task.id) ? ' ' + styles.rowSelected : ''}`}>
                      <td className={styles.tdCheck}>
                        <input type="checkbox" className={styles.checkbox} checked={selected.has(task.id)} onChange={() => toggleSelect(task.id)} />
                      </td>
                      <td className={styles.tdTitle}>
                        <div className={styles.tdTitleInner}>
                          <span className={styles.titleRow}>
                            <button
                              type="button"
                              className={styles.taskTitleBtn}
                              onClick={() => setDetailTaskId(task.id)}
                            >
                              {task.title}
                              {task.repeatRule && (
                                <svg aria-label="Повторяющаяся задача" style={{ display: 'inline', marginLeft: 5, verticalAlign: 'middle', opacity: 0.5, flexShrink: 0 }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
                                </svg>
                              )}
                            </button>
                            {hasSubtasks && (
                              <span className={styles.subtaskPill}>
                                {task.completedSubtasksCount}/{task.subtasksCount}
                              </span>
                            )}
                            {overdue && <span className={styles.overdueTag}>просрочено</span>}
                          </span>
                          {task.tags.length > 0 && (
                            <span className={styles.tagRow}>
                              {task.tags.slice(0, 3).map((tag) => (
                                <TagBadge key={tag.id} name={tag.name} color={tag.color} />
                              ))}
                              {task.tags.length > 3 && (
                                <span className={styles.tagMore}>+{task.tags.length - 3}</span>
                              )}
                            </span>
                          )}
                          {task.description && <span className={styles.taskDesc}>{task.description}</span>}
                        </div>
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
                          <button type="button" className={`${styles.actionBtn}${done ? ' ' + styles.actionBtnDone : ''}`} title={done ? 'Отменить выполнение' : 'Выполнено'} onClick={() => void markDone(task.id)}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                          </button>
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

        {!loading && (filtered.length > 0 || nextCursor) && (
          <div className={styles.tableFooter}>
            <span>Загружено {tasks.length} задач{nextCursor ? ' · есть ещё' : ''}</span>
            {nextCursor && (
              <button
                type="button"
                className={styles.loadMoreBtn}
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? 'Загрузка...' : 'Загрузить ещё'}
              </button>
            )}
          </div>
        )}
      </div>

    </div>

    {/* ── Modals/panels outside .page so they work on mobile too ── */}
    {showModal && (
      <CreateTaskModal
        tasks={tasks}
        allTags={allTags}
        tagsApi={tagsApi}
        tasksUseCase={useCase}
        onTaskSaved={load}
        onTaskCreated={() => setAutoPlanPrompt('task')}
        onScheduleDisplaced={() => setAutoPlanPrompt('displaced')}
        onTagCreated={(tag) => setAllTags((prev) => [...prev, tag].sort((a, b) => a.name.localeCompare(b.name)))}
        onClose={() => setShowModal(false)}
        editingTask={editingTask}
      />
    )}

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

    {detailTaskId && (
      <TaskDetailPanel
        taskId={detailTaskId}
        useCase={useCase}
        onClose={() => setDetailTaskId(null)}
        onEdit={(task) => openEdit(task)}
        onDelete={(id) => { setDetailTaskId(null); setDeletingIds([id]); }}
        onTaskUpdated={() => void load()}
      />
    )}

    <AutoPlanPrompt
      open={autoPlanPrompt !== null}
      kind={autoPlanPrompt ?? 'task'}
      onClose={() => setAutoPlanPrompt(null)}
      onCompleted={load}
    />
    </>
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
