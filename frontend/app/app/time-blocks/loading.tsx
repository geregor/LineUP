import { Sk } from '@/components/ui/Skeleton';

const topBar = { height: 56, padding: '0 24px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 };
const block = { background: 'var(--surface)', borderRadius: 12, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14 };

export default function TimeBlocksLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div style={topBar}>
        <Sk w={140} h={20} />
        <div style={{ marginLeft: 'auto' }}>
          <Sk w={140} h={32} radius={8} />
        </div>
      </div>
      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Sk w={180} h={36} radius={8} style={{ marginBottom: 4 }} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} style={block}>
            <Sk w={4} h={48} radius={2} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Sk w="50%" h={14} />
              <Sk w="30%" h={12} />
            </div>
            <Sk w={60} h={22} radius={6} />
          </div>
        ))}
      </div>
    </div>
  );
}
