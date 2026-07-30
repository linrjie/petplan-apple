export type PlanType = 'today' | 'week' | 'longTerm';
export type PlanStatus = 'active' | 'done';
export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'deferred';
export type ReminderStatus = 'DEFAULT' | 'CUSTOM' | 'DISABLED';
export type ReminderMode = 'NORMAL' | 'ALARM';
export type CourseImportSource = 'excel' | 'image' | 'pdf';
export type CourseImportReviewStatus = 'pending' | 'confirmed';
export type SuggestionSource = 'today' | 'profile';
export type CourseSourceTemplate = 'generic-header' | 'generic-grid' | 'lingnan-html-xls' | 'ocr-candidate' | 'manual';
export type CourseSource = 'IMPORT' | 'MANUAL';
export type CourseImportStatus = 'PENDING' | 'VALIDATED' | 'IMPORTED' | 'FAILED';

export interface CourseImportWarning {
  type: string;
  message: string;
}

export interface ReminderConfig {
  enabled: boolean;
  status: ReminderStatus;
  mode: ReminderMode;
  minutesBefore: number;
  notificationId?: string | null;
  overdueNotificationId?: string | null;
}

export interface AppSettings {
  defaultReminderMode: ReminderMode;
}

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  plannedDate: string;
  plannedTime?: string | null;
  date: string;
  time?: string | null;
  reminderTime?: string | null;
  reminderEnabled?: boolean;
  reminderMinutesBefore?: number | null;
  notificationId?: string | null;
  overdueNotificationId?: string | null;
  repeatRule?: string | null;
  reminderConfig: ReminderConfig;
  sourcePlanId?: string | null;
  deferredFrom?: string | null;
  snoozedUntil?: string | null;
  lastReminderAt?: string | null;
  lastXpRewardDate?: string | null;
  completed: boolean;
  completedAt?: string | null;
}

export interface Course {
  id: string;
  name: string;
  teacher?: string | null;
  location?: string | null;
  weekDay: number;
  startSection: number;
  endSection: number;
  startTime: string;
  endTime: string;
  startWeek: number;
  endWeek: number;
  color: string;
  reminderEnabled: boolean;
  reminderMinutesBefore: number;
  notificationId?: string | null;
  source?: CourseSource | CourseImportSource | 'manual' | null;
  importStatus?: CourseImportStatus | null;
  importBatchId?: string | null;
  isEdited: boolean;
  isConflict?: boolean;
  importWarnings?: CourseImportWarning[];
  sourceTemplate?: CourseSourceTemplate | null;
  rawText?: string | null;
  groupId?: string | null;
  isCandidate?: boolean;
  campus?: string | null;
  weekPattern?: string | null;
}

export interface CourseImportDraft {
  id: string;
  source: CourseImportSource;
  name: string;
  teacher?: string | null;
  location?: string | null;
  weekDay?: number | null;
  startSection?: number | null;
  endSection?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  startWeek?: number | null;
  endWeek?: number | null;
  color?: string | null;
  confidence?: number | null;
  needsReview: boolean;
  reviewStatus?: CourseImportReviewStatus;
  sourceImageUri?: string | null;
  ocrSummary?: string | null;
  sourceTemplate?: CourseSourceTemplate | null;
  rawText?: string | null;
  groupId?: string | null;
  isCandidate?: boolean;
  campus?: string | null;
  weekPattern?: string | null;
}

export interface Plan {
  id: string;
  type: PlanType;
  title: string;
  description?: string | null;
  relatedTaskIds: string[];
  status: PlanStatus;
}

export interface CompanionState {
  type: string;
  name: string;
  level: number;
  experience: number;
  streakDays: number;
  lastInteraction?: string | null;
}

export interface Achievement {
  id: string;
  type: string;
  condition: string;
  unlocked: boolean;
  unlockedTime?: string | null;
}

export interface SuggestionWidgetState {
  visible: boolean;
  source?: SuggestionSource;
}

export interface SchoolScheduleSection {
  section: number;
  startTime: string;
  endTime: string;
  period: 'morning' | 'afternoon' | 'evening';
}

export interface SchoolScheduleProfile {
  id: string;
  name: string;
  sections: SchoolScheduleSection[];
  updatedAt: string;
}

export interface StudyStats {
  weekTaskTotal: number;
  weekTaskCompleted: number;
  completionRate: number;
  streakDays: number;
  weeklyStudyHours: number;
  courseHours: number;
  taskHours: number;
  subjectHours: { subject: string; hours: number }[];
}

export interface FeedbackEntry {
  id: string;
  source?: SuggestionSource | null;
  content: string;
  diagnostics: string;
  createdAt: string;
  exportedAt?: string | null;
}

export interface ScheduleItem {
  id: string;
  kind: 'task' | 'course';
  title: string;
  time?: string | null;
  subtitle?: string | null;
  completed?: boolean;
  color?: string;
}
