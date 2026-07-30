import type { ReminderMode, ReminderStatus, Task, TaskStatus } from '../types/models';
import { formatDateKey } from '../utils/date';

export function taskStatusFromValue(value: unknown, completed: boolean): TaskStatus {
  if (value === 'todo' || value === 'in_progress' || value === 'completed' || value === 'deferred') {
    return value;
  }
  return completed ? 'completed' : 'todo';
}

export function isDailyTaskExpired(task: Pick<Task, 'repeatRule' | 'status' | 'completedAt'>, today = new Date()) {
  if (task.repeatRule !== 'daily' || task.status !== 'completed' || !task.completedAt) {
    return false;
  }
  return formatDateKey(new Date(task.completedAt)) !== formatDateKey(today);
}

export function normalizeReminderMinutes(value: unknown, fallback = 10) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) {
    return fallback;
  }
  return Math.min(1440, Math.max(1, Math.floor(minutes)));
}

export function normalizeReminderStatus(value: unknown, enabled: boolean): ReminderStatus {
  if (value === 'DEFAULT' || value === 'CUSTOM' || value === 'DISABLED') {
    return value;
  }
  return enabled ? 'DEFAULT' : 'DISABLED';
}

export function normalizeReminderMode(value: unknown): ReminderMode {
  return value === 'ALARM' ? 'ALARM' : 'NORMAL';
}

export function normalizePlannedTime(value: unknown) {
  if (value == null) {
    return null;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    return null;
  }

  return `${match[1]}:${match[2]}`;
}

export function normalizeDateKey(value: unknown) {
  if (value == null) {
    return null;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }

  return text;
}

export function normalizeTask(task: Task, today = new Date()): Task {
  const shouldResetDailyTask = isDailyTaskExpired(task, today);
  const completed = shouldResetDailyTask ? false : task.completed ?? task.status === 'completed';
  const status = shouldResetDailyTask ? 'todo' : taskStatusFromValue(task.status, completed);
  const plannedDate = normalizeDateKey(task.plannedDate) ?? normalizeDateKey(task.date) ?? formatDateKey(today);
  const rawPlannedTime = task.plannedTime === undefined ? task.time ?? task.reminderTime ?? null : task.plannedTime;
  const plannedTime = normalizePlannedTime(rawPlannedTime);
  const rawReminderEnabled = task.reminderConfig?.enabled ?? task.reminderEnabled ?? true;
  const reminderStatus = normalizeReminderStatus(task.reminderConfig?.status, plannedTime != null && rawReminderEnabled);
  const reminderEnabled = plannedTime != null && reminderStatus !== 'DISABLED';
  const reminderConfig = {
    enabled: reminderEnabled,
    status: plannedTime != null ? reminderStatus : 'DISABLED',
    mode: normalizeReminderMode(task.reminderConfig?.mode),
    minutesBefore: normalizeReminderMinutes(task.reminderConfig?.minutesBefore ?? task.reminderMinutesBefore),
    notificationId: task.reminderConfig?.notificationId ?? task.notificationId ?? null,
    overdueNotificationId: task.reminderConfig?.overdueNotificationId ?? task.overdueNotificationId ?? null,
  };

  return {
    ...task,
    status,
    plannedDate,
    plannedTime,
    date: plannedDate,
    time: null,
    reminderTime: null,
    reminderEnabled: reminderConfig.enabled,
    reminderMinutesBefore: reminderConfig.minutesBefore,
    notificationId: reminderConfig.notificationId,
    overdueNotificationId: reminderConfig.overdueNotificationId,
    repeatRule: task.repeatRule ?? null,
    reminderConfig,
    sourcePlanId: task.sourcePlanId ?? null,
    deferredFrom: task.deferredFrom ?? null,
    snoozedUntil: task.snoozedUntil ?? null,
    lastReminderAt: task.lastReminderAt ?? null,
    lastXpRewardDate: task.lastXpRewardDate ?? null,
    completed: status === 'completed',
    completedAt: shouldResetDailyTask ? null : status === 'completed' ? task.completedAt ?? today.toISOString() : task.completedAt ?? null,
  };
}

export function taskAppearsOnDate(task: Pick<Task, 'repeatRule' | 'plannedDate' | 'date'>, dateKey: string) {
  return task.repeatRule === 'daily' || (task.plannedDate ?? task.date) === dateKey;
}
