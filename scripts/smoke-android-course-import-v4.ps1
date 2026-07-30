param(
  [switch]$ConfirmImport
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdkRoot 'platform-tools\adb.exe'
$reportRoot = Join-Path $projectRoot 'dist\android'
$reportPath = Join-Path $reportRoot 'PetPlan-v4-release-device-course-import-report.txt'
$pickerScreenshotPath = Join-Path $reportRoot 'PetPlan-v4-release-device-course-picker-download.png'
$previewScreenshotPath = Join-Path $reportRoot 'PetPlan-v4-release-device-course-preview.png'
$previewXmlName = 'petplan-course-import-preview.xml'
$previewXmlPath = Join-Path $reportRoot $previewXmlName
$packageName = 'com.petplan'
$apkPath = Join-Path $reportRoot 'PetPlan-v4-release.apk'
$fixturePath = Join-Path $reportRoot 'PetPlan-v4-lingnan-gb18030-fixture.xls'
$androidFixturePath = '/sdcard/Download/PetPlan-v4-lingnan-gb18030-fixture.xls'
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
  Start-Sleep -Milliseconds 900
}

function Assert-Foreground([string]$packagePattern) {
  $activityTop = (& $adb -s $deviceId shell dumpsys activity top) -join [Environment]::NewLine
  if ($activityTop -notmatch $packagePattern -or $activityTop -notmatch 'mResumed=true') {
    throw "Expected foreground activity matching $packagePattern."
  }
}

function U([int[]]$codes) {
  return -join ($codes | ForEach-Object { [char]$_ })
}

New-Item -ItemType Directory -Force $reportRoot | Out-Null

