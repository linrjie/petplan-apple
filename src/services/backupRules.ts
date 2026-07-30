import type { Course, Task } from '../types/models';
import type { PetPlanBackup } from '../lib/database';
import { normalizeCourse } from './courseRules';
import { normalizeTask } from './taskRules';

export function assertValidBackup(backup: PetPlanBackup) {
  if (backup.version !== 4 || !backup.data) {
    throw new Error('备份文件格式不正确');
  }

  for (const key of ['courses', 'tasks', 'plans', 'achievements', 'feedbackEntries'] as const) {
    if (backup.data[key] && !Array.isArray(backup.data[key])) {
      throw new Error('备份文件格式不正确');
    }
  }
}

export function prepareRestoredCourse(course: Course): Course {
  return {
    ...normalizeCourse(course),
    notificationId: null,
  };
}

export function prepareRestoredTask(task: Task): Task {
  const normalized = normalizeTask(task);
  return {
    ...normalized,
    notificationId: null,
    overdueNotificationId: null,
    reminderConfig: {
      ...normalized.reminderConfig,
      notificationId: null,
      overdueNotificationId: null,
    },
  };
}
