'use client';

import { useEffect } from 'react';

export type Shortcut = {
  key: string;
  meta?: boolean;
  shift?: boolean;
  description: string;
  action: () => void;
  disabled?: boolean;
};

export function useKeyboardShortcuts(shortcuts: Shortcut[]) {
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      for (const s of shortcuts) {
        if (s.disabled) continue;
        const metaMatch = s.meta ? (e.metaKey || e.ctrlKey) : (!e.metaKey && !e.ctrlKey);
        const shiftMatch = s.shift ? e.shiftKey : !e.shiftKey;
        if (e.key.toLowerCase() === s.key.toLowerCase() && metaMatch && shiftMatch) {
          e.preventDefault();
          s.action();
          return;
        }
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [shortcuts]);
}

export function useSequentialShortcuts(map: Record<string, () => void>) {
  useEffect(() => {
    let pending: string | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function handler(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();

      if (pending !== null) {
        const seq = `${pending} ${key}`;
        if (timer) clearTimeout(timer);
        pending = null;
        timer = null;
        if (map[seq]) {
          e.preventDefault();
          map[seq]();
        }
        return;
      }

      const startsSeq = Object.keys(map).some((k) => k.startsWith(key + ' '));
      if (startsSeq) {
        e.preventDefault();
        pending = key;
        timer = setTimeout(() => {
          pending = null;
          timer = null;
        }, 1500);
      }
    }

    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      if (timer) clearTimeout(timer);
    };
  }, [map]);
}
