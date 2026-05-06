'use client';

import { useMemo, useState } from 'react';
import { TrendPoint } from '@/lib/api/analytics-api';

type Props = { data: TrendPoint[] };

const W = 960;
const H = 200;
const PAD = { top: 20, right: 20, bottom: 36, left: 48 };

function fmtDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function TrendChart({ data }: Props) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;

  const points = useMemo(() => {
    if (data.length === 0) return [];
    const step = data.length === 1 ? chartW : chartW / (data.length - 1);
    return data.map((d, i) => ({
      x: PAD.left + (data.length === 1 ? chartW / 2 : i * step),
      y: PAD.top + chartH - (d.completionRate / 100) * chartH,
      data: d,
    }));
  }, [data, chartW, chartH]);

  const maxTotal = useMemo(() => Math.max(1, ...data.map((d) => d.total)), [data]);

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  const showEvery = data.length > 14 ? 7 : data.length > 7 ? 3 : 1;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      aria-label="Тренд выполнения задач"
    >
      {/* Y axis grid lines */}
      {[0, 25, 50, 75, 100].map((pct) => {
        const y = PAD.top + chartH - (pct / 100) * chartH;
        return (
          <g key={pct}>
            <line x1={PAD.left} y1={y} x2={PAD.left + chartW} y2={y} stroke="var(--border)" strokeWidth="1" />
            <text x={PAD.left - 6} y={y + 4} textAnchor="end" fontSize="12" fill="var(--text-sec)">{pct}%</text>
          </g>
        );
      })}

      {/* Background bars (total tasks per period) */}
      {points.map((p, i) => {
        const barW = data.length > 1 ? Math.max(2, (chartW / data.length) * 0.6) : 20;
        const barH = (p.data.total / maxTotal) * chartH * 0.35;
        return (
          <rect
            key={i}
            x={p.x - barW / 2}
            y={PAD.top + chartH - barH}
            width={barW}
            height={barH}
            fill="var(--primary)"
            opacity="0.12"
            rx="2"
          />
        );
      })}

      {/* Line */}
      {points.length > 1 && (
        <polyline
          points={polyline}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Data points */}
      {points.map((p, i) => (
        <g key={i} onMouseEnter={() => setHoveredIdx(i)} onMouseLeave={() => setHoveredIdx(null)} style={{ cursor: 'default' }}>
          <circle cx={p.x} cy={p.y} r={hoveredIdx === i ? 7 : 5} fill="var(--primary)" />
          {hoveredIdx === i && (
            <g>
              <rect
                x={Math.min(p.x - 60, W - PAD.right - 130)}
                y={p.y - 52}
                width={130}
                height={44}
                rx="6"
                fill="var(--surface)"
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text x={Math.min(p.x - 60, W - PAD.right - 130) + 10} y={p.y - 33} fontSize="13" fill="var(--text)" fontWeight="600">
                {fmtDate(p.data.date)}
              </text>
              <text x={Math.min(p.x - 60, W - PAD.right - 130) + 10} y={p.y - 16} fontSize="12" fill="var(--text-sec)">
                {p.data.completed}/{p.data.total} · {p.data.completionRate}%
              </text>
            </g>
          )}
        </g>
      ))}

      {/* X axis labels */}
      {points.map((p, i) =>
        i % showEvery === 0 ? (
          <text key={i} x={p.x} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--text-sec)">
            {fmtDate(p.data.date)}
          </text>
        ) : null,
      )}
    </svg>
  );
}
