# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for building Face Tagger Gallery portable native desktop app."""

import os
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules

ROOT = Path(SPECPATH).resolve().parent
ICON_ICO = ROOT / "packaging" / "icon.ico"
ICON_PNG = ROOT / "packaging" / "icon.png"

datas = [
    (str(ROOT / "VERSION"), "."),
    (str(ROOT / "frontend" / "dist"), "frontend/dist"),
]
if ICON_ICO.exists():
    datas.append((str(ICON_ICO), "packaging"))
if ICON_PNG.exists():
    datas.append((str(ICON_PNG), "packaging"))

binaries = []
hiddenimports = [
    "src.app",
    "src.db",
    "src.paths",
    "src.media",
    "src.file_ops",
    "src.gallery_routes",
    "src.platform_utils",
    "src.scan_faces",
    "src.scan_video_faces",
    "src.cluster_faces",
    "src.fix_video_orientations",
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "send2trash",
    "cv2",
]

for pkg in ("pillow_heif", "onnxruntime", "insightface", "webview"):
    p_datas, p_bins, p_hidden = collect_all(pkg)
    datas += p_datas
    binaries += p_bins
    hiddenimports += p_hidden

for opt_pkg in ("pythonnet", "clr_loader"):
    try:
        o_datas, o_bins, o_hidden = collect_all(opt_pkg)
        datas += o_datas
        binaries += o_bins
        hiddenimports += o_hidden
    except Exception:
        pass

hiddenimports += collect_submodules("sklearn")

excludes = [
    "tkinter",
    "matplotlib",
    "PyQt5",
    "PyQt6",
    "PySide2",
    "PySide6",
]

if os.environ.get("FACE_TAGGER_BUNDLE_CUDA", "0") != "1":
    excludes.extend(["nvidia", "torch", "triton"])

a = Analysis(
    [str(ROOT / "src" / "launcher.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="FaceTaggerGallery",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(ICON_ICO) if ICON_ICO.exists() else None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="FaceTaggerGallery",
)
