function Assert-InstalledPetPlanApkMatches {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Adb,
    [Parameter(Mandatory = $true)]
    [string]$DeviceId,
    [Parameter(Mandatory = $true)]
    [string]$PackageName,
    [Parameter(Mandatory = $true)]
    [string]$ExpectedApkPath,
    [Parameter(Mandatory = $true)]
    [string]$ReportRoot
  )

  $expectedHash = (Get-FileHash -LiteralPath $ExpectedApkPath -Algorithm SHA256).Hash
  $pathLine = (& $Adb -s $DeviceId shell pm path $PackageName | Select-Object -First 1).Trim()
  if ($pathLine -notmatch '^package:(.+)$') {
    throw "$PackageName is not installed on the connected Android device."
  }

  $remotePath = $Matches[1]
  $localPath = Join-Path $ReportRoot "installed-$PackageName-base.apk"
  & $Adb -s $DeviceId pull $remotePath $localPath | Out-Null
  $installedHash = (Get-FileHash -LiteralPath $localPath -Algorithm SHA256).Hash
  if ($installedHash -ne $expectedHash) {
    throw "Installed PetPlan APK does not match local release APK. Installed SHA256: $installedHash. Expected SHA256: $expectedHash. Run npm run install:android:release:v4 and approve the phone install confirmation."
  }

  return @{
    ExpectedHash = $expectedHash
    InstalledHash = $installedHash
  }
}
