'use client';

import { CSSProperties, FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { TimeBlocksUseCase } from '@/use-cases/time-blocks-use-case';
import { TimeBlock } from '@/types/api';
import { Sk } from '@/components/ui/Skeleton';
import { AutoPlanPrompt } from '@/components/planning/AutoPlanPrompt';
import { BLOCK_COLOR_PRESETS } from '@/lib/time-block-utils';
import { getReadableApiError } from '@/lib/api-error';
import styles from './page.module.scss';

/* ─── constants ───────────────────────────────────────────── */

const TYPE_META: Record<string, { label: string; color: string }> = {
  sleep:    { label: 'Сон',        color: '#818CF8' },
  work:     { label: 'Работа',     color: '#3B82F6' },
  study:    { label: 'Учёба',      color: '#10B981' },
  meeting:  { label: 'Встреча',    color: '#F59E0B' },
  personal: { label: 'Личное',     color: '#EC4899' },
  sport:    { label: 'Спорт',      color: '#EF4444' },
  other:    { label: 'Другое',     color: '#6B7280' },
};

const TYPES = Object.keys(TYPE_META) as Array<keyof typeof TYPE_META>;

const REPEAT_PRESETS = [
  { value: '',                                    label: 'Не повторяется' },
  { value: 'FREQ=DAILY',                          label: 'Ежедневно' },
  { value: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',   label: 'По будням' },
  { value: 'FREQ=WEEKLY;BYDAY=SA,SU',             label: 'По выходным' },
  { value: 'FREQ=WEEKLY',                         label: 'Еженедельно' },
];

function describeRepeat(rule: string | null): string {
  if (!rule) return '—';
  const preset = REPEAT_PRESETS.find((p) => p.value === rule && p.value !== '__custom__');
  if (preset) return preset.label;
  return 'Повторяется';
}

function describeAvailabilityMode(mode: TimeBlock['availabilityMode'] | undefined): string {
  if (mode === 'blocks_time') return 'Блокирует задачи';
  if (mode === 'allows_tasks') return 'Рабочая зона';
  return 'Не блокирует';
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ─── component ───────────────────────────────────────────── */

export default function TimeBlocksPage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { timeBlocksApi } = useApiFactory();
  const useCase = useMemo(() => new TimeBlocksUseCase(timeBlocksApi), [timeBlocksApi]);

  const [blocks, setBlocks] = useState<TimeBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [showModal, setShowModal] = useState(false);
  const [editingBlock, setEditingBlock] = useState<TimeBlock | null>(null);
  const [autoPlanPrompt, setAutoPlanPrompt] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [fTitle, setFTitle]         = useState('');
  const [fDesc, setFDesc]           = useState('');
  const [fType, setFType]           = useState('work');
  const [fStart, setFStart]         = useState('');
  const [fEnd, setFEnd]             = useState('');
  const [fRepeatPreset, setFRepeatPreset] = useState('');
  const [fRepeatCustom, setFRepeatCustom] = useState('');
  const [fFixed, setFFixed]         = useState(true);
  const [fActive, setFActive]       = useState(true);
  const [fAvailabilityMode, setFAvailabilityMode] = useState<TimeBlock['availabilityMode']>('visual_only');
  const [fColor, setFColor]         = useState('');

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
      setBlocks(res.items);
    } catch (e) {
      setError(getReadableApiError(e, 'Не удалось загрузить блоки.'));
    } finally {
      setLoading(false);
    }
  }

  const filtered = useMemo(() => {
    let list = [...blocks];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((b) => b.title.toLowerCase().includes(q) || (b.description ?? '').toLowerCase().includes(q));
    }
    if (typeFilter !== 'all') list = list.filter((b) => b.type === typeFilter);
    if (activeFilter === 'active') list = list.filter((b) => b.isActive);
    if (activeFilter === 'inactive') list = list.filter((b) => !b.isActive);
    list.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    return list;
  }, [blocks, search, typeFilter, activeFilter]);

  const stats = useMemo(() => ({
    total:           blocks.length,
    active:          blocks.filter((b) => b.isActive).length,
    recurring:       blocks.filter((b) => !!b.repeatRule).length,
    activeRecurring: blocks.filter((b) => b.isActive && !!b.repeatRule).length,
    fixed:           blocks.filter((b) => b.isFixed).length,
  }), [blocks]);

  const mobileBlocks = useMemo(
    () => [...blocks].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()),
    [blocks],
  );

  function toggleSelect(id: string) {
    setSelected((prev) => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }

  function toggleSelectAll() {
    setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map((b) => b.id)));
  }

  function resolveRepeatRule(): string | null {
    if (fRepeatPreset === '__custom__') return fRepeatCustom.trim() || null;
    return fRepeatPreset || null;
  }

  function openCreate() {
    setEditingBlock(null);
    setFTitle(''); setFDesc(''); setFType('work');
    setFStart(''); setFEnd('');
    setFRepeatPreset(''); setFRepeatCustom('');
    setFFixed(true); setFActive(true); setFAvailabilityMode('visual_only'); setFColor('');
    setFormError(null); setShowModal(true);
  }

  function openEdit(block: TimeBlock) {
    setEditingBlock(block);
    setFTitle(block.title);
    setFDesc(block.description ?? '');
    setFType(block.type);
    setFStart(toDatetimeLocal(block.startTime));
    setFEnd(toDatetimeLocal(block.endTime));
    const preset = REPEAT_PRESETS.find((p) => p.value === (block.repeatRule ?? '') && p.value !== '__custom__');
    if (preset) {
      setFRepeatPreset(preset.value);
      setFRepeatCustom('');
    } else {
      setFRepeatPreset('');
      setFRepeatCustom(block.repeatRule ?? '');
    }
    setFFixed(block.isFixed);
    setFActive(block.isActive);
    setFAvailabilityMode(block.availabilityMode ?? 'visual_only');
    setFColor(block.color ?? '');
    setFormError(null); setShowModal(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!fTitle.trim() || !fStart || !fEnd) return;
    setFormSaving(true); setFormError(null);
    try {
      const createdBlock = !editingBlock;
      const payload = {
        title:       fTitle.trim(),
        description: fDesc.trim() || undefined,
        type:        fType,
        startTime:   new Date(fStart).toISOString(),
        endTime:     new Date(fEnd).toISOString(),
        repeatRule:  resolveRepeatRule(),
        isFixed:     fFixed,
        isActive:    fActive,
        availabilityMode: fAvailabilityMode,
        color:       fColor || null,
      };
      if (editingBlock) {
        await useCase.update(editingBlock.id, payload);
      } else {
        await useCase.create(payload);
      }
      setShowModal(false);
      await load();
      if (createdBlock) setAutoPlanPrompt(true);
    } catch (e) {
      setFormError(getReadableApiError(e, 'Не удалось сохранить блок.'));
    } finally {
      setFormSaving(false);
    }
  }

  async function toggleActive(block: TimeBlock) {
    try {
      await useCase.update(block.id, { isActive: !block.isActive });
      setBlocks((prev) => prev.map((b) => b.id === block.id ? { ...b, isActive: !b.isActive } : b));
    } catch { /* ignore */ }
  }

  async function confirmDelete() {
    if (!deletingIds) return;
    setDeleteLoading(true);
    try {
      await Promise.all(deletingIds.map((id) => useCase.remove(id)));
      setBlocks((prev) => prev.filter((b) => !deletingIds.includes(b.id)));
      setSelected((prev) => { const s = new Set(prev); deletingIds.forEach((id) => s.delete(id)); return s; });
      setDeletingIds(null);
    } catch { /* ignore */ } finally {
      setDeleteLoading(false);
    }
  }

  const allSelected = filtered.length > 0 && selected.size === filtered.length;

  const anyModalOpen = showModal || !!deletingIds;
  useKeyboardShortcuts(useMemo(() => [
    { key: 'n', description: 'Новый блок', action: openCreate, disabled: anyModalOpen },
    { key: 'Escape', description: 'Закрыть', action: () => { setShowModal(false); setDeletingIds(null); }, disabled: !anyModalOpen },
  ], [anyModalOpen]));

  /* ─── render ─────────────────────────────────────────────── */
  const mobileRecurring = mobileBlocks.filter((b) => !!b.repeatRule);
  const mobileOneOff    = mobileBlocks.filter((b) => !b.repeatRule);

  return (
    <div className={styles.page}>

      {/* ── Mobile view ── */}
      <div className={styles.mobileOnly}>
        {/* Header */}
        <div className={styles.mobileHeader}>
          <button type="button" className={styles.mobileBackBtn} onClick={() => router.push('/app/planner')} aria-label="Назад">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
          </button>
          <span className={styles.mobileHeaderTitle}>Блоки времени</span>
          <div style={{ width: 36 }} />
        </div>

        {/* Summary banner */}
        {!loading && blocks.length > 0 && (
          <div className={styles.mobileSummary}>
            <div className={styles.mobileSummaryIconWrap}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            </div>
            <span className={styles.mobileSummaryText}>{stats.active} активных блок{stats.active === 1 ? '' : stats.active < 5 ? 'а' : 'ов'}</span>
            {stats.activeRecurring > 0 && <span className={styles.mobileSummaryBadge}>{stats.activeRecurring} с повтором</span>}
          </div>
        )}

        {/* Block list or empty state */}
        {loading ? (
          <div className={styles.mobileBlocksList}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className={styles.mobileBlockCard} style={{ opacity: 0.5 }}>
                <div style={{ width: 3, alignSelf: 'stretch', background: 'var(--border)', borderRadius: 2, flexShrink: 0 }} />
                <div className={styles.mobileCardIconWrap} style={{ background: 'var(--surface-alt)' }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Sk w="50%" h={14} />
                  <Sk w="70%" h={11} />
                </div>
              </div>
            ))}
          </div>
        ) : blocks.length === 0 ? (
          <div className={styles.mobileEmptyState}>
            <div className={styles.mobileEmptyIconWrap}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            </div>
            <p className={styles.mobileEmptyTitle}>Нет блоков времени</p>
            <p className={styles.mobileEmptyText}>Создайте блок, чтобы зафиксировать регулярное время — сон, работу, учёбу</p>
            <button type="button" className={styles.mobileEmptyBtn} onClick={openCreate}>Добавить блок</button>
            <div className={styles.mobileEmptyTip}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              Блоки учитываются при автоматическом планировании задач
            </div>
          </div>
        ) : (
          <div className={styles.mobileBlocksList}>
            {mobileRecurring.length > 0 && (
              <>
                <div className={styles.mobileSectionHeader}>
                  <span className={styles.mobileSectionLabel}>Регулярные</span>
                  <span className={styles.mobileSectionBadge}>{mobileRecurring.length}</span>
                </div>
                {mobileRecurring.map((block) => <MobileBlockCard key={block.id} block={block} onEdit={openEdit} onToggle={toggleActive} />)}
              </>
            )}
            {mobileOneOff.length > 0 && (
              <>
                <div className={styles.mobileSectionHeader}>
                  <span className={styles.mobileSectionLabel}>Разовые</span>
                  <span className={styles.mobileSectionBadge}>{mobileOneOff.length}</span>
                </div>
                {mobileOneOff.map((block) => <MobileBlockCard key={block.id} block={block} onEdit={openEdit} onToggle={toggleActive} />)}
              </>
            )}
          </div>
        )}

        {/* FAB */}
        <button type="button" className={styles.mobileFab} onClick={openCreate} aria-label="Добавить блок">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>

      {/* ── Desktop view ── */}
      <div className={styles.desktopOnly}>

      {/* ── Top bar ── */}
      <div className={styles.topBar}>
        <h1 className={styles.topBarTitle}>Блоки времени</h1>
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
          Новый блок
          <kbd className={styles.kbdHint}>N</kbd>
        </button>
      </div>

      <div className={styles.content}>

        {/* ── Stats ── */}
        <div className={styles.statsRow}>
          {[
            { value: stats.total,     label: 'Всего',        mod: '' },
            { value: stats.active,    label: 'Активных',     mod: styles.statActive },
            { value: stats.recurring, label: 'Повторяющихся', mod: styles.statRecurring },
            { value: stats.fixed,     label: 'Фиксированных', mod: '' },
          ].map(({ value, label, mod }) => (
            <div key={label} className={styles.statCard}>
              <span className={`${styles.statValue}${mod ? ' ' + mod : ''}`}>{value}</span>
              <span className={styles.statLabel}>{label}</span>
            </div>
          ))}
        </div>

        {/* ── Filter bar ── */}
        <div className={styles.filterBar}>
          <div className={styles.typeTabs}>
            <button
              type="button"
              className={`${styles.typeTab}${typeFilter === 'all' ? ' ' + styles.typeTabActive : ''}`}
              onClick={() => setTypeFilter('all')}
            >
              Все типы
            </button>
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                className={`${styles.typeTab}${typeFilter === t ? ' ' + styles.typeTabActive : ''}`}
                style={typeFilter === t ? { background: TYPE_META[t].color, color: '#fff', borderColor: TYPE_META[t].color } : {}}
                onClick={() => setTypeFilter(t)}
              >
                {TYPE_META[t].label}
              </button>
            ))}
          </div>

          <div className={styles.filterRight}>
            <div className={styles.activeTabs}>
              {(['all', 'active', 'inactive'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`${styles.activeTab}${activeFilter === f ? ' ' + styles.activeTabActive : ''}`}
                  onClick={() => setActiveFilter(f)}
                >
                  {f === 'all' ? 'Все' : f === 'active' ? 'Активные' : 'Отключённые'}
                </button>
              ))}
            </div>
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
            <BlocksSkeleton />
          ) : filtered.length === 0 ? (
            <div className={styles.emptyState}>
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className={styles.emptyIcon}><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><circle cx="12" cy="16" r="2"/></svg>
              <p className={styles.emptyTitle}>{blocks.length === 0 ? 'Блоков времени пока нет' : 'Ничего не найдено'}</p>
              <p className={styles.emptySub}>
                {blocks.length === 0
                  ? 'Создайте первый блок, чтобы зафиксировать регулярное время'
                  : 'Попробуйте изменить фильтры или поисковый запрос'}
              </p>
              {blocks.length === 0 && (
                <button className={styles.newBtn} onClick={openCreate} type="button" style={{ marginTop: 16 }}>
                  Создать блок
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
                  <th className={styles.thTitle}>Название</th>
                  <th className={styles.thType}>Тип</th>
                  <th className={styles.thTime}>Время</th>
                  <th className={styles.thRepeat}>Повтор</th>
                  <th className={styles.thFlags}>Свойства</th>
                  <th className={styles.thActions} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((block) => {
                  const tm = TYPE_META[block.type] ?? { label: block.type, color: '#6B7280' };
                  return (
                    <tr
                      key={block.id}
                      className={`${styles.row}${!block.isActive ? ' ' + styles.rowInactive : ''}${selected.has(block.id) ? ' ' + styles.rowSelected : ''}`}
                    >
                      <td className={styles.tdCheck}>
                        <input type="checkbox" className={styles.checkbox} checked={selected.has(block.id)} onChange={() => toggleSelect(block.id)} />
                      </td>
                      <td className={styles.tdTitle}>
                        <div className={styles.titleRow}>
                          <span
                            className={styles.colorDot}
                            style={{ background: block.color ?? tm.color }}
                          />
                          <div>
                            <span className={styles.blockTitle}>{block.title}</span>
                            {block.description && <span className={styles.blockDesc}>{block.description}</span>}
                          </div>
                        </div>
                      </td>
                      <td className={styles.tdType}>
                        <span className={styles.typeBadge} style={{ background: tm.color + '22', color: tm.color }}>
                          {tm.label}
                        </span>
                      </td>
                      <td className={styles.tdTime}>
                        <span className={styles.timeRange}>
                          {fmtDate(block.startTime)}<br />
                          <span className={styles.timeHours}>{fmtTime(block.startTime)} – {fmtTime(block.endTime)}</span>
                        </span>
                      </td>
                      <td className={styles.tdRepeat}>
                        {block.repeatRule ? (
                          <span className={styles.repeatBadge}>
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 4v6h6M23 20v-6h-6"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>
                            {describeRepeat(block.repeatRule)}
                          </span>
                        ) : (
                          <span className={styles.noRepeat}>—</span>
                        )}
                      </td>
                      <td className={styles.tdFlags}>
                        <div className={styles.flags}>
                          {block.isFixed && <span className={styles.flagFixed}>Фиксирован</span>}
                          <span className={block.availabilityMode === 'blocks_time' ? styles.flagFixed : styles.flagInactive}>
                            {describeAvailabilityMode(block.availabilityMode)}
                          </span>
                          {!block.isActive && <span className={styles.flagInactive}>Отключён</span>}
                        </div>
                      </td>
                      <td className={styles.tdActions}>
                        <div className={styles.actions}>
                          <button
                            type="button"
                            className={styles.actionBtn}
                            title={block.isActive ? 'Отключить' : 'Включить'}
                            onClick={() => void toggleActive(block)}
                          >
                            {block.isActive ? (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18.36 6.64A9 9 0 0 1 20.77 15"/><path d="M6.16 6.16a9 9 0 1 0 12.68 12.68"/><path d="M12 2v4M2 12h4M20 12h2"/><line x1="2" y1="2" x2="22" y2="22"/></svg>
                            ) : (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 6v6l4 2"/></svg>
                            )}
                          </button>
                          <button type="button" className={styles.actionBtn} title="Редактировать" onClick={() => openEdit(block)}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                          </button>
                          <button type="button" className={`${styles.actionBtn} ${styles.actionBtnDelete}`} title="Удалить" onClick={() => setDeletingIds([block.id])}>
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
            {filtered.length} {filtered.length === blocks.length ? 'блоков' : `из ${blocks.length} блоков`}
          </div>
        )}
      </div>

      </div>{/* end desktopOnly */}

      {/* ── Create / Edit Modal ── */}
      {showModal && (
        <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>{editingBlock ? 'Редактировать блок' : 'Новый блок времени'}</h2>
              <button type="button" className={styles.modalClose} onClick={() => setShowModal(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>

            <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
              {formError && <div className={styles.formError}>{formError}</div>}

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Название *</label>
                <input className={styles.formInput} type="text" value={fTitle} onChange={(e) => setFTitle(e.target.value)} placeholder="Название блока" required autoFocus />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Описание</label>
                <textarea className={styles.formTextarea} value={fDesc} onChange={(e) => setFDesc(e.target.value)} placeholder="Дополнительные детали (необязательно)" rows={2} />
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Тип</label>
                  <select className={styles.formSelect} value={fType} onChange={(e) => setFType(e.target.value)}>
                    {TYPES.map((t) => (
                      <option key={t} value={t}>{TYPE_META[t].label}</option>
                    ))}
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Цвет</label>
                  <div className={styles.colorPresetWrap}>
                    <div className={styles.colorPresetGrid} role="radiogroup" aria-label="Цвет блока времени">
                      {BLOCK_COLOR_PRESETS.map((color) => {
                        const selectedColor = (fColor || TYPE_META[fType]?.color || '#6B7280').toUpperCase();
                        const isActive = selectedColor === color.toUpperCase();
                        return (
                          <button
                            key={color}
                            type="button"
                            className={`${styles.colorPreset} ${isActive ? styles.colorPresetActive : ''}`}
                            style={{ background: color }}
                            aria-label={`Выбрать цвет ${color}`}
                            aria-checked={isActive}
                            role="radio"
                            onClick={() => setFColor(color)}
                          />
                        );
                      })}
                    </div>
                    <div className={styles.colorPresetFooter}>
                      <span className={styles.colorValue}>{(fColor || TYPE_META[fType]?.color || '#6B7280').toUpperCase()}</span>
                      {fColor && (
                        <button type="button" className={styles.colorReset} onClick={() => setFColor('')}>
                          Цвет типа
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Начало *</label>
                  <input className={styles.formInput} type="datetime-local" value={fStart} onChange={(e) => setFStart(e.target.value)} required />
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Конец *</label>
                  <input className={styles.formInput} type="datetime-local" value={fEnd} onChange={(e) => setFEnd(e.target.value)} required />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Повтор</label>
                <select className={styles.formSelect} value={fRepeatPreset} onChange={(e) => setFRepeatPreset(e.target.value)}>
                  {REPEAT_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>

              <div className={styles.checkRow}>
                <label className={styles.checkLabel}>
                  <input type="checkbox" className={styles.checkInput} checked={fFixed} onChange={(e) => setFFixed(e.target.checked)} />
                  Фиксированный блок
                </label>
                <label className={styles.checkLabel}>
                  <input type="checkbox" className={styles.checkInput} checked={fActive} onChange={(e) => setFActive(e.target.checked)} />
                  Активен
                </label>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Влияние на задачи</label>
                <select
                  className={styles.formSelect}
                  value={fAvailabilityMode}
                  onChange={(e) => setFAvailabilityMode(e.target.value as TimeBlock['availabilityMode'])}
                >
                  <option value="visual_only">Не блокирует задачи</option>
                  <option value="blocks_time">Блокирует задачи</option>
                  <option value="allows_tasks">Рабочая зона без расширения рабочего времени</option>
                </select>
              </div>

              <div className={styles.formActions}>
                <button type="button" className={styles.cancelBtn} onClick={() => setShowModal(false)}>Отмена</button>
                <button type="submit" className={styles.saveBtn} disabled={formSaving || !fTitle.trim() || !fStart || !fEnd}>
                  {formSaving ? 'Сохраняем...' : editingBlock ? 'Сохранить' : 'Создать'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      {deletingIds && (
        <div className={styles.overlay}>
          <div className={styles.confirmModal}>
            <div className={styles.confirmIcon}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <h3 className={styles.confirmTitle}>
              {deletingIds.length === 1 ? 'Удалить блок?' : `Удалить ${deletingIds.length} блока?`}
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

      <AutoPlanPrompt
        open={autoPlanPrompt}
        kind="timeBlock"
        onClose={() => setAutoPlanPrompt(false)}
        onCompleted={load}
      />
    </div>
  );
}

function MobileBlockCard({ block, onEdit, onToggle }: { block: TimeBlock; onEdit: (b: TimeBlock) => void; onToggle: (b: TimeBlock) => void }) {
  const tm = TYPE_META[block.type] ?? { label: block.type, color: '#6B7280' };
  const color = block.color ?? tm.color;
  const blockStyle = { '--block-color': color } as CSSProperties;

  return (
    <button type="button" className={`${styles.mobileBlockCard}${!block.isActive ? ' ' + styles.mobileBlockCardInactive : ''}`} style={blockStyle} onClick={() => onEdit(block)}>
      <span className={styles.mobileCardAccent} style={{ background: color }} />
      <span className={styles.mobileCardIconWrap} style={{ background: color + '22' }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {block.type === 'sleep'    && <><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></>}
          {block.type === 'work'     && <><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></>}
          {block.type === 'study'    && <><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></>}
          {block.type === 'meeting'  && <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>}
          {block.type === 'personal' && <><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></>}
          {block.type === 'sport'    && <><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></>}
          {block.type === 'other'    && <><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></>}
        </svg>
      </span>
      <span className={styles.mobileCardBody}>
        <span className={styles.mobileCardTitle}>{block.title}</span>
        <span className={styles.mobileCardMeta}>
          {tm.label} · {fmtTime(block.startTime)}–{fmtTime(block.endTime)}
        </span>
        {block.repeatRule && (
          <span className={styles.mobileCardRepeatBadge} style={{ background: color + '22', color }}>
            ↻ {describeRepeat(block.repeatRule)}
          </span>
        )}
        <span className={styles.mobileCardRepeatBadge} style={{ background: block.availabilityMode === 'blocks_time' ? '#EF444422' : color + '14', color: block.availabilityMode === 'blocks_time' ? '#EF4444' : color }}>
          {describeAvailabilityMode(block.availabilityMode)}
        </span>
      </span>
      <span
        className={`${styles.mobileToggle}${block.isActive ? ' ' + styles.mobileToggleOn : ''}`}
        style={block.isActive ? { background: color } : {}}
        onClick={(e) => { e.stopPropagation(); void onToggle(block); }}
        role="switch"
        aria-checked={block.isActive}
      >
        <span className={styles.mobileToggleThumb} />
      </span>
    </button>
  );
}

function BlocksSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
          <Sk w={16} h={16} radius={4} style={{ flexShrink: 0 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 3 }}>
            <Sk w={10} h={10} radius={5} style={{ flexShrink: 0 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
              <Sk w="55%" h={13} />
              <Sk w="30%" h={10} />
            </div>
          </div>
          <Sk w={70} h={22} radius={20} style={{ flexShrink: 0 }} />
          <Sk w={90} h={34} radius={6} style={{ flexShrink: 0 }} />
          <Sk w={80} h={22} radius={20} style={{ flexShrink: 0 }} />
          <Sk w={24} h={24} radius={6} style={{ flexShrink: 0 }} />
        </div>
      ))}
    </div>
  );
}
