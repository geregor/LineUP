export const SLOT_MINUTES = 15;

export type Interval = { start: Date; end: Date };

export type WorkHours = {
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
};

export function normalizeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals]
    .filter((interval) => interval.start < interval.end)
    .sort((left, right) => left.start.getTime() - right.start.getTime());

  if (sorted.length === 0) return [];

  const merged: Interval[] = [sorted[0]];
  for (const interval of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (interval.start <= last.end) {
      if (interval.end > last.end) last.end = interval.end;
    } else {
      merged.push({ start: interval.start, end: interval.end });
    }
  }
  return merged;
}

export function subtractIntervals(base: Interval[], occupied: Interval[]): Interval[] {
  let result = [...base];
  for (const busy of occupied) {
    const next: Interval[] = [];
    for (const interval of result) {
      if (busy.end <= interval.start || busy.start >= interval.end) {
        next.push(interval);
        continue;
      }
      if (busy.start > interval.start) next.push({ start: interval.start, end: busy.start });
      if (busy.end < interval.end) next.push({ start: busy.end, end: interval.end });
    }
    result = next;
  }
  return result.filter((interval) => interval.start < interval.end);
}

export function clipToRange(start: Date, end: Date, rangeStart: Date, rangeEnd: Date): Interval | null {
  if (end <= rangeStart || start >= rangeEnd) return null;
  return {
    start: start < rangeStart ? rangeStart : start,
    end: end > rangeEnd ? rangeEnd : end,
  };
}

export function sumIntervals(intervals: Interval[]): number {
  return intervals.reduce(
    (sum, interval) => sum + Math.round((interval.end.getTime() - interval.start.getTime()) / 60000),
    0,
  );
}

export function ceilToSlot(minutes: number): number {
  return Math.max(SLOT_MINUTES, Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES);
}

export function roundUpToSlot(date: Date): Date {
  const rounded = new Date(date);
  rounded.setSeconds(0, 0);
  const minutes = rounded.getMinutes();
  const mod = minutes % SLOT_MINUTES;
  if (mod !== 0) rounded.setMinutes(minutes + (SLOT_MINUTES - mod));
  return rounded;
}

export function resolveWorkHours(
  user: { timezone: string | null; preferredDayStart: Date | null; preferredDayEnd: Date | null } | null,
): WorkHours | null {
  if (!user?.preferredDayStart || !user.preferredDayEnd) return null;

  const startHour = user.preferredDayStart.getUTCHours();
  const startMinute = user.preferredDayStart.getUTCMinutes();
  const endHour = user.preferredDayEnd.getUTCHours();
  const endMinute = user.preferredDayEnd.getUTCMinutes();
  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;

  if (endTotal <= startTotal) return null;

  return { startHour, startMinute, endHour, endMinute, timezone: user.timezone || 'UTC' };
}

function getZonedDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value),
    day: Number(parts.find((part) => part.type === 'day')?.value),
  };
}

function getZonedDateTimeParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === 'year')?.value),
    month: Number(parts.find((part) => part.type === 'month')?.value),
    day: Number(parts.find((part) => part.type === 'day')?.value),
    hour: Number(parts.find((part) => part.type === 'hour')?.value),
    minute: Number(parts.find((part) => part.type === 'minute')?.value),
    second: Number(parts.find((part) => part.type === 'second')?.value),
  };
}

function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = new Date(desiredUtc);

  for (let i = 0; i < 2; i++) {
    const actual = getZonedDateTimeParts(guess, timeZone);
    const actualUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second, 0);
    guess = new Date(guess.getTime() + (desiredUtc - actualUtc));
  }

  return guess;
}

function zonedDateKey(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function addUtcCalendarDay(parts: { year: number; month: number; day: number }) {
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1, 12, 0, 0, 0));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export function buildWorkHourWindows(from: Date, to: Date, workHours: WorkHours): Interval[] {
  const windows: Interval[] = [];
  let cursor = getZonedDateParts(from, workHours.timezone);
  const endKey = zonedDateKey(getZonedDateParts(to, workHours.timezone));

  while (zonedDateKey(cursor) <= endKey) {
    const start = zonedTimeToUtc(cursor.year, cursor.month, cursor.day, workHours.startHour, workHours.startMinute, workHours.timezone);
    const end = zonedTimeToUtc(cursor.year, cursor.month, cursor.day, workHours.endHour, workHours.endMinute, workHours.timezone);
    const clipped = clipToRange(start, end, from, to);
    if (clipped) windows.push(clipped);
    cursor = addUtcCalendarDay(cursor);
  }

  return normalizeIntervals(windows);
}

export function extractRuleValue(rule: string, key: string): string | null {
  const match = rule.split(';').find((part) => part.startsWith(`${key}=`));
  return match ? match.slice(key.length + 1) : null;
}

export function toByDay(date: Date): string {
  return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][date.getDay()];
}
