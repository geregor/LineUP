import { Sk } from '@/components/ui/Skeleton';

const card = { background: 'var(--surface)', borderRadius: 16, padding: 20, boxShadow: 'var(--shadow)' };
const topBar = { height: 56, padding: '0 24px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 };

export default function AnalyticsLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={topBar}>
        <Sk w={120} h={20} />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Sk w={80} h={32} radius={8} />
          <Sk w={80} h={32} radius={8} />
          <Sk w={80} h={32} radius={8} />
        </div>
      </div>
      <div style={{ padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Stat cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={card}>
              <Sk w="50%" h={12} style={{ marginBottom: 8 }} />
              <Sk w="70%" h={28} style={{ marginBottom: 6 }} />
              <Sk w="40%" h={11} />
            </div>
          ))}
        </div>
        {/* Charts row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div style={card}><Sk w="40%" h={16} style={{ marginBottom: 16 }} /><Sk h={200} radius={10} /></div>
          <div style={card}><Sk w="40%" h={16} style={{ marginBottom: 16 }} /><Sk h={200} radius={10} /></div>
        </div>
        {/* Heatmap */}
        <div style={card}><Sk w="30%" h={16} style={{ marginBottom: 16 }} /><Sk h={120} radius={10} /></div>
      </div>
    </div>
  );
}
