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

const { normalizeDateKey, normalizePlannedTime, normalizeReminderMinutes, normalizeTask, taskAppearsOnDate } = require(path.join(
  root,
  'src/services/taskRules.ts'
));
const appContextSource = fs.readFileSync(path.join(root, 'src/context/AppContext.tsx'), 'utf8');
const databaseSource = fs.readFileSync(path.join(root, 'src/lib/database.ts'), 'utf8');

const baseTask = {
  id: 'task-rules-fixture',
  title: '每天背单词',
  status: 'completed',
  plannedDate: '2026-07-27',
  plannedTime: '08:05',
  date: '2026-07-27',
  time: '08:05',
  reminderTime: null,
  reminderEnabled: true,
  reminderMinutesBefore: 10,
  notificationId: 'old-before',
  overdueNotificationId: 'old-due',
  repeatRule: 'daily',
  reminderConfig: {
    enabled: true,
    minutesBefore: 10,
    notificationId: 'old-before',
    overdueNotificationId: 'old-due',
  },
  deferredFrom: null,
  snoozedUntil: null,
  lastReminderAt: null,
  completed: true,
  completedAt: '2026-07-27T12:00:00',
};

const failures = [];
const nextDayDaily = normalizeTask(baseTask, new Date('2026-07-28T08:00:00'));
if (nextDayDaily.status !== 'todo' || nextDayDaily.completed || nextDayDaily.completedAt !== null) {
  failures.push('daily task should reset to todo on the next day');
}
if (!taskAppearsOnDate(nextDayDaily, '2026-07-28')) {
  failures.push('daily task should appear on every date');
}

const sameDayDaily = normalizeTask(baseTask, new Date('2026-07-27T18:00:00'));
if (sameDayDaily.status !== 'completed' || !sameDayDaily.completed) {
  failures.push('daily task should stay completed on the completed day');
}

const tomorrowTask = normalizeTask({
  ...baseTask,
  id: 'tomorrow-fixture',
  status: 'todo',
  completed: false,
  completedAt: null,
  repeatRule: null,
  plannedDate: '2026-07-28',
  date: '2026-07-28',
});
if (taskAppearsOnDate(tomorrowTask, '2026-07-27')) {
  failures.push('normal tomorrow task should not appear today');
}
if (!taskAppearsOnDate(tomorrowTask, '2026-07-28')) {
  failures.push('normal tomorrow task should appear tomorrow');
}
if (tomorrowTask.plannedTime !== '08:05' || tomorrowTask.time !== null || tomorrowTask.reminderTime !== null) {
  failures.push('normalized V4 task should store time only in plannedTime');
}

const planChildTask = normalizeTask({
  ...tomorrowTask,
  id: 'plan-child-fixture',
  sourcePlanId: 'plan-a',
});
if (planChildTask.sourcePlanId !== 'plan-a') {
  failures.push('normalized V4 task should preserve sourcePlanId for plan children');
}

const invalidDateTask = normalizeTask(
  {
    ...tomorrowTask,
    id: 'invalid-date-fixture',
    plannedDate: '2026-02-31',
    date: '2026-07-30',
  },
  new Date('2026-07-28T08:00:00')
);
if (invalidDateTask.plannedDate !== '2026-07-30' || invalidDateTask.date !== '2026-07-30') {
  failures.push('invalid plannedDate should fall back to a valid task date');
}
if (normalizeDateKey('2026-02-31') !== null || normalizeDateKey('2026-07-28') !== '2026-07-28') {
  failures.push('plannedDate should stay strict YYYY-MM-DD with a real calendar date');
}

const invalidTimeTask = normalizeTask({
  ...tomorrowTask,
  id: 'invalid-time-fixture',
  plannedTime: '99:99',
  reminderEnabled: true,
  reminderConfig: {
    ...tomorrowTask.reminderConfig,
    enabled: true,
  },
});
if (invalidTimeTask.plannedTime !== null || invalidTimeTask.reminderConfig.enabled) {
  failures.push('invalid plannedTime should normalize to null and disable reminders');
}
if (normalizePlannedTime('00:00') !== '00:00' || normalizePlannedTime('20:30') !== '20:30' || normalizePlannedTime('9:00') !== null) {
  failures.push('plannedTime should stay strict HH:mm');
}

const noTimeTask = normalizeTask({
  ...tomorrowTask,
  id: 'no-time-fixture',
  plannedTime: null,
  time: '20:30',
  reminderTime: '20:30',
  reminderEnabled: true,
  reminderConfig: {
    enabled: true,
    minutesBefore: 10,
    notificationId: 'stale-before',
    overdueNotificationId: 'stale-due',
  },
});
if (noTimeTask.plannedTime !== null || noTimeTask.reminderConfig.enabled) {
  failures.push('plannedTime null should disable task reminders during normalization without legacy fallback');
}

const invalidMinutesTask = normalizeTask({
  ...tomorrowTask,
  id: 'invalid-minutes-fixture',
  reminderConfig: {
    ...tomorrowTask.reminderConfig,
    minutesBefore: -5,
  },
});
if (invalidMinutesTask.reminderConfig.minutesBefore !== 1) {
  failures.push('negative reminder minutes should clamp to the minimum supported value');
}
if (normalizeReminderMinutes('2.8') !== 2 || normalizeReminderMinutes('bad') !== 10 || normalizeReminderMinutes(2000) !== 1440) {
  failures.push('reminder minutes should normalize to a bounded positive integer');
}

if (!appContextSource.includes('function taskReminderEnabled(plannedTime: string | null')) {
  failures.push('AppContext should centralize plannedTime-aware reminder enablement');
}
if (!appContextSource.includes("return plannedTime != null && (task.reminderConfig?.status !== 'DISABLED')")) {
  failures.push('AppContext reminder enablement should require plannedTime');
}
if (!appContextSource.includes('const reminderEnabled = taskReminderEnabled(plannedTime')) {
  failures.push('addTask/updateTask should use plannedTime-aware reminder enablement');
}
if (!appContextSource.includes('normalizeReminderMinutes(task.reminderConfig.minutesBefore ?? task.reminderMinutesBefore)')) {
  failures.push('updateTask should prefer reminderConfig minutes over legacy reminderMinutesBefore');
}
if (!appContextSource.includes('const normalizedTask = normalizeTask(nextTask)') || !appContextSource.includes('scheduleTaskReminders(normalizedTask')) {
  failures.push('AppContext should normalize tasks before scheduling task reminders');
}
if (!appContextSource.includes('normalizeReminderMinutes(task.reminderMinutesBefore')) {
  failures.push('AppContext should normalize reminder minutes before saving tasks');
}
if (!databaseSource.includes('const normalized = normalizeTask(task)')) {
  failures.push('database saveTask should normalize tasks before persistence');
}
if (!databaseSource.includes('normalized.plannedTime ?? null') || !databaseSource.includes('normalized.time ?? null') || !databaseSource.includes('normalized.reminderTime ?? null')) {
  failures.push('database saveTask should persist normalized plannedTime and cleared legacy time fields');
}
if (!databaseSource.includes('normalized.sourcePlanId ?? null')) {
  failures.push('database saveTask should persist sourcePlanId for plan children');
}

if (failures.length) {
  console.error('PetPlan task rules check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan task rules check passed.');
