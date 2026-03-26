export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
};

export type User = {
  id: string;
  email: string;
  name: string;
  timezone: string;
  notificationsEnabled: boolean;
  preferredDayStart: string | null;
  preferredDayEnd: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthResponse = {
  user: User;
  tokens: AuthTokens;
};

export type SuccessResponse = {
  success: true;
};

export type GoogleCalendarStatus = {
  connected: boolean;
  googleEmail: string | null;
  calendarId: string | null;
  lastSyncedAt: string | null;
};

export type GoogleCalendarConnectUrl = {
  authUrl: string;
};

export type GoogleCalendarSyncResult = {
  created: number;
  updated: number;
  deleted: number;
  syncedAt: string;
};

export type Task = {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  deadline: string | null;
  preferredStart: string | null;
  durationMin: number;
  priority: number;
  complexity: number;
  status: string;
  isSplitAllowed: boolean;
  scheduledMinutes: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TimeBlock = {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  color: string | null;
  type: string;
  startTime: string;
  endTime: string;
  repeatRule: string | null;
  isFixed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ScheduleEntry = {
  id: string;
  entryType: string;
  taskId: string | null;
  timeBlockId: string | null;
  startTime: string;
  endTime: string;
  status: string;
  source: string;
  isLocked: boolean;
};

export type ScheduleEntryUpdateResult = {
  entry: ScheduleEntry;
};

export type ScheduleRebuildResult = {
  rebuildId: string;
  updatedEntries: number;
  skippedTasks: number;
  overloadDays: string[];
  generatedRecommendations: number;
  strategy: 'compress' | 'break_optimized';
  slotMinutes: number;
  conflicts: string[];
};

export type ScheduleSnapshot = {
  id: string;
  createdByAction: string;
  createdAt: string;
  itemsCount: number;
};

export type ScheduleSnapshotRestoreResult = {
  restoredSnapshotId: string;
  restoredEntries: number;
  createdAt: string;
};

export type AnalyticsPieSegment = {
  key: string;
  label: string;
  minutes: number;
  color: string;
};

export type AnalyticsDayBreakdown = {
  date: string;
  weekday: string;
  sleepMinutes: number;
  taskMinutes: number;
  occupiedMinutes: number;
  freeMinutes: number;
  personalWindowMinutes: number;
  loadIndex: number;
};

export type WeeklyAnalytics = {
  from: string;
  to: string;
  totalMinutes: number;
  sleepMinutes: number;
  taskMinutes: number;
  occupiedMinutes: number;
  freeMinutes: number;
  personalWindowMinutes: number;
  loadIndex: number;
  busiestDay: string;
  pie: AnalyticsPieSegment[];
  days: AnalyticsDayBreakdown[];
};
