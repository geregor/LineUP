'use client';

import { useState } from 'react';
import { HeatmapCell } from '@/lib/api/analytics-api';
import styles from './HeatmapGrid.module.scss';

type Props = { data: HeatmapCell[] };

const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const HOURS_FROM = 6;
const HOURS_TO = 22;

function cellColor(minutes: number): string {
  if (minutes === 0) return 'transparent';
  const intensity = Math.min(minutes / 90, 1);
  return `rgba(99, 102, 241, ${0.1 + intensity * 0.75})`;
}

export function HeatmapGrid({ data }: Props) {
  const [tooltip, setTooltip] = useState<{ weekday: number; hour: number; minutes: number } | null>(null);

  const lookup = new Map<string, number>();
  for (const cell of data) {
    lookup.set(`${cell.weekday}_${cell.hour}`, cell.minutes);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.grid}>
        {/* Header row */}
        <div className={styles.cornerCell} />
        {DAYS.map((d) => (
          <div key={d} className={styles.dayLabel}>{d}</div>
        ))}

        {/* Hour rows */}
        {Array.from({ length: HOURS_TO - HOURS_FROM }, (_, i) => {
          const hour = HOURS_FROM + i;
          return (
            <>
              <div key={`h${hour}`} className={styles.hourLabel}>
                {String(hour).padStart(2, '0')}:00
              </div>
              {DAYS.map((_, dayIdx) => {
                const minutes = lookup.get(`${dayIdx}_${hour}`) ?? 0;
                const isHovered = tooltip?.weekday === dayIdx && tooltip?.hour === hour;
                return (
                  <div
                    key={`${dayIdx}_${hour}`}
                    className={`${styles.cell}${isHovered ? ' ' + styles.cellHovered : ''}`}
                    style={{ background: cellColor(minutes) }}
                    onMouseEnter={() => setTooltip({ weekday: dayIdx, hour, minutes })}
                    onMouseLeave={() => setTooltip(null)}
                  />
                );
              })}
            </>
          );
        })}
      </div>

      {tooltip && (
        <div className={styles.tooltip}>
          {DAYS[tooltip.weekday]} {String(tooltip.hour).padStart(2, '0')}:00 —{' '}
          {tooltip.minutes > 0
            ? `${Math.floor(tooltip.minutes / 60) > 0 ? `${Math.floor(tooltip.minutes / 60)} ч ` : ''}${tooltip.minutes % 60 > 0 ? `${tooltip.minutes % 60} мин` : ''}`
            : '0 мин'}
        </div>
      )}

      <div className={styles.legend}>
        <span className={styles.legendLabel}>0 мин</span>
        <div className={styles.legendBar}>
          {[0.1, 0.3, 0.5, 0.75, 0.9].map((op) => (
            <div key={op} style={{ flex: 1, background: `rgba(99, 102, 241, ${op})` }} />
          ))}
        </div>
        <span className={styles.legendLabel}>90+ мин</span>
      </div>
    </div>
  );
}
