import { Sk } from '@/components/ui/Skeleton';

const topBar = { height: 56, padding: '0 24px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 };
const card = { background: 'var(--surface)', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 };

export default function TasksLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div style={topBar}>
        <Sk w={100} h={20} />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Sk w={120} h={32} radius={8} />
          <Sk w={100} h={32} radius={8} />
        </div>
      </div>
      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Filter row */}
        <div style={{ display: 'flex', gap: 8 }}>
          <Sk w={200} h={36} radius={8} />
          <Sk w={100} h={36} radius={8} />
          <Sk w={100} h={36} radius={8} />
        </div>
        {/* Task rows */}
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} style={card}>
            <Sk w={20} h={20} radius={6} />
            <Sk w="45%" h={14} />
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <Sk w={60} h={22} radius={6} />
              <Sk w={70} h={22} radius={6} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
