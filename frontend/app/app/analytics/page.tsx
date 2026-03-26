'use client';

import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { useEffect, useMemo, useState } from 'react';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AnalyticsUseCase } from '@/use-cases/analytics-use-case';
import { WeeklyAnalytics } from '@/types/api';
import styles from './page.module.scss';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, ArcElement, BarElement);

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} мин`;
  if (minutes === 0) return `${hours} ч`;
  return `${hours} ч ${minutes} мин`;
}

function toDateInputValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatBusiestDayLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  const weekday = date.toLocaleDateString('ru-RU', { weekday: 'long' });
  const normalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${normalizedWeekday} (${day}.${month})`;
}

export default function AnalyticsPage() {
  const authorized = useAuthGuard();
  const { analyticsApi } = useApiFactory();
  const useCase = useMemo(() => new AnalyticsUseCase(analyticsApi), [analyticsApi]);

  const initialFrom = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return toDateInputValue(now);
  }, []);
  const initialTo = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    now.setDate(now.getDate() + 6);
    return toDateInputValue(now);
  }, []);

  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo);
  const [analytics, setAnalytics] = useState<WeeklyAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [structureChartMode, setStructureChartMode] = useState<'doughnut' | 'linear'>('doughnut');

  useEffect(() => {
    if (!authorized || !fromDate || !toDate) return;

    void useCase
      .getWeeklySummary(new Date(`${fromDate}T00:00:00`).toISOString(), new Date(`${toDate}T23:59:59`).toISOString())
      .then((response) => {
        setAnalytics(response);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Не удалось загрузить аналитику.'));
  }, [authorized, fromDate, toDate, useCase]);

  const doughnutData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: analytics.pie.map((segment) => segment.label),
      datasets: [
        {
          data: analytics.pie.map((segment) => segment.minutes),
          backgroundColor: analytics.pie.map((segment) => segment.color),
          borderWidth: 0,
        },
      ],
    };
  }, [analytics]);

  const structureBarData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: ['Неделя'],
      datasets: analytics.pie.map((segment) => ({
        label: segment.label,
        data: [segment.minutes],
        backgroundColor: segment.color,
        borderWidth: 0,
        borderRadius: 10,
        barThickness: 22,
        maxBarThickness: 22,
      })),
    };
  }, [analytics]);

  const lineData = useMemo(() => {
    if (!analytics) return null;
    return {
      labels: analytics.days.map((day) => `${day.weekday}, ${day.date.slice(8, 10)}.${day.date.slice(5, 7)}`),
      datasets: [
        {
          label: 'Индекс загрузки',
          data: analytics.days.map((day) => day.loadIndex),
          borderColor: '#111111',
          backgroundColor: '#111111',
          tension: 0.35,
          pointRadius: 3,
          pointHoverRadius: 7,
          pointHitRadius: 18,
        },
      ],
    };
  }, [analytics]);

  const lineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 10,
          },
        },
      },
    }),
    [],
  );

  const doughnutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '48%',
    }),
    [],
  );

  const structureBarOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y' as const,
      plugins: {
        legend: {
          position: 'top' as const,
        },
      },
      scales: {
        x: {
          stacked: true,
          min: 0,
          max: analytics?.totalMinutes ?? undefined,
          grid: {
            display: false,
          },
          ticks: {
            callback: (value: string | number) => `${Math.round(Number(value) / 60)} ч`,
          },
        },
        y: {
          stacked: true,
          grid: {
            display: false,
          },
        },
      },
    }),
    [analytics?.totalMinutes],
  );

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Аналитика</h1>
          <p className={styles.muted}>
            Недельная сводка строится по текущему расписанию, временным блокам и размещенным задачам.
          </p>
        </div>
        <div className={styles.range}>
          <label>
            <span>С</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label>
            <span>По</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </label>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      {analytics && (
        <>
          <div className={styles.metrics}>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Общая загрузка недели</span>
              <strong>{analytics.loadIndex}%</strong>
              <small>Сон, задачи и обязательная занятость</small>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Самый загруженный день</span>
              <strong>{formatBusiestDayLabel(analytics.busiestDay)}</strong>
              <small>Максимальный индекс загрузки за период</small>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Свободное время</span>
              <strong>{formatMinutes(analytics.freeMinutes)}</strong>
              <small>Доступные интервалы без сна, задач и обязательных блоков</small>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Время на задачи</span>
              <strong>{formatMinutes(analytics.taskMinutes)}</strong>
              <small>Сумма размещенных задач из расписания</small>
            </article>
          </div>

          <div className={styles.grid}>
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div>
                  <h2>Структура времени за неделю</h2>
                  <p className={styles.muted}>Круговая диаграмма показывает, как распределено время за выбранный диапазон.</p>
                </div>
                <div className={styles.chartModeToggle}>
                  <button
                    type="button"
                    className={structureChartMode === 'doughnut' ? styles.chartModeActive : ''}
                    onClick={() => setStructureChartMode('doughnut')}
                  >
                    Круговая
                  </button>
                  <button
                    type="button"
                    className={structureChartMode === 'linear' ? styles.chartModeActive : ''}
                    onClick={() => setStructureChartMode('linear')}
                  >
                    Линейная
                  </button>
                </div>
              </div>
              <div className={`${styles.chartWrap} ${structureChartMode === 'doughnut' ? styles.doughnutWrap : styles.linearWrap}`}>
                {structureChartMode === 'doughnut'
                  ? doughnutData && <Doughnut data={doughnutData} options={doughnutOptions} />
                  : structureBarData && <Bar data={structureBarData} options={structureBarOptions} />}
              </div>
              <div className={styles.legendList}>
                {analytics.pie.map((segment) => (
                  <div key={segment.key} className={styles.legendItem}>
                    <span className={styles.legendDot} style={{ backgroundColor: segment.color }} />
                    <span>{segment.label}</span>
                    <strong>{formatMinutes(segment.minutes)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className={styles.card}>
              <h2>Загрузка по дням</h2>
              <p className={styles.muted}>Линейный график позволяет быстро увидеть перегруженные дни недели.</p>
              <div className={styles.chartWrap}>{lineData && <Line data={lineData} options={lineOptions} />}</div>
            </section>
          </div>

          <section className={styles.card}>
            <h2>Детализация по дням</h2>
            <div className={styles.daysGrid}>
              {analytics.days.map((day) => (
                <article key={day.date} className={styles.dayCard}>
                  <div className={styles.dayHeader}>
                    <strong>{day.weekday}</strong>
                    <span>{day.date.slice(8, 10)}.{day.date.slice(5, 7)}</span>
                  </div>
                  <ul className={styles.dayList}>
                    <li>
                      <span>Сон</span>
                      <strong>{formatMinutes(day.sleepMinutes)}</strong>
                    </li>
                    <li>
                      <span>Задачи</span>
                      <strong>{formatMinutes(day.taskMinutes)}</strong>
                    </li>
                    <li>
                      <span>Обязательная занятость</span>
                      <strong>{formatMinutes(day.occupiedMinutes)}</strong>
                    </li>
                    <li>
                      <span>Свободно</span>
                      <strong>{formatMinutes(day.freeMinutes)}</strong>
                    </li>
                    <li>
                      <span>Окно personal</span>
                      <strong>{formatMinutes(day.personalWindowMinutes)}</strong>
                    </li>
                    <li>
                      <span>Индекс загрузки</span>
                      <strong>{day.loadIndex}%</strong>
                    </li>
                  </ul>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
