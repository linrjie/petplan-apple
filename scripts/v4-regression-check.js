const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function listFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relativePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return listFiles(relativePath);
    }
    return [relativePath];
  });
}

const checks = [
  {
    name: 'Today page exposes task history and tomorrow preview',
    file: 'src/screens/TodayScreen.tsx',
    required: ['PetPlan', '明天预览', '任务历史', '重新待做', 'confirmRemoveTask', 'taskAppearsOnDate(task, todayKey)'],
  },
  {
    name: 'Plan page supports full plan management',
    file: 'src/screens/PlanScreen.tsx',
    required: ['编辑计划', '关联已有任务', 'togglePlanDone', 'confirmRemovePlan', 'planProgress(plan, tasks)', 'relatedTasksForPlan(plan, tasks)'],
  },
  {
    name: 'Profile page exposes data governance',
    file: 'src/screens/ProfileScreen.tsx',
    required: ['导出备份', '恢复备份', '清空本地数据', 'handleExport', 'handleRestore', 'handleClear', 'handleNotificationPermission', '导出失败', '恢复失败', '清空失败'],
  },
  {
    name: 'Course import protects preview and saved data operations',
    file: 'src/screens/CourseCalendarScreen.tsx',
    required: ['删除预览课程', '删除课程', '已导入 ${drafts.length} 门课程', '文件导入失败'],
  },
  {
    name: 'Context exposes V4 mutation APIs',
    file: 'src/context/AppContext.tsx',
    required: ['removeTask', 'updatePlan', 'removePlan', 'exportBackup', 'restoreBackup', 'clearAllData', 'syncCourseReminderIds'],
  },
  {
    name: 'Database supports V4 backup and cleanup operations',
    file: 'src/lib/database.ts',
    required: [
      'PetPlanBackup',
      'deleteTask',
      'deletePlan',
      'exportLocalData',
      'restoreLocalData',
      'clearLocalData',
    ],
  },
  {
    name: 'Legacy course compatibility rules are centralized and testable',
    file: 'src/services/courseRules.ts',
    required: [
      'normalizeCourse',
      'normalizeCourseTime',
      'normalizeCourseTimeRange',
      'normalizeScheduleProfile',
      'normalizeSchedulePeriod',
      'numberInRange(course.startSection, 1, 12, 1)',
      'sectionTime(startSection, courseSections).startTime',
      'normalizeWeekPattern',
      'normalizeCourseSource',
      'weekPattern: normalizeWeekPattern(course.weekPattern, startWeek, endWeek)',
    ],
  },
  {
    name: 'Daily task reset rules are centralized and testable',
    file: 'src/services/taskRules.ts',
    required: ['isDailyTaskExpired', 'normalizeTask', 'taskAppearsOnDate', 'plannedTime != null'],
  },
  {
    name: 'Daily task reset rules have a fixture regression check',
    file: 'scripts/task-rules-check.js',
    required: [
      'daily task should reset to todo on the next day',
      'normal tomorrow task should not appear today',
      'invalid plannedDate should fall back to a valid task date',
      'plannedTime null should disable task reminders',
      'invalid plannedTime should normalize to null and disable reminders',
      'normalized V4 task should store time only in plannedTime',
      'normalized V4 task should preserve sourcePlanId for plan children',
      'updateTask should prefer reminderConfig minutes over legacy reminderMinutesBefore',
      'AppContext should normalize tasks before scheduling task reminders',
      'database saveTask should normalize tasks before persistence',
      'database saveTask should persist normalized plannedTime and cleared legacy time fields',
    ],
  },
  {
    name: 'Plan relation rules are centralized and testable',
    file: 'src/services/planRules.ts',
    required: ['normalizePlan', 'relatedTasksForPlan', 'planProgress', 'removeTaskFromPlans', 'buildPlanTaskTitle', 'isPlanGeneratedTaskTitle', 'isPlanGeneratedTask', 'planTaskContentForEditor', 'mergeRelatedTaskIds', 'removedGeneratedTaskIdsToDelete'],
  },
  {
    name: 'Plan relation rules have a fixture regression check',
    file: 'scripts/plan-rules-check.js',
    required: [
      'plan related tasks should ignore missing task ids',
      'plan progress expected 2/3 = 67%',
      'plan progress should deduplicate related task ids before counting',
      'delete task cleanup should remove task id',
      'manual plan task title should be goal-content',
      'plan normalization should stabilize type/status/title and related task ids',
      'database deleteTask should own task-id cleanup for related plans',
      'database plan persistence should normalize plans before listing or saving',
      'AppContext removeTask should delegate related-plan cleanup to the database layer',
      'Plan editor should delete removed generated child tasks while preserving manually linked tasks',
      'plan save should delete only removed generated child tasks',
      'Plan editor should tag generated child tasks with their source plan id without importing database helpers',
      'plan-generated child tasks should remain detectable after the plan title changes',
      'Plan editor should strip old generated title prefixes after a plan is renamed',
      'Plan editor should not strip prefixes from manually linked tasks',
      'Plan child tasks should keep an independent reminder switch that still requires plannedTime',
      'Plan editor should not keep old automatic split inputs',
      'Plan editor should block invalid child task dates before saving',
      'Plan editor should keep manually linked existing tasks selected without rewriting them as generated child tasks',
      'Plan editor should allow deleting the last child task by resetting it to an empty draft',
    ],
  },
  {
    name: 'Backup restore rules are centralized and testable',
    file: 'src/services/backupRules.ts',
    required: ['assertValidBackup', 'prepareRestoredCourse', 'prepareRestoredTask', 'notificationId: null', 'overdueNotificationId: null'],
  },
  {
    name: 'Backup restore rules have a fixture regression check',
    file: 'scripts/backup-rules-check.js',
    required: [
      'non-V4 backup should be rejected',
      'restored task should clear old notification ids',
      'restored no-time task should disable reminder config',
      'restored invalid course should fall back to safe schedule fields',
      'restored invalid course should normalize reminder minutes and clear stale notification id',
      'restored reversed course time range should fall back to section times',
      'restored schedule profile should normalize or fall back invalid section times',
      'restored schedule profile should normalize invalid section periods',
      'restored malformed schedule profile should fall back to default sections',
      'restored non-object schedule profile should fall back to default profile',
      'restored invalid plan should normalize type status title and related task ids',
      'restore and clear should cancel both task and course reminders before replacing data',
      'restore and clear should deduplicate course reminder ids before bulk cancellation',
      'restored task should preserve source plan id for plan-generated children',
      'restore backup should cancel existing reminders before restoring data',
      'clear data should cancel existing reminders before deleting local data',
    ],
  },
  {
    name: 'Legacy data compatibility has a fixture regression check',
    file: 'scripts/legacy-compat-check.js',
    required: [
      'legacy course should default source fields to manual',
      'legacy task should map date/time to plannedDate/plannedTime',
      'legacy task normalization should clear old time fields after plannedTime migration',
      'legacy no-time task should normalize plannedTime to null and disable reminders',
      'database migration should backfill planned_time from legacy time or reminder_time',
      'database migration should clear legacy task time fields after plannedTime migration',
      'database mapping should tolerate invalid task reminder JSON',
      'database mapping should tolerate invalid plan relation JSON',
      'database mapping should tolerate invalid schedule sections JSON',
    ],
  },
  {
    name: 'Notifications keep daily and due reminders schedulable',
    file: 'src/services/notifications.ts',
    required: ['createTaskReminderPlan(task, new Date(), defaultReminderMode)', 'petplan-task-alarm', 'AndroidImportance.MAX', 'SchedulableTriggerInputTypes.DAILY', "type: 'task-due'", "type: 'task-snooze'", 'sendTestTaskReminder', 'overdueNotificationId'],
  },
  {
    name: 'Notification scheduling rules are centralized and testable',
    file: 'src/services/notificationRules.ts',
    required: ['taskReminderIsSchedulable', 'createTaskReminderPlan', 'effectiveReminderMode', "status === 'CUSTOM'", 'plannedTime != null', "task.repeatRule === 'daily'", 'dailyBeforeTime', 'dailyDueTime'],
  },
  {
    name: 'Notification scheduling rules have a fixture regression check',
    file: 'scripts/notification-rules-check.js',
    required: ['plannedTime null should not create a task reminder plan', 'invalid plannedTime should not schedule task reminders', 'invalid plannedDate should not schedule task reminders', 'disabled reminder should not be schedulable for snooze reminders', 'daily due trigger should preserve 00:00', 'normal future task should create one-time before and due reminders', 'cancelTaskReminders should deduplicate stored notification ids before cancelling'],
  },
  {
    name: 'Snooze action cancels old reminders and schedules a new one',
    file: 'src/context/AppContext.tsx',
    required: ['cancelTaskReminders(task)', 'scheduleTaskSnoozeReminder(normalizedTask, snoozedUntil, appSettings.defaultReminderMode)', 'snoozedUntil'],
  },
  {
    name: 'Course import keeps Hermes-safe GB18030 decoding',
    file: 'src/services/htmlSpreadsheetImport.ts',
    required: ["iconv.decode(bytes, 'gb18030')", "decodeWithTextDecoder(bytes, 'utf-8')", 'parseLingnanHtmlSchedule(html)'],
  },
  {
    name: 'Course import has a GB18030 fixture regression check',
    file: 'scripts/course-import-fixture-check.js',
    required: ["iconv.encode(lingnanHtml, 'gb18030')", 'parseHtmlSpreadsheetCourses(gb18030Bytes)', '体育（篮球）'],
  },
  {
    name: 'Android course import fixture can be prepared for device picker validation',
    file: 'scripts/prepare-android-course-fixture-v4.js',
    required: [
      'PetPlan-v4-lingnan-gb18030-fixture.xls',
      'parseHtmlSpreadsheetCourses(gb18030Bytes)',
      '/sdcard/Download/PetPlan-v4-lingnan-gb18030-fixture.xls',
      'AdbPush',
    ],
  },
  {
    name: 'Android release course import picker can reach preview on a device',
    file: 'scripts/smoke-android-course-import-v4.ps1',
    required: [
      'Assert-InstalledPetPlanApkMatches',
      'Android system picker -> Download',
      'PetPlan-v4-release-device-course-import-report.txt',
      'PetPlan-v4-release-device-course-preview.png',
      'Unknown encoding gb18030 not present',
    ],
  },
  {
    name: 'Release checklist records V4 factory acceptance',
    file: 'docs/petplan-v4-release-checklist.md',
    required: ['出厂范围', '已收口能力', '真机验收', '已验证', 'adb'],
  },
  {
    name: 'Android environment gate is documented as a runnable check',
    file: 'scripts/android-env-check.js',
    required: ['JDK 17+', 'POST_NOTIFICATIONS', 'READ_MEDIA_IMAGES', 'adjustResize', 'versionCode 4', 'USB debugging prompt', 'device is connected but offline'],
  },
  {
    name: 'Android device connection state has a standalone evidence report',
    file: 'scripts/check-android-device-v4.ps1',
    required: ['PetPlan-v4-android-device-state-report.txt', 'DeviceState', 'ReconnectAttempted', 'WaitSeconds', 'adb reconnect offline', 'unauthorized', 'offline', 'npm run install:android:release:v4'],
  },
  {
    name: 'Local factory checks are runnable without device access',
    file: 'scripts/v4-factory-local-check.js',
    required: ['TypeScript', 'V4 static gate', 'Course file import', 'Plan relation rules', 'UI consistency', 'Backup and restore rules', 'Android environment', 'Completion audit report', 'manual gates'],
  },
  {
    name: 'Full factory release checks are runnable as one command',
    file: 'scripts/v4-factory-check.js',
    required: ['TypeScript', 'V4 static gate', 'GB18030 timetable import', 'Daily task rules', 'Plan relation rules', 'UI consistency', 'Backup and restore rules', 'Android environment', 'Android device state', 'Release audit report'],
  },
  {
    name: 'Release audit is generated as structured evidence',
    file: 'scripts/v4-release-audit.js',
    required: ['PetPlan-v4-release-audit.json', 'installedMatchesRelease', 'androidDeviceAccess', 'latestInstallAttempt', 'FailureReason', 'AdbInstallOutput', 'remainingManualGates', 'requiredScripts', 'evidenceReports'],
  },
  {
    name: 'Completion audit maps V4 release requirements to evidence',
    file: 'scripts/v4-completion-audit.js',
    required: ['PetPlan-v4-completion-audit.json', 'PetPlan-v4-android-device-state-report.txt', 'androidDeviceReport', 'localRequirements', 'manualGates', 'manual_pending', 'localFactoryReady', 'releaseReady', 'Historical release audit data is kept for reference only'],
  },
  {
    name: 'Current boundary document separates local and device checks',
    file: 'docs/petplan-v4-current-boundary.md',
    required: ['check:factory-local:v4', 'PETPLAN_SKIP_ADB_PUSH=1', 'PETPLAN_SKIP_ADB_DEVICES=1', 'check:factory:v4', 'releaseReady: false'],
  },
  {
    name: 'Manual acceptance checklist preserves the remaining real-device gates',
    file: 'docs/petplan-v4-manual-acceptance.md',
    required: ['notification shade', 'lock screen', '来自：导数', 'Unknown encoding: gb18030', '待确认', 'releaseReady: false'],
  },
  {
    name: 'Release notes document the V4 handoff',
    file: 'docs/petplan-v4-release-notes.md',
    required: ['版本信息', '本地出厂检查', 'Android 出厂流程', '当前已知门槛', '回滚与恢复'],
  },
  {
    name: 'Release docs can be checked against current APK evidence',
    file: 'scripts/release-docs-check.js',
    required: ['release notes should include the current Release APK SHA256', 'release checklist should include the current Release APK SHA256', 'audit.installedMatchesRelease'],
  },
  {
    name: 'UI consistency has a fixture regression check',
    file: 'scripts/ui-consistency-check.js',
    required: ['shared theme', 'KeyboardAvoidingView', '拆分预览', '先检查，再导入', '隐私说明'],
  },
  {
    name: 'Android debug build is reproducible from a script',
    file: 'scripts/build-android-debug-v4.ps1',
    required: ['petplan-v4-build-copy', 'Temurin JDK 17', 'npm ci', ':app:assembleDebug', 'PetPlan-v4-debug.apk'],
  },
  {
    name: 'Android release build embeds the app for factory validation',
    file: 'scripts/build-android-release-v4.ps1',
    required: ['petplan-v4-build-copy', 'NODE_ENV', ':app:assembleRelease', 'PetPlan-v4-release.apk'],
  },
  {
    name: 'Android debug APK can be installed with an evidence report',
    file: 'scripts/install-android-debug-v4.ps1',
    required: ['ValidateSet', 'PetPlan-v4-release.apk', 'PetPlan-v4-$Variant-device-install-report.txt', 'dumpsys package com.petplan', 'InstalledApkSha256', 'FailureReason', 'AdbInstallOutput', 'FallbackInstall: adb push + shell pm install', 'USB debugging prompt'],
  },
  {
    name: 'Android release can be smoke tested on a device',
    file: 'scripts/smoke-android-release-v4.ps1',
    required: ['Assert-InstalledPetPlanApkMatches', 'monkey -p', 'mResumed=true', 'CrashIndicators: none', 'InstalledApkSha256', 'PetPlan-v4-release-device-home.png'],
  },
  {
    name: 'Android release exact time save can be smoke tested on a device',
    file: 'scripts/smoke-android-time-v4.ps1',
    required: ['Assert-InstalledPetPlanApkMatches', 'V4Exact2030', 'SavedPlannedTime: $savedTime', 'material_timepicker_ok_button', 'InstalledApkSha256', 'petplan-time-save-after-save.xml'],
  },
  {
    name: 'Android smoke scripts share APK hash assertions',
    file: 'scripts/android-apk-assertions.ps1',
    required: ['Assert-InstalledPetPlanApkMatches', 'Installed SHA256', 'Expected SHA256', 'approve the phone install confirmation'],
  },
];

