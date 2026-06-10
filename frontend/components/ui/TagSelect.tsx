'use client';

import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Tag } from '@/types/api';
import { TagsApi } from '@/lib/api/tags-api';
import styles from './TagSelect.module.scss';

interface Props {
  tags: Tag[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  tagsApi: TagsApi;
  onTagCreated: (tag: Tag) => void;
}

const PRESET_COLORS = ['#6B7280', '#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6', '#8B5CF6', '#EC4899'];

export function TagSelect({ tags, selectedIds, onChange, tagsApi, onTagCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#6B7280');
  const [creating, setCreating] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function toggle(id: string) {
    onChange(selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id]);
  }

  async function createTag() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const tag = await tagsApi.create({ name: newName.trim(), color: newColor });
      onTagCreated(tag);
      onChange([...selectedIds, tag.id]);
      setNewName('');
      setNewColor('#6B7280');
    } finally {
      setCreating(false);
    }
  }

  function handleCreateKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    void createTag();
  }

  const selected = tags.filter((t) => selectedIds.includes(t.id));

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <div
        className={`${styles.trigger}${open ? ' ' + styles.triggerOpen : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        {selected.length === 0 ? (
          <span className={styles.placeholder}>Выберите теги...</span>
        ) : (
          selected.map((tag) => (
            <span
              key={tag.id}
              className={styles.selectedTag}
              style={{ background: tag.color + '22', color: tag.color, border: `1px solid ${tag.color}44` }}
            >
              {tag.name}
              <button
                type="button"
                className={styles.removeTag}
                onClick={(e) => { e.stopPropagation(); toggle(tag.id); }}
                aria-label={`Убрать тег ${tag.name}`}
              >
                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </span>
          ))
        )}
        <svg className={`${styles.arrow}${open ? ' ' + styles.arrowOpen : ''}`} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </div>

      {open && (
        <div className={styles.dropdown}>
          <div className={styles.tagList}>
            {tags.length === 0 ? (
              <div className={styles.empty}>Тегов нет. Создайте первый ниже.</div>
            ) : (
              tags.map((tag) => {
                const checked = selectedIds.includes(tag.id);
                return (
                  <div
                    key={tag.id}
                    className={`${styles.tagRow}${checked ? ' ' + styles.tagRowChecked : ''}`}
                    onClick={() => toggle(tag.id)}
                  >
                    <span className={styles.tagDot} style={{ background: tag.color }} />
                    <span className={styles.tagName}>{tag.name}</span>
                    {checked && (
                      <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className={styles.divider} />

          <div className={styles.createSection}>
            <div className={styles.createRow}>
              <input
                className={styles.createInput}
                type="text"
                placeholder="Новый тег..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={50}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleCreateKeyDown}
              />
              <button
                type="button"
                className={styles.createBtn}
                disabled={creating || !newName.trim()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  void createTag();
                }}
              >
                {creating ? '...' : '+ Создать'}
              </button>
            </div>
            <div className={styles.colorPresets}>
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setNewColor(c); }}
                  style={{
                    width: 20, height: 20, borderRadius: '50%', background: c,
                    border: `2px solid ${newColor === c ? c : 'transparent'}`,
                    outline: newColor === c ? `2px solid ${c}66` : 'none',
                    cursor: 'pointer', padding: 0, flexShrink: 0,
                  }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
