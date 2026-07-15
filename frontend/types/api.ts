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

export type VerificationEmailSentResponse = {
  message: string;
  devVerifyUrl?: string;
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

export type GoogleCalendarImportResult = {
  imported: number;
  updated: number;
  skipped: number;
  skippedLineupEvents: number;
  skippedAllDay: number;
  completedPast: number;
  futureConflicts: number;
  syncedAt: string;
};

export type Tag = {
  id: string;
  userId: string;
  name: string;
  color: string;
};

export type Task = {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  deadline: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  durationMin: number;
  priority: number;
  complexity: number;
  status: string;
  isSplitAllowed: boolean;
  isOverdue: boolean;
  scheduledMinutes: number;
  repeatRule: string | null;
  completedAt: string | null;
  parentId: string | null;
  subtasksCount: number;
  completedSubtasksCount: number;
  tags: Pick<Tag, 'id' | 'name' | 'color'>[];
  createdAt: string;
  updatedAt: string;
};

export type TaskSubtask = {
  id: string;
  title: string;
  status: string;
  priority: number;
  completedAt: string | null;
};

export type TaskDependency = {
  id: string;
  dependsOnId: string;
  dependsOn: { id: string; title: string; status: string; priority: number };
};

export type TaskDetail = Task & {
  subtasks: TaskSubtask[];
  dependencies: TaskDependency[];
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
  availabilityMode: 'visual_only' | 'blocks_time' | 'allows_tasks';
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

export type ScheduleConflictReasonCode =
  | 'NO_FREE_SLOT'
  | 'DEADLINE_TOO_EARLY'
  | 'DURATION_TOO_LONG'
  | 'BLOCKED_BY_FIXED_TIME'
  | 'DEPENDENCY_NOT_DONE'
  | 'OUTSIDE_WORK_HOURS';

export type ScheduleConflictDetail = {
  taskId: string;
  taskTitle: string;
  durationMin: number;
  deadline: string | null;
  reasonCode: ScheduleConflictReasonCode;
  humanReason: string;
  possibleActions: string[];
};

export type PlanningImpact = {
  weekLoadBefore: number;
  weekLoadAfter: number;
  conflictsBefore: number;
  conflictsAfter: number;
  freeMinutesBefore: number;
  freeMinutesAfter: number;
  movedTasks: number;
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
  conflictDetails: ScheduleConflictDetail[];
  planningImpact: PlanningImpact;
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
  freeMinutesBefore: number;
  freeMinutesAfter: number;
};

export type RecommendationTaskPreview = {
  taskId: string;
  title: string;
  priority: number;
  durationMin: number;
  currentStart: string | null;
  currentEnd: string | null;
  proposedStart: string | null;
  proposedEnd: string | null;
};

export type Recommendation = {
  id: string;
  type: string;
  title: string;
  description: string;
  reason: string | null;
  priority: number;
  targetDate: string | null;
  status: boolean;
  createdAt: string;
  appliedAt: string | null;
  taskId: string | null;
  impact: RecommendationImpact;
  affectedTasks: RecommendationTaskPreview[];
};

export type TagStat = {
  tagId: string;
  name: string;
  color: string;
  total: number;
  completed: number;
};

export type TaskListResponse = {
  items: Task[];
  nextCursor: string | null;
  meta: { limit: number; total: number };
};

export type RecommendationListResponse = {
  items: Recommendation[];
};

export type RecommendationApplyResponse = {
  recommendation: Recommendation;
  appliedMutations: number;
  rollbackSnapshotId: string | null;
};

export type NotificationLog = {
  id: string;
  userId: string;
  relatedTaskId: string | null;
  relatedRecommendationId: string | null;
  channel: string;
  type: string;
  title: string;
  message: string;
  status: string;
  scheduledAt: string | null;
  readAt: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type NotificationListResponse = {
  items: NotificationLog[];
  unreadCount: number;
};
