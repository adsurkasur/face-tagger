#!/usr/bin/env bash
set -euo pipefail

echo "=== Setting up Face Tagger Gallery (Linux / macOS) ==="

PYTHON_BIN=""
for cand in python3.12 python3.11 python3.10 python3; do
  if command -v "$cand" >/dev/null 2>&1; then
    PYTHON_BIN="$cand"
    break
  fi
done

if [ -z "$PYTHON_BIN" ]; then
  echo "Error: Python 3.10 - 3.12 is required." >&2
  exit 1
fi

echo "Using Python: $($PYTHON_BIN --version)"
"$PYTHON_BIN" -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt

OS_NAME="$(uname -s)"
if [ "$OS_NAME" = "Linux" ] && command -v nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA GPU detected on Linux — installing CUDA ONNX Runtime acceleration..."
  .venv/bin/python -m pip install -r requirements-cuda.txt
  .venv/bin/python -m pip uninstall -y onnxruntime || true
  .venv/bin/python -m pip install --force-reinstall --no-deps onnxruntime-gpu
elif [ "$OS_NAME" = "Darwin" ]; then
  echo "macOS detected — ONNX Runtime will use CoreML / CPU automatically."
fi

if command -v npm >/dev/null 2>&1; then
  echo ""
  echo "=== Building Frontend Web UI ==="
  (cd frontend && npm install && npm run build)
fi

echo ""
echo "=== Verifying ONNX Runtime Providers ==="
.venv/bin/python -c "import onnxruntime as ort; print('Available providers:', ort.get_available_providers())"
echo "Setup complete! Start with: .venv/bin/python -m src.app"