const updatedRegressionRequirements = {
  'Course import protects preview and saved data operations': [
    '文件导入',
    '文件导入失败',
    '.xls、.xlsx、.html、.csv 或文字型 .pdf',
    'confirmImport',
    'courseImportOptimizationCount',
    '立即导入',
    'OCR 原文摘要',
  ],
  'Course import has a GB18030 fixture regression check': [
    "iconv.encode(lingnanHtml, 'gb18030')",
    'parseHtmlSpreadsheetCourses(gb18030Bytes)',
    'parseCourseFileBytes',
    'generic UTF-8 .html table import should produce preview drafts',
    'generic GB18030 .html table import should decode charset before preview',
    '.xlsx import should produce preview drafts through the file import path',
    'quoted CSV import should preserve commas inside fields',
    'text PDF import should produce pdf preview drafts',
    'text PDF preview drafts should preserve parsed course fields',
    'course drafts with out-of-range sections should remain incomplete',
    'course drafts with reversed week ranges should remain incomplete',
    'strict draft conversion should reject incomplete course candidates',
    'strict draft conversion should reject unconfirmed course candidates',
      'direct import should allow complete OCR drafts and leave optimization for the course page',
    'final import should block incomplete drafts before checking confirmation state',
      'direct import should allow complete and confirmed course drafts',
    'imported courses should keep reminders disabled by default',
    'imported courses should use the formal IMPORT/imported data model',
    'preview draft deletion should remove only selected draft ids',
    'editing and saving an OCR draft should automatically confirm it',
    'editing and saving an OCR draft should preserve original OCR evidence',
    'course draft conversion should ignore invalid custom times and use section times',
    'course draft conversion should ignore reversed custom times and use section times',
    'confirmed import drafts should become saved courses rather than preview candidates',
    '请改用图片识别',
  ],
  'UI consistency has a fixture regression check': [
    'shared theme',
    'KeyboardAvoidingView',
    'Today task reminder UI should require plannedTime before enabling reminder controls',
    'manual task-list editing',
    'old automatic split inputs',
    'per-child-task reminder state',
    'Plan page should block invalid child task dates before save',
    '文件导入',
    'Course file import empty-state copy should mention every supported file type',
    'weak optimization state',
    'needs correction',
    'current field completeness',
      'block incomplete drafts, and leave optimization for the course page',
    'Course editing should refresh weekPattern when start/end week changes',
    'Course section-time editor should block invalid time ranges before saving',
    '隐私说明',
  ],
};

