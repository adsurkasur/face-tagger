param(
  [switch]$SkipFrontend,
  [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$Version = (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
Write-Host "=== Building Face Tagger Gallery v$Version ===" -ForegroundColor Cyan

if (-not $SkipFrontend) {
  Write-Host "[1/4] Building frontend production bundle..."
  Push-Location (Join-Path $RepoRoot "frontend")
  npm run build
  Pop-Location
}

$PyInstaller = Join-Path $RepoRoot ".venv\Scripts\pyinstaller.exe"
if (-not (Test-Path $PyInstaller)) {
  throw "PyInstaller not found at $PyInstaller. Run: .\.venv\Scripts\pip.exe install pyinstaller"
}

Write-Host "[2/4] Bundling FaceTaggerGallery.exe via PyInstaller..."
& $PyInstaller (Join-Path $RepoRoot "packaging\face-tagger.spec") --noconfirm
if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed." }

$ExePath = Join-Path $RepoRoot "dist\FaceTaggerGallery\FaceTaggerGallery.exe"
Write-Host "[3/4] Smoke testing $ExePath --version..."
& $ExePath --version
if ($LASTEXITCODE -ne 0) { throw "Executable smoke test failed." }

$Iscc = Get-Command iscc -ErrorAction SilentlyContinue
if (-not $SkipInstaller -and $Iscc) {
  Write-Host "[4/4] Building Windows Setup EXE via Inno Setup..."
  & $Iscc.Source "/DAppVersion=$Version" (Join-Path $RepoRoot "packaging\installer.iss")
  if ($LASTEXITCODE -ne 0) { throw "Inno Setup build failed." }
} else {
  Write-Host "[4/4] Skipping Inno Setup installer (ISCC not installed or -SkipInstaller set)."
}

Write-Host "Build complete! Executable ready at: $ExePath" -ForegroundColor Green
