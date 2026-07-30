const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');

function runNodeScript(relativePath) {
  return spawnSync(process.execPath, [path.join(root, relativePath)], {
    cwd: root,
    encoding: 'utf8',
    stdio: 'inherit',
  });
}

const readiness = runNodeScript('scripts/ios-readiness-check.js');
if (readiness.status !== 0) {
  process.exit(readiness.status ?? 1);
}

if (process.platform === 'win32') {
  console.log('PetPlan iOS prebuild configuration gate passed on Windows.');
  console.log('External gate: Expo does not generate the iOS native project on Windows; EAS cloud build must prove native prebuild.');
  console.log('No iOS project or IPA was generated.');
  process.exit(0);
}

const expoCli = path.join(root, 'node_modules/expo/bin/cli');
const prebuild = spawnSync(
  process.execPath,
  [expoCli, 'prebuild', '--platform', 'ios', '--no-install', '--clean'],
  {
    cwd: root,
    encoding: 'utf8',
    stdio: 'inherit',
  }
);

if (prebuild.status !== 0) {
  process.exit(prebuild.status ?? 1);
}

console.log('PetPlan iOS native prebuild passed.');