for (const check of checks) {
  if (updatedRegressionRequirements[check.name]) {
    check.required = updatedRegressionRequirements[check.name];
  }
}

const failures = [];

for (const check of checks) {
  const text = read(check.file);
  for (const needle of check.required) {
    if (!text.includes(needle)) {
      failures.push(`${check.name}: missing "${needle}" in ${check.file}`);
    }
  }
}

const context = read('src/context/AppContext.tsx');
const syncStart = context.indexOf('async function syncTaskReminderIds');
const syncEnd = context.indexOf('async function refresh');
const syncBody = syncStart >= 0 && syncEnd > syncStart ? context.slice(syncStart, syncEnd) : '';
if (syncBody.includes('cancelTaskReminders')) {
  failures.push('syncTaskReminderIds should not cancel stored due reminders during refresh');
}

const toggleStart = context.indexOf('async function toggleTask');
const toggleEnd = context.indexOf('async function startTask');
const toggleBody = toggleStart >= 0 && toggleEnd > toggleStart ? context.slice(toggleStart, toggleEnd) : '';
if (
  toggleBody.indexOf('await cancelTaskReminders(task)') < 0 ||
  toggleBody.indexOf('await cancelTaskReminders(task)') > toggleBody.indexOf('await toggleTaskCompletion(task)')
) {
  failures.push('toggleTask should cancel old task reminders before toggling completion state');
}

