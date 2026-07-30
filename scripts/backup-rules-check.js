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

const { assertValidBackup, prepareRestoredCourse, prepareRestoredTask } = require(path.join(root, 'src/services/backupRules.ts'));
const { normalizeScheduleProfile } = require(path.join(root, 'src/services/courseRules.ts'));
const { normalizePlan } = require(path.join(root, 'src/services/planRules.ts'));

const failures = [];
const contextSource = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');

const validBackup = {
  version: 4,
  exportedAt: '2026-07-28T00:00:00',
  data: {
    courses: [],
    tasks: [],
    plans: [],
    companion: null,
    achievements: [],
    scheduleProfile: null,
    feedbackEntries: [],
  },
};

try {
  assertValidBackup(validBackup);
} catch (error) {
  failures.push('valid V4 backup should pass validation');
}

try {
  assertValidBackup({ ...validBackup, version: 3 });
  failures.push('non-V4 backup should be rejected');
} catch {}

try {
  assertValidBackup({ ...validBackup, data: { ...validBackup.data, tasks: {} } });
  failures.push('backup with non-array tasks should be rejected');
} catch {}

const restoredCourse = prepareRestoredCourse({
  id: 'course-a',
  name: '大学英语',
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
  notificationId: 'old-course-notification',
});
if (restoredCourse.notificationId !== null) {
  failures.push('restored course should clear old notification id');
}

const restoredInvalidCourse = prepareRestoredCourse({
  ...restoredCourse,
  id: 'course-invalid',
  weekDay: 9,
  startSection: 0,
  endSection: 99,
  startTime: '99:99',
  endTime: 'bad',
  startWeek: 0,
  endWeek: -1,
  reminderMinutesBefore: 'bad',
  notificationId: 'stale-course-notification',
});
if (
  restoredInvalidCourse.weekDay !== 1 ||
  restoredInvalidCourse.startSection !== 1 ||
  restoredInvalidCourse.endSection !== 1 ||
  restoredInvalidCourse.startTime !== '08:10' ||
  restoredInvalidCourse.endTime !== '08:50'
) {
  failures.push('restored invalid course should fall back to safe schedule fields');
}
if (restoredInvalidCourse.reminderMinutesBefore !== 10 || restoredInvalidCourse.notificationId !== null) {
  failures.push('restored invalid course should normalize reminder minutes and clear stale notification id');
}

const restoredReversedTimeCourse = prepareRestoredCourse({
  ...restoredCourse,
  id: 'course-reversed-time',
  startSection: 7,
  endSection: 8,
  startTime: '17:20',
  endTime: '15:50',
});
if (restoredReversedTimeCourse.startTime !== '15:50' || restoredReversedTimeCourse.endTime !== '17:20') {
  failures.push('restored reversed course time range should fall back to section times');
}

const restoredInvalidSchedule = normalizeScheduleProfile({
  id: 'default',
  name: 'broken schedule',
  sections: [
    { section: 1, startTime: '99:99', endTime: 'bad', period: 'morning' },
    { section: 2, startTime: '9:40', endTime: '09:00', period: 'morning' },
    { section: 3, startTime: '9:00', endTime: '09:40', period: 'night' },
  ],
  updatedAt: '2026-07-28T00:00:00',
});
if (restoredInvalidSchedule.sections.length !== 12) {
  failures.push('restored schedule profile should keep the complete 12-section shape');
}
if (
  restoredInvalidSchedule.sections[0].startTime !== '08:10' ||
  restoredInvalidSchedule.sections[0].endTime !== '08:50' ||
  restoredInvalidSchedule.sections[1].startTime !== '09:00' ||
  restoredInvalidSchedule.sections[1].endTime !== '09:40' ||
  restoredInvalidSchedule.sections[2].startTime !== '09:00' ||
  restoredInvalidSchedule.sections[2].endTime !== '09:40' ||
  restoredInvalidSchedule.sections[2].period !== 'morning'
) {
  failures.push('restored schedule profile should normalize or fall back invalid section times');
}
if (restoredInvalidSchedule.sections.some((section) => !['morning', 'afternoon', 'evening'].includes(section.period))) {
  failures.push('restored schedule profile should normalize invalid section periods');
}

const restoredMalformedSchedule = normalizeScheduleProfile({
  id: 'default',
  name: 'malformed schedule',
  sections: {},
  updatedAt: '2026-07-28T00:00:00',
});
if (
  restoredMalformedSchedule.sections.length !== 12 ||
  restoredMalformedSchedule.sections[0].startTime !== '08:10' ||
  restoredMalformedSchedule.sections[11].endTime !== '22:10'
) {
  failures.push('restored malformed schedule profile should fall back to default sections');
}

