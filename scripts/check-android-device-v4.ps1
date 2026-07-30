[CmdletBinding()]
param(
  [switch]$Reconnect,
  [int]$WaitSeconds = 0
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$reportRoot = Join-Path $projectRoot 'dist\android'
$reportPath = Join-Path $reportRoot 'PetPlan-v4-android-device-state-report.txt'
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'

New-Item -ItemType Directory -Force $reportRoot | Out-Null

if (!(Test-Path $adb)) {
  @(
    'PetPlan V4 Android device state report'
    "GeneratedAt: $(Get-Date -Format s)"
    "AdbPath: $adb"
    'AdbAvailable: false'
    'DeviceState: adb-missing'
    'NextStep: Install Android SDK platform-tools or set ANDROID_HOME.'
  ) | Set-Content -LiteralPath $reportPath -Encoding UTF8
  throw "adb.exe not found at $adb."
}

if ($Reconnect) {
  & $adb reconnect offline | Out-Null
  Start-Sleep -Seconds 2
}

function Get-AdbDevicesOutput {
  return (& $adb devices) -join [Environment]::NewLine
}

$deadline = (Get-Date).AddSeconds([Math]::Max(0, $WaitSeconds))
$devicesOutput = Get-AdbDevicesOutput
while ($WaitSeconds -gt 0 -and $devicesOutput -notmatch '\tdevice(\r?\n|$)' -and (Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  $devicesOutput = Get-AdbDevicesOutput
}

$deviceLines = @($devicesOutput -split '\r?\n' | Where-Object { $_ -match '\S+\s+\S+$' -and $_ -notmatch '^List of devices' })
$states = @($deviceLines | ForEach-Object {
  $parts = $_ -split '\s+'
  [PSCustomObject]@{ Id = $parts[0]; State = $parts[1] }
})

$deviceState = if ($states.Count -eq 0) {
  'none'
} elseif ($states.Count -gt 1) {
  'multiple'
} else {
  $states[0].State
}

$nextStep = switch ($deviceState) {
  'device' { 'Device is ready. Run npm run install:android:release:v4.' }
  'unauthorized' { 'Unlock the phone and allow the USB debugging prompt, then rerun this check.' }
  'offline' { 'Unlock the phone, reconnect USB, or toggle USB debugging, then rerun this check.' }
  'none' { 'Connect the Android phone with USB debugging enabled, then rerun this check.' }
  'multiple' { 'Keep exactly one Android device connected, then rerun this check.' }
  default { "Resolve adb device state '$deviceState', then rerun this check." }
}

@(
  'PetPlan V4 Android device state report'
  "GeneratedAt: $(Get-Date -Format s)"
  "AdbPath: $adb"
  'AdbAvailable: true'
  "ReconnectAttempted: $([bool]$Reconnect)"
  "WaitSeconds: $WaitSeconds"
  "DeviceState: $deviceState"
  'AdbDevicesOutput:'
  $devicesOutput
  "NextStep: $nextStep"
) | Set-Content -LiteralPath $reportPath -Encoding UTF8

Write-Output "PetPlan V4 Android device state: $deviceState"
Write-Output "Next step: $nextStep"
Write-Output "Device state report: $reportPath"