const updateStart = context.indexOf('async function updateTask');
const updateEnd = context.indexOf('async function removeTask');
const updateBody = updateStart >= 0 && updateEnd > updateStart ? context.slice(updateStart, updateEnd) : '';
if (
  updateBody.indexOf('await cancelTaskReminders(task)') < 0 ||
  updateBody.indexOf('await cancelTaskReminders(task)') > updateBody.indexOf('const normalizedTask = normalizeTask(nextTask)') ||
  updateBody.indexOf('scheduleTaskReminders(normalizedTask') < updateBody.indexOf('const normalizedTask = normalizeTask(nextTask)')
) {
  failures.push('updateTask should cancel old task reminders before normalizing and rescheduling current task data');
}

const removeStart = context.indexOf('async function removeTask');
const removeEnd = context.indexOf('async function toggleTask');
const removeBody = removeStart >= 0 && removeEnd > removeStart ? context.slice(removeStart, removeEnd) : '';
if (
  removeBody.indexOf('await cancelTaskReminders(task)') < 0 ||
  removeBody.indexOf('await cancelTaskReminders(task)') > removeBody.indexOf('await deleteTaskFromDb(task.id)')
) {
  failures.push('removeTask should cancel old task reminders before deleting the task');
}

const completeStart = context.indexOf('async function completeTask');
const completeEnd = context.indexOf('async function deferTask');
const completeBody = completeStart >= 0 && completeEnd > completeStart ? context.slice(completeStart, completeEnd) : '';
if (
  completeBody.indexOf('await cancelTaskReminders(task)') < 0 ||
  completeBody.indexOf('await cancelTaskReminders(task)') > completeBody.indexOf('await toggleTaskCompletion({')
) {
  failures.push('completeTask should cancel old task reminders before saving completed state');
}

