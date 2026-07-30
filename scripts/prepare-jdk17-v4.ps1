$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$jdkTmp = Join-Path $projectRoot '.tmp\jdk'
$extractRoot = Join-Path $jdkTmp 'temurin17-extracted'
$archivePath = Join-Path $jdkTmp 'temurin17-windows-x64.zip'
$downloadUrl = 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse'

$existing = Get-ChildItem -LiteralPath $extractRoot -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if ($existing -and (Test-Path (Join-Path $existing.FullName 'bin\java.exe'))) {
  Write-Output "Temurin JDK 17 already prepared: $($existing.FullName)"
  & (Join-Path $existing.FullName 'bin\java.exe') -version
  exit 0
}

New-Item -ItemType Directory -Force $jdkTmp | Out-Null
New-Item -ItemType Directory -Force $extractRoot | Out-Null

Write-Output "Downloading Temurin JDK 17..."
Invoke-WebRequest -Uri $downloadUrl -OutFile $archivePath

Write-Output "Extracting Temurin JDK 17..."
Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $extractRoot | Out-Null
Expand-Archive -LiteralPath $archivePath -DestinationPath $extractRoot -Force

$jdkRoot = Get-ChildItem -LiteralPath $extractRoot -Directory -Filter 'jdk-17*' |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if (!$jdkRoot -or !(Test-Path (Join-Path $jdkRoot.FullName 'bin\java.exe'))) {
  throw "Temurin JDK 17 extraction completed, but bin\java.exe was not found under $extractRoot."
}

Write-Output "Temurin JDK 17 prepared: $($jdkRoot.FullName)"
& (Join-Path $jdkRoot.FullName 'bin\java.exe') -version
