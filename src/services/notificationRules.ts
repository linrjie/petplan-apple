import type { ReminderMode, Task } from '../types/models';
import { normalizeDateKey, normalizePlannedTime, normalizeReminderMinutes, normalizeReminderMode, normalizeReminderStatus } from './taskRules';
import { formatDateKey } from '../utils/date';

export interface TaskReminderPlan {
  mode: ReminderMode;
  beforeMinutes: number;
  beforeAt: Date | null;
  dueAt: Date | null;
  dailyBeforeTime: { hour: number; minute: number } | null;
  dailyDueTime: { hour: number; minute: number } | null;
}

export function effectiveReminderMode(
  task: Pick<Task, 'reminderConfig'>,
  defaultReminderMode: ReminderMode = 'NORMAL'
): ReminderMode {
  const status = normalizeReminderStatus(task.reminderConfig?.status, task.reminderConfig?.enabled ?? false);
  if (status === 'CUSTOM') {
    return normalizeReminderMode(task.reminderConfig?.mode);
  }
  return defaultReminderMode;
}

export function taskReminderIsSchedulable(
  task: Pick<
    Task,
    | 'plannedTime'
    | 'status'
    | 'completed'
    | 'reminderConfig'
    | 'reminderEnabled'
    | 'reminderMinutesBefore'
    | 'notificationId'
    | 'overdueNotificationId'
  >
) {
  const plannedTime = normalizePlannedTime(task.plannedTime);
  const reminderConfig = task.reminderConfig ?? {
    enabled: task.reminderEnabled ?? plannedTime != null,
    status: task.reminderEnabled === false ? 'DISABLED' : 'DEFAULT',
    mode: 'NORMAL',
    minutesBefore: task.reminderMinutesBefore ?? 10,
    notificationId: task.notificationId ?? null,
    overdueNotificationId: task.overdueNotificationId ?? null,
  };

  const status = normalizeReminderStatus(reminderConfig.status, reminderConfig.enabled);
  return plannedTime != null && status !== 'DISABLED' && task.status !== 'completed' && !task.completed;
}

function addMinutesToDate(date: Date, minutes: number) {
  const next = new Date(date);
  next.setMinutes(next.getMinutes() + minutes);
  return next;
}

function taskDateTime(task: Pick<Task, 'date' | 'plannedDate' | 'plannedTime' | 'repeatRule'>, today = new Date()) {
  const time = normalizePlannedTime(task.plannedTime);
  if (time == null) {
    return null;
  }

  const dateKey =
    task.repeatRule === 'daily'
      ? formatDateKey(today)
      : normalizeDateKey(task.plannedDate) ?? normalizeDateKey(task.date);
  if (!dateKey) {
    return null;
  }
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (!year || !month || !day || Number.isNaN(hour) || Number.isNaN(minute)) {
    return null;
  }

  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

function timeParts(date: Date) {
  return {
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

export function createTaskReminderPlan(
  task: Task,
  now = new Date(),
  defaultReminderMode: ReminderMode = 'NORMAL'
): TaskReminderPlan | null {
  const reminderConfig = task.reminderConfig ?? {
    enabled: task.reminderEnabled ?? task.plannedTime != null,
    status: task.reminderEnabled === false ? 'DISABLED' : 'DEFAULT',
    mode: 'NORMAL',
    minutesBefore: task.reminderMinutesBefore ?? 10,
    notificationId: task.notificationId ?? null,
    overdueNotificationId: task.overdueNotificationId ?? null,
  };

  if (!taskReminderIsSchedulable(task)) {
    return null;
  }

  const dueAt = taskDateTime(task, now);
  if (!dueAt) {
    return null;
  }

  const beforeMinutes = normalizeReminderMinutes(reminderConfig.minutesBefore);
  const beforeAt = addMinutesToDate(dueAt, -beforeMinutes);
  if (task.repeatRule === 'daily') {
    return {
      mode: effectiveReminderMode(task, defaultReminderMode),
      beforeMinutes,
      beforeAt: null,
      dueAt: null,
      dailyBeforeTime: timeParts(beforeAt),
      dailyDueTime: timeParts(dueAt),
    };
  }

  return {
    mode: effectiveReminderMode(task, defaultReminderMode),
    beforeMinutes,
    beforeAt: beforeAt.getTime() > now.getTime() ? beforeAt : null,
    dueAt: dueAt.getTime() > now.getTime() ? dueAt : null,
    dailyBeforeTime: null,
    dailyDueTime: null,
  };
}
