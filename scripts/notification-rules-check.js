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

const { createTaskReminderPlan, taskReminderIsSchedulable } = require(path.join(
  root,
  'src/services/notificationRules.ts'
));
const notificationsSource = fs.readFileSync(path.join(root, 'src/services/notifications.ts'), 'utf8');

const failures = [];
const now = new Date('2026-07-28T10:00:00');
const baseTask = {
  id: 'task-notification-fixture',
  title: '写作业',
  status: 'todo',
  plannedDate: '2026-07-28',
  plannedTime: '20:30',
  date: '2026-07-28',
  time: '20:30',
  reminderTime: null,
  reminderEnabled: true,
  reminderMinutesBefore: 10,
  notificationId: null,
  overdueNotificationId: null,
  repeatRule: null,
  reminderConfig: {
    enabled: true,
    minutesBefore: 10,
    notificationId: null,
    overdueNotificationId: null,
  },
  deferredFrom: null,
  snoozedUntil: null,
  lastReminderAt: null,
  completed: false,
  completedAt: null,
};

const normalPlan = createTaskReminderPlan(baseTask, now);
if (!normalPlan?.beforeAt || !normalPlan?.dueAt || normalPlan.dailyBeforeTime || normalPlan.dailyDueTime) {
  failures.push('normal future task should create one-time before and due reminders');
}
if (normalPlan?.beforeAt?.getHours() !== 20 || normalPlan?.beforeAt?.getMinutes() !== 20) {
  failures.push('normal task before reminder should subtract reminder minutes');
}

const noTimePlan = createTaskReminderPlan({ ...baseTask, plannedTime: null, time: null }, now);
if (noTimePlan !== null) {
  failures.push('plannedTime null should not create a task reminder plan');
}
if (taskReminderIsSchedulable({ ...baseTask, plannedTime: null, time: null })) {
  failures.push('task without plannedTime should not be schedulable');
}

const invalidTimePlan = createTaskReminderPlan({ ...baseTask, plannedTime: '99:99', time: '99:99' }, now);
if (invalidTimePlan !== null || taskReminderIsSchedulable({ ...baseTask, plannedTime: '99:99', time: '99:99' })) {
  failures.push('invalid plannedTime should not schedule task reminders');
}

const invalidDatePlan = createTaskReminderPlan({ ...baseTask, plannedDate: '2026-02-31', date: 'bad-date' }, now);
if (invalidDatePlan !== null) {
  failures.push('invalid plannedDate should not schedule task reminders');
}

const disabledReminderTask = {
  ...baseTask,
  reminderEnabled: false,
  reminderConfig: {
    ...baseTask.reminderConfig,
    enabled: false,
  },
};
if (createTaskReminderPlan(disabledReminderTask, now) !== null) {
  failures.push('disabled reminder should not create a task reminder plan');
}
if (taskReminderIsSchedulable(disabledReminderTask)) {
  failures.push('disabled reminder should not be schedulable for snooze reminders');
}

const staleLegacyTimePlan = createTaskReminderPlan(
  { ...baseTask, plannedTime: null, time: '20:30', reminderTime: '20:30' },
  now
);
if (staleLegacyTimePlan !== null) {
  failures.push('legacy time fields should not schedule when plannedTime is null');
}

const completedPlan = createTaskReminderPlan({ ...baseTask, status: 'completed', completed: true }, now);
if (completedPlan !== null) {
  failures.push('completed task should not create a task reminder plan');
}

const pastPlan = createTaskReminderPlan({ ...baseTask, plannedTime: '09:00', time: '09:00' }, now);
if (!pastPlan || pastPlan.beforeAt !== null || pastPlan.dueAt !== null) {
  failures.push('past one-time task should not schedule stale date triggers');
}

const dailyPlan = createTaskReminderPlan({ ...baseTask, repeatRule: 'daily', plannedTime: '00:00', time: '00:00' }, now);
if (!dailyPlan?.dailyBeforeTime || !dailyPlan?.dailyDueTime || dailyPlan.beforeAt || dailyPlan.dueAt) {
  failures.push('daily task should create daily before and due trigger times');
}
if (dailyPlan?.dailyDueTime?.hour !== 0 || dailyPlan?.dailyDueTime?.minute !== 0) {
  failures.push('daily due trigger should preserve 00:00');
}
if (dailyPlan?.dailyBeforeTime?.hour !== 23 || dailyPlan?.dailyBeforeTime?.minute !== 50) {
  failures.push('daily before trigger should wrap 00:00 minus 10 minutes to 23:50');
}

const boundedMinutesPlan = createTaskReminderPlan(
  {
    ...baseTask,
    plannedDate: '2026-07-30',
    date: '2026-07-30',
    plannedTime: '20:30',
    reminderConfig: {
      ...baseTask.reminderConfig,
      minutesBefore: 2000,
    },
  },
  now
);
if (boundedMinutesPlan?.beforeMinutes !== 1440) {
  failures.push('reminder minutes should be bounded before scheduling notifications');
}

if (!notificationsSource.includes('Array.from(new Set([') || !notificationsSource.includes('Notifications.cancelScheduledNotificationAsync(id)')) {
  failures.push('cancelTaskReminders should deduplicate stored notification ids before cancelling');
}

if (failures.length) {
  console.error('PetPlan notification rules check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan notification rules check passed.');
