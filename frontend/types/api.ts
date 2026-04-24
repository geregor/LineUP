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
  notificationHoursBefore: number;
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

export type RecommendationImpact = {
  weekLoadBefore: number;
  weekLoadAfter: number;
  primaryDayDate: string | null;
  primaryDayLoadBefore: number | null;
  primaryDayLoadAfter: number | null;
  secondaryDayDate: string | null;
  secondaryDayLoadBefore: number | null;
  secondaryDayLoadAfter: number | null;
  conflictsBefore: number;
  conflictsAfter: number;
  movedMinutes: number;
  freedMinutes: number;
};

export type RecommendationTaskPreview = {
  taskId: string;
  title: string;
  priority: number;
  durationMin: number;
  currentStart: string | null;
  currentEnd: string | null;
};

export type Recommendation = {
  id: string;
  type: string;
  title: string;
  description: string;
  reason: string | null;
  priority: number;
  targetDate: string | null;
  isApplied: boolean;
  createdAt: string;
  appliedAt: string | null;
  impact: RecommendationImpact;
  affectedTasks: RecommendationTaskPreview[];
};

export type RecommendationListResponse = {
  items: Recommendation[];
};

export type RecommendationApplyResponse = {
  recommendation: Recommendation;
  appliedMutations: number;
};
