'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
import { useNotifications } from '@/contexts/notifications-context';
import { useTheme } from '@/contexts/theme-context';
import { AuthStore } from '@/lib/auth-store';
import { AuthApi } from '@/lib/api/auth-api';
import { HttpClient } from '@/lib/http-client';
import styles from './Sidebar.module.scss';

const NAV_ITEMS = [
  {
    href: '/app/dashboard', label: 'Панель', mobileLabel: 'Главная',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>,
  },
  {
    href: '/app/tasks', label: 'Задачи',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>,
  },
  {
    href: '/app/time-blocks', label: 'Блоки времени', mobileLabel: 'Блоки', mobileHidden: true,
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><circle cx="12" cy="16" r="2"/><path d="M12 14v-2"/></svg>,
  },
  {
    href: '/app/planner', label: 'Планировщик', mobileLabel: 'План',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></svg>,
  },
  {
    href: '/app/analytics', label: 'Аналитика',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/></svg>,
  },
  {
    href: '/app/recommendations', label: 'Рекомендации', mobileLabel: 'Советы', mobileHidden: true,
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 17l.7 1.8L21.5 19.5l-1.8.7L19 22l-.7-1.8L16.5 19.5l1.8-.7L19 17z"/></svg>,
  },
  {
    href: '/app/profile', label: 'Профиль',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  },
];

// ─── Notification type → icon/colour mapping ─────────────────────────────────

type NotifVariant = 'deadline' | 'success' | 'system' | 'rec';

function notifVariant(type: string): NotifVariant {
  if (type.includes('deadline') || type.includes('overdue')) return 'deadline';
  if (type.includes('recommendation') || type.includes('rec')) return 'rec';
  if (type.includes('success') || type.includes('done') || type.includes('complete')) return 'success';
  return 'system';
}

const VARIANT_META: Record<NotifVariant, { bg: string; icon: React.ReactNode }> = {
  deadline: {
    bg: 'rgba(229, 62, 62, 0.12)',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--error)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  },
  success: {
    bg: 'rgba(56, 161, 105, 0.12)',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--success)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>,
  },
  rec: {
    bg: 'rgba(217, 119, 6, 0.12)',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>,
  },
  system: {
    bg: 'var(--primary-tint)',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>,
  },
};

import React from 'react';
import { NotificationLog } from '@/types/api';

