import { Sk } from '@/components/ui/Skeleton';

const topBar = { height: 56, padding: '0 24px', background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 };

export default function PlannerLoading() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={topBar}>
        <Sk w={90} h={32} radius={8} />
        <Sk w={160} h={20} />
        <Sk w={90} h={32} radius={8} />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Sk w={100} h={32} radius={8} />
          <Sk w={100} h={32} radius={8} />
        </div>
      </div>
      {/* Calendar grid header */}
      <div style={{ display: 'grid', gridTemplateColumns: '60px repeat(7, 1fr)', padding: '0 0 0 0', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ height: 48 }} />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} style={{ height: 48, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Sk w={24} h={11} />
            <Sk w={32} h={18} radius={9} />
          </div>
        ))}
      </div>
      {/* Time grid */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '60px repeat(7, 1fr)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} style={{ height: 80, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', paddingRight: 8, paddingTop: 4 }}>
              <Sk w={32} h={11} />
            </div>
          ))}
        </div>
        {[0, 1, 2, 3, 4, 5, 6].map((col) => (
          <div key={col} style={{ borderLeft: '1px solid var(--border)', position: 'relative' }}>
            {col % 3 === 0 && (
              <Sk h={56} radius={6} style={{ position: 'absolute', top: col * 24 + 16, left: 4, right: 4, width: 'auto' }} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
