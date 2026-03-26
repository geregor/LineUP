'use client';

import { createContext, PropsWithChildren, useContext, useMemo, useState } from 'react';

type SyncStatusContextValue = {
  syncing: boolean;
  setSyncing: (value: boolean) => void;
};

const SyncStatusContext = createContext<SyncStatusContextValue | null>(null);

export function SyncStatusProvider({ children }: PropsWithChildren) {
  const [syncing, setSyncing] = useState(false);
  const value = useMemo(() => ({ syncing, setSyncing }), [syncing]);
  return <SyncStatusContext.Provider value={value}>{children}</SyncStatusContext.Provider>;
}

export function useSyncStatus() {
  const context = useContext(SyncStatusContext);
  if (!context) {
    throw new Error('useSyncStatus must be used within SyncStatusProvider');
  }
  return context;
}
