# User & Setup Guide

Complete operational guide for **Face Tagger Gallery** across **Windows**, **macOS**, and **Linux**.

---

## 1. Prerequisites

- **Python:** `3.10`, `3.11`, or `3.12` *(Python 3.13+ is not yet recommended until upstream binary wheels for InsightFace / ONNX Runtime stabilize across platforms).*
- **Node.js:** `18+` (needed only if building `frontend/dist` from source).
- **Hardware Acceleration (Optional, Recommended for large libraries):**
  - **NVIDIA GPU (Windows / Linux):** CUDA-capable driver (`nvidia-smi` available). Setup automatically installs `onnxruntime-gpu` + CUDA 13 runtime libraries.
  - **Apple Silicon (macOS):** ONNX Runtime uses `CoreMLExecutionProvider` / CPU automatically.
  - **AMD ROCm (Linux):** Uses `ROCmExecutionProvider` when ROCm ONNX Runtime is installed.
  - **CPU Fallback:** Works out of the box on any system.

---

## 2. Installation

### Windows

```powershell
git clone https://github.com/adsurkasur/face-tagger.git
cd face-tagger
.\setup.ps1
```

### Linux & macOS

```bash
git clone https://github.com/adsurkasur/face-tagger.git
cd face-tagger
chmod +x setup.sh
./setup.sh
```

On Linux desktop environments, make sure `dbus-send` or `xdg-utils` (`xdg-open`) is installed so **Show in File Manager** can highlight/open items in your native file manager (Nautilus, Dolphin, Thunar, etc.).

---

## 3. Scanning Media (`src.scan_faces`)

The scanner walks your directory tree recursively in read-only mode:

```bash
python -m src.scan_faces "/path/to/your/pictures"
```

### Key CLI Flags

| Flag | Default | Description |
|---|---|---|
| `root_dir` | *(required)* | Root directory containing photos & videos (accessed read-only). |
| `--db` | `data/faces.db` | Path to SQLite WAL database. |
| `--thumbs` | `data/thumbs` | Output directory for `128×128` face crops & video poster frames. |
| `--min-score` | `0.70` | Minimum face detection confidence (`0.0`–`1.0`). |
| `--min-size` | `48` | Minimum face bounding box size in pixels. |
| `--max-dim` | `1600` | Maximum dimension in RAM during detection (originals are never resized on disk). |
| `--limit` | `None` | Stop after queueing N new/changed files (great for quick smoke tests). |
| `--no-videos` | `false` | Index images/Motion Photos only, skipping standalone videos. |
| `--videos-only` | `false` | Index standalone videos only. |

### Incremental & Resumable Scanning

Every file's `(path, size_bytes, mtime)` is recorded in SQLite. You can press `Ctrl+C` cleanly at any time; running the command again skips unchanged files automatically and resumes from where you left off. SQLite uses WAL mode with a 30-second busy timeout so you can browse the Web UI while a large scan runs in the background.

---

## 4. Prototype-Guided Face Clustering (`src.cluster_faces`)

```bash
python -m src.cluster_faces
```

### How Training Anchors Work

1. When you first scan your library, DBSCAN groups high-confidence embeddings into anonymous numbered clusters (`#0`, `#1`, ...).
2. In the Web UI (**People** tab, **Person Detail**, or **Lightbox** face labels), whenever you:
   - Name a cluster (e.g. `Alice`),
   - Merge two clusters together, or
   - Remove a false-positive face (`Clean Up Faces`),
   those curated faces are persisted in the `labeled_anchors` table.
3. On subsequent **Re-Cluster** runs (after scanning new photos):
   - Anchored faces always keep their assigned person label.
   - Each named person's centroid + up to 64 diverse exemplar embeddings act as a prototype classifier to automatically label matching newly scanned faces (blended centroid + top-3 exemplar similarity threshold `>= 0.58`, with margin separation).
   - Remaining unknown faces are grouped cleanly with DBSCAN into new clusters starting above existing person IDs.

### Clustering Tuning Flags

| Flag | Default | Description |
|---|---|---|
| `--method` | `dbscan` | Clustering algorithm for unlabeled faces (`dbscan` or `hdbscan`). |
| `--eps` | `0.92` | L2 distance threshold on unit vectors (`0.92` corresponds to cosine similarity `~0.58`). Lower (`0.84`) = stricter/purer clusters; higher (`0.98`) = merges more angled variations. |
| `--min-samples` | `3` | Minimum faces required to form an unlabeled cluster. |
| `--min-score` | `0.70` | Minimum detection confidence included in clustering. |
| `--assign-threshold` | `0.58` | Minimum blended cosine similarity to match a labeled prototype. |

