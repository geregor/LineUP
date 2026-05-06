import { Sk } from '@/components/ui/Skeleton';

const topBar = { height: 56, padding: '0 24px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 };
const recCard = { background: 'var(--surface)', borderRadius: 16, padding: 20, boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column' as const, gap: 12 };

export default function RecommendationsLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div style={topBar}>
        <Sk w={160} h={20} />
        <div style={{ marginLeft: 'auto' }}>
          <Sk w={120} h={32} radius={8} />
        </div>
      </div>
      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={recCard}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Sk w={36} h={36} radius={10} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Sk w="60%" h={15} />
                <Sk w="40%" h={12} />
              </div>
              <Sk w={70} h={24} radius={6} />
            </div>
            <Sk w="90%" h={12} />
            <Sk w="70%" h={12} />
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <Sk w={100} h={32} radius={8} />
              <Sk w={80} h={32} radius={8} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