const restoredNonObjectSchedule = normalizeScheduleProfile('bad-schedule-profile');
if (
  restoredNonObjectSchedule.id !== 'default' ||
  restoredNonObjectSchedule.sections.length !== 12 ||
  restoredNonObjectSchedule.sections[0].startTime !== '08:10'
) {
  failures.push('restored non-object schedule profile should fall back to default profile');
}

const restoredInvalidPlan = normalizePlan({
  id: 'plan-invalid',
  type: 'broken',
  title: '',
  description: '  ',
  relatedTaskIds: [' task-a ', 'task-a', '', null, 'task-b '],
  status: 'archived',
});
if (
  restoredInvalidPlan.type !== 'week' ||
  restoredInvalidPlan.status !== 'active' ||
  restoredInvalidPlan.title !== '未命名计划' ||
  restoredInvalidPlan.description !== null ||
  restoredInvalidPlan.relatedTaskIds.join(',') !== 'task-a,task-b'
) {
  failures.push('restored invalid plan should normalize type status title and related task ids');
}

const restoredTask = prepareRestoredTask({
  id: 'task-a',
  title: '背单词',
  status: 'todo',
  plannedDate: '2026-07-28',
  plannedTime: '08:05',
  date: '2026-07-28',
  time: '08:05',
  reminderTime: null,
  reminderEnabled: true,
  reminderMinutesBefore: 10,
  notificationId: 'old-before',
  overdueNotificationId: 'old-due',
  repeatRule: null,
  reminderConfig: {
    enabled: true,
    minutesBefore: 10,
    notificationId: 'old-before',
    overdueNotificationId: 'old-due',
  },
  sourcePlanId: 'plan-a',
  deferredFrom: null,
  snoozedUntil: null,
  lastReminderAt: null,
  completed: false,
  completedAt: null,
});
if (restoredTask.notificationId !== null || restoredTask.overdueNotificationId !== null) {
  failures.push('restored task should clear old notification ids');
}
if (restoredTask.reminderConfig.notificationId !== null || restoredTask.reminderConfig.overdueNotificationId !== null) {
  failures.push('restored task reminder config should clear old notification ids');
}
if (restoredTask.sourcePlanId !== 'plan-a') {
  failures.push('restored task should preserve source plan id for plan-generated children');
}

const noTimeTask = prepareRestoredTask({
  ...restoredTask,
  id: 'task-no-time',
  plannedTime: null,
  time: null,
  reminderEnabled: true,
  reminderConfig: {
    enabled: true,
    minutesBefore: 10,
    notificationId: 'stale-before',
    overdueNotificationId: 'stale-due',
  },
});
if (noTimeTask.reminderConfig.enabled) {
  failures.push('restored no-time task should disable reminder config');
}

const cancelAllStart = contextSource.indexOf('async function cancelAllReminders');
const cancelAllEnd = contextSource.indexOf('async function exportBackup');
const cancelAllBody = cancelAllStart >= 0 && cancelAllEnd > cancelAllStart ? contextSource.slice(cancelAllStart, cancelAllEnd) : '';
if (!cancelAllBody.includes('cancelTaskReminders(task)') || !cancelAllBody.includes('cancelCourseReminder(notificationId)')) {
  failures.push('restore and clear should cancel both task and course reminders before replacing data');
}
if (!cancelAllBody.includes('const courseNotificationIds = Array.from') || !cancelAllBody.includes('new Set(courses.map((course) => course.notificationId)')) {
  failures.push('restore and clear should deduplicate course reminder ids before bulk cancellation');
}

const restoreStart = contextSource.indexOf('async function restoreBackup');
const restoreEnd = contextSource.indexOf('async function clearAllData');
const restoreBody = restoreStart >= 0 && restoreEnd > restoreStart ? contextSource.slice(restoreStart, restoreEnd) : '';
if (
  restoreBody.indexOf('await cancelAllReminders()') < 0 ||
  restoreBody.indexOf('await cancelAllReminders()') > restoreBody.indexOf('await restoreLocalData(backup)')
) {
  failures.push('restore backup should cancel existing reminders before restoring data');
}

const clearStart = contextSource.indexOf('async function clearAllData');
const clearEnd = contextSource.indexOf('const value = useMemo');
const clearBody = clearStart >= 0 && clearEnd > clearStart ? contextSource.slice(clearStart, clearEnd) : '';
if (
  clearBody.indexOf('await cancelAllReminders()') < 0 ||
  clearBody.indexOf('await cancelAllReminders()') > clearBody.indexOf('await clearLocalData()')
) {
  failures.push('clear data should cancel existing reminders before deleting local data');
}

if (failures.length) {
  console.error('PetPlan backup rules check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan backup rules check passed.');
