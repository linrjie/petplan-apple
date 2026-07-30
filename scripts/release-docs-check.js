const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function sha256(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(path.join(root, file)));
  return hash.digest('hex').toUpperCase();
}

const releaseHash = sha256('dist/android/PetPlan-v4-release.apk');
const releaseNotes = read('docs/petplan-v4-release-notes.md');
const releaseChecklist = read('docs/petplan-v4-release-checklist.md');
const currentBoundary = read('docs/petplan-v4-current-boundary.md');
const manualAcceptance = read('docs/petplan-v4-manual-acceptance.md');
const projectStatus = read('docs/project-status.md');
const audit = JSON.parse(read('dist/android/PetPlan-v4-release-audit.json'));
const failures = [];

if (!releaseNotes.includes(releaseHash)) {
  failures.push('release notes should include the current Release APK SHA256');
}
if (!releaseChecklist.includes(releaseHash)) {
  failures.push('release checklist should include the current Release APK SHA256');
}
if (audit.releaseApk?.sha256 !== releaseHash) {
  failures.push('release audit should record the current Release APK SHA256');
}
if (!releaseNotes.includes('npm run check:factory:v4') || !releaseNotes.includes('npm run install:android:release:v4')) {
  failures.push('release notes should include factory check and Android install commands');
}
if (!releaseNotes.includes('不重做任务时间结构') || !releaseNotes.includes('sourcePlanId')) {
  failures.push('release notes should separate the unchanged task time model from the plan child source marker');
}
if (
  releaseNotes.includes('最新 Release APK 已安装到 Android 真机') ||
  releaseNotes.includes('最新包真机启动烟测已通过') ||
  releaseNotes.includes('最新包真机时间保存烟测已通过') ||
  releaseNotes.includes('最新包真机课表导入选择器烟测已通过')
) {
  failures.push('release notes should present Android smoke evidence as historical until user-run device acceptance');
}
if (!releaseChecklist.includes(`installedMatchesRelease = ${audit.installedMatchesRelease}`)) {
  failures.push('release checklist should record the current installedMatchesRelease state');
}
if (!releaseChecklist.includes('sourcePlanId') || !releaseChecklist.includes('计划改名后')) {
  failures.push('release checklist should document sourcePlanId coverage for renamed plan children');
}
if (!releaseChecklist.includes('releaseReady: false') || !releaseChecklist.includes('当前完成审计仍需人工重新确认')) {
  failures.push('release checklist should keep historical device evidence separate from current release readiness');
}
if (releaseChecklist.includes('当前已安装最新 Release APK') || releaseChecklist.includes('已在 Android 真机 `V2203A` 上验证')) {
  failures.push('release checklist should not present historical Android smoke evidence as current completion');
}
if (!Array.isArray(audit.remainingManualGates) || audit.remainingManualGates.length === 0) {
  failures.push('release audit should list remaining manual gates');
}
if (releaseChecklist.includes('已可通过 ADB 访问并完成最新 Release 安装与烟测')) {
  failures.push('release checklist should keep Android install and smoke evidence historical until user-run acceptance');
}
if (!currentBoundary.includes('check:factory-local:v4') || !currentBoundary.includes('releaseReady: false')) {
  failures.push('current boundary doc should separate local checks from release readiness');
}
if (
  !manualAcceptance.includes('notification shade') ||
  !manualAcceptance.includes('lock screen') ||
  !manualAcceptance.includes('来自：导数') ||
  !manualAcceptance.includes('待确认')
) {
  failures.push('manual acceptance checklist should cover notifications, plan source sync, and OCR confirmation');
}
if (
  !projectStatus.includes('更新日期：2026-07-28') ||
  !projectStatus.includes('sourcePlanId') ||
  !projectStatus.includes('removeDraftsById') && !projectStatus.includes('候选草稿删除') ||
  !projectStatus.includes('check:factory-local:v4') ||
  !projectStatus.includes('releaseReady: false')
) {
  failures.push('project status should reflect the current V4 local factory boundary');
}
if (projectStatus.includes('还没有看到系统化的单元测试') || projectStatus.includes('计划可以创建和拆任务，但还不能直接编辑')) {
  failures.push('project status should not keep stale pre-V4 gaps as current state');
}

if (failures.length) {
  console.error('PetPlan release docs check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan release docs check passed.');
