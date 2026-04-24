'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncStatus } from './sync-status';
import { useRecommendationsBadge } from '@/contexts/recommendations-badge';
import styles from './Sidebar.module.scss';

const NAV_ITEMS = [
  {
    href: '/app/dashboard', label: 'Панель',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>,
  },
  {
    href: '/app/tasks', label: 'Задачи',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>,
  },
  {
    href: '/app/planner', label: 'Планировщик',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></svg>,
  },
  {
    href: '/app/analytics', label: 'Аналитика',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/></svg>,
  },
  {
    href: '/app/recommendations', label: 'Рекомендации',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 17l.7 1.8L21.5 19.5l-1.8.7L19 22l-.7-1.8L16.5 19.5l1.8-.7L19 17z"/></svg>,
  },
  {
    href: '/app/profile', label: 'Профиль',
    icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { syncing } = useSyncStatus();
  const { count: recCount } = useRecommendationsBadge();

  return (
    <aside className={styles.sidebar}>
      {/* Logo */}
      <div className={styles.logoWrap}>
        <span className={styles.logoLine}>Line</span><span className={styles.logoUp}>UP</span>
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
              className={`${styles.link}${active ? ' ' + styles.linkActive : ''}`}
            >
              <span className={styles.linkIcon}>{item.icon}</span>
              <span className={styles.linkLabel}>{item.label}</span>
              {showBadge && <span className={styles.badge}>{recCount > 9 ? '9+' : recCount}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={styles.spacer}/>

      {/* Footer */}
      <div className={styles.footer}>
        <div className={styles.syncRow}>
          <span className={`${styles.syncDot}${syncing ? ' ' + styles.syncDotSyncing : ''}`}/>
          <span className={styles.syncLabel}>{syncing ? 'Синхронизация...' : 'Синхронизировано'}</span>
        </div>
        <Link href="/login" className={styles.logoutLink}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
          Выйти
        </Link>
      </div>
    </aside>
  );
}
