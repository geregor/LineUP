'use client';

import { PropsWithChildren } from 'react';
import { Sidebar } from './Sidebar';
import { SyncStatusProvider } from './sync-status';
import { RecommendationsBadgeProvider } from '@/contexts/recommendations-badge';
import styles from './AppShell.module.scss';

export function AppShell({ children }: PropsWithChildren) {
  return (
    <SyncStatusProvider>
      <RecommendationsBadgeProvider>
        <div className={styles.shell}>
          <Sidebar />
          <main className={styles.main}>{children}</main>
        </div>
      </RecommendationsBadgeProvider>
    </SyncStatusProvider>
  );
}
