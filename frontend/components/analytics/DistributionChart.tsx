'use client';

import { DistributionItem } from '@/lib/api/analytics-api';
import styles from './DistributionChart.module.scss';

type Props = { data: DistributionItem[] };

const TYPE_COLORS: Record<string, string> = {
  sleep:    '#818CF8',
  work:     '#3B82F6',
  study:    '#10B981',
  meeting:  '#F59E0B',
  personal: '#EC4899',
  sport:    '#EF4444',
  other:    '#6B7280',
};

const TYPE_LABELS: Record<string, string> = {
  sleep:    'Сон',
  work:     'Работа',
  study:    'Учёба',
  meeting:  'Встреча',
  personal: 'Личное',
  sport:    'Спорт',
  other:    'Другое',
};

function fmtMinutes(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

export function DistributionChart({ data }: Props) {
  if (data.length === 0) {
    return <p className={styles.empty}>Нет данных за выбранный период</p>;
  }

  return (
    <div className={styles.list}>
      {data.map((item) => (
        <div key={item.type} className={styles.row}>
          <div className={styles.label}>
            <span className={styles.dot} style={{ background: TYPE_COLORS[item.type] ?? '#6B7280' }} />
            <span className={styles.typeName}>{TYPE_LABELS[item.type] ?? item.type}</span>
          </div>
          <div className={styles.barWrap}>
            <div
              className={styles.bar}
              style={{
                width: `${item.percentage}%`,
                background: TYPE_COLORS[item.type] ?? '#6B7280',
              }}
            />
          </div>
          <div className={styles.values}>
            <span className={styles.pct}>{item.percentage}%</span>
            <span className={styles.time}>{fmtMinutes(item.minutes)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