const deferStart = context.indexOf('async function deferTask');
const deferEnd = context.indexOf('async function snoozeTask');
const deferBody = deferStart >= 0 && deferEnd > deferStart ? context.slice(deferStart, deferEnd) : '';
if (
  deferBody.indexOf('await cancelTaskReminders(task)') < 0 ||
  deferBody.indexOf('await cancelTaskReminders(task)') > deferBody.indexOf('const normalizedTask = normalizeTask(nextTask)') ||
  deferBody.indexOf('scheduleTaskReminders(normalizedTask') < deferBody.indexOf('const normalizedTask = normalizeTask(nextTask)')
) {
  failures.push('deferTask should cancel old task reminders before rescheduling the deferred task');
}

const courseImport = read('src/services/courseImport.ts');
if (courseImport.includes("decodeWithTextDecoder(bytes, 'gb18030')")) {
  failures.push('GB18030 decoding must not use TextDecoder on Android Hermes');
}

const appConfig = JSON.parse(read('app.json'));
const packageJson = JSON.parse(read('package.json'));
const packageLock = JSON.parse(read('package-lock.json'));
const androidBuildGradle = read('android/app/build.gradle');
if (!packageJson.scripts?.['check:android-env']) {
  failures.push('package.json must expose check:android-env for Android factory validation');
}
if (!packageJson.scripts?.['check:android-device:v4']) {
  failures.push('package.json must expose check:android-device:v4 for Android device state validation');
}
if (!packageJson.scripts?.['reconnect:android-device:v4']) {
  failures.push('package.json must expose reconnect:android-device:v4 for Android device reconnect validation');
}
if (!packageJson.scripts?.['wait:android-device:v4']) {
  failures.push('package.json must expose wait:android-device:v4 for Android device authorization wait validation');
}
if (!packageJson.scripts?.['check:factory:v4']) {
  failures.push('package.json must expose check:factory:v4 for one-command release validation');
}
if (!packageJson.scripts?.['check:factory-local:v4']) {
  failures.push('package.json must expose check:factory-local:v4 for local validation without Android device access');
}
if (!packageJson.scripts?.['audit:release:v4']) {
  failures.push('package.json must expose audit:release:v4 for structured release evidence');
}
if (!packageJson.scripts?.['audit:completion:v4']) {
  failures.push('package.json must expose audit:completion:v4 for requirement-level release evidence');
}
if (!packageJson.scripts?.['check:course-import:v4']) {
  failures.push('package.json must expose check:course-import:v4 for GB18030 timetable import validation');
}
if (!packageJson.scripts?.['prepare:android-course-fixture:v4']) {
  failures.push('package.json must expose prepare:android-course-fixture:v4 for Android picker fixture validation');
}
if (!packageJson.scripts?.['check:task-rules:v4']) {
  failures.push('package.json must expose check:task-rules:v4 for daily task rule validation');
}
if (!packageJson.scripts?.['check:plan-rules:v4']) {
  failures.push('package.json must expose check:plan-rules:v4 for plan relation validation');
}
if (!packageJson.scripts?.['check:ui:v4']) {
  failures.push('package.json must expose check:ui:v4 for UI consistency validation');
}
if (!packageJson.scripts?.['check:backup-rules:v4']) {
  failures.push('package.json must expose check:backup-rules:v4 for backup restore validation');
}
if (!packageJson.scripts?.['check:notification-rules:v4']) {
  failures.push('package.json must expose check:notification-rules:v4 for notification rule validation');
}
if (!packageJson.scripts?.['check:release-docs:v4']) {
  failures.push('package.json must expose check:release-docs:v4 for release document consistency validation');
}
if (!packageJson.scripts?.['check:legacy:v4']) {
  failures.push('package.json must expose check:legacy:v4 for legacy data compatibility validation');
}
if (!packageJson.scripts?.['build:android:debug:v4']) {
  failures.push('package.json must expose build:android:debug:v4 for reproducible APK generation');
}
if (!packageJson.scripts?.['build:android:release:v4']) {
  failures.push('package.json must expose build:android:release:v4 for factory APK generation');
}
if (!packageJson.scripts?.['install:android:debug:v4']) {
  failures.push('package.json must expose install:android:debug:v4 for device acceptance validation');
}
if (!packageJson.scripts?.['install:android:release:v4']) {
  failures.push('package.json must expose install:android:release:v4 for device acceptance validation');
}
if (!packageJson.scripts?.['smoke:android:release:v4']) {
  failures.push('package.json must expose smoke:android:release:v4 for device launch validation');
}
if (!packageJson.scripts?.['smoke:android:course-import:v4']) {
  failures.push('package.json must expose smoke:android:course-import:v4 for device course import validation');
}
if (!packageJson.scripts?.['smoke:android:time:v4']) {
  failures.push('package.json must expose smoke:android:time:v4 for device time-save validation');
}
if (!packageJson.scripts?.['smoke:android:midnight:v4']) {
  failures.push('package.json must expose smoke:android:midnight:v4 for device midnight time-save validation');
}
if (appConfig.expo.version !== '4.0.0' || packageJson.version !== '4.0.0') {
  failures.push('App and package versions must be 4.0.0 for V4 release');
}
if (packageLock.version !== '4.0.0' || packageLock.packages?.['']?.version !== '4.0.0') {
  failures.push('package-lock root versions must be 4.0.0 for V4 release');
}
for (const dependency of ['expo-splash-screen', 'string_decoder']) {
  if (!packageLock.packages?.['']?.dependencies?.[dependency] || !packageLock.packages?.[`node_modules/${dependency}`]) {
    failures.push(`package-lock must include ${dependency} for reproducible installs`);
  }
}
if (appConfig.expo.android?.versionCode !== 4) {
  failures.push('Android versionCode must be 4 for V4 release');
}
if (!androidBuildGradle.includes('versionCode 4') || !androidBuildGradle.includes('versionName "4.0.0"')) {
  failures.push('Android Gradle versionCode/versionName must match V4 release');
}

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

