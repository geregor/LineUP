'use client';

import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { useEffect, useMemo, useState } from 'react';
import { Sk } from '@/components/ui/Skeleton';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AnalyticsUseCase } from '@/use-cases/analytics-use-case';
import { PlanningImpact, WeeklyAnalytics } from '@/types/api';
import { HeatmapCell, DistributionItem } from '@/lib/api/analytics-api';
import { HeatmapGrid } from '@/components/analytics/HeatmapGrid';
import { DistributionChart } from '@/components/analytics/DistributionChart';
import { useTheme } from '@/contexts/theme-context';
import { getReadableApiError } from '@/lib/api-error';
import styles from './page.module.scss';

const PIE_COLORS: Record<string, { light: string; dark: string }> = {
  free:     { light: '#D1D5DB', dark: '#374151' },
  sleep:    { light: '#5BA8F0', dark: '#5BA8F0' },
  tasks:    { light: '#3B3F5C', dark: '#818CF8' },
  occupied: { light: '#9CA3AF', dark: '#6B7280' },
};

function getPieColor(key: string, isDark: boolean, fallback: string) {
  const entry = PIE_COLORS[key];
  if (!entry) return fallback;
  return isDark ? entry.dark : entry.light;
}

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, ArcElement, BarElement, Filler);

type WeekPreset = 'this' | 'last' | '4weeks';

type StoredPlanningImpact = PlanningImpact & { source: string; createdAt: string };

const LAST_PLANNING_IMPACT_KEY = 'lineup:last-planning-impact';

const PERIODS = [
  { label: '7 дней', days: 7 },
  { label: '30 дней', days: 30 },
  { label: '90 дней', days: 90 },
];

/* ─── Helpers ─────────────────────────────────────────── */

function getWeekRange(offsetWeeks: number): [Date, Date] {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff + offsetWeeks * 7);
  mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  sun.setHours(23, 59, 59, 999);
  return [mon, sun];
}

function toDateInputValue(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getTrailingRange(days: number): [Date, Date] {
  const to = new Date();
  to.setHours(23, 59, 59, 999);
  const from = new Date(to);
  from.setDate(to.getDate() - days + 1);
  from.setHours(0, 0, 0, 0);
  return [from, to];
}

function weekShortLabel(from: Date): string {
  const to = new Date(from);
  to.setDate(to.getDate() + 6);
  const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${fmt(from)}–${fmt(to)}`;
}

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} мин`;
  if (minutes === 0) return `${hours} ч`;
  return `${hours} ч ${minutes} мин`;
}

function formatBusiestDayLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  const weekday = date.toLocaleDateString('ru-RU', { weekday: 'long' });
  const normalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${normalizedWeekday} (${day}.${month})`;
}

function loadColor(n: number) {
  return n < 60 ? 'var(--success)' : n <= 80 ? 'var(--warning)' : 'var(--error)';
}
function loadBg(n: number) {
  return n < 60 ? 'rgba(56,161,105,0.15)' : n <= 80 ? 'rgba(217,119,6,0.15)' : 'rgba(229,62,62,0.15)';
}

function deltaSign(n: number) {
  return n > 0 ? '+' : '';
}

function formatDeltaMinutes(value: number) {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${formatMinutes(Math.abs(value))}`;
}

