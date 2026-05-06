'use client';

import { PropsWithChildren, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sidebar } from './Sidebar';
import { SyncStatusProvider } from './sync-status';
import { RecommendationsBadgeProvider } from '@/contexts/recommendations-badge';
import { NotificationsProvider } from '@/contexts/notifications-context';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { ThemeProvider } from '@/contexts/theme-context';
import { ShortcutsModal } from '@/components/ui/ShortcutsModal';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { useKeyboardShortcuts, useSequentialShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import styles from './AppShell.module.scss';

function AppShellInner({ children, showWizard, onComplete }: PropsWithChildren<{ showWizard: boolean; onComplete: () => void }>) {
  const router = useRouter();
  const { searchApi } = useApiFactory();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showPalette, setShowPalette] = useState(false);

  const anyOverlayOpen = showShortcuts || showPalette;

  const navMap = useMemo(() => ({
    'g d': () => router.push('/app/dashboard'),
    'g t': () => router.push('/app/tasks'),
    'g b': () => router.push('/app/time-blocks'),
    'g p': () => router.push('/app/planner'),
    'g a': () => router.push('/app/analytics'),
    'g r': () => router.push('/app/recommendations'),
  }), [router]);

  const shortcuts = useMemo(() => [
    { key: 'k', meta: true, description: 'Поиск', action: () => setShowPalette(true), disabled: anyOverlayOpen },
    { key: '?', description: 'Показать шорткаты', action: () => setShowShortcuts(true), disabled: anyOverlayOpen },
    { key: 'Escape', description: 'Закрыть', action: () => { setShowShortcuts(false); setShowPalette(false); }, disabled: !anyOverlayOpen },
  ], [anyOverlayOpen]);

  useSequentialShortcuts(navMap);
  useKeyboardShortcuts(shortcuts);

  return (
    <>
      <div className={styles.shell}>
        <Sidebar />
        <main className={styles.main}>{children}</main>
      </div>
      {showWizard && <OnboardingWizard onComplete={onComplete} />}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
      {showPalette && <CommandPalette searchApi={searchApi} onClose={() => setShowPalette(false)} />}
    </>
  );
}

export function AppShell({ children }: PropsWithChildren) {
  const [showWizard, setShowWizard] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Migrate users who completed the old wizard (stored under a different key)
    if (localStorage.getItem('lineup_onboarding_done')) {
      AuthStore.setOnboarded();
      localStorage.removeItem('lineup_onboarding_done');
    }
    if (!AuthStore.isOnboarded()) {
      setShowWizard(true);
    }
  }, []);

  const handleComplete = useCallback(() => {
    AuthStore.setOnboarded();
    setShowWizard(false);
  }, []);

  return (
    <ThemeProvider>
      <SyncStatusProvider>
        <RecommendationsBadgeProvider>
          <NotificationsProvider>
            <AppShellInner showWizard={showWizard} onComplete={handleComplete}>
              {children}
            </AppShellInner>
          </NotificationsProvider>
        </RecommendationsBadgeProvider>
      </SyncStatusProvider>
    </ThemeProvider>
  );
}
