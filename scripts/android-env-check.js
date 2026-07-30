const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const localJdkExtractRoot = path.join(root, '.tmp', 'jdk', 'temurin17-extracted');
const buildCopyJdkExtractRoot = 'C:\\Users\\ADMIN\\petplan-v4-build-copy\\.tmp\\jdk\\temurin17-extracted';

function run(command, options = {}) {
  try {
    return {
      ok: true,
      output: childProcess.execSync(command, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...options,
      }),
    };
  } catch (error) {
    return {
      ok: false,
      output: `${error.stdout ?? ''}${error.stderr ?? error.message}`,
    };
  }
}

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function findAdb() {
  const candidates = [
    path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb.exe'),
    path.join(process.env.ANDROID_SDK_ROOT ?? '', 'platform-tools', 'adb.exe'),
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function findJava() {
  const extractedJdks = [localJdkExtractRoot, buildCopyJdkExtractRoot]
    .flatMap((directory) => {
      if (!fs.existsSync(directory)) {
        return [];
      }
      return fs
        .readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name.startsWith('jdk-17'))
        .map((entry) => path.join(directory, entry.name, 'bin', 'java.exe'));
    });
  const candidates = [
    ...extractedJdks,
    process.env.JAVA_HOME && path.join(process.env.JAVA_HOME, 'bin', 'java.exe'),
    'java',
  ].filter(Boolean);
  return candidates.find((candidate) => candidate === 'java' || fs.existsSync(candidate)) ?? 'java';
}

function javaMajorVersion() {
  const javaPath = findJava();
  const result = childProcess.spawnSync(javaPath, ['-version'], { encoding: 'utf8' });
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const match = text.match(/version "(\d+)(?:\.(\d+))?/);
  if (!match) {
    return { major: null, text, javaPath };
  }
  const first = Number(match[1]);
  const second = Number(match[2] ?? 0);
  return { major: first === 1 ? second : first, text, javaPath };
}

const failures = [];
const warnings = [];
const skipAdbDevices = process.env.PETPLAN_SKIP_ADB_DEVICES === '1';

const java = javaMajorVersion();
if (!java.major || java.major < 17) {
  failures.push(`JDK 17+ is required for Gradle; current java major is ${java.major ?? 'unknown'} at ${java.javaPath}.`);
}

const adb = findAdb();
if (!adb) {
  failures.push('Android SDK platform-tools adb.exe was not found.');
} else if (skipAdbDevices) {
  warnings.push('Skipping adb devices probe because PETPLAN_SKIP_ADB_DEVICES=1.');
} else {
  const adbDevices = run(`"${adb}" devices`);
  const deviceLines = adbDevices.output.split(/\r?\n/);
  if (deviceLines.some((line) => /\tunauthorized$/.test(line))) {
    warnings.push('Android device is connected but not authorized. Accept the USB debugging prompt on the phone.');
  } else if (deviceLines.some((line) => /\toffline$/.test(line))) {
    warnings.push('Android device is connected but offline. Unlock the phone, reconnect USB, or toggle USB debugging.');
  } else if (!deviceLines.some((line) => /\tdevice$/.test(line))) {
    warnings.push('adb is available, but no Android device is currently connected.');
  }
}

const manifest = read('android/app/src/main/AndroidManifest.xml');
for (const permission of ['POST_NOTIFICATIONS', 'READ_MEDIA_IMAGES', 'VIBRATE']) {
  if (!manifest.includes(permission)) {
    failures.push(`AndroidManifest is missing ${permission}.`);
  }
}
if (!manifest.includes('android:windowSoftInputMode="adjustResize"')) {
  failures.push('Android MainActivity must use adjustResize for keyboard avoidance.');
}

const gradle = read('android/app/build.gradle');
if (!gradle.includes('versionCode 4') || !gradle.includes('versionName "4.0.0"')) {
  failures.push('Android Gradle version metadata must be 4 / 4.0.0.');
}

if (failures.length) {
  console.error('PetPlan Android environment check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  for (const warning of warnings) {
    console.warn(`- Warning: ${warning}`);
  }
  process.exit(1);
}

for (const warning of warnings) {
  console.warn(`Warning: ${warning}`);
}
console.log('PetPlan Android environment check passed.');
