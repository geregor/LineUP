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

export type ScheduleRebuildResult = {
  rebuildId: string;
  updatedEntries: number;
  skippedTasks: number;
  overloadDays: string[];
  generatedRecommendations: number;
  strategy: 'priority' | 'break_optimized';
  slotMinutes: number;
  conflicts: string[];
};
