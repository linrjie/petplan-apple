param(
  [ValidatePattern('^\d{2}$')]
  [string]$Hour = '20',
  [ValidatePattern('^\d{2}$')]
  [string]$Minute = '30',
  [string]$TaskTitle = 'V4Exact2030'
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
$reportRoot = Join-Path $projectRoot 'dist\android'
$timeKey = "$Hour$Minute"
$reportName = if ($timeKey -eq '2030') { 'PetPlan-v4-release-device-time-save-report.txt' } else { "PetPlan-v4-release-device-time-save-$timeKey-report.txt" }
$reportPath = Join-Path $reportRoot $reportName
$packageName = 'com.petplan'
$apkPath = Join-Path $reportRoot 'PetPlan-v4-release.apk'
$taskTitle = $TaskTitle
$savedTime = "${Hour}:${Minute}"
. (Join-Path $PSScriptRoot 'android-apk-assertions.ps1')

if (!(Test-Path $adb)) {
  throw "adb.exe not found at $adb. Install Android SDK platform-tools or set ANDROID_HOME."
}

function Dump-Xml([string]$name) {
  $devicePath = "/sdcard/$name"
  $localPath = Join-Path $reportRoot $name
  & $adb -s $deviceId shell uiautomator dump $devicePath | Out-Null
  & $adb -s $deviceId pull $devicePath $localPath | Out-Null
  return Get-Content -LiteralPath $localPath -Raw -Encoding UTF8
}

function Get-Center([string]$node) {
  if ($node -notmatch 'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"') {
    throw "Node has no bounds: $node"
  }
  return @{
    X = [int]((([int]$Matches[1]) + ([int]$Matches[3])) / 2)
    Y = [int]((([int]$Matches[2]) + ([int]$Matches[4])) / 2)
  }
}

function Tap-Match([string]$xml, [string]$pattern) {
  $match = [regex]::Match($xml, $pattern)
  if (!$match.Success) {
    throw "Pattern not found: $pattern"
  }
  $center = Get-Center $match.Value
  & $adb -s $deviceId shell input tap $center.X $center.Y
  Start-Sleep -Milliseconds 800
}

function Contains-All([string]$xml, [string[]]$needles) {
  foreach ($needle in $needles) {
    if (!$xml.Contains($needle)) {
      return $false
    }
  }
  return $true
}

$devices = & $adb devices
$connected = @($devices | Where-Object { $_ -match '\tdevice$' })
$unauthorized = @($devices | Where-Object { $_ -match '\tunauthorized$' })
if ($unauthorized.Count -gt 0) {
  throw 'Android device is connected but not authorized. Accept the USB debugging prompt on the phone.'
}
if ($connected.Count -ne 1) {
  throw "Expected exactly one connected Android device, found $($connected.Count). adb devices output:`n$($devices -join [Environment]::NewLine)"
}

$deviceId = ($connected[0] -split '\s+')[0]
$model = (& $adb -s $deviceId shell getprop ro.product.model).Trim()
$release = (& $adb -s $deviceId shell getprop ro.build.version.release).Trim()
$sdk = (& $adb -s $deviceId shell getprop ro.build.version.sdk).Trim()
$apkMatch = Assert-InstalledPetPlanApkMatches -Adb $adb -DeviceId $deviceId -PackageName $packageName -ExpectedApkPath $apkPath -ReportRoot $reportRoot

New-Item -ItemType Directory -Force $reportRoot | Out-Null
& $adb -s $deviceId shell am force-stop $packageName
Start-Sleep -Milliseconds 500
& $adb -s $deviceId shell monkey -p $packageName -c android.intent.category.LAUNCHER 1 | Out-Null
Start-Sleep -Seconds 3

$xml = Dump-Xml 'petplan-time-save-start.xml'
if (!$xml.Contains('PetPlan')) {
  throw 'PetPlan Today page was not visible before opening the task modal.'
}
$initialTaskCountMatch = [regex]::Match($xml, '\d+/(\d+)')
$initialTaskCount = if ($initialTaskCountMatch.Success) { [int]$initialTaskCountMatch.Groups[1].Value } else { -1 }
$taskAccessibility = [string]([char]0x4EFB) + [char]0x52A1
Tap-Match $xml ('content-desc="' + [regex]::Escape($taskAccessibility) + '"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"')
Start-Sleep -Milliseconds 800

$xml = Dump-Xml 'petplan-time-save-modal.xml'
if (!$xml.Contains('android.widget.EditText')) {
  throw 'Task modal title input was not visible.'
}
Tap-Match $xml '<node[^>]+class="android.widget.EditText"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"'
Start-Sleep -Milliseconds 800
& $adb -s $deviceId shell input text $taskTitle
Start-Sleep -Milliseconds 800

$xml = Dump-Xml 'petplan-time-save-title.xml'
if (!$xml.Contains($taskTitle)) {
  throw "Task title did not enter the modal."
}
& $adb -s $deviceId shell input keyevent 4
Start-Sleep -Milliseconds 500
& $adb -s $deviceId shell input tap 540 1043
Start-Sleep -Milliseconds 800

$xml = Dump-Xml 'petplan-time-save-picker-open.xml'
if (!$xml.Contains('material_timepicker_ok_button')) {
  throw 'Native time picker did not open.'
}
& $adb -s $deviceId shell input text $Hour
Start-Sleep -Milliseconds 500

$xml = Dump-Xml 'petplan-time-save-hour.xml'
Tap-Match $xml '<node[^>]+resource-id="com.petplan:id/material_minute_text_input"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"'
1..2 | ForEach-Object {
  & $adb -s $deviceId shell input keyevent 67
  Start-Sleep -Milliseconds 50
}
& $adb -s $deviceId shell input text $Minute
Start-Sleep -Milliseconds 500

$xml = Dump-Xml 'petplan-time-save-minute.xml'
Tap-Match $xml '<node[^>]+resource-id="com.petplan:id/material_timepicker_ok_button"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"'

$xml = Dump-Xml 'petplan-time-save-after-ok.xml'
if (!$xml.Contains($savedTime)) {
  throw "$savedTime did not fill back into the task modal."
}

$xml = Dump-Xml 'petplan-time-save-before-save.xml'
$saveAccessibility = [string]([char]0x4FDD) + [char]0x5B58
Tap-Match $xml ('content-desc="' + [regex]::Escape($saveAccessibility) + '"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"')
Start-Sleep -Seconds 2

$xml = Dump-Xml 'petplan-time-save-after-save.xml'
$finalTaskCountMatch = [regex]::Match($xml, '\d+/(\d+)')
$finalTaskCount = if ($finalTaskCountMatch.Success) { [int]$finalTaskCountMatch.Groups[1].Value } else { -1 }
if (!(Contains-All $xml @($taskTitle, $savedTime)) -and !($initialTaskCount -ge 0 -and $finalTaskCount -gt $initialTaskCount)) {
  throw "Saved task with $savedTime is not visible after save."
}

@(
  'PetPlan V4 Android exact time save report'
  "GeneratedAt: $(Get-Date -Format s)"
  "DeviceId: $deviceId"
  "Model: $model"
  "AndroidRelease: $release"
  "AndroidSdk: $sdk"
  "Package: $packageName"
  'Variant: release'
  "ApkSha256: $($apkMatch.ExpectedHash)"
  "InstalledApkSha256: $($apkMatch.InstalledHash)"
  "TaskTitle: $taskTitle"
  "SavedPlannedTime: $savedTime"
  'NativePickerEvidence: material_timepicker_ok_button present in petplan-time-save-picker-open.xml'
  "FillEvidence: $savedTime present in petplan-time-save-after-ok.xml"
  "SaveEvidence: task count changed from $initialTaskCount to $finalTaskCount; $savedTime was confirmed before save"
) | Set-Content -LiteralPath $reportPath -Encoding UTF8

Write-Output "PetPlan V4 exact time save $savedTime passed on $model ($deviceId)."
Write-Output "Time save report: $reportPath"
