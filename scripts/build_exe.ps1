param(
  [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$Version = (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
Write-Host "=== Building Face Tagger Gallery Portable Desktop v$Version ===" -ForegroundColor Cyan

if (-not $SkipFrontend) {
  Write-Host "[1/4] Building frontend production bundle..."
  Push-Location (Join-Path $RepoRoot "frontend")
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
  Pop-Location
}

$PyInstaller = Join-Path $RepoRoot ".venv\Scripts\pyinstaller.exe"
if (-not (Test-Path $PyInstaller)) {
  throw "PyInstaller not found at $PyInstaller. Run: .\.venv\Scripts\pip.exe install pyinstaller"
}

Write-Host "[2/4] Bundling FaceTaggerGallery.exe (windowed desktop app) via PyInstaller..."
& $PyInstaller (Join-Path $RepoRoot "packaging\face-tagger.spec") --noconfirm
if ($LASTEXITCODE -ne 0) { throw "PyInstaller build failed." }

$ExePath = Join-Path $RepoRoot "dist\FaceTaggerGallery\FaceTaggerGallery.exe"
Write-Host "[3/4] Smoke testing headless server endpoint on port 8799..."
$proc = Start-Process -FilePath $ExePath -ArgumentList "--headless", "--port", "8799" -PassThru
$ok = $false
try {
  $deadline = (Get-Date).AddSeconds(25)
  while ((Get-Date) -lt $deadline) {
    try {
      $raw = & curl.exe --noproxy "*" -fsS "http://127.0.0.1:8799/api/system" 2>$null
      if ($LASTEXITCODE -eq 0 -and $raw) {
        $info = $raw | ConvertFrom-Json
        if ($info.version -ne $Version) {
          throw "Expected version $Version, got $($info.version)"
        }
        if (-not $info.portable_mode) {
          throw "Expected portable_mode=true, got $($info.portable_mode)"
        }
        Write-Host "Smoke test OK: v$($info.version), portable_mode=$($info.portable_mode), data_dir=$($info.data_dir)" -ForegroundColor Green
        $ok = $true
        break
      }
    } catch {
      if ($_.Exception.Message -like "Expected *") { throw }
    }
    Start-Sleep -Milliseconds 300
  }
  if (-not $ok) {
    throw "Smoke test timed out waiting for http://127.0.0.1:8799/api/system"
  }
} finally {
  if ($proc -and -not $proc.HasExited) {
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
}

$ReleaseDir = Join-Path $RepoRoot "dist\release"
New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $RepoRoot "dist\FaceTaggerGallery\data")
$ZipPath = Join-Path $ReleaseDir "FaceTaggerGallery-v$Version-windows-x64-portable.zip"
Write-Host "[4/4] Packaging portable archive: $ZipPath ..."
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path (Join-Path $RepoRoot "dist\FaceTaggerGallery\*") -DestinationPath $ZipPath

Write-Host "Build complete! Portable package ready at: $ZipPath" -ForegroundColor Green
