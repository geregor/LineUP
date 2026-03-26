'use client';

import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import styles from './page.module.scss';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

export default function AnalyticsPage() {
  useAuthGuard();

  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const data = {
    labels,
    datasets: [
      {
        label: 'Load index',
        data: [35, 52, 61, 48, 70, 45, 30],
        borderColor: '#111',
        backgroundColor: '#111',
      },
    ],
  };

  return (
    <div className={styles.page}>
      <h1>Analytics</h1>
      <section className={styles.card}>
        <Line data={data} />
      </section>
    </div>
  );
}
