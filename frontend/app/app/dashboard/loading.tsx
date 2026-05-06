import { Sk } from '@/components/ui/Skeleton';

const card = { background: 'var(--surface)', borderRadius: 16, padding: 20, boxShadow: 'var(--shadow)' };

export default function DashboardLoading() {
  return (
    <div style={{ padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={card}>
            <Sk w={44} h={44} radius={22} style={{ marginBottom: 12 }} />
            <Sk w="60%" h={12} style={{ marginBottom: 8 }} />
            <Sk w="40%" h={24} />
          </div>
        ))}
      </div>
      {/* Main content row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>
        <div style={card}>
          <Sk w="30%" h={16} style={{ marginBottom: 16 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[0, 1, 2, 3, 4].map((i) => <Sk key={i} h={52} radius={10} />)}
          </div>
        </div>
        <div style={card}>
          <Sk w="50%" h={16} style={{ marginBottom: 16 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[0, 1, 2, 3].map((i) => <Sk key={i} h={44} radius={10} />)}
          </div>
        </div>
      </div>
    </div>
  );
}
