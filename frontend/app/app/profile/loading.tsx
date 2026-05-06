import { Sk } from '@/components/ui/Skeleton';

const card = { background: 'var(--surface)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column' as const, gap: 16 };
const field = { display: 'flex', flexDirection: 'column' as const, gap: 6 };

export default function ProfileLoading() {
  return (
    <div style={{ padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Avatar + name */}
      <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 20 }}>
        <Sk w={72} h={72} radius={36} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Sk w={160} h={20} />
          <Sk w={120} h={14} />
        </div>
      </div>
      {/* Form fields */}
      <div style={card}>
        <Sk w={100} h={16} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={field}>
              <Sk w={80} h={12} />
              <Sk h={40} radius={8} />
            </div>
          ))}
        </div>
        <Sk w={140} h={40} radius={8} style={{ marginLeft: 'auto' }} />
      </div>
      {/* Notifications card */}
      <div style={card}>
        <Sk w={140} h={16} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Sk w="60%" h={14} />
              <Sk w={44} h={24} radius={12} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
