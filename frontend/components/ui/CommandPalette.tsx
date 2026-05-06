'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { SearchApi, SearchResult } from '@/lib/api/search-api';
import styles from './CommandPalette.module.scss';

const NAV_ITEMS = [
  { label: 'Панель',        href: '/app/dashboard',     keys: ['G', 'D'] },
  { label: 'Задачи',        href: '/app/tasks',         keys: ['G', 'T'] },
  { label: 'Блоки времени', href: '/app/time-blocks',   keys: ['G', 'B'] },
  { label: 'Планировщик',   href: '/app/planner',       keys: ['G', 'P'] },
  { label: 'Аналитика',     href: '/app/analytics',     keys: ['G', 'A'] },
  { label: 'Рекомендации',  href: '/app/recommendations', keys: ['G', 'R'] },
];

const STATUS_LABELS: Record<string, string> = {
  pending:     'Ожидает',
  scheduled:   'Запланирована',
  in_progress: 'В процессе',
  done:        'Выполнено',
  cancelled:   'Отменена',
};

const TYPE_LABELS: Record<string, string> = {
  sleep: 'Сон', work: 'Работа', study: 'Учёба',
  meeting: 'Встреча', personal: 'Личное', sport: 'Спорт', other: 'Другое',
};

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query || query.length < 2) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </>
  );
}

function EnterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>
    </svg>
  );
}

type Props = { searchApi: SearchApi; onClose: () => void };

export function CommandPalette({ searchApi, onClose }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Autofocus
  useEffect(() => { inputRef.current?.focus(); }, []);

  // Debounced search
  useEffect(() => {
    if (query.length < 2) { setResults(null); return; }
    setLoading(true);
    const id = setTimeout(() => {
      void searchApi.search(query)
        .then(setResults)
        .catch(() => setResults(null))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(id);
  }, [query, searchApi]);

  // Reset selectedIdx when results change
  useEffect(() => { setSelectedIdx(0); }, [results, query]);

  // Build flat list of actions for keyboard navigation
  const showNav = query.length < 2;
  const items: Array<{ label: string; meta?: string; action: () => void }> = [];

  if (!showNav && results) {
    for (const t of results.tasks) {
      items.push({ label: t.title, meta: STATUS_LABELS[t.status] ?? t.status, action: () => router.push('/app/tasks') });
    }
    for (const b of results.timeBlocks) {
      items.push({ label: b.title, meta: TYPE_LABELS[b.type] ?? b.type, action: () => router.push('/app/time-blocks') });
    }
  }
  if (showNav) {
    for (const n of NAV_ITEMS) {
      items.push({ label: n.label, action: () => router.push(n.href) });
    }
  }

  const execute = useCallback((idx: number) => {
    items[idx]?.action();
    onClose();
  }, [items, onClose]);

  // Keyboard handler
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(i + 1, items.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        execute(selectedIdx);
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [items.length, selectedIdx, execute, onClose]);

  let navItemOffset = 0;
  let taskItemOffset = 0;
  let blockItemOffset = (results?.tasks.length ?? 0);

  const isMac = typeof navigator !== 'undefined' && navigator.platform.includes('Mac');

  const content = (
    <div className={styles.overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.modal}>
        <div className={styles.searchRow}>
          <svg className={styles.searchIcon} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            ref={inputRef}
            className={styles.searchInput}
            type="text"
            placeholder="Поиск задач, блоков и тегов..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          {loading ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'lineup-spin 1s linear infinite', flexShrink: 0 }}>
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
          ) : (
            <kbd className={styles.kbd} style={{ padding: '2px 7px' }}>esc</kbd>
          )}
        </div>

        <div className={styles.results}>
          {/* Search results */}
          {!showNav && results && (
            <>
              {results.tasks.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionLabel}>
                    Задачи <span className={styles.sectionCount}>{results.tasks.length}</span>
                  </div>
                  {results.tasks.map((task, i) => (
                    <div
                      key={task.id}
                      className={`${styles.item}${selectedIdx === taskItemOffset + i ? ' ' + styles.itemSelected : ''}`}
                      onMouseEnter={() => setSelectedIdx(taskItemOffset + i)}
                      onClick={() => execute(taskItemOffset + i)}
                    >
                      <div className={styles.itemIconWrap} style={{ background: '#F0F0F0' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                        </svg>
                      </div>
                      <div className={styles.itemBody}>
                        <span className={styles.itemTitle}><Highlight text={task.title} query={query}/></span>
                        <span className={styles.itemMeta}>{STATUS_LABELS[task.status] ?? task.status}</span>
                      </div>
                      {selectedIdx === taskItemOffset + i && <EnterIcon />}
                    </div>
                  ))}
                </div>
              )}

              {results.timeBlocks.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionLabel}>
                    Блоки времени <span className={styles.sectionCount}>{results.timeBlocks.length}</span>
                  </div>
                  {results.timeBlocks.map((block, i) => (
                    <div
                      key={block.id}
                      className={`${styles.item}${selectedIdx === blockItemOffset + i ? ' ' + styles.itemSelected : ''}`}
                      onMouseEnter={() => setSelectedIdx(blockItemOffset + i)}
                      onClick={() => execute(blockItemOffset + i)}
                    >
                      <div className={styles.itemIconWrap} style={{ background: 'var(--primary-tint)' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                        </svg>
                      </div>
                      <div className={styles.itemBody}>
                        <span className={styles.itemTitle}><Highlight text={block.title} query={query}/></span>
                        <span className={styles.itemMeta}>{TYPE_LABELS[block.type] ?? block.type}</span>
                      </div>
                      {selectedIdx === blockItemOffset + i && <EnterIcon />}
                    </div>
                  ))}
                </div>
              )}

              {results.tasks.length === 0 && results.timeBlocks.length === 0 && (
                <div className={styles.empty}>
                  <div className={styles.emptyTitle}>Ничего не найдено</div>
                  <div className={styles.emptyText}>Попробуйте изменить запрос или проверьте написание</div>
                </div>
              )}
            </>
          )}

          {/* Navigation / empty prompt */}
          {showNav && !results && (
            <div className={styles.section}>
              <div className={styles.sectionLabel}>Навигация</div>
              {NAV_ITEMS.map((nav, i) => (
                <div
                  key={nav.href}
                  className={`${styles.item}${selectedIdx === navItemOffset + i ? ' ' + styles.itemSelected : ''}`}
                  onMouseEnter={() => setSelectedIdx(navItemOffset + i)}
                  onClick={() => execute(navItemOffset + i)}
                >
                  <div className={styles.itemIconWrap} style={{ background: 'var(--bg)' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                    </svg>
                  </div>
                  <div className={styles.itemBody}>
                    <span className={styles.itemTitle}>{nav.label}</span>
                  </div>
                  <div className={styles.itemShortcut}>
                    {nav.keys.map((k, ki) => (
                      <kbd key={ki} className={styles.kbd}>{k}</kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <span className={styles.footerBrand}>LineUP поиск</span>
          <div className={styles.footerHints}>
            <span className={styles.footerHint}><kbd className={styles.kbd}>↑</kbd><kbd className={styles.kbd}>↓</kbd> навигация</span>
            <span className={styles.footerHint}><kbd className={styles.kbd}>↵</kbd> выбрать</span>
            <span className={styles.footerHint}><kbd className={styles.kbd}>{isMac ? '⌘' : 'Ctrl'}</kbd><kbd className={styles.kbd}>K</kbd> закрыть</span>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
}