---

## 5. Using the Web UI (`src.app`)

Start the local server:

```bash
python -m src.app
```

Navigate to `http://127.0.0.1:8765` (use `--host` / `--port` flags for custom binding, keeping localhost-only unless behind a secure tunnel/VPN).

- **Photos:** Chronological timeline with infinite scroll, `All` / `Favorites` / `Faces` / `Motion` / `Videos` filters, `Day` / `Month` / `Year` zoom (`Ctrl+Scroll`), smart date & keyword search (`2025`, `Jan 2024`, `favorite`, `video`), multi-select gestures (`Shift+Click`, `Ctrl/Cmd+Click`, **click-hold-slide**), and a compact **Back to Top** button.
- **People:**
  - Click any **name pill (`Add name #x`)** below a portrait for interactive autocomplete naming. Entering an existing person's name automatically merges clusters together.
  - Open any person to view photos & videos with multi-select, create a 1-click **Smart Album**, inspect co-appearances (**Often photographed with**), set an avatar **Cover**, or **Clean Up Faces**.
- **Albums:** Create **Soft Albums** (virtual collections) or auto-syncing **Smart Person Albums** (`Inclusive: any selected person` default or `Together: all in photo`), download album contents as a **ZIP archive**, or organize into disk folders.
- **Folders:** Jump straight into any source folder while keeping read-only safety intact.
- **Trash:** Two-stage safe disposal. Soft-trashed or `.face-tagger-trash/` staged items stay recoverable with 1-click **Restore** or `Ctrl+Z`. Clicking **Empty Trash** displays an honest confirmation dialog before sending staged files to your **Windows Recycle Bin / macOS Trash / Linux Trash** (with an explicit opt-in checkbox for permanent deletion).
- **Settings:** Switch between 4 Material You palettes (*Sage Botanical*, *Warm Clay*, *Ocean Slate*, *Amethyst Dusk*) and Dark/Light mode, opt into guarded **Write Mode** + **Allowed Library Roots**, undo batches from the **File Operations Journal**, re-run prototype-guided clustering, or export `/api/export`.

---

## 6. Video Face Backfill & Orientation Repair

To extract & cluster multi-frame faces from videos that were already indexed prior to v1.1.0, run:

```bash
python -m src.scan_video_faces
python -m src.cluster_faces
```

If older videos show sideways posters from earlier scans, run:

```bash
python -m src.fix_video_orientations
```

This checks container rotation metadata (`90°`, `180°`, `270°`), regenerates upright JPEG posters, and updates visual dimensions in SQLite.

---

## 7. Building Portable Desktop App & Releasing via GitHub Actions

### Build Portable Desktop App Locally (Windows)

```powershell
.\.venv\Scripts\pip.exe install pyinstaller
.\scripts\build_exe.ps1
```

Outputs `dist/FaceTaggerGallery/FaceTaggerGallery.exe` (windowed native desktop app backed by Edge WebView2) and `dist/release/FaceTaggerGallery-v<version>-windows-x64-portable.zip`.

Executable modes & subcommands:
- `FaceTaggerGallery.exe` — Starts embedded local FastAPI server on `127.0.0.1:8765` (auto-picks next free port) and opens a native desktop window (with self-contained storage in `<exe_dir>/data/`).
- `FaceTaggerGallery.exe --browser` — Launches in your default web browser instead of the desktop window.
- `FaceTaggerGallery.exe --headless --port 8799 --data-dir "C:\Path\Data"` — Runs the HTTP server headlessly without opening a window.
- `FaceTaggerGallery.exe scan "C:\Path\To\Pictures"`
- `FaceTaggerGallery.exe scan-videos` / `cluster` / `fix-videos`

### Automated GitHub Actions Release Pipeline

Pushing any SemVer tag matching `VERSION` (for example `v1.3.0`) triggers [`.github/workflows/release.yml`](../.github/workflows/release.yml), which builds the frontend, packages portable desktop archives on `windows-latest` (`FaceTaggerGallery-v<ver>-windows-x64-portable.zip`), `ubuntu-latest`, and `macos-latest`, generates `SHA256SUMS.txt`, extracts release notes from `CHANGELOG.md`, and publishes the GitHub Release automatically.
