$ErrorActionPreference = "Stop"

Write-Host "=== Setting up Face Tagger Gallery (Windows) ===" -ForegroundColor Cyan
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

$hasNvidia = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($hasNvidia) {
    Write-Host "NVIDIA GPU detected — installing CUDA ONNX Runtime acceleration..." -ForegroundColor Cyan
    .\.venv\Scripts\python.exe -m pip install -r requirements-cuda.txt
    # insightface pulls CPU 'onnxruntime' which can shadow onnxruntime-gpu; keep GPU package intact
    .\.venv\Scripts\python.exe -m pip uninstall -y onnxruntime 2>$null
    .\.venv\Scripts\python.exe -m pip install --force-reinstall --no-deps onnxruntime-gpu
} else {
    Write-Host "No NVIDIA GPU detected — using cross-platform CPU ONNX Runtime." -ForegroundColor Yellow
}

if (Get-Command npm -ErrorAction SilentlyContinue) {
    Write-Host "`n=== Building Frontend Web UI ===" -ForegroundColor Cyan
    Push-Location frontend
    npm install
    npm run build
    Pop-Location
}

Write-Host "`n=== Verifying ONNX Runtime Providers ===" -ForegroundColor Cyan
.\.venv\Scripts\python.exe -c "import onnxruntime as ort; print('Available providers:', ort.get_available_providers())"
Write-Host "Setup complete!" -ForegroundColor Green
