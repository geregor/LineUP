'use client';

import { useEffect, useRef } from 'react';
import styles from './ShortcutsModal.module.scss';

type Props = { onClose: () => void };

const SECTIONS = [
  {
    title: 'Навигация',
    rows: [
      { keys: ['G', 'D'], then: true, desc: 'Перейти на дашборд' },
      { keys: ['G', 'T'], then: true, desc: 'Перейти к задачам' },
      { keys: ['G', 'B'], then: true, desc: 'Перейти к блокам времени' },
      { keys: ['G', 'P'], then: true, desc: 'Перейти к планировщику' },
      { keys: ['G', 'A'], then: true, desc: 'Перейти к аналитике' },
      { keys: ['G', 'R'], then: true, desc: 'Перейти к рекомендациям' },
    ],
  },
  {
    title: 'Задачи',
    rows: [
      { keys: ['N'], then: false, desc: 'Новая задача' },
    ],
  },
  {
    title: 'Блоки времени',
    rows: [
      { keys: ['N'], then: false, desc: 'Новый блок' },
    ],
  },
  {
    title: 'Общие',
    rows: [
      { keys: ['Cmd', 'K'], then: false, desc: 'Открыть поиск' },
      { keys: ['?'], then: false, desc: 'Показать шорткаты' },
      { keys: ['Esc'], then: false, desc: 'Закрыть / отменить' },
    ],
  },
];

export function ShortcutsModal({ onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={styles.modal} ref={ref}>
        <div className={styles.header}>
          <span className={styles.title}>Клавиатурные сокращения</span>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Закрыть">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div className={styles.body}>
          {SECTIONS.map((section) => (
            <div key={section.title} className={styles.section}>
              <div className={styles.sectionTitle}>{section.title}</div>
              <div className={styles.table}>
                {section.rows.map((row, i) => (
                  <div key={i} className={styles.row}>
                    <div className={styles.keys}>
                      {row.then
                        ? <>
                            <kbd className={styles.kbd}>{row.keys[0]}</kbd>
                            <span className={styles.then}>затем</span>
                            <kbd className={styles.kbd}>{row.keys[1]}</kbd>
                          </>
                        : row.keys.map((k, ki) => (
                            <kbd key={ki} className={styles.kbd}>{k}</kbd>
                          ))
                      }
                    </div>
                    <span className={styles.desc}>{row.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
