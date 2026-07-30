$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$buildRoot = 'C:\Users\ADMIN\petplan-v4-build-copy'
$jdkExtractRoot = Join-Path $buildRoot '.tmp\jdk\temurin17-extracted'
$sourceJdkExtractRoot = Join-Path $projectRoot '.tmp\jdk\temurin17-extracted'
$sourceJdkRoot = Get-ChildItem -LiteralPath $sourceJdkExtractRoot -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
$sdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$distRoot = Join-Path $projectRoot 'dist\android'
$apkSource = Join-Path $buildRoot 'android\app\build\outputs\apk\release\app-release.apk'
$apkTarget = Join-Path $distRoot 'PetPlan-v4-release.apk'
$metadataSource = Join-Path $buildRoot 'android\app\build\outputs\apk\release\output-metadata.json'
$metadataTarget = Join-Path $distRoot 'PetPlan-v4-release-output-metadata.json'

if (!$sourceJdkRoot -or !(Test-Path (Join-Path $sourceJdkRoot.FullName 'bin\java.exe'))) {
  throw "Temporary JDK 17 not found under $sourceJdkExtractRoot. Run npm run prepare:jdk17:v4 first."
}

if (!(Test-Path (Join-Path $sdkRoot 'platform-tools\adb.exe'))) {
  throw "Android SDK platform-tools not found under $sdkRoot."
}

New-Item -ItemType Directory -Force $buildRoot | Out-Null

robocopy $projectRoot $buildRoot /E /XD .git .expo .playwright-mcp .tmp android\.gradle android\app\build android\build node_modules dist /XF expo-*.log petplan-v4-home.png petplan-course-cleanup-check.png | Out-Null
if ($LASTEXITCODE -gt 7) {
  throw "robocopy project copy failed with exit code $LASTEXITCODE"
}

New-Item -ItemType Directory -Force $jdkExtractRoot | Out-Null
$jdkRoot = Join-Path $jdkExtractRoot $sourceJdkRoot.Name
robocopy $sourceJdkRoot.FullName $jdkRoot /E | Out-Null
if ($LASTEXITCODE -gt 7) {
  throw "robocopy JDK copy failed with exit code $LASTEXITCODE"
}

@(
  (Join-Path $buildRoot 'android\app\.cxx'),
  (Join-Path $buildRoot 'android\app\build'),
  (Join-Path $buildRoot 'android\.gradle'),
  (Join-Path $buildRoot 'android\build')
) | ForEach-Object {
  if (Test-Path -LiteralPath $_) {
    Remove-Item -LiteralPath $_ -Recurse -Force
  }
}

Push-Location $buildRoot
try {
  npm ci
  $env:JAVA_HOME = $jdkRoot
  $env:ANDROID_HOME = $sdkRoot
  $env:ANDROID_SDK_ROOT = $sdkRoot
  $env:PATH = "$jdkRoot\bin;$sdkRoot\platform-tools;$env:PATH"
  npm run check:android-env
} finally {
  Pop-Location
}

Push-Location (Join-Path $buildRoot 'android')
try {
  $env:JAVA_HOME = $jdkRoot
  $env:ANDROID_HOME = $sdkRoot
  $env:ANDROID_SDK_ROOT = $sdkRoot
  $env:PATH = "$jdkRoot\bin;$sdkRoot\platform-tools;$env:PATH"
  $env:NODE_ENV = 'production'
  cmd /c gradlew.bat clean --console=plain
  if ($LASTEXITCODE -ne 0) {
    throw "Gradle clean failed with exit code $LASTEXITCODE"
  }
  cmd /c gradlew.bat :app:assembleRelease --console=plain
  if ($LASTEXITCODE -ne 0) {
    throw "Gradle assembleRelease failed with exit code $LASTEXITCODE"
  }
} finally {
  cmd /c gradlew.bat --stop | Out-Null
  Pop-Location
}

if (!(Test-Path $apkSource)) {
  throw "Release APK was not generated at $apkSource"
}

New-Item -ItemType Directory -Force $distRoot | Out-Null
Copy-Item -LiteralPath $apkSource -Destination $apkTarget -Force
Copy-Item -LiteralPath $metadataSource -Destination $metadataTarget -Force

$hash = (Get-FileHash $apkTarget -Algorithm SHA256).Hash
Write-Output "PetPlan V4 release APK: $apkTarget"
Write-Output "SHA256: $hash"
