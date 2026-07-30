[CmdletBinding()]
param(
  [ValidateSet('release', 'debug')]
  [string]$Variant = 'release'
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$apkName = if ($Variant -eq 'debug') { 'PetPlan-v4-debug.apk' } else { 'PetPlan-v4-release.apk' }
$apkPath = Join-Path $projectRoot "dist\android\$apkName"
$metadataPath = Join-Path $projectRoot "dist\android\PetPlan-v4-$Variant-output-metadata.json"
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
$reportRoot = Join-Path $projectRoot 'dist\android'
$reportPath = Join-Path $reportRoot "PetPlan-v4-$Variant-device-install-report.txt"

if (!(Test-Path $apkPath)) {
  throw "APK not found at $apkPath. Run npm run build:android:$Variant`:v4 first."
}

if (!(Test-Path $metadataPath)) {
  throw "APK metadata not found at $metadataPath. Run npm run build:android:$Variant`:v4 first."
}

if (!(Test-Path $adb)) {
  throw "adb.exe not found at $adb. Install Android SDK platform-tools or set ANDROID_HOME."
}

$devices = & $adb devices
$connected = @($devices | Where-Object { $_ -match '\tdevice$' })
$unauthorized = @($devices | Where-Object { $_ -match '\tunauthorized$' })
if ($unauthorized.Count -gt 0) {
  throw "Android device is connected but not authorized. Unlock the phone, accept the USB debugging prompt, then run this command again.`nadb devices output:`n$($devices -join [Environment]::NewLine)"
}
if ($connected.Count -ne 1) {
  throw "Expected exactly one connected Android device, found $($connected.Count). adb devices output:`n$($devices -join [Environment]::NewLine)"
}

$deviceId = ($connected[0] -split '\s+')[0]
$model = (& $adb -s $deviceId shell getprop ro.product.model).Trim()
$release = (& $adb -s $deviceId shell getprop ro.build.version.release).Trim()
$sdk = (& $adb -s $deviceId shell getprop ro.build.version.sdk).Trim()

$metadata = Get-Content -LiteralPath $metadataPath -Raw | ConvertFrom-Json
$targetVersionCode = [string]$metadata.elements[0].versionCode
$targetVersionName = [string]$metadata.elements[0].versionName
$targetHash = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash

New-Item -ItemType Directory -Force $reportRoot | Out-Null

function Get-InstalledApkHash {
  $pathLine = (& $adb -s $deviceId shell pm path com.petplan | Select-Object -First 1).Trim()
  if ($pathLine -notmatch '^package:(.+)$') {
    return $null
  }

  $remotePath = $Matches[1]
  $localPath = Join-Path $reportRoot "installed-com.petplan-$Variant-base.apk"
  & $adb -s $deviceId pull $remotePath $localPath | Out-Null
  return (Get-FileHash -LiteralPath $localPath -Algorithm SHA256).Hash
}

function Get-PetPlanInstallInfo {
  $installedText = (& $adb -s $deviceId shell dumpsys package com.petplan) -join [Environment]::NewLine
  $name = if ($installedText -match 'versionName=([^\s]+)') { $Matches[1] } else { 'unknown' }
  $code = if ($installedText -match 'versionCode=(\d+)') { $Matches[1] } else { 'unknown' }
  $installedHash = Get-InstalledApkHash
  $matchesVersion = $name -eq $targetVersionName -and $code -eq $targetVersionCode
  return @{
    Text = $installedText
    VersionName = $name
    VersionCode = $code
    ApkSha256 = $installedHash
    MatchesTarget = $matchesVersion -and $installedHash -eq $targetHash
  }
}

function Write-InstallReport {
  param(
    [string]$Status,
    [hashtable]$Info,
    [string]$FailureReason = '',
    [string]$AdbInstallOutput = ''
  )

  @(
    'PetPlan V4 Android install report'
    "GeneratedAt: $(Get-Date -Format s)"
    "Variant: $Variant"
    "DeviceId: $deviceId"
    "Model: $model"
    "AndroidRelease: $release"
    "AndroidSdk: $sdk"
    "InstallStatus: $Status"
    "ApkPath: $apkPath"
    "ApkSha256: $targetHash"
    "InstalledPackage: com.petplan"
    "InstalledVersionCode: $($Info.VersionCode)"
    "InstalledVersionName: $($Info.VersionName)"
    "InstalledApkSha256: $($Info.ApkSha256)"
    "FailureReason: $FailureReason"
    'AdbInstallOutput:'
    $AdbInstallOutput
  ) | Set-Content -LiteralPath $reportPath -Encoding UTF8
}

$installStatus = 'already-installed'
$adbInstallOutput = ''
$installInfo = Get-PetPlanInstallInfo
if (!$installInfo.MatchesTarget) {
  $installStatus = 'installed'
  $adbOutPath = Join-Path $reportRoot "adb-install-$Variant.out.txt"
  $adbErrPath = Join-Path $reportRoot "adb-install-$Variant.err.txt"
  Remove-Item -LiteralPath $adbOutPath, $adbErrPath -Force -ErrorAction SilentlyContinue
  $process = Start-Process -FilePath $adb -ArgumentList @('-s', $deviceId, 'install', '-r', $apkPath) -PassThru -WindowStyle Hidden -RedirectStandardOutput $adbOutPath -RedirectStandardError $adbErrPath
  if (!$process.WaitForExit(120000)) {
    Stop-Process -Id $process.Id -Force
    $installStatus = 'install-timeout'
    $installInfo = Get-PetPlanInstallInfo
    $adbInstallOutput = @(
      if (Test-Path $adbOutPath) { Get-Content -LiteralPath $adbOutPath -Raw }
      if (Test-Path $adbErrPath) { Get-Content -LiteralPath $adbErrPath -Raw }
    ) -join [Environment]::NewLine
    Write-InstallReport -Status $installStatus -Info $installInfo -FailureReason 'adb install timed out; approve the phone install confirmation and rerun.' -AdbInstallOutput $adbInstallOutput
    throw 'adb install timed out. Unlock the phone and approve the install confirmation, then run this command again.'
  } else {
    $process.Refresh()
    $exitCode = if ($null -ne $process.ExitCode -and $process.ExitCode -ne '') { [string]$process.ExitCode } else { 'unknown' }
    if ($exitCode -ne '0') {
      $installStatus = "install-exit-$exitCode"
    }
  }
  $adbInstallOutput = @(
    if (Test-Path $adbOutPath) { Get-Content -LiteralPath $adbOutPath -Raw }
    if (Test-Path $adbErrPath) { Get-Content -LiteralPath $adbErrPath -Raw }
  ) -join [Environment]::NewLine

  $installInfo = Get-PetPlanInstallInfo
  if (!$installInfo.MatchesTarget -and $installStatus -ne 'install-timeout') {
    $remoteApkPath = "/data/local/tmp/PetPlan-v4-$Variant.apk"
    $pmOutput = @(
      'FallbackInstall: adb push + shell pm install'
      (& $adb -s $deviceId push $apkPath $remoteApkPath 2>&1 | Out-String)
      (& $adb -s $deviceId shell pm install -r $remoteApkPath 2>&1 | Out-String)
    ) -join [Environment]::NewLine
    $adbInstallOutput = @($adbInstallOutput, $pmOutput) -join [Environment]::NewLine
    $installStatus = "$installStatus;pm-install-attempted"
    $installInfo = Get-PetPlanInstallInfo
  }
  if (!$installInfo.MatchesTarget) {
    $failureReason = if ($adbInstallOutput -match 'INSTALL_FAILED_ABORTED') { 'Android rejected the install request; approve the phone install confirmation and rerun.' } else { "Installed APK hash does not match the local $Variant APK." }
    Write-InstallReport -Status $installStatus -Info $installInfo -FailureReason $failureReason -AdbInstallOutput $adbInstallOutput
    throw "adb install did not produce the expected PetPlan APK. Status: $installStatus. Installed version/hash: $($installInfo.VersionName) ($($installInfo.VersionCode)) $($installInfo.ApkSha256). Expected: $targetVersionName ($targetVersionCode) $targetHash."
  } elseif ($installStatus -match '^install-exit') {
    $installStatus = 'installed'
  }
}

Write-InstallReport -Status $installStatus -Info $installInfo -AdbInstallOutput $adbInstallOutput

Write-Output "PetPlan V4 installed on $model ($deviceId)."
Write-Output "Installed version: $($installInfo.VersionName) ($($installInfo.VersionCode))"
Write-Output "Install status: $installStatus"
Write-Output "Install report: $reportPath"
