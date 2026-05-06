import type { User } from '@prisma/client';

export function toUserResponse(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    timezone: user.timezone,
    notificationsEnabled: user.notificationsEnabled,
    notificationHoursBefore: user.notificationHoursBefore,
    preferredDayStart: user.preferredDayStart ? formatTime(user.preferredDayStart) : null,
    preferredDayEnd: user.preferredDayEnd ? formatTime(user.preferredDayEnd) : null,
    lastEodRescheduleDate: user.lastEodRescheduleDate ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function formatTime(d: Date): string {
  // Prisma returns Date for TIME columns; we serialize as HH:mm:ss
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