if (!(Test-Path $fixturePath)) {
  & node (Join-Path $PSScriptRoot 'prepare-android-course-fixture-v4.js') | Out-Null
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
$labelCourseCalendar = U @(0x8BFE, 0x7A0B, 0x65E5, 0x5386)
$labelExcelImport = U @(0x6587, 0x4EF6, 0x5BFC, 0x5165)
$labelImportPreview = U @(0x5BFC, 0x5165, 0x9884, 0x89C8)
$labelConfirmCourse = U @(0x5DF2, 0x751F, 0x6210, 0x53EF, 0x7528, 0x8BFE, 0x7A0B, 0x8868)
$labelDetectedTwo = (U @(0x5DF2, 0x8BC6, 0x522B)) + ' 2 ' + (U @(0x6761, 0x5019, 0x9009, 0x8BFE, 0x7A0B))
$labelEnglish = U @(0x5927, 0x5B66, 0x82F1, 0x8BED)
$labelBasketball = U @(0x4F53, 0x80B2, 0xFF08, 0x7BEE, 0x7403, 0xFF09)
$labelConfirmImport = U @(0x7ACB, 0x5373, 0x5BFC, 0x5165)
$labelFailure = U @(0x5931, 0x8D25)

& $adb -s $deviceId push $fixturePath $androidFixturePath | Out-Null
& $adb -s $deviceId shell am force-stop $packageName
Start-Sleep -Milliseconds 500
& $adb -s $deviceId shell monkey -p $packageName -c android.intent.category.LAUNCHER 1 | Out-Null
Start-Sleep -Seconds 3
Assert-Foreground 'ACTIVITY com\.petplan/\.MainActivity'

$xml = Dump-Xml 'petplan-course-import-start.xml'
if (!$xml.Contains('com.petplan')) {
  throw 'PetPlan UI tree was not visible before opening course import.'
}

& $adb -s $deviceId shell input tap 540 2310
Start-Sleep -Seconds 2
$xml = Dump-Xml 'petplan-course-import-course-tab.xml'
if (!$xml.Contains($labelCourseCalendar) -or !$xml.Contains($labelExcelImport)) {
  throw 'Course tab or Excel import button was not visible.'
}

Tap-Match $xml ('<node[^>]+content-desc="' + [regex]::Escape($labelExcelImport) + '"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"')
Start-Sleep -Seconds 2
Assert-Foreground 'ACTIVITY com\.android\.documentsui/\.picker\.PickActivity'

& $adb -s $deviceId shell input tap 84 156
Start-Sleep -Seconds 1
& $adb -s $deviceId shell input tap 300 672
Start-Sleep -Seconds 2
& $adb -s $deviceId shell screencap -p /sdcard/petplan-course-picker-download.png
& $adb -s $deviceId pull /sdcard/petplan-course-picker-download.png $pickerScreenshotPath | Out-Null
& $adb -s $deviceId shell rm /sdcard/petplan-course-picker-download.png | Out-Null

$deviceFixture = (& $adb -s $deviceId shell ls -l $androidFixturePath).Trim()
if (!$deviceFixture.Contains('PetPlan-v4-lingnan-gb18030-fixture.xls')) {
  throw "Fixture file was not present in Android Download: $androidFixturePath"
}

# Vivo DocumentsUI exposes the Download grid visually but may kill uiautomator dump while rendering thumbnails.
# The fixture card is placed in the first visible file tile after folders on this test device.
& $adb -s $deviceId shell input tap 300 1510
Start-Sleep -Seconds 5
Assert-Foreground 'ACTIVITY com\.petplan/\.MainActivity'

$xml = Dump-Xml $previewXmlName
$initialPreviewXml = $xml
& $adb -s $deviceId shell screencap -p /sdcard/petplan-course-preview.png
& $adb -s $deviceId pull /sdcard/petplan-course-preview.png $previewScreenshotPath | Out-Null
& $adb -s $deviceId shell rm /sdcard/petplan-course-preview.png | Out-Null

# The second candidate is below the fold on the real device; scroll once so the
# preview assertions cover both imported courses.
& $adb -s $deviceId shell input swipe 540 1900 540 700 500
Start-Sleep -Milliseconds 900
$xml = Dump-Xml $previewXmlName

$previewNeedles = @($labelImportPreview, $labelConfirmCourse, $labelDetectedTwo, $labelEnglish, $labelBasketball)
$previewEvidenceXml = $initialPreviewXml + $xml
foreach ($needle in $previewNeedles) {
  if (!$previewEvidenceXml.Contains($needle)) {
    throw "Course import preview did not contain expected text: $needle"
  }
}
if ($xml.Contains('Unknown encoding') -or $xml.Contains('gb18030') -and $xml.Contains($labelFailure)) {
  throw 'Course import preview contains an encoding failure.'
}

$confirmEvidence = 'skipped'
if ($ConfirmImport) {
  $xml = Dump-Xml 'petplan-course-import-before-confirm.xml'
  Tap-Match $xml ('<node[^>]+content-desc="' + [regex]::Escape($labelConfirmImport) + '"[^>]+bounds="\[[0-9,]+\]\[[0-9,]+\]"')
  Start-Sleep -Seconds 2
  $xml = Dump-Xml 'petplan-course-import-after-confirm.xml'
  if (!$xml.Contains($labelCourseCalendar) -or !$xml.Contains($labelEnglish)) {
    throw 'Confirmed import did not return to course calendar with imported course visible.'
  }
  $confirmEvidence = 'confirmed'
}

@(
  'PetPlan V4 Android course import picker smoke report'
  "GeneratedAt: $(Get-Date -Format s)"
  "DeviceId: $deviceId"
  "Model: $model"
  "AndroidRelease: $release"
  "AndroidSdk: $sdk"
  "Package: $packageName"
  'Variant: release'
  "ApkSha256: $($apkMatch.ExpectedHash)"
  "InstalledApkSha256: $($apkMatch.InstalledHash)"
  "FixturePath: $fixturePath"
  "AndroidFixturePath: $androidFixturePath"
  "AndroidFixtureEvidence: $deviceFixture"
  'PickerPath: Android system picker -> Download'
  'PreviewEvidence: import preview, confirm course, 2 candidate courses, English, basketball'
  'EncodingFailureEvidence: Unknown encoding gb18030 not present'
  "ConfirmImport: $confirmEvidence"
  "PickerScreenshot: $pickerScreenshotPath"
  "PreviewScreenshot: $previewScreenshotPath"
  "PreviewXml: $previewXmlPath"
) | Set-Content -LiteralPath $reportPath -Encoding UTF8

Write-Output "PetPlan V4 course import picker smoke passed on $model ($deviceId)."
Write-Output "Course import report: $reportPath"
Write-Output "Preview screenshot: $previewScreenshotPath"
