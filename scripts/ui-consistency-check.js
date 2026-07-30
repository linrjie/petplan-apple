const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

const screens = [
  'src/screens/TodayScreen.tsx',
  'src/screens/PlanScreen.tsx',
  'src/screens/CourseCalendarScreen.tsx',
  'src/screens/ProfileScreen.tsx',
];

const failures = [];

for (const screen of screens) {
  const text = read(screen);
  if (!text.includes("import { theme } from '../constants/theme'")) {
    failures.push(`${screen} should use the shared theme`);
  }
  if (!text.includes('backgroundColor: theme.colors.background')) {
    failures.push(`${screen} should use the shared app background`);
  }
  if (!text.includes('theme.radius')) {
    failures.push(`${screen} should use shared radius tokens`);
  }
  if (!text.includes('theme.spacing')) {
    failures.push(`${screen} should use shared spacing tokens`);
  }
}

const today = read('src/screens/TodayScreen.tsx');
if (!today.includes('KeyboardAvoidingView') || !today.includes('keyboardShouldPersistTaps="handled"')) {
  failures.push('Today task modal should keep keyboard avoidance and scroll-friendly taps');
}
if (
  !today.includes('const [taskReminderEnabled, setTaskReminderEnabled] = useState(false)') ||
  !today.includes('setTaskReminderEnabled(currentTime != null && (task.reminderConfig?.enabled ?? task.reminderEnabled ?? true))') ||
  !today.includes('setTaskReminderEnabled((enabled) => enabled || selectedTime == null)') ||
  !today.includes('setTaskReminderEnabled(false)') ||
  !today.includes('value={selectedTime != null && taskReminderEnabled}') ||
  !today.includes('disabled={selectedTime == null}') ||
  !today.includes('selectedTime != null && taskReminderEnabled ?')
) {
  failures.push('Today task reminder UI should require plannedTime before enabling reminder controls');
}
if (!today.includes('taskSourceTitle') || !today.includes('来自：')) {
  failures.push('Today page should show plan source for related tasks');
}

const plan = read('src/screens/PlanScreen.tsx');
if (!plan.includes('还没有{planType.label}计划') || !plan.includes('任务列表') || !plan.includes('添加任务')) {
  failures.push('Plan page should keep empty state and manual task-list editing');
}
if (
  plan.includes('taskCount') ||
  plan.includes('daySpan') ||
  plan.includes('splitGoal') ||
  plan.includes('任务数') ||
  plan.includes('天数') ||
  plan.includes('拆分预览') ||
  plan.includes('自动拆分')
) {
  failures.push('Plan page should not keep the old automatic split inputs');
}
if (!plan.includes('DateTimePickerAndroid') || !plan.includes('plannedTime: null')) {
  failures.push('Plan page should use native time picker and allow no-time tasks');
}
if (!plan.includes('normalizeDateKey(draft.plannedDate) == null') || !plan.includes('计划日期不正确')) {
  failures.push('Plan page should block invalid child task dates before save');
}
if (!plan.includes('Switch') || !plan.includes('任务提醒') || !plan.includes('reminderEnabled')) {
  failures.push('Plan page should expose per-child-task reminder state');
}

const course = read('src/screens/CourseCalendarScreen.tsx');
const courseForm = read('src/components/CourseFormModal.tsx');
if (!course.includes('文件导入') || !course.includes('pickAndParseFileCourses')) {
  failures.push('Course page should expose file import');
}
if (!course.includes('.xls、.xlsx、.html、.csv 或文字型 .pdf')) {
  failures.push('Course file import empty-state copy should mention every supported file type');
}
if (!course.includes('可优化') || !course.includes('可用') || !course.includes('OCR 原文摘要')) {
  failures.push('Course page should expose OCR summary and weak optimization state');
}
if (!course.includes('课程信息可优化') || !course.includes('可直接使用')) {
  failures.push('Course import preview should show whether each candidate needs correction');
}
if (!course.includes('const needsCorrection = draft.needsReview || !draftIsComplete(draft) || !draftIsConfirmed(draft)')) {
  failures.push('Course import correction label should reflect current field completeness');
}
if (!course.includes('courseImportOptimizationCount') || !course.includes('立即导入')) {
  failures.push('Course page should import immediately and count optimizable drafts');
}
const courseImport = read('src/services/courseImport.ts');
if (!course.includes('createImportBatchId()') || !course.includes('courseImportBlockReason(drafts)') || !course.includes('requireComplete: true') || course.includes('requireConfirmed: true')) {
  failures.push('Course final import should keep batch traceability, block incomplete drafts, and leave optimization for the course page');
}
if (!course.includes('removeDraftsById(current, idsToDelete)') || !course.includes('removeDraftsById(current, [draft.id])') || !courseImport.includes('function removeDraftsById')) {
  failures.push('Course import preview deletion should use draft-only removal rules');
}
if (!course.includes('updateDraftFromEditedCourse(draft, course)') || !courseImport.includes('weekPattern: `${course.startWeek}-${course.endWeek}`') || !courseForm.includes('function saveDraft()')) {
  failures.push('Course editing should refresh weekPattern when start/end week changes');
}
if (!course.includes('normalizeCourseTimeRange(sectionStart, sectionEnd)') || !course.includes('节次时间不正确')) {
  failures.push('Course section-time editor should block invalid time ranges before saving');
}

const profile = read('src/screens/ProfileScreen.tsx');
if (!profile.includes('通知权限') || !profile.includes('隐私说明') || !profile.includes('关于 PetPlan')) {
  failures.push('Profile page should keep permission, privacy, and version/about entries');
}

if (failures.length) {
  console.error('PetPlan UI consistency check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan UI consistency check passed.');
