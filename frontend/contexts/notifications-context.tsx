'use client';

import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApiFactory } from '@/hooks/use-api-factory';
import { NotificationLog } from '@/types/api';

type NotificationsContextValue = {
  notifications: NotificationLog[];
  unreadCount: number;
  markRead: (id: string) => void;
  markAllRead: () => void;
  refresh: () => void;
};

const NotificationsContext = createContext<NotificationsContextValue>({
  notifications: [],
  unreadCount: 0,
  markRead: () => {},
  markAllRead: () => {},
  refresh: () => {},
});

export function NotificationsProvider({ children }: PropsWithChildren) {
  const api = useApiFactory();
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const mountedRef = useRef(true);

  const refresh = useCallback(() => {
    api.notificationsApi.list().then((res) => {
      if (!mountedRef.current) return;
      setNotifications(res.items);
      setUnreadCount(res.unreadCount);
    }).catch((err) => console.warn('[Notifications] Failed to load:', err));
  }, [api]);

  useEffect(() => {
    mountedRef.current = true;
    refresh();
    const interval = setInterval(refresh, 60_000);
    return () => {
      mountedRef.current = false;
      clearInterval(interval);
    };
  }, [refresh]);

  const markRead = useCallback((id: string) => {
    api.notificationsApi.markRead(id).then(() => {
      if (!mountedRef.current) return;
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }).catch((err) => console.warn('[Notifications] Failed to mark read:', err));
  }, [api]);

  const markAllRead = useCallback(() => {
    api.notificationsApi.markAllRead().then(() => {
      if (!mountedRef.current) return;
      setNotifications([]);
      setUnreadCount(0);
    }).catch((err) => console.warn('[Notifications] Failed to mark all read:', err));
  }, [api]);

  return (
    <NotificationsContext.Provider value={{ notifications, unreadCount, markRead, markAllRead, refresh }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