const { parseLingnanHtmlSchedule } = require(path.join(root, 'src/services/lingnanScheduleParser.ts'));
const lingnanHtml = `
  <html><body>
    <h1>广东岭南职业技术学院 班级课表</h1>
    <table>
      <tr><th>节次</th><th>时间</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr>
        <td>1-2</td><td>08:15-09:55</td>
        <td>大学英语 3.0 李老师 [1-12]周 1-2节 A101</td>
        <td>体育 1.0 王老师 [1-12]周 3-4节 篮球 体育馆</td>
        <td></td><td></td><td></td><td></td><td></td>
      </tr>
    </table>
  </body></html>
`;
const lingnanDrafts = parseLingnanHtmlSchedule(lingnanHtml);
if (lingnanDrafts.length !== 2) {
  failures.push(`Lingnan parser expected 2 drafts, got ${lingnanDrafts.length}`);
} else {
  const [english, sport] = lingnanDrafts;
  if (
    english.name !== '大学英语' ||
    english.weekDay !== 1 ||
    english.startSection !== 1 ||
    english.endSection !== 2 ||
    english.sourceTemplate !== 'lingnan-html-xls'
  ) {
    failures.push('Lingnan parser did not preserve the first course fields');
  }
  if (sport.name !== '体育（篮球）' || sport.location !== '体育馆') {
    failures.push('Lingnan parser did not normalize sport name/location candidates');
  }
}

if (failures.length) {
  console.error('PetPlan V4 regression check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan V4 regression check passed.');
