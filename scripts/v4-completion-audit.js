const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'android');
const reportPath = path.join(dist, 'PetPlan-v4-completion-audit.json');

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function exists(file) {
  return fs.existsSync(path.join(root, file));
}

function includesAll(file, needles) {
  const text = read(file);
  return needles.filter((needle) => !text.includes(needle));
}

function localRequirement(id, title, evidence) {
  const missing = [];
  for (const item of evidence) {
    if (item.type === 'file') {
      if (!exists(item.file)) {
        missing.push(`${item.file} missing`);
      }
    } else if (item.type === 'contains') {
      if (!exists(item.file)) {
        missing.push(`${item.file} missing`);
      } else {
        for (const needle of includesAll(item.file, item.needles)) {
          missing.push(`${item.file} missing "${needle}"`);
        }
      }
    } else if (item.type === 'script') {
      const packageJson = JSON.parse(read('package.json'));
      if (!packageJson.scripts?.[item.name]) {
        missing.push(`package.json missing script "${item.name}"`);
      }
    }
  }

  return {
    id,
    title,
    status: missing.length ? 'missing_evidence' : 'verified',
    missing,
    evidence,
  };
}

const releaseAudit = exists('dist/android/PetPlan-v4-release-audit.json')
  ? JSON.parse(read('dist/android/PetPlan-v4-release-audit.json'))
  : null;

function parseKeyValueReport(file) {
  if (!exists(file)) {
    return null;
  }

  const lines = read(file).split(/\r?\n/);
  const record = {};
  let currentKey = null;
  for (const line of lines) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/);
    if (match) {
      currentKey = match[1];
      record[currentKey] = match[2];
    } else if (currentKey && line.trim()) {
      record[currentKey] = `${record[currentKey]}\n${line}`;
    }
  }

  return record;
}

const androidDeviceReportPath = 'dist/android/PetPlan-v4-android-device-state-report.txt';
const androidDeviceReport = parseKeyValueReport(androidDeviceReportPath);

