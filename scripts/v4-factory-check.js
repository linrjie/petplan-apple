const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const localJdkExtractRoot = path.join(root, '.tmp', 'jdk', 'temurin17-extracted');

function findLocalJdk17() {
  if (!fs.existsSync(localJdkExtractRoot)) {
    return null;
  }
  return (
    fs
      .readdirSync(localJdkExtractRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('jdk-17'))
      .map((entry) => path.join(localJdkExtractRoot, entry.name))
      .find((directory) => fs.existsSync(path.join(directory, 'bin', 'java.exe'))) ?? null
  );
}

function run(label, command, args, env = process.env) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const env = { ...process.env };
const localJdk17 = findLocalJdk17();
if (localJdk17) {
  env.JAVA_HOME = localJdk17;
  env.Path = `${path.join(localJdk17, 'bin')};${env.Path ?? ''}`;
}

run('TypeScript', process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
run('V4 static gate', 'node', ['scripts/v4-regression-check.js']);
run('GB18030 timetable import', 'node', ['scripts/course-import-fixture-check.js']);
run('Android course fixture', 'node', ['scripts/prepare-android-course-fixture-v4.js']);
run('Daily task rules', 'node', ['scripts/task-rules-check.js']);
run('Notification rules', 'node', ['scripts/notification-rules-check.js']);
run('Plan relation rules', 'node', ['scripts/plan-rules-check.js']);
run('Legacy data compatibility', 'node', ['scripts/legacy-compat-check.js']);
run('UI consistency', 'node', ['scripts/ui-consistency-check.js']);
run('Backup and restore rules', 'node', ['scripts/backup-rules-check.js']);
run('Android environment', 'node', ['scripts/android-env-check.js'], env);
run('Android device state', 'powershell', ['-ExecutionPolicy', 'Bypass', '-File', 'scripts/check-android-device-v4.ps1']);
run('Release audit report', 'node', ['scripts/v4-release-audit.js']);
run('Completion audit report', 'node', ['scripts/v4-completion-audit.js']);
run('Release docs consistency', 'node', ['scripts/release-docs-check.js']);

console.log('\nPetPlan V4 factory check passed.');
