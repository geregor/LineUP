'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncStatus } from './sync-status';
import styles from './Sidebar.module.scss';

const links = [
  { href: '/app/dashboard', label: 'Панель' },
  { href: '/app/planner', label: 'Планировщик' },
  { href: '/app/analytics', label: 'Аналитика' },
  { href: '/app/recommendations', label: 'Рекомендации' },
  { href: '/app/profile', label: 'Профиль' },
];

export function Sidebar() {
  const pathname = usePathname();
  const { syncing } = useSyncStatus();
  return (
    <aside className={styles.sidebar}>
      <h2 className={styles.logo}>LineUP</h2>
      <nav className={styles.nav}>
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`${styles.link} ${pathname === link.href ? styles.active : ''}`}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className={styles.footerStatus}>
        <span className={`${styles.syncDot} ${syncing ? styles.syncDotActive : ''}`} />
        <span>{syncing ? 'Синхронизация' : 'Готово к синхронизации'}</span>
      </div>
    </aside>
  );
}
