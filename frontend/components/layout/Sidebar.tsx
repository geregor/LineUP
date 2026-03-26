'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Sidebar.module.scss';

const links = [
  { href: '/app/dashboard', label: 'Dashboard' },
  { href: '/app/planner', label: 'Planner' },
  { href: '/app/analytics', label: 'Analytics' },
  { href: '/app/recommendations', label: 'Recommendations' },
  { href: '/app/profile', label: 'Profile' },
];

export function Sidebar() {
  const pathname = usePathname();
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
    </aside>
  );
}
