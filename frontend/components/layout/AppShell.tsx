'use client';

import { PropsWithChildren } from 'react';
import { Sidebar } from './Sidebar';
import styles from './AppShell.module.scss';

export function AppShell({ children }: PropsWithChildren) {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <main className={styles.main}>{children}</main>
    </div>
  );
}
