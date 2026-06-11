'use client';

import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';
import { AuthStore } from '@/lib/auth-store';

type ThemeChoice = 'light' | 'dark' | 'system';

type ThemeContextValue = {
  theme: ThemeChoice;
  setTheme: (t: ThemeChoice) => void;
};

const ThemeContext = createContext<ThemeContextValue>({ theme: 'light', setTheme: () => {} });

function getThemeKey() {
  const userId = AuthStore.getUserId();
  return userId ? `lineup_theme:${userId}` : 'lineup_theme';
}

function getStored(): ThemeChoice {
  if (typeof window === 'undefined') return 'light';
  const v = localStorage.getItem(getThemeKey());
  if (v === 'light' || v === 'dark' || v === 'system') return v;
  return 'light';
}

function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice === 'dark') return 'dark';
  if (choice === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

function applyTheme(resolved: 'light' | 'dark') {
  if (resolved === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [theme, setThemeState] = useState<ThemeChoice>('light');

  useEffect(() => {
    const initial = getStored();
    setThemeState(initial);
    applyTheme(resolveTheme(initial));

    if (initial === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => applyTheme(resolveTheme('system'));
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, []);

  useEffect(() => {
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(resolveTheme('system'));
      const handler = () => applyTheme(resolveTheme('system'));
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    applyTheme(resolveTheme(theme));
  }, [theme]);

  function setTheme(t: ThemeChoice) {
    localStorage.setItem(getThemeKey(), t);
    localStorage.removeItem('lineup_theme');
    setThemeState(t);
  }

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
