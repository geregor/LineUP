export const BLOCK_COLOR_PRESETS = [
  '#5B6CF9', '#0EA5E9', '#8B5CF6', '#EC4899',
  '#F59E0B', '#10B981', '#EF4444', '#6B7280',
  '#0284C7', '#DB2777', '#D97706', '#059669',
  '#4B5563', '#111111', '#DADADA',
];

export function normalizeHexColor(value: string) {
  const normalized = value.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(normalized)) return normalized;
  return '#DADADA';
}

export function toRepeatRule(value: string) {
  switch (value) {
    case 'daily': return 'FREQ=DAILY';
    case 'weekdays': return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    case 'weekly': return 'FREQ=WEEKLY';
    default: return undefined;
  }
}

export function fromRepeatRule(value: string | null) {
  switch (value) {
    case 'FREQ=DAILY': return 'daily';
    case 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR': return 'weekdays';
    case 'FREQ=WEEKLY': return 'weekly';
    default: return 'none';
  }
}