function formatPlanningDate(value: string) {
  return new Date(value).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/* ─── Page ────────────────────────────────────────────── */

/* ─── Mobile analytics view ───────────────────────────── */

const MOBILE_PERIODS = [
  { label: 'Неделя', days: 7 },
  { label: 'Месяц',  days: 30 },
  { label: 'Квартал', days: 90 },
];

function MobileAnalyticsSkeleton() {
  return (
    <div className={styles.mobileAnalyticsBody}>
      <div className={styles.mobileHeroCard}>
        <Sk w="50%" h={11} />
        <div style={{ height: 8 }} />
        <Sk w={80} h={36} />
        <div style={{ height: 4 }} />
        <Sk w="60%" h={12} />
      </div>
      <div className={styles.mobileMetricGrid}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.mobileMetricCard}>
            <Sk w="70%" h={10} />
            <div style={{ height: 6 }} />
            <Sk w={60} h={24} />
            <div style={{ height: 4 }} />
            <Sk w="50%" h={10} />
          </div>
        ))}
      </div>
      <div className={styles.mobileChartCard}>
        <div className={styles.mobileChartHeader}>
          <Sk w={100} h={14} />
        </div>
        <div className={styles.mobileBarChart}>
          {[45, 70, 55, 80, 60, 40, 65].map((h, i) => (
            <div key={i} className={styles.mobileBarCol}>
              <div className={styles.mobileBarTrack}>
                <Sk w="100%" h={`${h}%`} />
              </div>
              <Sk w={20} h={10} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MobileAnalyticsView({
  analytics, activePeriod, setActivePeriod, loading,
}: {
  analytics: WeeklyAnalytics | null;
  activePeriod: number;
  setActivePeriod: (n: number) => void;
  loading: boolean;
}) {
  const avgPerDay = analytics && analytics.days.length > 0
    ? Math.round(analytics.taskMinutes / analytics.days.length)
    : 0;
  const busiestDay = analytics?.days.find((day) => day.date === analytics.busiestDay) ?? analytics?.days[0] ?? null;
  const busyMinutes = analytics ? analytics.sleepMinutes + analytics.taskMinutes + analytics.occupiedMinutes : 0;
  const totalMinutes = analytics?.totalMinutes || 1;
  const activePeriodLabel = MOBILE_PERIODS.find((period) => period.days === activePeriod)?.label ?? `${activePeriod} дней`;
  const structure = analytics ? [
    { key: 'free', label: 'Свободно', value: analytics.freeMinutes, cls: styles.mobileStructureFree },
    { key: 'sleep', label: 'Сон', value: analytics.sleepMinutes, cls: styles.mobileStructureSleep },
    { key: 'task', label: 'Задачи', value: analytics.taskMinutes, cls: styles.mobileStructureTask },
    { key: 'fixed', label: 'Блоки', value: analytics.occupiedMinutes, cls: styles.mobileStructureFixed },
  ].filter((item) => item.value > 0) : [];

  return (
    <div className={styles.mobileAnalyticsPage}>
      <div className={styles.mobileAnalyticsHeader}>
        <div style={{ width: 36 }} />
        <span className={styles.mobileAnalyticsTitle}>Аналитика</span>
        <div style={{ width: 36 }} />
      </div>

      <div className={styles.mobilePeriodTabs}>
        {MOBILE_PERIODS.map((p) => (
          <button key={p.days} type="button"
            className={`${styles.mobilePeriodTab}${activePeriod === p.days ? ' ' + styles.mobilePeriodTabActive : ''}`}
            onClick={() => setActivePeriod(p.days)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className={styles.mobileAnalyticsBody}>
        {loading && !analytics ? (
          <MobileAnalyticsSkeleton />
        ) : analytics ? (
          <>
            {/* Hero card */}
            <div className={styles.mobileHeroCard}>
              <div>
                <div className={styles.mobileHeroLabel}>ЗАГРУЗКА ПЕРИОДА</div>
                <div className={styles.mobileHeroValue}>{analytics.loadIndex}%</div>
                <div className={styles.mobileHeroSub}>
                  {analytics.loadIndex < 60 ? 'Низкая нагрузка' : analytics.loadIndex <= 80 ? 'Нормальная нагрузка' : 'Высокая нагрузка'}
                </div>
              </div>
              <div className={styles.mobileHeroRing} style={{ background: `conic-gradient(#fff ${analytics.loadIndex * 3.6}deg, rgba(255,255,255,0.2) 0deg)` }}>
                <span>{analytics.days.length}</span>
                <small>дн.</small>
              </div>
            </div>

            {/* Metric grid */}
            <div className={styles.mobileMetricGrid}>
              <div className={styles.mobileMetricCard}>
                <div className={styles.mobileMetricLabel}>ВРЕМЯ НА ЗАДАЧИ</div>
                <div className={styles.mobileMetricValue}>{formatMinutes(analytics.taskMinutes)}</div>
                <div className={styles.mobileMetricSub}>за период</div>
              </div>
              <div className={styles.mobileMetricCard}>
                <div className={styles.mobileMetricLabel}>СРЕДНЕЕ В ДЕНЬ</div>
                <div className={styles.mobileMetricValue}>{formatMinutes(avgPerDay)}</div>
                <div className={styles.mobileMetricSub}>продуктивно</div>
              </div>
              <div className={styles.mobileMetricCard}>
                <div className={styles.mobileMetricLabel}>СВОБОДНОЕ ВРЕМЯ</div>
                <div className={styles.mobileMetricValue}>{formatMinutes(analytics.freeMinutes)}</div>
                <div className={styles.mobileMetricSub}>без задач и блоков</div>
              </div>
            </div>

            <div className={styles.mobileInsightGrid}>
              <div className={styles.mobileInsightCard}>
                <span>Самый нагруженный день</span>
                <strong>{busiestDay ? formatBusiestDayLabel(busiestDay.date) : '—'}</strong>
                <small>{busiestDay ? `${busiestDay.loadIndex}% загрузки` : 'нет данных'}</small>
              </div>
              <div className={styles.mobileInsightCard}>
                <span>Занято времени</span>
                <strong>{formatMinutes(busyMinutes)}</strong>
                <small>сон, задачи и блоки времени</small>
              </div>
            </div>

            <div className={styles.mobileStructureCard}>
              <div className={styles.mobileChartHeader}>
                <span className={styles.mobileChartTitle}>Структура времени</span>
                <span className={styles.mobileChartPeriod}>100%</span>
              </div>
              <div className={styles.mobileStructureBar}>
                {structure.map((item) => (
                  <span
                    key={item.key}
                    className={item.cls}
                    style={{ width: `${Math.max(2, (item.value / totalMinutes) * 100)}%` }}
                    title={`${item.label}: ${formatMinutes(item.value)}`}
                  />
                ))}
              </div>
              <div className={styles.mobileStructureLegend}>
                {structure.map((item) => (
                  <span key={item.key}>
                    <i className={item.cls} />
                    {item.label} · {formatMinutes(item.value)}
                  </span>
                ))}
              </div>
            </div>

            {/* Bar chart */}
            <div className={styles.mobileChartCard}>
              <div className={styles.mobileChartHeader}>
                <span className={styles.mobileChartTitle}>Загрузка по дням</span>
                <span className={styles.mobileChartPeriod}>{activePeriodLabel}</span>
              </div>
              <div className={styles.mobileBarScroller}>
                <div className={styles.mobileBarChart}>
                  {analytics.days.map((day) => {
                    const isHighest = day.date === analytics.busiestDay;
                    return (
                      <div key={day.date} className={styles.mobileBarCol}>
                        {isHighest && <span className={styles.mobileBarPeak}>{day.loadIndex}%</span>}
                        <div className={styles.mobileBarTrack}>
                          <div className={`${styles.mobileBar}${isHighest ? ' ' + styles.mobileBarHighest : ''}`}
                            style={{ height: `${Math.max(4, day.loadIndex)}%` }} />
                        </div>
                        <span className={styles.mobileBarLabel}>{day.date.slice(8)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className={styles.mobileDayList}>
              {analytics.days.map((day) => (
                <div key={day.date} className={styles.mobileDayRow}>
                  <span>{formatBusiestDayLabel(day.date)}</span>
                  <div>
                    <i style={{ width: `${day.loadIndex}%` }} />
                  </div>
                  <strong>{day.loadIndex}%</strong>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const authorized = useAuthGuard();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { analyticsApi } = useApiFactory();
  const useCase = useMemo(() => new AnalyticsUseCase(analyticsApi), [analyticsApi]);

  const [mon, sun] = useMemo(() => getWeekRange(0), []);
  const [fromDate, setFromDate] = useState(toDateInputValue(mon));
  const [toDate, setToDate] = useState(toDateInputValue(sun));
  const [preset, setPreset] = useState<WeekPreset>('this');

  const [analytics, setAnalytics] = useState<WeeklyAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [trendWeeks, setTrendWeeks] = useState<WeeklyAnalytics[] | null>(null);
  const [trendLoading, setTrendLoading] = useState(false);

  const [structureChartMode, setStructureChartMode] = useState<'doughnut' | 'linear'>('doughnut');
  const [doughnutHovered, setDoughnutHovered] = useState<{ label: string; minutes: number } | null>(null);
  const [lastPlanningImpact, setLastPlanningImpact] = useState<StoredPlanningImpact | null>(null);

  const [activePeriod, setActivePeriod] = useState(30);
const [heatmapData, setHeatmapData] = useState<HeatmapCell[] | null>(null);
  const [distData, setDistData] = useState<DistributionItem[] | null>(null);
  const [enhancedLoading, setEnhancedLoading] = useState(false);

  const [tagStats, setTagStats] = useState<import('@/types/api').TagStat[] | null>(null);
  const [tagStatsLoading, setTagStatsLoading] = useState(false);

  function applyMobilePeriod(days: number) {
    setActivePeriod(days);
    const [from, to] = getTrailingRange(days);
    setFromDate(toDateInputValue(from));
    setToDate(toDateInputValue(to));
    setPreset('this');
  }

  function applyPreset(p: WeekPreset) {
    setPreset(p);
    const offset = p === 'last' ? -1 : 0;
    const [from, to] = getWeekRange(offset);
    setFromDate(toDateInputValue(from));
    setToDate(toDateInputValue(to));
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = window.localStorage.getItem(LAST_PLANNING_IMPACT_KEY);
    if (!raw) return;
    try {
      setLastPlanningImpact(JSON.parse(raw) as StoredPlanningImpact);
    } catch {
      setLastPlanningImpact(null);
    }
  }, []);

  // Загрузка аналитики за выбранный период
  useEffect(() => {
    if (!authorized || !fromDate || !toDate) return;
    setLoading(true);
    setError(null);
    void useCase
      .getWeeklySummary(new Date(`${fromDate}T00:00:00`).toISOString(), new Date(`${toDate}T23:59:59`).toISOString())
      .then(setAnalytics)
      .catch((err) => setError(getReadableApiError(err, 'Не удалось загрузить аналитику.')))
      .finally(() => setLoading(false));
  }, [authorized, fromDate, toDate, useCase]);

  // Загрузка трендовых данных за 4 недели
  useEffect(() => {
    if (!authorized || preset !== '4weeks') {
      if (preset !== '4weeks') setTrendWeeks(null);
      return;
    }
    setTrendLoading(true);
    const requests = [-3, -2, -1, 0].map((offset) => {
      const [from, to] = getWeekRange(offset);
      return useCase.getWeeklySummary(from.toISOString(), to.toISOString());
    });
    void Promise.all(requests)
      .then(setTrendWeeks)
      .catch(() => setTrendWeeks(null))
      .finally(() => setTrendLoading(false));
  }, [authorized, preset, useCase]);

  // Загрузка статистики по тегам
  useEffect(() => {
    if (!authorized) return;
    setTagStatsLoading(true);
    analyticsApi.getTagStats()
      .then(setTagStats)
      .catch(() => {})
      .finally(() => setTagStatsLoading(false));
  }, [authorized, analyticsApi]);

  // Загрузка тепловой карты и распределения по типам
  useEffect(() => {
    if (!authorized) return;
    setEnhancedLoading(true);
    const to = new Date();
    const from = new Date(Date.now() - activePeriod * 86_400_000);
    const fromIso = from.toISOString();
    const toIso = to.toISOString();
    void Promise.all([
      analyticsApi.getHeatmap(fromIso, toIso),
      analyticsApi.getDistribution(fromIso, toIso),
    ])
      .then(([heatmap, dist]) => {
        setHeatmapData(heatmap);
        setDistData(dist);
      })
      .catch(() => {})
      .finally(() => setEnhancedLoading(false));
  }, [authorized, activePeriod, analyticsApi]);

  /* ─── Chart data ─────────────────────────────────────── */

  const doughnutData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: analytics.pie.map((s) => s.label),
      datasets: [{ data: analytics.pie.map((s) => s.minutes), backgroundColor: analytics.pie.map((s) => getPieColor(s.key, isDark, s.color)), borderWidth: 0 }],
    };
  }, [analytics, isDark]);

  const structureBarData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: ['Неделя'],
      datasets: analytics.pie.map((s) => ({
        label: s.label,
        data: [s.minutes],
        backgroundColor: getPieColor(s.key, isDark, s.color),
        borderWidth: 0,
        borderRadius: 10,
        barThickness: 22,
        maxBarThickness: 22,
      })),
    };
  }, [analytics, isDark]);

  const lineData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: analytics.days.map((d) => `${d.weekday}, ${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`),
      datasets: [{
        label: 'Индекс загрузки',
        data: analytics.days.map((d) => d.loadIndex),
        borderColor: '#5B6CF9',
        borderWidth: 2.5,
        backgroundColor: (context: import('chart.js').ScriptableContext<'line'>) => {
          const chart = context.chart;
          const { ctx, chartArea } = chart;
          if (!chartArea) return 'rgba(91,108,249,0.15)';
          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          gradient.addColorStop(0, 'rgba(91,108,249,0.30)');
          gradient.addColorStop(1, 'rgba(91,108,249,0)');
          return gradient;
        },
        fill: true,
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 7,
        pointHitRadius: 18,
      }],
    };
  }, [analytics]);

  const trendBarData = useMemo(() => {
    if (!trendWeeks) return null;
    return {
      labels: trendWeeks.map((w) => weekShortLabel(new Date(w.from))),
      datasets: [{
        label: 'Загрузка %',
        data: trendWeeks.map((w) => w.loadIndex),
        backgroundColor: trendWeeks.map((w) => loadBg(w.loadIndex)),
        borderColor: trendWeeks.map((w) => loadColor(w.loadIndex)),
        borderWidth: 2,
        borderRadius: 10,
        barThickness: 44,
      }],
    };
  }, [trendWeeks]);

  /* ─── Chart options ──────────────────────────────────── */

  const lineOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { min: 0, max: 100, ticks: { stepSize: 10 } } },
  }), []);

  const doughnutOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    onHover: (_: unknown, elements: { index: number }[]) => {
      if (!analytics || elements.length === 0) { setDoughnutHovered(null); return; }
      const seg = analytics.pie[elements[0].index];
      setDoughnutHovered(seg ? { label: seg.label, minutes: seg.minutes } : null);
    },
  }), [analytics]);

  const structureBarOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: 'y' as const,
    plugins: { legend: { display: false } },
    scales: {
      x: {
        stacked: true,
        min: 0,
        max: analytics?.totalMinutes ?? undefined,
        grid: { display: false },
        ticks: { callback: (v: string | number) => `${Math.round(Number(v) / 60)} ч` },
      },
      y: { stacked: true, grid: { display: false } },
    },
  }), [analytics?.totalMinutes]);

  const trendBarOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      y: { min: 0, max: 100, ticks: { callback: (v: string | number) => `${v}%` }, grid: { color: 'rgba(128,128,128,0.15)' } },
      x: { grid: { display: false } },
    },
  }), []);

  const totalMinutes = analytics?.totalMinutes ?? 0;

  /* ─── Trend deltas ───────────────────────────────────── */
  const currentWeek = trendWeeks?.[3] ?? null;
  const prevWeek = trendWeeks?.[2] ?? null;

  const deltas = currentWeek && prevWeek ? {
    load: Number((currentWeek.loadIndex - prevWeek.loadIndex).toFixed(1)),
    task: currentWeek.taskMinutes - prevWeek.taskMinutes,
    free: currentWeek.freeMinutes - prevWeek.freeMinutes,
  } : null;

  /* ─── Render ─────────────────────────────────────────── */

  return (
    <>
    <MobileAnalyticsView
      analytics={analytics}
      activePeriod={activePeriod}
      setActivePeriod={applyMobilePeriod}
      loading={loading}
    />
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Аналитика</div>
        <div className={styles.presetBtns}>
          {(['this', 'last', '4weeks'] as WeekPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`${styles.presetBtn} ${preset === p ? styles.presetBtnActive : ''}`}
              onClick={() => applyPreset(p)}
            >
              {p === 'this' ? 'Эта неделя' : p === 'last' ? 'Прошлая' : '4 недели'}
            </button>
          ))}
        </div>
        <div className={styles.spacer} />
        <div className={styles.dateRange}>
          <span>С</span>
          <input
            className={styles.dateInput}
            type="date"
            value={fromDate}
            onChange={(e) => { setFromDate(e.target.value); setPreset('this'); }}
          />
          <span>По</span>
          <input
            className={styles.dateInput}
            type="date"
            value={toDate}
            onChange={(e) => { setToDate(e.target.value); setPreset('this'); }}
          />
        </div>
      </div>

      <div className={styles.content}>
        {error && <div className={styles.error}>{error}</div>}
        {loading && !analytics && <AnalyticsSkeleton />}

        {/* ── Trend section (4 weeks mode) ── */}
        {preset === '4weeks' && (
          <div className={styles.trendCard}>
            <div className={styles.trendHeader}>
              <div>
                <div className={styles.cardTitle}>Тренды за 4 недели</div>
                <div className={styles.cardSub}>Динамика загрузки по неделям</div>
              </div>
              {deltas && (
                <div className={styles.deltaRow}>
                  <div className={`${styles.deltaChip} ${deltas.load > 0 ? styles.deltaUp : deltas.load < 0 ? styles.deltaDown : styles.deltaNeutral}`}>
                    Загрузка {deltaSign(deltas.load)}{deltas.load}%
                  </div>
                  <div className={`${styles.deltaChip} ${deltas.task > 0 ? styles.deltaUp : deltas.task < 0 ? styles.deltaDown : styles.deltaNeutral}`}>
                    Задачи {deltaSign(deltas.task)}{formatMinutes(Math.abs(deltas.task))}
                  </div>
                  <div className={`${styles.deltaChip} ${deltas.free > 0 ? styles.deltaUp : deltas.free < 0 ? styles.deltaDown : styles.deltaNeutral}`}>
                    Свободно {deltaSign(deltas.free)}{formatMinutes(Math.abs(deltas.free))}
                  </div>
                </div>
              )}
            </div>
            {trendLoading ? (
              <div className={styles.trendLoading}>Загружаем данные за 4 недели…</div>
            ) : trendBarData ? (
              <div className={styles.trendChartWrap}>
                <Bar data={trendBarData} options={trendBarOptions} />
              </div>
            ) : null}
            {trendWeeks && (
              <div className={styles.trendSummaryRow}>
                {trendWeeks.map((week, i) => {
                  const label = i === 3 ? 'Эта неделя' : i === 2 ? 'Прошлая' : weekShortLabel(new Date(week.from));
                  return (
                    <div key={week.from} className={`${styles.trendSummaryCell} ${i === 3 ? styles.trendSummaryCellCurrent : ''}`}>
                      <div className={styles.trendSummaryLabel}>{label}</div>
                      <div className={styles.trendSummaryLoad} style={{ color: loadColor(week.loadIndex) }}>{week.loadIndex}%</div>
                      <div className={styles.trendSummaryTask}>{formatMinutes(week.taskMinutes)} задачи</div>
                      <div className={styles.trendSummaryFree}>{formatMinutes(week.freeMinutes)} свободно</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {!loading && analytics && (
          <>

            {lastPlanningImpact && (
              <div className={styles.lastPlanningCard}>
                <div className={styles.lastPlanningHeader}>
                  <div>
                    <div className={styles.cardTitle}>Изменения после последнего планирования</div>
                    <div className={styles.cardSub}>{lastPlanningImpact.source} · {formatPlanningDate(lastPlanningImpact.createdAt)}</div>
                  </div>
                  <div className={styles.lastPlanningBadge}>Измеримый эффект</div>
                </div>
                <div className={styles.lastPlanningGrid}>
                  <div className={styles.lastPlanningMetric}>
                    <span>Задач перемещено</span>
                    <strong>{lastPlanningImpact.movedTasks}</strong>
                    <small>после действия</small>
                  </div>
                  <div className={styles.lastPlanningMetric}>
                    <span>Конфликты</span>
                    <strong>{lastPlanningImpact.conflictsBefore} → {lastPlanningImpact.conflictsAfter}</strong>
                    <small className={lastPlanningImpact.conflictsAfter < lastPlanningImpact.conflictsBefore ? styles.goodDelta : styles.neutralDelta}>
                      устранено {Math.max(0, lastPlanningImpact.conflictsBefore - lastPlanningImpact.conflictsAfter)}
                    </small>
                  </div>
                  <div className={styles.lastPlanningMetric}>
                    <span>Индекс нагрузки</span>
                    <strong>{lastPlanningImpact.weekLoadBefore}% → {lastPlanningImpact.weekLoadAfter}%</strong>
                    <small className={lastPlanningImpact.weekLoadAfter <= lastPlanningImpact.weekLoadBefore ? styles.goodDelta : styles.warnDelta}>
                      {deltaSign(Number((lastPlanningImpact.weekLoadAfter - lastPlanningImpact.weekLoadBefore).toFixed(2)))}{Number((lastPlanningImpact.weekLoadAfter - lastPlanningImpact.weekLoadBefore).toFixed(2))} п.п.
                    </small>
                  </div>
                  <div className={styles.lastPlanningMetric}>
                    <span>Свободное время</span>
                    <strong>{formatMinutes(lastPlanningImpact.freeMinutesBefore)} → {formatMinutes(lastPlanningImpact.freeMinutesAfter)}</strong>
                    <small className={lastPlanningImpact.freeMinutesAfter >= lastPlanningImpact.freeMinutesBefore ? styles.goodDelta : styles.warnDelta}>
                      {formatDeltaMinutes(lastPlanningImpact.freeMinutesAfter - lastPlanningImpact.freeMinutesBefore)}
                    </small>
                  </div>
                </div>
              </div>
            )}

            {/* ── Metric cards ── */}
            <div className={styles.metrics}>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'var(--primary-tint)' }}>
                  <IconBarChart2 color="var(--primary)" size={22} />
                </div>
                <div className={styles.metricLabel}>Загрузка недели</div>
                <div className={styles.metricValue}>{analytics.loadIndex}%</div>
                <div className={styles.metricProgress}>
                  <div className={styles.metricProgressBar} style={{ width: `${analytics.loadIndex}%`, background: loadColor(analytics.loadIndex) }} />
                </div>
                <div className={styles.metricExtra}>Сон, задачи и обязательная занятость</div>
              </div>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'rgba(229,62,62,0.15)' }}>
                  <IconAlertTriangle color="var(--error)" size={22} />
                </div>
                <div className={styles.metricLabel}>Самый загруженный день</div>
                <div className={styles.metricValue} style={{ fontSize: 20 }}>{formatBusiestDayLabel(analytics.busiestDay)}</div>
                <div className={styles.metricExtra}>Максимальный индекс загрузки</div>
              </div>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'rgba(56,161,105,0.15)' }}>
                  <IconClock color="var(--success)" size={22} />
                </div>
                <div className={styles.metricLabel}>Свободное время</div>
                <div className={styles.metricValue}>{formatMinutes(analytics.freeMinutes)}</div>
                <div className={styles.metricExtra}>Доступные интервалы без задач и блоков</div>
              </div>
              <div className={styles.metricCard}>
                <div className={styles.metricIcon} style={{ background: 'rgba(217,119,6,0.15)' }}>
                  <IconCheckSquare color="var(--warning)" size={22} />
                </div>
                <div className={styles.metricLabel}>Время на задачи</div>
                <div className={styles.metricValue}>{formatMinutes(analytics.taskMinutes)}</div>
                <div className={styles.metricExtra}>Сумма размещённых задач из расписания</div>
              </div>
            </div>

            {/* ── Charts row ── */}
            <div className={styles.chartsRow}>
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <div className={styles.cardTitle}>Структура времени за неделю</div>
                    <div className={styles.cardSub}>Как распределено ваше время за выбранный период</div>
                  </div>
                  <div className={styles.chartModeToggle}>
                    <button type="button" className={structureChartMode === 'doughnut' ? styles.chartModeActive : ''} onClick={() => setStructureChartMode('doughnut')}>Круговая</button>
                    <button type="button" className={structureChartMode === 'linear' ? styles.chartModeActive : ''} onClick={() => setStructureChartMode('linear')}>Линейная</button>
                  </div>
                </div>
                <div className={`${styles.chartWrap} ${structureChartMode === 'doughnut' ? styles.doughnutWrap : styles.linearWrap}`}>
                  {structureChartMode === 'doughnut' ? (
                    doughnutData && (
                      <div className={styles.doughnutContainer}>
                        <Doughnut data={doughnutData} options={doughnutOptions} />
                        <div className={styles.doughnutCenter}>
                          <div className={styles.doughnutCenterLabel}>
                            {doughnutHovered ? doughnutHovered.label : 'Всего'}
                          </div>
                          <div className={styles.doughnutCenterValue}>
                            {doughnutHovered ? formatMinutes(doughnutHovered.minutes) : formatMinutes(analytics.totalMinutes)}
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    structureBarData && <Bar data={structureBarData} options={structureBarOptions} />
                  )}
                </div>
                <div className={styles.legendList}>
                  {analytics.pie.map((segment) => (
                    <div key={segment.key} className={styles.legendItem}>
                      <span className={styles.legendDot} style={{ backgroundColor: getPieColor(segment.key, isDark, segment.color) }} />
                      <span className={styles.legendLabel}>{segment.label}</span>
                      <span className={styles.legendValue}>{formatMinutes(segment.minutes)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardTitle}>Загрузка по дням</div>
                <div className={styles.cardSub}>Индекс загрузки на каждый день недели</div>
                <div className={`${styles.chartWrap} ${styles.lineWrap}`}>
                  {lineData && <Line data={lineData} options={lineOptions} />}
                </div>
              </div>
            </div>

            {/* ── Day breakdown ── */}
            <div>
              <div className={styles.breakdownHeader}>
                <div className={styles.cardTitle}>Детализация по дням</div>
                <div className={styles.breakdownTotal}>
                  Всего за период: <strong>{formatMinutes(totalMinutes)}</strong>
                </div>
              </div>
              <div className={styles.daysGrid}>
                {analytics.days.map((day) => {
                  const isBusiest = day.date === analytics.busiestDay;
                  const dateLabel = `${day.date.slice(8, 10)}.${day.date.slice(5, 7)}`;
                  return (
                    <div key={day.date} className={styles.dayCard}>
                      <div className={styles.dayCardHead}>
                        <div className={styles.dayCardInfo}>
                          <div className={styles.dayName}>{day.weekday}</div>
                          <div className={styles.dayDate}>{dateLabel}</div>
                          {isBusiest && <div className={styles.dayBusiestBadge}>● Самый загруженный</div>}
                        </div>
                        <div className={styles.dayLoadBadge} style={{ background: loadBg(day.loadIndex), color: loadColor(day.loadIndex) }}>
                          {day.loadIndex}%
                        </div>
                      </div>
                      <ul className={styles.dayList}>
                        {([
                          ['Сон', day.sleepMinutes],
                          ['Задачи', day.taskMinutes],
                          ['Обязательная занятость', day.occupiedMinutes],
                          ['Свободно', day.freeMinutes],
                          ['Личное окно', day.personalWindowMinutes],
                        ] as [string, number][]).map(([label, val]) => (
                          <li key={label} className={styles.dayListItem}>
                            <span className={styles.dayListLabel}>{label}</span>
                            <span className={styles.dayListValue}>{formatMinutes(val)}</span>
                          </li>
                        ))}
                        <li className={styles.dayListItem}>
                          <span className={styles.dayListLabel}>Индекс загрузки</span>
                          <span className={styles.dayListValue} style={{ color: loadColor(day.loadIndex) }}>{day.loadIndex}%</span>
                        </li>
                      </ul>
                      <div className={styles.dayMiniBar}>
                        <div style={{ flex: day.sleepMinutes, background: '#4B5563' }} />
                        <div style={{ flex: day.taskMinutes, background: '#5B6CF9' }} />
                        <div style={{ flex: day.occupiedMinutes, background: '#0284C7' }} />
                        <div style={{ flex: day.freeMinutes, background: '#38A169' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* ── Enhanced Analytics ── */}
        {authorized && (
          <div className={styles.enhancedSection}>
            <div className={styles.periodBar}>
              <span className={styles.periodLabel}>Расширенная аналитика</span>
              <div className={styles.periodBtns}>
                {PERIODS.map((p) => (
                  <button
                    key={p.days}
                    type="button"
                    className={`${styles.periodBtn}${activePeriod === p.days ? ' ' + styles.periodBtnActive : ''}`}
                    onClick={() => setActivePeriod(p.days)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Heatmap + Distribution */}
            <div className={styles.chartsGrid}>
              <div className={styles.chartCard}>
                <div>
                  <div className={styles.chartCardTitle}>Тепловая карта активности</div>
                  <div className={styles.chartCardSub}>Среднее кол-во запланированных минут по дням и часам</div>
                </div>
                {enhancedLoading || !heatmapData ? (
                  <Sk h={280} radius={8} />
                ) : (
                  <HeatmapGrid data={heatmapData} />
                )}
              </div>

              <div className={styles.chartCard}>
                <div>
                  <div className={styles.chartCardTitle}>Распределение по типам</div>
                  <div className={styles.chartCardSub}>Время по типам блоков в расписании</div>
                </div>
                {enhancedLoading || !distData ? (
                  <div className={styles.skeletonChart}>
                    {Array.from({ length: 5 }).map((_, i) => <Sk key={i} h={22} radius={4} />)}
                  </div>
                ) : (
                  <DistributionChart data={distData} />
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── По тегам ── */}
        {!tagStatsLoading && tagStats && tagStats.length > 0 && (
          <div className={styles.enhancedSection}>
            <div className={styles.sectionTitle}>По тегам</div>
            <div className={styles.chartCard}>
              <div>
                <div className={styles.chartCardTitle}>Задачи по тегам</div>
                <div className={styles.chartCardSub}>Всего и выполнено задач для каждого тега</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
                {tagStats.map((stat) => {
                  const pct = stat.total > 0 ? Math.round((stat.completed / stat.total) * 100) : 0;
                  return (
                    <div key={stat.tagId} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 10, height: 10, borderRadius: '50%', background: stat.color, flexShrink: 0, display: 'inline-block' }} />
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{stat.name}</span>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--text-sec)', whiteSpace: 'nowrap' }}>
                          {stat.completed}/{stat.total} · {pct}%
                        </span>
                      </div>
                      <div style={{ height: 6, borderRadius: 3, background: 'var(--border)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, borderRadius: 3, background: stat.color, transition: 'width 400ms ease' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {tagStatsLoading && (
          <div className={styles.enhancedSection}>
            <div className={styles.sectionTitle}>По тегам</div>
            <div className={styles.chartCard}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {Array.from({ length: 3 }).map((_, i) => <Sk key={i} h={36} radius={6} />)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

function AnalyticsSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Stats row */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} style={{ flex: 1, minWidth: 120, background: 'var(--surface)', borderRadius: 'var(--radius-sm)', padding: '16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Sk w="50%" h={10} />
            <Sk w="60%" h={24} radius={6} />
          </div>
        ))}
      </div>
      {/* Chart area */}
      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Sk w="30%" h={14} />
        <Sk h={240} radius={8} />
      </div>
      {/* Second chart */}
      <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Sk w="40%" h={14} />
        <Sk h={160} radius={8} />
      </div>
    </div>
  );
}

function IconBarChart2({ color = 'currentColor', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
    </svg>
  );
}

function IconAlertTriangle({ color = 'currentColor', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
  );
}

function IconClock({ color = 'currentColor', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  );
}

function IconCheckSquare({ color = 'currentColor', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
    </svg>
  );
}
