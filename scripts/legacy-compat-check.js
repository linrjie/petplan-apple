const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

require.extensions['.ts'] = (module, filename) => {
  const ts = require('typescript');
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
};

const { normalizeCourse } = require(path.join(root, 'src/services/courseRules.ts'));
const { normalizeTask } = require(path.join(root, 'src/services/taskRules.ts'));

const failures = [];
const databaseSource = fs.readFileSync(path.join(root, 'src/lib/database.ts'), 'utf8');

const legacyCourse = normalizeCourse({
  id: 'legacy-course',
  name: '高等数学',
  teacher: null,
  location: 'A101',
  weekDay: 1,
  startSection: 1,
  endSection: 2,
  startTime: '08:15',
  endTime: '09:55',
  startWeek: 1,
  endWeek: 16,
  color: '#DDF0FF',
  reminderEnabled: true,
  reminderMinutesBefore: 10,
  notificationId: 'old-course-id',
});
if (legacyCourse.source !== 'manual' || legacyCourse.sourceTemplate !== 'manual') {
  failures.push('legacy course should default source fields to manual');
}
if (legacyCourse.weekPattern !== '1-16') {
  failures.push('legacy course should derive weekPattern from start/end week');
}
if (legacyCourse.isCandidate !== false || legacyCourse.rawText !== null || legacyCourse.groupId !== null) {
  failures.push('legacy course optional import fields should receive stable defaults');
}

const editedCourseWithStaleWeekPattern = normalizeCourse({
  ...legacyCourse,
  id: 'edited-stale-week-pattern',
  startWeek: 3,
  endWeek: 8,
  weekPattern: '1-16',
});
if (editedCourseWithStaleWeekPattern.weekPattern !== '3-8') {
  failures.push('edited course should refresh stale weekPattern from current start/end week');
}

const legacyTaskWithTime = normalizeTask({
  id: 'legacy-task-with-time',
  title: '旧任务',
  status: 'todo',
  plannedDate: undefined,
  plannedTime: undefined,
  date: '2026-07-28',
  time: '20:30',
  reminderTime: null,
  reminderEnabled: true,
  reminderMinutesBefore: 15,
  notificationId: 'old-before',
  overdueNotificationId: 'old-due',
  repeatRule: null,
  reminderConfig: {
    enabled: true,
    minutesBefore: 15,
    notificationId: 'old-before',
    overdueNotificationId: 'old-due',
  },
  deferredFrom: undefined,
  snoozedUntil: undefined,
  lastReminderAt: undefined,
  completed: false,
  completedAt: undefined,
});
if (legacyTaskWithTime.plannedDate !== '2026-07-28' || legacyTaskWithTime.plannedTime !== '20:30') {
  failures.push('legacy task should map date/time to plannedDate/plannedTime');
}
if (legacyTaskWithTime.time !== null || legacyTaskWithTime.reminderTime !== null) {
  failures.push('legacy task normalization should clear old time fields after plannedTime migration');
}
if (!legacyTaskWithTime.reminderConfig.enabled || legacyTaskWithTime.reminderConfig.minutesBefore !== 15) {
  failures.push('legacy task reminder config should preserve enabled state and minutes');
}

const legacyTaskWithReminderTime = normalizeTask({
  ...legacyTaskWithTime,
  id: 'legacy-task-with-reminder-time',
  plannedTime: undefined,
  time: null,
  reminderTime: '08:05',
});
if (legacyTaskWithReminderTime.plannedTime !== '08:05') {
  failures.push('legacy task should fall back from reminderTime to plannedTime');
}

const legacyTaskWithoutTime = normalizeTask({
  ...legacyTaskWithTime,
  id: 'legacy-task-without-time',
  plannedTime: undefined,
  time: null,
  reminderTime: null,
  reminderEnabled: true,
});
if (legacyTaskWithoutTime.plannedTime !== null || legacyTaskWithoutTime.reminderConfig.enabled) {
  failures.push('legacy no-time task should normalize plannedTime to null and disable reminders');
}

if (!databaseSource.includes('plannedTime: row.planned_time ?? row.time ?? row.reminder_time')) {
  failures.push('database task mapping should fall back from reminder_time to plannedTime for unmigrated rows');
}
if (!databaseSource.includes('planned_time = COALESCE(time, reminder_time)')) {
  failures.push('database migration should backfill planned_time from legacy time or reminder_time');
}
if (!databaseSource.includes('UPDATE tasks SET time = NULL, reminder_time = NULL')) {
  failures.push('database migration should clear legacy task time fields after plannedTime migration');
}
if (!databaseSource.includes('parseJsonOrNull(row.reminder_config_json)')) {
  failures.push('database mapping should tolerate invalid task reminder JSON');
}
if (!databaseSource.includes('parseJsonOrFallback(row.related_task_ids, [])')) {
  failures.push('database mapping should tolerate invalid plan relation JSON');
}
if (!databaseSource.includes('parseJsonOrFallback(row.sections_json, [])')) {
  failures.push('database mapping should tolerate invalid schedule sections JSON');
}

if (failures.length) {
  console.error('PetPlan legacy compatibility check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan legacy compatibility check passed.');
