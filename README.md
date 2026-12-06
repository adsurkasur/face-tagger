# Face Tagger Gallery

[![Version](https://img.shields.io/badge/version-1.3.0-brightgreen.svg)](VERSION)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/python-3.10%E2%80%933.12-3776AB.svg)](pyproject.toml)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg)](#cross-platform-installation)

**Face Tagger Gallery** is a local-first, privacy-respecting photo, video, and Motion Photo gallery powered by **InsightFace** embeddings, **prototype-guided semi-supervised + DBSCAN clustering**, and a responsive **Material You** web interface.

Source media folders stay **strictly read-only by default**: your original photos and videos are never copied, moved, renamed, or deleted unless you explicitly opt into **Write Mode** in Settings inside bounded **Allowed Library Roots**.

---

## Key Features

- **100% Local & Privacy-First**
  - All face detection, 512-D embeddings, clustering, thumbnail generation, and web serving run locally on your hardware. Zero cloud APIs or external telemetry.
  - Strict read-only access on source media directories. Metadata is stored in a single SQLite WAL database (`data/faces.db`) plus compact face/video thumbnails (`data/thumbs/`).
- **Prototype-Guided + Unsupervised Face Clustering**
  - Discovers people automatically via L2-normalized DBSCAN/HDBSCAN clustering (`InsightFace buffalo_l`).
  - Every manual label, cluster merge, or face reassignment updates persistent **training anchors** (`labeled_anchors`). When new photos are scanned and re-clustered, named people retain their labels and newly detected matching faces are automatically matched via multi-view centroid + top-exemplar cosine similarity.
  - **Same-Name Auto-Merge:** Assigning an existing person's name to another cluster automatically merges them together, or merge duplicates anytime via **Merge Same Names**.
- **Rich Media & Motion Support**
  - Supports `.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, and Apple/Samsung **`.heic` / `.heif`** with EXIF orientation correction.
  - Supports **Samsung Motion Photos / Google MicroVideo / Apple Live Photos** (inline smooth cross-fade playback) and **videos** (`.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`) with rotation-aware posters (`90°`/`180°`/`270°` metadata), multi-frame face clustering (`src.scan_video_faces`), and HTTP `206` byte-range streaming.
- **Full-Featured Album, Folder & Trash Management**
  - **Multi-Select Gestures:** Click checkbox, `Ctrl/Cmd+Click`, `Shift+Click`, **click-hold-slide** paint-drag across tiles, plus keyboard shortcuts (`Ctrl/Cmd+A`, `Esc`, `S` favorite, `A` album, `Delete` trash, `Ctrl/Cmd+Z` undo).
  - **Soft Albums & Smart Person Albums:** Organize collections or auto-syncing inclusive person albums without touching source files, plus 1-click **Download ZIP**.
  - **Guarded Hard Folder Actions & Honest Two-Stage Trash:** Opt-in Write Mode allows **Move / Copy / Hardlink** into disk folders (with dry-run preview & Undo journal) and 2-stage staging Trash that sends emptied files to your **Windows Recycle Bin / macOS Trash / Linux Trash** (`send2trash`) with transparent confirmation.
- **Material You Expressive UI**
  - Responsive desktop navigation rail & mobile bottom navigation bar (`Photos`, `People`, `Albums`, `Folders`, `Trash`, `Settings`) plus a compact **Back to Top** floating button.
  - **Day / Month / Year** Timeline zoom (toolbar + `Ctrl+Scroll`) and **Smart Search** matching dates (`2025`, `Jan 2024`, `2025-08-14`), folders, people, and media keywords (`favorite`, `video`, `motion`, `face`).
  - 4 tonal color palettes (*Sage Botanical*, *Warm Clay*, *Ocean Slate*, *Amethyst Dusk*) with Dark & Light modes and smooth synchronized theme transitions.
  - Zero-letterbox natural-aspect tiles with smooth GPU hover scale, progressive blur-up Lightbox with sticky `(i)` Details drawer, interactive face bounding-box autocomplete labeling (`NameInput`), and cross-platform native file manager reveal (*File Explorer* / *Finder* / *File Manager*).

---

## Portable Desktop App (No Python Required)

Download the latest release directly from [GitHub Releases](https://github.com/adsurkasur/face-tagger/releases):

- **Windows Portable Desktop:** `FaceTaggerGallery-vX.Y.Z-windows-x64-portable.zip` (unzip & double-click `FaceTaggerGallery.exe` — launches directly in a native Edge WebView2 desktop window)
- **Linux / macOS Portable:** `FaceTaggerGallery-vX.Y.Z-linux-x64.tar.gz` / `FaceTaggerGallery-vX.Y.Z-macos-arm64.tar.gz`

### Self-Contained Portable Data Layout
All persistent application state lives inside `data/` right beside the executable (falling back to the OS user app data folder only if the executable directory is read-only), leaving your original photo/video folders untouched:

```text
FaceTaggerGallery/
├── FaceTaggerGallery.exe
└── data/
    ├── faces.db       # SQLite WAL photo/video/face/album index
    ├── thumbs/        # 128x128 face crops & video posters
    ├── models/        # InsightFace buffalo_l weights
    ├── exports/       # Temporary ZIP export staging
    ├── webview/       # Theme & session persistence
    └── logs/          # Desktop runtime log (app.log)
```

You can inspect or open this folder anytime from **Settings → App Data Storage**, or run CLI utilities directly from the executable:

```powershell
# Launch native desktop app window
.\FaceTaggerGallery.exe

# Or open in your default browser / run headless HTTP server
.\FaceTaggerGallery.exe --browser
.\FaceTaggerGallery.exe --headless --port 8765

# Scan media directory & cluster faces
.\FaceTaggerGallery.exe scan "C:\Path\To\Pictures"
.\FaceTaggerGallery.exe scan-videos
.\FaceTaggerGallery.exe cluster
```

---

## Cross-Platform Installation (From Source)

Face Tagger Gallery also runs from source on **Windows**, **macOS**, and **Linux** (Python 3.10–3.12 + Node.js 18+ for building the frontend bundle).

### Windows (PowerShell)

```powershell
git clone https://github.com/adsurkasur/face-tagger.git
cd face-tagger
.\setup.ps1
```

### Linux & macOS (Bash / Zsh)

```bash
git clone https://github.com/adsurkasur/face-tagger.git
cd face-tagger
chmod +x setup.sh
./setup.sh
```

> Both setup scripts automatically create `.venv`, install core dependencies (`requirements.txt`), add CUDA 13 + `onnxruntime-gpu` (`requirements-cuda.txt`) when an NVIDIA GPU is detected, and build `frontend/dist/`. On macOS Apple Silicon, ONNX Runtime uses CoreML / CPU automatically.

---

## Quick Start

1. **Scan your media directory (resumable & safe to interrupt with `Ctrl+C`):**

   ```bash
   # Windows
   .\.venv\Scripts\python.exe -m src.scan_faces "C:\Path\To\Pictures"

   # macOS / Linux
   .venv/bin/python -m src.scan_faces "/path/to/Pictures"
   ```

   *(Tip: pass `--limit 200` for a quick test run first, or `--no-videos` to index images only.)*

2. **Cluster detected faces:**

   ```bash
   # Windows
   .\.venv\Scripts\python.exe -m src.cluster_faces

   # macOS / Linux
   .venv/bin/python -m src.cluster_faces
   ```

3. **Start the Web UI:**

   ```bash
   # Windows
   .\.venv\Scripts\python.exe -m src.app

   # macOS / Linux
   .venv/bin/python -m src.app
   ```

   Open `http://127.0.0.1:8765` in your browser.

---

## Keyboard & Mouse Shortcuts

| Context / Control | Action |
|---|---|
| `Esc` / Backdrop Click / Mouse Back | Close Lightbox cleanly (preserves gallery scroll) |
| `Left Arrow` / `Right Arrow` / Swipe | Previous / Next media item |
| Mouse Wheel / `Double-Click` / Drag | Smooth zoom (`1x`–`4x`) & pan in Lightbox |
| `Ctrl` + Scroll *(Timeline)* | Zoom Timeline density between `Year` ↔ `Month` ↔ `Day` |
| `Ctrl/Cmd+Click` / `Shift+Click` | Toggle item / range-select across tiles |
| **Click-Hold-Slide** *(180ms hold & drag)* | Paint-select a contiguous range across gallery tiles |
| `Ctrl/Cmd+A` / `Esc` | Select all loaded items / clear active selection |
| `S` / `A` / `Delete` | Favorite / Add to Album / Move selected items to Trash |
| `Ctrl/Cmd+Z` | Undo last physical move, copy, hardlink, or trash batch |
| `M` / `F` / `I` *(Lightbox)* | Motion Photo playback / Face boxes / Sticky Info drawer |

---

## Documentation

- [User & Operations Guide](docs/GUIDE.md) — installation details, GPU acceleration, CLI flags, prototype clustering & workflow tips, and troubleshooting.
- [System Architecture](docs/ARCHITECTURE.md) — system data flow, SQLite WAL schema, clustering algorithm, Motion Photo slicing, and frontend design tokens.
- [Semantic Versioning Policy](docs/SEMVER.md) — SemVer `vX.Y.Z` guidelines, Conventional Commits mapping, and release checklist.
- [Changelog](CHANGELOG.md) — chronological release history.
- [Contributing Guide](CONTRIBUTING.md) — development setup and PR conventions.

---

## Generative AI Transparency

Face Tagger Gallery was designed and built in collaboration with **Google Gemini (Antigravity)** for architecture, API development, and UI implementation. All computer vision inference, face embeddings, clustering, and media indexing execute **100% locally on your own hardware** with strict read-only handling of source media.

## License

Released under the [MIT License](LICENSE) © 2026 [AdsurKasur](https://github.com/adsurkasur).
