export interface User {
  id: string;
  name: string;
  email: string;
  timezone: string;
  avatarColor: string;
  theme: 'dark' | 'light';
  xp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalNow {
  date: string;
  time: string;
  dayOfWeek: number;
  hour: number;
  minute: number;
}

export interface HabitDay {
  date: string;
  completed: boolean;
  count: number;
  scheduled: boolean;
}

export interface Habit {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekdays' | 'weekends' | 'custom';
  targetDays: number[];
  targetCount: number;
  unit: string;
  reminderTime: string | null;
  archived: boolean;
  todayCount: number;
  completedToday: boolean;
  todayNote: string;
  scheduledToday: boolean;
  currentStreak: number;
  longestStreak: number;
  totalCompletions: number;
  last7Days: HabitDay[];
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface GoalMilestone {
  id: string;
  goalId: string;
  title: string;
  completed: boolean;
  dueDate: string | null;
  completedAt: string | null;
  sortOrder: number;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  category: string;
  color: string;
  targetDate: string | null;
  imageUrl: string | null;
  status: 'active' | 'completed' | 'paused';
  progress: number;
  milestones: GoalMilestone[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeCheckin {
  date: string;
  completed: boolean;
  note: string;
}

export interface Challenge {
  id: string;
  title: string;
  description: string;
  category: string;
  color: string;
  durationDays: number;
  startDate: string;
  endDate: string;
  imageUrl: string | null;
  status: 'active' | 'completed';
  reminderTime: string | null;
  checkedInToday: boolean;
  completedDays: number;
  currentStreak: number;
  longestStreak: number;
  progress: number;
  checkins: ChallengeCheckin[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface Reminder {
  id: string;
  title: string;
  description: string;
  category: 'habits' | 'goals' | 'challenges' | 'discipline';
  scheduledDate: string | null;
  scheduledTime: string;
  repeatType: 'once' | 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'custom';
  weekdays: number[];
  habitId: string | null;
  goalId: string | null;
  enabled: boolean;
  lastSentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  category: 'habits' | 'goals' | 'challenges' | 'discipline' | 'achievements';
  title: string;
  body: string;
  url: string;
  read: boolean;
  readAt: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  pushEnabled: boolean;
  habitsEnabled: boolean;
  goalsEnabled: boolean;
  challengesEnabled: boolean;
  disciplineEnabled: boolean;
  achievementsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  morningTime: string;
  eveningTime: string;
  weeklyReviewDay: number;
  weeklyReviewTime: string;
  updatedAt: string;
}

export interface Achievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  xp: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface DashboardData {
  localNow: LocalNow;
  timezone: string;
  stats: {
    totalHabits: number;
    scheduledToday: number;
    completedToday: number;
    completionRate: number;
    bestCurrentStreak: number;
    bestLongestStreak: number;
    totalCheckins: number;
    activeGoals: number;
    completedGoals: number;
    activeChallenges: number;
    unreadNotifications: number;
    achievementCount: number;
    level: number;
    currentLevelXp: number;
    nextLevelXp: number;
    xp: number;
  };
  habitsToday: Habit[];
  weeklyTrend: Array<{
    date: string;
    label: string;
    completed: number;
    scheduled: number;
    rate: number;
  }>;
  heatmap: Array<{ date: string; count: number }>;
  categories: Array<{ category: string; total: number; completedToday: number }>;
  activeGoals: Goal[];
  activeChallenges: Challenge[];
  upcomingReminders: Reminder[];
}

export interface HabitHistoryDay {
  day: number;
  date: string;
  dow: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface HabitHistoryRow {
  id: string;
  title: string;
  color: string;
  category: string;
  targetCount: number;
  unit: string;
  completedInMonth: number;
  monthRate: number;
  cells: Record<string, { completed: boolean; count: number; scheduled: boolean }>;
}

export interface HabitHistoryResponse {
  month: string;
  today: string;
  days: HabitHistoryDay[];
  habits: HabitHistoryRow[];
}

export type TodoPriority = 'urgent' | 'high' | 'medium' | 'low';

export interface TodoItem {
  id: string;
  title: string;
  description: string;
  priority: TodoPriority;
  category: string;
  dueDate: string | null;
  completed: boolean;
  completedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
