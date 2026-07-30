const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const failures = [];
const warnings = [];

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function requireValue(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

function hasPlugin(plugins, name) {
  return plugins.some((plugin) => plugin === name || (Array.isArray(plugin) && plugin[0] === name));
}

function pluginOptions(plugins, name) {
  const plugin = plugins.find((entry) => Array.isArray(entry) && entry[0] === name);
  return plugin?.[1] ?? null;
}

const appConfig = readJson('app.json');
const easConfig = readJson('eas.json');
const packageJson = readJson('package.json');
const easIgnore = read('.easignore');
const expo = appConfig.expo ?? {};
const ios = expo.ios ?? {};
const plugins = expo.plugins ?? [];

requireValue(expo.name === 'PetPlan', 'Expo app name must remain PetPlan.');
requireValue(expo.version === '4.0.0', 'Expo version must be 4.0.0 for the first iOS V4 build.');
requireValue(ios.bundleIdentifier === 'com.petplan', 'iOS bundleIdentifier must be com.petplan.');
requireValue(ios.buildNumber === '1', 'The first iOS V4 buildNumber must be 1.');
requireValue(ios.supportsTablet === false, 'PetPlan V4 iOS must be iPhone-only (supportsTablet false).');
requireValue(
  typeof ios.infoPlist?.NSPhotoLibraryUsageDescription === 'string' &&
    ios.infoPlist.NSPhotoLibraryUsageDescription.includes('课表图片'),
  'iOS photo library usage description must explain timetable image selection.'
);

for (const plugin of [
  'expo-build-properties',
  'expo-sqlite',
  'expo-notifications',
  'expo-image-picker',
  '@react-native-community/datetimepicker',
]) {
  requireValue(hasPlugin(plugins, plugin), `Expo config must include the ${plugin} plugin.`);
}

const buildProperties = pluginOptions(plugins, 'expo-build-properties');
requireValue(
  buildProperties?.ios?.deploymentTarget === '16.4',
  'iOS deployment target must be 16.4 for Expo SDK 57 (also satisfies the OCR pod iOS 15.5 minimum).'
);
const imagePicker = pluginOptions(plugins, 'expo-image-picker');
requireValue(
  typeof imagePicker?.photosPermission === 'string' && imagePicker.photosPermission.includes('课表图片'),
  'expo-image-picker must include a user-facing iOS photo permission message.'
);

const profiles = easConfig.build ?? {};
requireValue(
  profiles.development?.developmentClient === true &&
    profiles.development?.distribution === 'internal' &&
    profiles.development?.ios?.simulator === false,
  'EAS development profile must create a physical-device iOS development build.'
);
requireValue(
  profiles.preview?.distribution === 'internal' && profiles.preview?.ios?.simulator === false,
  'EAS preview profile must create an internal physical-device iOS build.'
);
requireValue(
  profiles.production?.ios?.simulator === false,
  'EAS production profile must create an App Store/TestFlight iOS build.'
);
requireValue(
  easConfig.submit?.production?.ios != null,
  'EAS production submit profile must include iOS.'
);
requireValue(
  easIgnore.split(/\r?\n/).includes('/android') && easIgnore.split(/\r?\n/).includes('/ios'),
  '.easignore must exclude both native directories so EAS cloud runs Continuous Native Generation.'
);
requireValue(
  packageJson.expo?.doctor?.reactNativeDirectoryCheck?.exclude?.includes(
    '@react-native-ml-kit/text-recognition'
  ),
  'Expo Doctor must use the project-specific OCR compatibility check instead of React Native Directory metadata.'
);

for (const dependency of [
  '@react-native-community/datetimepicker',
  '@react-native-ml-kit/text-recognition',
  'expo-build-properties',
  'expo-image-picker',
  'expo-notifications',
  'expo-sqlite',
]) {
  requireValue(Boolean(packageJson.dependencies?.[dependency]), `package.json must include ${dependency}.`);
}
for (const script of [
  'check:ios:v4',
  'check:ios-bundle:v4',
  'check:ios-prebuild:v4',
  'check:factory:apple:v4',
  'build:ios:preview:v4',
  'build:ios:production:v4',
  'submit:ios:testflight:v4',
]) {
  requireValue(Boolean(packageJson.scripts?.[script]), `package.json must expose ${script}.`);
}

const todayScreen = read('src/screens/TodayScreen.tsx');
const planScreen = read('src/screens/PlanScreen.tsx');
const notifications = read('src/services/notifications.ts');
const database = read('src/lib/database.ts');
const courseImport = read('src/services/courseImport.ts');

for (const [name, source] of [
  ['Today task editor', todayScreen],
  ['Plan task editor', planScreen],
]) {
  requireValue(
    source.includes("Platform.OS === 'ios'") &&
      source.includes('<DateTimePicker') &&
      source.includes('display="spinner"'),
    `${name} must expose the native iOS time picker.`
  );
  requireValue(
    !source.includes('仅 Android 设备支持原生时间选择器'),
    `${name} must not present an Android-only time-picker message on iOS.`
  );
}

requireValue(
  notifications.includes('requestPermissionsAsync({') &&
    notifications.includes('allowAlert: true') &&
    notifications.includes('allowSound: true'),
  'iOS notification permission must explicitly request alerts and sound.'
);
requireValue(
  notifications.includes("if (Platform.OS === 'android')") &&
    notifications.includes('setNotificationChannelAsync'),
  'Android notification channels must remain guarded from iOS.'
);

requireValue(
  database.includes("SQLite.openDatabaseAsync('petplan.db')"),
  'The native database must open petplan.db through expo-sqlite.'
);
for (const table of ['courses', 'tasks', 'plans', 'app_settings']) {
  requireValue(
    database.includes(`CREATE TABLE IF NOT EXISTS ${table}`),
    `SQLite initialization must create the ${table} table.`
  );
}
requireValue(
  courseImport.includes('TextRecognitionScript.CHINESE'),
  'OCR must request the Chinese recognition script.'
);

const requiredNativeFiles = [
  'node_modules/expo-sqlite/ios',
  'node_modules/@react-native-community/datetimepicker/src/datetimepicker.ios.js',
  'node_modules/@react-native-ml-kit/text-recognition/ios',
  'node_modules/@react-native-ml-kit/text-recognition/RNMLKitTextRecognition.podspec',
];
for (const relativePath of requiredNativeFiles) {
  requireValue(fs.existsSync(path.join(root, relativePath)), `Installed native dependency is missing ${relativePath}.`);
}

const ocrPodspecPath = path.join(
  root,
  'node_modules/@react-native-ml-kit/text-recognition/RNMLKitTextRecognition.podspec'
);
if (fs.existsSync(ocrPodspecPath)) {
  const ocrPodspec = fs.readFileSync(ocrPodspecPath, 'utf8');
  requireValue(ocrPodspec.includes(':ios => "15.5"'), 'OCR podspec must declare its iOS 15.5 minimum.');
  requireValue(
    ocrPodspec.includes("GoogleMLKit/TextRecognitionChinese"),
    'OCR podspec must include the Chinese ML Kit recognizer.'
  );
}

const expoCli = path.join(root, 'node_modules/expo/bin/cli');
if (fs.existsSync(expoCli)) {
  const configResult = spawnSync(process.execPath, [expoCli, 'config', '--type', 'public', '--json'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (configResult.status !== 0) {
    failures.push(`Expo public config could not be resolved: ${configResult.stderr.trim() || 'unknown error'}`);
  } else {
    try {
      const resolved = JSON.parse(configResult.stdout);
      requireValue(
        resolved.ios?.bundleIdentifier === 'com.petplan' &&
          resolved.ios?.buildNumber === '1' &&
          resolved.ios?.supportsTablet === false,
        'Resolved Expo config must preserve the iOS identifier, build number, and iPhone-only setting.'
      );
    } catch {
      failures.push('Expo public config did not return valid JSON.');
    }
  }
} else {
  failures.push('Expo CLI is not installed. Run npm ci before the iOS readiness check.');
}

if (!expo.extra?.eas?.projectId) {
  warnings.push('EAS projectId is not linked yet; run npx eas-cli init after signing in to the intended Expo account.');
}
warnings.push('Apple signing, TestFlight upload, notification delivery, SQLite migration, and OCR remain iPhone/EAS gates.');

if (failures.length) {
  console.error('PetPlan iOS readiness check failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('PetPlan iOS local readiness check passed.');
for (const warning of warnings) {
  console.log(`External gate: ${warning}`);
}