function isToday(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function NotifItem({ n, onMarkRead }: { n: NotificationLog; onMarkRead: (id: string) => void }) {
  const { bg, icon } = VARIANT_META[notifVariant(n.type)];
  const unread = !n.readAt;
  return (
    <div className={`${styles.notifItem}${unread ? ' ' + styles.notifItemUnread : ''}`} onClick={() => onMarkRead(n.id)}>
      {unread && <span className={styles.notifUnreadDot} />}
      <div className={styles.notifIconWrap} style={{ background: bg }}>{icon}</div>
      <div className={styles.notifBody}>
        <div className={styles.notifTitle}>{n.title}</div>
        {n.message && <div className={styles.notifMsg}>{n.message}</div>}
        <div className={styles.notifFooterRow}>
          <span className={styles.notifTime}>{timeAgo(n.createdAt)}</span>
          {unread && <span className={styles.notifReadLink}>Прочитать</span>}
        </div>
      </div>
    </div>
  );
}

function NotifSection({ label, count, children }: { label: string; count?: number; children: React.ReactNode }) {
  return (
    <div>
      <div className={styles.notifSection}>
        <span className={styles.notifSectionLabel}>{label}</span>
        {count !== undefined && (
          <span className={count > 0 ? styles.notifSectionBadgeNew : styles.notifSectionBadge}>{count}</span>
        )}
      </div>
      {children}
    </div>
  );
}

function NotifPanel({
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAll,
}: {
  notifications: NotificationLog[];
  unreadCount: number;
  onMarkRead: (id: string) => void;
  onMarkAll: () => void;
}) {
  const unread = notifications.filter((n) => !n.readAt);
  const readToday = notifications.filter((n) => n.readAt && isToday(n.readAt));
  const readEarlier = notifications.filter((n) => n.readAt && !isToday(n.readAt));

  return (
    <>
      {/* Header */}
      <div className={styles.notifPanelHeader}>
        <div className={styles.notifPanelTitle}>
          Уведомления
          {unreadCount > 0 && (
            <span className={styles.notifPanelBadge}>{unreadCount} новых</span>
          )}
        </div>
        <button className={styles.notifMarkAll} onClick={onMarkAll}>
          Отметить все прочитанными
        </button>
      </div>

      {/* Body */}
      {notifications.length === 0 ? (
        <div className={styles.notifEmptyState}>
          <div className={styles.notifEmptyIcon}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
          </div>
          <div className={styles.notifEmptyTitle}>Нет новых уведомлений</div>
          <div className={styles.notifEmptyText}>
            Здесь появятся напоминания о дедлайнах, рекомендации и системные сообщения.
          </div>
        </div>
      ) : (
        <div className={styles.notifPanelBody}>
          {unread.length > 0 && (
            <NotifSection label="Новые" count={unread.length}>
              {unread.map((n) => <NotifItem key={n.id} n={n} onMarkRead={onMarkRead} />)}
            </NotifSection>
          )}
          {readToday.length > 0 && (
            <NotifSection label="Сегодня" count={readToday.length}>
              {readToday.map((n) => <NotifItem key={n.id} n={n} onMarkRead={onMarkRead} />)}
            </NotifSection>
          )}
          {readEarlier.length > 0 && (
            <NotifSection label="Ранее" count={readEarlier.length}>
              {readEarlier.map((n) => <NotifItem key={n.id} n={n} onMarkRead={onMarkRead} />)}
            </NotifSection>
          )}
        </div>
      )}
    </>
  );
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'только что';
  if (mins < 60) return `${mins} мин назад`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ч назад`;
  return `${Math.floor(hrs / 24)} дн назад`;
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { count: recCount } = useRecommendationsBadge();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const { theme, setTheme } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!panelOpen) return;
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setPanelPos({ top: rect.top, left: rect.right + 8 });
    }
    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        panelRef.current && !panelRef.current.contains(target) &&
        btnRef.current && !btnRef.current.contains(target)
      ) {
        setPanelOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [panelOpen]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    const refreshToken = AuthStore.getRefreshToken();
    try {
      if (refreshToken) {
        await new AuthApi(new HttpClient()).logout({ refreshToken });
      }
    } catch {
      // Even if the network request fails, local session must be cleared.
    } finally {
      AuthStore.clear();
      AuthStore.clearOnboarded();
      router.replace('/login');
    }
  }

  return (
    <aside className={styles.sidebar}>
      {/* Logo */}
      <div className={styles.logoWrap}>
        <img className={`${styles.logo} ${styles.logoLight}`} src="/brand/lineup-logo-light.svg" alt="LineUP" />
        <img className={`${styles.logo} ${styles.logoDark}`} src="/brand/lineup-logo-dark.svg" alt="LineUP" />
      </div>

      {/* Nav */}
      <nav className={styles.nav}>
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          const showBadge = item.href === '/app/recommendations' && recCount > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                styles.link,
                active ? styles.linkActive : '',
                item.mobileHidden ? styles.linkMobileHidden : '',
              ].filter(Boolean).join(' ')}
            >
              <span className={styles.linkIcon}>{item.icon}</span>
              <span className={styles.linkLabel}>
                {item.mobileLabel ? (
                  <>
                    <span className={styles.labelDesktop}>{item.label}</span>
                    <span className={styles.labelMobile}>{item.mobileLabel}</span>
                  </>
                ) : item.label}
              </span>
              {showBadge && <span className={styles.badge}>{recCount > 9 ? '9+' : recCount}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={styles.spacer}/>

      {/* Footer */}
      <div className={styles.footer}>
        {/* Theme toggle */}
        <div className={styles.themeRow}>
          <button
            className={`${styles.themeIconBtn}${theme === 'light' ? ' ' + styles.themeIconBtnActive : ''}`}
            onClick={() => setTheme('light')}
            aria-label="Светлая тема"
            title="Светлая тема"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5"/>
              <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
              <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
          </button>
          <button
            className={`${styles.themeIconBtn}${theme === 'dark' ? ' ' + styles.themeIconBtnActive : ''}`}
            onClick={() => setTheme('dark')}
            aria-label="Тёмная тема"
            title="Тёмная тема"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
            </svg>
          </button>
        </div>

        {/* Bell */}
        <button
          ref={btnRef}
          className={styles.notifBtn}
          onClick={() => setPanelOpen((v) => !v)}
          aria-label="Уведомления"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
          Уведомления
          {unreadCount > 0 && (
            <span className={styles.notifBadge}>{unreadCount > 9 ? '9+' : unreadCount}</span>
          )}
        </button>

        {panelOpen && typeof document !== 'undefined' && createPortal(
          <div
            ref={panelRef}
            className={styles.notifPanel}
            style={{ top: panelPos.top, left: panelPos.left }}
          >
            <NotifPanel
              notifications={notifications}
              unreadCount={unreadCount}
              onMarkRead={markRead}
              onMarkAll={markAllRead}
            />
          </div>,
          document.body,
        )}

        <button type="button" className={styles.logoutLink} onClick={() => void handleLogout()} disabled={loggingOut}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
          {loggingOut ? 'Выходим...' : 'Выйти'}
        </button>
      </div>
    </aside>
  );
}