const requirements = [
  localRequirement('scope-stability', 'V4 keeps the scope closed and versioned as a factory release', [
    { type: 'contains', file: 'package.json', needles: ['"version": "4.0.0"', '"check:factory-local:v4"', '"check:factory:v4"', '"audit:release:v4"'] },
    { type: 'contains', file: 'app.json', needles: ['"version": "4.0.0"', '"versionCode": 4'] },
    { type: 'contains', file: 'docs/petplan-v4-current-boundary.md', needles: ['check:factory-local:v4', 'PETPLAN_SKIP_ADB_PUSH=1', 'releaseReady: false'] },
    { type: 'contains', file: 'docs/petplan-v4-manual-acceptance.md', needles: ['notification shade', 'lock screen', '来自：导数', 'Unknown encoding: gb18030', '待确认', 'releaseReady: false'] },
    { type: 'contains', file: 'docs/petplan-v4-release-notes.md', needles: ['4.0.0', '云同步', '重型 AI', '不重做任务时间结构', 'sourcePlanId'] },
  ]),
  localRequirement('task-loop', 'Task lifecycle supports create, edit, delete, complete, defer, snooze, daily reset, and history', [
    { type: 'contains', file: 'src/screens/TodayScreen.tsx', needles: ['addTask', 'updateTask', 'removeTask', 'toggleTask', 'completeTask', 'deferTask', 'snoozeTask', 'historyTasks', 'confirmRemoveTask'] },
    { type: 'contains', file: 'src/services/taskRules.ts', needles: ['isDailyTaskExpired', 'normalizeTask', 'taskAppearsOnDate', 'plannedTime != null'] },
    { type: 'contains', file: 'src/lib/database.ts', needles: ['const normalized = normalizeTask(task)', 'normalized.plannedTime ?? null', 'normalized.time ?? null', 'normalized.reminderTime ?? null'] },
    { type: 'contains', file: 'scripts/task-rules-check.js', needles: ['daily task should reset to todo on the next day', 'plannedTime null should disable task reminders', 'normalized V4 task should store time only in plannedTime', 'normalized V4 task should preserve sourcePlanId for plan children', 'database saveTask should normalize tasks before persistence', 'database saveTask should persist normalized plannedTime and cleared legacy time fields'] },
    { type: 'script', name: 'check:task-rules:v4' },
  ]),
  localRequirement('today-panel', 'Today screen is the main execution panel with tomorrow, daily, keyboard, time, and visible save flows', [
    { type: 'contains', file: 'src/screens/TodayScreen.tsx', needles: ['KeyboardAvoidingView', 'DateTimePickerAndroid.open', "type TaskDateMode = 'today' | 'tomorrow' | 'daily'", 'tomorrowTasks', 'historyTasks', 'taskAppearsOnDate(task, todayKey)'] },
    { type: 'contains', file: 'scripts/smoke-android-time-v4.ps1', needles: ['Assert-InstalledPetPlanApkMatches', 'material_timepicker_ok_button', 'SavedPlannedTime'] },
    { type: 'script', name: 'smoke:android:time:v4' },
    { type: 'script', name: 'smoke:android:midnight:v4' },
  ]),
  localRequirement('course-import', 'Course import keeps the GB18030 xls preview and confirmation path stable', [
    { type: 'contains', file: 'src/services/htmlSpreadsheetImport.ts', needles: ["iconv.decode(bytes, 'gb18030')", 'parseLingnanHtmlSchedule(html)'] },
    { type: 'contains', file: 'src/services/courseRules.ts', needles: ['normalizeCourseTimeRange(course.startTime, course.endTime)', 'fallbackTimeRange'] },
    { type: 'contains', file: 'src/services/courseImport.ts', needles: ['parseHtmlSpreadsheetCourses', 'parseCourseFileBytes', "'application/pdf'", '请改用图片识别', 'draftIsConfirmed', 'courseImportBlockReason', 'updateDraftFromEditedCourse', 'removeDraftsById', 'isCandidate: false'] },
    { type: 'contains', file: 'src/screens/CourseCalendarScreen.tsx', needles: ['startFileImport', '文件导入', '.xls、.xlsx、.html、.csv 或文字型 .pdf', 'confirmImport', 'courseImportBlockReason(drafts)', 'draftIsConfirmed', 'OCR 原文摘要', 'reviewStatus', 'needsCorrection', 'removeDraftsById(current, idsToDelete)', 'removeDraftsById(current, [draft.id])'] },
    { type: 'contains', file: 'scripts/course-import-fixture-check.js', needles: ['generic UTF-8 .html table import should produce preview drafts', '.xlsx import should produce preview drafts through the file import path', 'text PDF import should produce pdf preview drafts', 'text PDF preview drafts should preserve parsed course fields', 'scanned/image PDF should ask the user to use image recognition', 'direct import should allow complete OCR drafts and leave optimization for the course page', 'final import should block incomplete drafts before checking confirmation state', 'direct import should allow complete and confirmed course drafts', 'preview draft deletion should remove only selected draft ids', 'editing and saving an OCR draft should automatically confirm it', 'editing and saving an OCR draft should preserve original OCR evidence', 'course draft conversion should ignore reversed custom times and use section times', 'confirmed import drafts should become saved courses rather than preview candidates'] },
    { type: 'contains', file: 'scripts/prepare-android-course-fixture-v4.js', needles: ['PetPlan-v4-lingnan-gb18030-fixture.xls', 'AdbPush'] },
    { type: 'file', file: 'dist/android/PetPlan-v4-course-fixture-report.txt' },
    { type: 'script', name: 'check:course-import:v4' },
    { type: 'script', name: 'smoke:android:course-import:v4' },
  ]),
  localRequirement('notification-closure', 'Notifications cancel old reminders and reschedule by current plannedTime rules', [
    { type: 'contains', file: 'src/services/notificationRules.ts', needles: ['taskReminderIsSchedulable', 'createTaskReminderPlan', 'plannedTime != null', "task.repeatRule === 'daily'", 'dailyBeforeTime', 'dailyDueTime'] },
    { type: 'contains', file: 'src/services/notifications.ts', needles: ['scheduleTaskReminders', 'scheduleTaskSnoozeReminder', 'cancelTaskReminders', 'Array.from(new Set([', "type: 'task-due'", "type: 'task-snooze'"] },
    { type: 'contains', file: 'scripts/v4-regression-check.js', needles: ['updateTask should cancel old task reminders before normalizing and rescheduling current task data', 'removeTask should cancel old task reminders before deleting the task', 'deferTask should cancel old task reminders before rescheduling the deferred task'] },
    {
      type: 'contains',
      file: 'src/context/AppContext.tsx',
      needles: [
        'cancelTaskReminders(task)',
        'scheduleTaskReminders(normalizedTask',
        'scheduleTaskSnoozeReminder(normalizedTask, snoozedUntil',
        'async function cancelAllReminders',
        'const courseNotificationIds = Array.from',
      ],
    },
    { type: 'contains', file: 'scripts/notification-rules-check.js', needles: ['plannedTime null should not create a task reminder plan', 'disabled reminder should not be schedulable for snooze reminders', 'normal future task should create one-time before and due reminders', 'cancelTaskReminders should deduplicate stored notification ids before cancelling'] },
    { type: 'script', name: 'check:notification-rules:v4' },
  ]),
  localRequirement('plan-system', 'Plan system organizes goals with a manual task list and live related task progress', [
    { type: 'contains', file: 'src/screens/PlanScreen.tsx', needles: ['任务列表', '添加任务', 'DateTimePickerAndroid.open', 'plannedTime: null', 'createPlanDraftId', 'sourcePlanId: planId', 'addTask', 'updateTask', 'relatedTasksForPlan', 'planProgress', 'confirmRemovePlan', 'removedGeneratedTaskIdsToDelete', 'manuallyLinkedTasks'] },
    { type: 'contains', file: 'src/screens/TodayScreen.tsx', needles: ['taskSourceTitle', '来自：', 'deferTask', 'removeTask'] },
    { type: 'contains', file: 'src/screens/PlanScreen.tsx', needles: ['reminderEnabled: boolean', 'Switch', 'const reminderEnabled = plannedTime != null && draft.reminderEnabled'] },
    { type: 'contains', file: 'src/context/AppContext.tsx', needles: ['cancelTaskReminders(task)', 'deleteTaskFromDb(task.id)', 'await refresh()'] },
    { type: 'contains', file: 'src/services/planRules.ts', needles: ['relatedTasksForPlan', 'planProgress', 'removeTaskFromPlans', 'buildPlanTaskTitle', 'isPlanGeneratedTaskTitle', 'isPlanGeneratedTask', 'planTaskContentForEditor', 'mergeRelatedTaskIds', 'removedGeneratedTaskIdsToDelete'] },
    { type: 'contains', file: 'scripts/plan-rules-check.js', needles: ['Plan editor should delete removed generated child tasks while preserving manually linked tasks', 'plan save should delete only removed generated child tasks', 'Plan editor should tag generated child tasks with their source plan id without importing database helpers', 'plan-generated child tasks should remain detectable after the plan title changes', 'Plan editor should strip old generated title prefixes after a plan is renamed', 'Plan editor should not strip prefixes from manually linked tasks', 'Plan editor should keep manually linked existing tasks selected without rewriting them as generated child tasks', 'Plan editor should allow deleting the last child task by resetting it to an empty draft', 'plan progress should deduplicate related task ids before counting'] },
    { type: 'contains', file: 'scripts/plan-rules-check.js', needles: ['Plan child tasks should keep an independent reminder switch that still requires plannedTime', 'Plan editor should not keep old automatic split inputs'] },
    { type: 'contains', file: 'src/lib/database.ts', needles: ['deleteTask', 'removeTaskFromPlans', 'deletePlan', 'source_plan_id'] },
    { type: 'script', name: 'check:plan-rules:v4' },
  ]),
  localRequirement('settings-data-governance', 'Settings supports permissions, export, restore, clear, privacy, version, and legacy-safe data recovery', [
    { type: 'contains', file: 'src/screens/ProfileScreen.tsx', needles: ['handleNotificationPermission', 'handleExport', 'handleRestore', 'handleClear', 'exportBackup', 'restoreBackup', 'clearAllData'] },
    { type: 'contains', file: 'src/services/backupRules.ts', needles: ['assertValidBackup', 'prepareRestoredCourse', 'prepareRestoredTask', 'notificationId: null', 'overdueNotificationId: null'] },
    {
      type: 'contains',
      file: 'src/lib/database.ts',
      needles: [
        'exportLocalData',
        'restoreLocalData',
        'clearLocalData',
        'parseJsonOrNull(row.reminder_config_json)',
        'parseJsonOrFallback(row.related_task_ids, [])',
        'parseJsonOrFallback(row.sections_json, [])',
      ],
    },
    {
      type: 'contains',
      file: 'scripts/legacy-compat-check.js',
      needles: [
        'database migration should backfill planned_time from legacy time or reminder_time',
        'database migration should clear legacy task time fields after plannedTime migration',
        'database mapping should tolerate invalid task reminder JSON',
        'database mapping should tolerate invalid plan relation JSON',
        'database mapping should tolerate invalid schedule sections JSON',
      ],
    },
    {
      type: 'contains',
      file: 'scripts/backup-rules-check.js',
      needles: [
        'restore and clear should cancel both task and course reminders before replacing data',
        'restore and clear should deduplicate course reminder ids before bulk cancellation',
        'restored reversed course time range should fall back to section times',
        'restored task should preserve source plan id for plan-generated children',
        'restore backup should cancel existing reminders before restoring data',
        'clear data should cancel existing reminders before deleting local data',
      ],
    },
    { type: 'script', name: 'check:backup-rules:v4' },
    { type: 'script', name: 'check:legacy:v4' },
  ]),
  localRequirement('visual-interaction-consistency', 'Core screens share visual hierarchy, empty states, keyboard avoidance, and consistent release wording', [
    { type: 'contains', file: 'scripts/ui-consistency-check.js', needles: ['shared theme', 'KeyboardAvoidingView', 'empty state', 'privacy', 'Course file import empty-state copy should mention every supported file type', 'Course import preview should show whether each candidate needs correction', 'Course import correction label should reflect current field completeness'] },
    { type: 'contains', file: 'src/constants/theme.ts', needles: ['colors', 'radius', 'spacing'] },
    { type: 'script', name: 'check:ui:v4' },
  ]),
  localRequirement('release-evidence', 'Release evidence is reproducible, structured, and protected against old APK false positives', [
    { type: 'contains', file: 'scripts/android-apk-assertions.ps1', needles: ['Assert-InstalledPetPlanApkMatches', 'Installed SHA256', 'Expected SHA256'] },
    { type: 'contains', file: 'scripts/install-android-debug-v4.ps1', needles: ['FailureReason', 'AdbInstallOutput', 'InstalledApkSha256'] },
    { type: 'contains', file: 'scripts/v4-release-audit.js', needles: ['installedMatchesRelease', 'latestInstallAttempt', 'remainingManualGates'] },
    { type: 'contains', file: 'scripts/v4-factory-local-check.js', needles: ['scripts/course-import-fixture-check.js', 'scripts/task-rules-check.js', 'scripts/notification-rules-check.js', 'scripts/plan-rules-check.js', 'scripts/legacy-compat-check.js', 'scripts/ui-consistency-check.js', 'scripts/backup-rules-check.js', 'scripts/v4-completion-audit.js', 'scripts/release-docs-check.js'] },
    { type: 'file', file: 'dist/android/PetPlan-v4-release.apk' },
    { type: 'script', name: 'check:factory-local:v4' },
    { type: 'script', name: 'check:factory:v4' },
  ]),
];

