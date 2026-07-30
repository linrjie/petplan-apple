const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'android');
const reportPath = path.join(dist, 'PetPlan-v4-release-audit.json');

function exists(file) {
  return fs.existsSync(path.join(root, file));
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

function sha256(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex').toUpperCase();
}

function fileRecord(file) {
  const absolutePath = path.join(root, file);
  if (!fs.existsSync(absolutePath)) {
    return { path: file, exists: false };
  }
  const stat = fs.statSync(absolutePath);
  return {
    path: file,
    exists: true,
    bytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    sha256: sha256(absolutePath),
  };
}

function parseKeyValueReport(file) {
  const absolutePath = path.join(root, file);
  if (!fs.existsSync(absolutePath)) {
    return null;
  }

  const lines = fs.readFileSync(absolutePath, 'utf8').split(/\r?\n/);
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

function adbDeviceAccess() {
  const sdkRoot =
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  const adb = sdkRoot ? path.join(sdkRoot, 'platform-tools', 'adb.exe') : 'adb';
  if (adb !== 'adb' && !fs.existsSync(adb)) {
    return { adb, available: false, devices: [] };
  }

  const result = spawnSync(adb, ['devices'], { encoding: 'utf8' });
  if (result.status !== 0) {
    return {
      adb,
      available: true,
      error: (result.stderr || result.stdout || '').trim(),
      devices: [],
    };
  }

  const devices = result.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, state] = line.split(/\s+/);
      return { id, state };
    });

  return { adb, available: true, devices };
}

const packageJson = readJson('package.json');
const appJson = readJson('app.json');
const metadata = readJson('dist/android/PetPlan-v4-release-output-metadata.json');
const releaseApk = fileRecord('dist/android/PetPlan-v4-release.apk');
const installedApk = fileRecord('dist/android/installed-com.petplan-release-base.apk');

const requiredScripts = [
  'typecheck',
  'check:v4',
  'check:factory:v4',
  'audit:completion:v4',
  'check:course-import:v4',
  'prepare:android-course-fixture:v4',
  'check:task-rules:v4',
  'check:notification-rules:v4',
  'check:plan-rules:v4',
  'check:backup-rules:v4',
  'check:ui:v4',
  'check:release-docs:v4',
  'check:legacy:v4',
  'check:android-env',
  'check:android-device:v4',
  'reconnect:android-device:v4',
  'wait:android-device:v4',
  'build:android:release:v4',
  'install:android:release:v4',
  'smoke:android:release:v4',
  'smoke:android:course-import:v4',
  'smoke:android:time:v4',
  'smoke:android:midnight:v4',
];

const requiredFiles = [
  'scripts/v4-factory-check.js',
  'scripts/v4-completion-audit.js',
  'scripts/v4-regression-check.js',
  'scripts/course-import-fixture-check.js',
  'scripts/prepare-android-course-fixture-v4.js',
  'scripts/task-rules-check.js',
  'scripts/notification-rules-check.js',
  'scripts/plan-rules-check.js',
  'scripts/backup-rules-check.js',
  'scripts/ui-consistency-check.js',
  'scripts/release-docs-check.js',
  'scripts/legacy-compat-check.js',
  'scripts/check-android-device-v4.ps1',
  'scripts/android-apk-assertions.ps1',
  'scripts/smoke-android-course-import-v4.ps1',
  'src/services/courseRules.ts',
  'src/services/notificationRules.ts',
  'src/services/taskRules.ts',
  'src/services/planRules.ts',
  'src/services/backupRules.ts',
  'docs/petplan-v4-release-checklist.md',
  'docs/petplan-v4-release-notes.md',
];

const evidenceReports = [
  'dist/android/PetPlan-v4-release-device-install-report.txt',
  'dist/android/PetPlan-v4-release-device-smoke-report.txt',
  'dist/android/PetPlan-v4-release-device-task-flow-report.txt',
  'dist/android/PetPlan-v4-release-device-edit-defer-delete-report.txt',
  'dist/android/PetPlan-v4-release-device-timepicker-report.txt',
  'dist/android/PetPlan-v4-release-device-course-import-report.txt',
  'dist/android/PetPlan-v4-release-device-course-preview.png',
  'dist/android/PetPlan-v4-release-device-time-save-report.txt',
  'dist/android/PetPlan-v4-release-device-time-save-0000-report.txt',
  'dist/android/PetPlan-v4-course-fixture-report.txt',
  'dist/android/PetPlan-v4-completion-audit.json',
  'dist/android/PetPlan-v4-android-device-state-report.txt',
];

const releaseVersion = {
  packageVersion: packageJson.version,
  appVersion: appJson.expo?.version,
  androidVersionCode: appJson.expo?.android?.versionCode,
  metadataVersionName: metadata.elements?.[0]?.versionName,
  metadataVersionCode: metadata.elements?.[0]?.versionCode,
};

const installedMatchesRelease =
  releaseApk.exists && installedApk.exists && releaseApk.sha256 === installedApk.sha256;
const installReport = parseKeyValueReport('dist/android/PetPlan-v4-release-device-install-report.txt');
const androidDeviceAccess = adbDeviceAccess();

const audit = {
  generatedAt: new Date().toISOString(),
  releaseVersion,
  releaseApk,
  installedApk,
  installedMatchesRelease,
  androidDeviceAccess,
  latestInstallAttempt: installReport && {
    generatedAt: installReport.GeneratedAt,
    deviceId: installReport.DeviceId,
    model: installReport.Model,
    status: installReport.InstallStatus,
    targetSha256: installReport.ApkSha256,
    installedSha256: installReport.InstalledApkSha256,
    failureReason: installReport.FailureReason,
    adbInstallOutput: installReport.AdbInstallOutput,
  },
  requiredScripts: requiredScripts.map((name) => ({
    name,
    exists: Boolean(packageJson.scripts?.[name]),
  })),
  requiredFiles: requiredFiles.map((file) => ({
    path: file,
    exists: exists(file),
  })),
  evidenceReports: evidenceReports.map((file) => fileRecord(file)),
  remainingManualGates: [
    ...(installedMatchesRelease ? [] : ['Install latest Release APK on Android device and approve the phone install confirmation.']),
    'Manually choose the real Guangdong Lingnan .xls file through Android system picker and confirm import preview.',
    'Confirm actual notification delivery timing under the Android vendor notification policy.',
    'Validate OCR image timetable recognition in a development build with real screenshots.',
    'Validate more real school timetable samples when available.',
  ],
};

fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(audit, null, 2));
console.log(`PetPlan V4 release audit written: ${reportPath}`);
console.log(`Installed matches release: ${installedMatchesRelease}`);
