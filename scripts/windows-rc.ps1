# SPDX-License-Identifier: Apache-2.0
param([ValidateSet('compact','offline','upgrade','input-en','input-ru')][string]$Scenario)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$IsWindows) {
  throw 'Only run on a disposable Windows GitHub-hosted runner'
}
if (Test-Path (Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'com.racoon.typper')) {
  throw 'Refusing existing application profile'
}
$dir = Join-Path $env:RUNNER_TEMP ("racoon-" + [guid]::NewGuid())
$exe = Join-Path $dir 'racoon-app.exe'
$group = 'RacoonTest-' + [guid]::NewGuid()
$version = (Get-Content crates/app/tauri.conf.json -Raw | ConvertFrom-Json).version
$suffix = if ($Scenario -eq 'offline') {'-offline'} else {''}
$package = Get-Item "windows-rc/racoon-typper_${version}_x64${suffix}-setup.exe"
New-Item evidence -ItemType Directory | Out-Null
function Install-PackageFile([string]$Path) {
  $p = Start-Process -FilePath $Path -ArgumentList @('/S',"/D=$dir") -PassThru -Wait
  if ($p.ExitCode -ne 0 -or !(Test-Path $exe)) { throw "Install failed: $($p.ExitCode)" }
}
function Block-TestProgram([string]$Path) {
  New-NetFirewallRule -DisplayName "$group-$Path" -Group $group -Program $Path -Direction Outbound -Action Block -Profile Any | Out-Null
}
function Test-ProfileStage([string]$Stage) {
  python scripts/windows-rc-profile.py $exe $Stage
  if ($LASTEXITCODE -ne 0) { throw "Failed profile stage $Stage" }
}
$runtime = @(Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe","$env:LOCALAPPDATA\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe" -ErrorAction SilentlyContinue)
$report = [ordered]@{
  scenario=$Scenario; download_bytes=$package.Length
  authenticode=(Get-AuthenticodeSignature $package.FullName).Status.ToString()
  runtime_before=@($runtime | ForEach-Object { $_.VersionInfo.FileVersion })
  blocked_programs=@(); uninstalled=$false
}
try {
  if ($Scenario -eq 'upgrade') {
    Install-PackageFile (Resolve-Path windows-rc/old.exe).Path
    Test-ProfileStage seed
  }
  if ($Scenario -in 'compact','offline') {
    if (Get-NetFirewallProfile | Where-Object { !$_.Enabled }) { throw 'Firewall not active' }
    if ($runtime.Count -or $Scenario -eq 'offline') { Block-TestProgram $package.FullName }
    Block-TestProgram $exe
    foreach ($item in $runtime) { Block-TestProgram $item.FullName }
    $report.blocked_programs = @(Get-NetFirewallRule -PolicyStore ActiveStore -Group $group | Get-NetFirewallApplicationFilter | Select-Object -ExpandProperty Program)
    if ($report.blocked_programs.Count -lt 1) { throw 'Outbound rules missing' }
  }
  Install-PackageFile $package.FullName
  $report.installed_bytes = (Get-ChildItem $dir -File -Recurse -Force | Measure-Object Length -Sum).Sum
  $report.binary = (Get-FileHash $exe).Hash
  $expected = (Get-Content windows-rc/installed.sha256 -Raw).Trim()
  if ($expected -notmatch '^[0-9a-f]{64}$' -or $report.binary -ne $expected) {
    throw "Installed binary mismatch: expected $expected, got $($report.binary)"
  }
  if ($Scenario -in 'compact','offline') {
    python scripts/desktop-runtime-smoke.py --executable $exe --evidence evidence
    if ($LASTEXITCODE -ne 0) { throw 'Offline launch or restart failed' }
  } else { Test-ProfileStage $Scenario }
  $uninstaller = Join-Path $dir 'uninstall.exe'
  $u = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($u.ExitCode -ne 0 -or (Test-Path $exe)) { throw 'Uninstall failed' }
  $report.uninstalled = $true
} finally {
  $report | ConvertTo-Json | Tee-Object -FilePath evidence/install.json
  Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | ForEach-Object { Remove-NetFirewallRule -Name $_.Name }
}