const manualGates = [
  {
    id: 'latest-release-installed',
    title: 'Latest Release APK is installed on the Android device',
    status: 'manual_pending',
    evidence: {
      note: 'Historical release audit data is kept for reference only. Current completion remains pending until the user starts the real-device acceptance pass.',
      installedMatchesRelease: releaseAudit?.installedMatchesRelease ?? null,
      androidDeviceAccess: releaseAudit?.androidDeviceAccess ?? null,
      androidDeviceReport: androidDeviceReport && {
        path: androidDeviceReportPath,
        generatedAt: androidDeviceReport.GeneratedAt,
        state: androidDeviceReport.DeviceState,
        reconnectAttempted: androidDeviceReport.ReconnectAttempted,
        nextStep: androidDeviceReport.NextStep,
      },
      targetSha256: releaseAudit?.latestInstallAttempt?.targetSha256 ?? releaseAudit?.releaseApk?.sha256 ?? null,
      installedSha256: releaseAudit?.latestInstallAttempt?.installedSha256 ?? releaseAudit?.installedApk?.sha256 ?? null,
      failureReason: releaseAudit?.latestInstallAttempt?.failureReason ?? null,
    },
  },
  {
    id: 'real-lingnan-xls-picker',
    title: 'Real Guangdong Lingnan original xls is selected through Android picker and reaches import preview',
    status: 'manual_pending',
    evidence: 'Fixture file is prepared, but the original school xls must still be selected manually.',
  },
  {
    id: 'vendor-notification-delivery',
    title: 'Android vendor notification policy allows scheduled reminders to arrive at the expected time',
    status: 'manual_pending',
    evidence: 'Scheduling rules are locally verified; physical delivery timing requires waiting on device.',
  },
  {
    id: 'ocr-real-screenshots',
    title: 'OCR timetable recognition is validated with real screenshots in a development build',
    status: 'manual_pending',
    evidence: 'OCR remains intentionally listed as a real-sample validation gate.',
  },
  {
    id: 'more-school-samples',
    title: 'More real school timetable samples are validated when available',
    status: 'manual_pending',
    evidence: 'Current automated fixture covers Lingnan GB18030 HTML xls; broader sample coverage depends on user-supplied files.',
  },
];

const missingLocalEvidence = requirements.filter((requirement) => requirement.status !== 'verified');
const audit = {
  generatedAt: new Date().toISOString(),
  localRequirements: requirements,
  manualGates,
  localRequirementsVerified: missingLocalEvidence.length === 0,
  localFactoryReady: missingLocalEvidence.length === 0,
  releaseReady: missingLocalEvidence.length === 0 && manualGates.every((gate) => gate.status === 'verified'),
};

fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(audit, null, 2));

if (missingLocalEvidence.length) {
  console.error('PetPlan V4 completion audit failed:');
  for (const requirement of missingLocalEvidence) {
    console.error(`- ${requirement.id}: ${requirement.missing.join('; ')}`);
  }
  process.exit(1);
}

console.log(`PetPlan V4 completion audit written: ${reportPath}`);
console.log(`Release ready: ${audit.releaseReady}`);
