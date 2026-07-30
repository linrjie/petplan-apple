const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist', 'android');
const fixturePath = path.join(dist, 'PetPlan-v4-lingnan-gb18030-fixture.xls');
const reportPath = path.join(dist, 'PetPlan-v4-course-fixture-report.txt');
const androidTarget = '/sdcard/Download/PetPlan-v4-lingnan-gb18030-fixture.xls';
const skipAdbPush = process.env.PETPLAN_SKIP_ADB_PUSH === '1';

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

const { parseHtmlSpreadsheetCourses } = require(path.join(root, 'src/services/htmlSpreadsheetImport.ts'));

function sha256(bytes) {
  const hash = crypto.createHash('sha256');
  hash.update(bytes);
  return hash.digest('hex').toUpperCase();
}

function findAdb() {
  const candidates = [
    process.env.ADB,
    process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'platform-tools', 'adb.exe'),
    process.env.ANDROID_SDK_ROOT && path.join(process.env.ANDROID_SDK_ROOT, 'platform-tools', 'adb.exe'),
    path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'adb',
  ].filter(Boolean);

  return candidates.find((candidate) => candidate === 'adb' || fs.existsSync(candidate)) ?? null;
}

function connectedDevices(adb) {
  const result = spawnSync(adb, ['devices'], { encoding: 'utf8' });
  if (result.status !== 0) {
    return { error: (result.stderr || result.stdout || '').trim() || 'adb devices failed', devices: [] };
  }

  const devices = result.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/\s+/))
    .filter((parts) => parts[1] === 'device')
    .map((parts) => parts[0]);

  return { devices };
}

const lingnanHtml = `
  <html>
    <head><meta http-equiv="Content-Type" content="text/html; charset=gb18030" /></head>
    <body>
      <h1>广东岭南职业技术学院 班级课表</h1>
      <table>
        <tr>
          <th>节次</th><th>时间</th>
          <th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th>
        </tr>
        <tr>
          <td>1-2</td><td>08:15-09:55</td>
          <td>大学英语 3.0 李老师 [1-12]周 1-2节 A101</td>
          <td>体育 1.0 王老师 [1-12]周 3-4节 篮球 体育馆</td>
          <td></td><td></td><td></td><td></td><td></td>
        </tr>
      </table>
    </body>
  </html>
`;

const gb18030Bytes = iconv.encode(lingnanHtml, 'gb18030');
const drafts = parseHtmlSpreadsheetCourses(gb18030Bytes);
const failures = [];

if (drafts.length !== 2) {
  failures.push(`expected 2 parsed course drafts, got ${drafts.length}`);
}
if (!drafts.some((draft) => draft.sourceTemplate === 'lingnan-html-xls')) {
  failures.push('fixture should parse through the Lingnan HTML xls path');
}

if (failures.length) {
  console.error('PetPlan V4 Android course fixture preparation failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(fixturePath, gb18030Bytes);

const report = [
  'PetPlan V4 Android course fixture',
  `GeneratedAt: ${new Date().toISOString()}`,
  `FixturePath: ${fixturePath}`,
  `FixtureBytes: ${gb18030Bytes.length}`,
  `FixtureSha256: ${sha256(gb18030Bytes)}`,
  `ParsedDrafts: ${drafts.length}`,
  `AndroidTarget: ${androidTarget}`,
];

const adb = skipAdbPush ? null : findAdb();
if (skipAdbPush) {
  report.push('AdbPush: skipped, PETPLAN_SKIP_ADB_PUSH=1');
} else if (!adb) {
  report.push('AdbPush: skipped, adb not found');
} else {
  const { error, devices } = connectedDevices(adb);
  if (error) {
    report.push(`AdbPush: skipped, ${error}`);
  } else if (devices.length !== 1) {
    report.push(`AdbPush: skipped, expected 1 connected device, got ${devices.length}`);
  } else {
    const push = spawnSync(adb, ['push', fixturePath, androidTarget], { encoding: 'utf8' });
    if (push.status === 0) {
      report.push(`AdbPush: ok, ${devices[0]} -> ${androidTarget}`);
    } else {
      report.push(`AdbPush: failed, ${(push.stderr || push.stdout || '').trim()}`);
      fs.writeFileSync(reportPath, `${report.join('\n')}\n`);
      console.error(`PetPlan V4 course fixture generated but adb push failed. Report: ${reportPath}`);
      process.exit(push.status ?? 1);
    }
  }
}

fs.writeFileSync(reportPath, `${report.join('\n')}\n`);
console.log(`PetPlan V4 Android course fixture ready: ${fixturePath}`);
console.log(`Report: ${reportPath}`);
