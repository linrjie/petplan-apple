$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
$reportRoot = Join-Path $projectRoot 'dist\android'
$reportPath = Join-Path $reportRoot 'PetPlan-v4-release-device-smoke-report.txt'
$screenshotPath = Join-Path $reportRoot 'PetPlan-v4-release-device-home.png'
$deviceScreenshot = '/sdcard/PetPlan-v4-release-device-home.png'
$packageName = 'com.petplan'
$apkPath = Join-Path $reportRoot 'PetPlan-v4-release.apk'
. (Join-Path $PSScriptRoot 'android-apk-assertions.ps1')

if (!(Test-Path $adb)) {
  throw "adb.exe not found at $adb. Install Android SDK platform-tools or set ANDROID_HOME."
}

$devices = & $adb devices
$connected = @($devices | Where-Object { $_ -match '\tdevice$' })
$unauthorized = @($devices | Where-Object { $_ -match '\tunauthorized$' })
if ($unauthorized.Count -gt 0) {
  throw "Android device is connected but not authorized. Unlock the phone, accept the USB debugging prompt, then run this command again."
}
if ($connected.Count -ne 1) {
  throw "Expected exactly one connected Android device, found $($connected.Count). adb devices output:`n$($devices -join [Environment]::NewLine)"
}

$deviceId = ($connected[0] -split '\s+')[0]
$model = (& $adb -s $deviceId shell getprop ro.product.model).Trim()
$release = (& $adb -s $deviceId shell getprop ro.build.version.release).Trim()
$sdk = (& $adb -s $deviceId shell getprop ro.build.version.sdk).Trim()
$apkMatch = Assert-InstalledPetPlanApkMatches -Adb $adb -DeviceId $deviceId -PackageName $packageName -ExpectedApkPath $apkPath -ReportRoot $reportRoot

& $adb -s $deviceId logcat -c
& $adb -s $deviceId shell monkey -p $packageName -c android.intent.category.LAUNCHER 1 | Out-Null
Start-Sleep -Seconds 5

$appPid = (& $adb -s $deviceId shell pidof $packageName).Trim()
if (!$appPid) {
  throw "PetPlan did not start. pidof $packageName returned empty."
}

$activityTop = (& $adb -s $deviceId shell dumpsys activity top) -join [Environment]::NewLine
if ($activityTop -notmatch 'ACTIVITY com\.petplan/\.MainActivity' -or $activityTop -notmatch 'mResumed=true') {
  throw "PetPlan MainActivity is not the resumed foreground activity."
}

$logcat = (& $adb -s $deviceId logcat -d -t 500) -join [Environment]::NewLine
$crashPatterns = 'FATAL EXCEPTION|E AndroidRuntime|ReactNativeJS.*(?:Error|Exception)|Fatal signal'
$crashLines = @($logcat -split '\r?\n' | Where-Object { $_ -match $crashPatterns })
if ($crashLines.Count -gt 0) {
  throw "PetPlan launch log contains crash indicators:`n$($crashLines -join [Environment]::NewLine)"
}

New-Item -ItemType Directory -Force $reportRoot | Out-Null
& $adb -s $deviceId shell screencap -p $deviceScreenshot
& $adb -s $deviceId pull $deviceScreenshot $screenshotPath | Out-Null
& $adb -s $deviceId shell rm $deviceScreenshot | Out-Null

@(
  'PetPlan V4 Android smoke report'
  "GeneratedAt: $(Get-Date -Format s)"
  "DeviceId: $deviceId"
  "Model: $model"
  "AndroidRelease: $release"
  "AndroidSdk: $sdk"
  "Package: $packageName"
  "ApkSha256: $($apkMatch.ExpectedHash)"
  "InstalledApkSha256: $($apkMatch.InstalledHash)"
  "Pid: $appPid"
  'ForegroundActivity: com.petplan/.MainActivity'
  'ForegroundResumed: true'
  'CrashIndicators: none'
  "Screenshot: $screenshotPath"
) | Set-Content -LiteralPath $reportPath -Encoding UTF8

Write-Output "PetPlan V4 release smoke check passed on $model ($deviceId)."
Write-Output "Smoke report: $reportPath"
Write-Output "Screenshot: $screenshotPath"
