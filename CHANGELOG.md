# Changelog

All notable changes to **Face Tagger Gallery** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning 2.0.0](https://semver.org/).

## [1.0.1] - 2026-12-06

### Fixed
- **Windows File Explorer Reveal (`src/platform_utils.py`):** Switched Windows reveal to native Win32 Shell COM (`SHOpenFolderAndSelectItems` with 64-bit safe `ctypes` signatures) plus detached window fallback so revealing files from the background server works reliably and highlights the selected file.
- **Natural-Aspect Thumbnails (`PhotoTile.tsx`, `index.css`):** Replaced flex-grow distortion with exact uniform-row aspect sizing and automatic `object-contain` for extreme aspect ratios (tall screenshots / wide panoramas) to avoid cropping thumbnails.
- **Aspect-Safe Face Crops (`scan_faces.py`, `fix_face_thumbs.py`):** Switched edge-clamped face thumbnails to `ImageOps.fit` so faces near photo borders are cleanly centered/cropped to 1:1 instead of stretched/squashed.
- **Sticky Lightbox Info Drawer (`Lightbox.tsx`):** Toggling Details via `(i)` or the info button now persists across photo navigation and Lightbox close/reopen (`localStorage` `"ft-lb-info"`).
- **Clearer Reveal Toast Copy:** `/api/system` and `/api/photo/{id}/reveal` now expose `file_manager_name` (`"File Explorer"`, `"Finder"`, `"File Manager"`), producing natural feedback such as `"Revealed in File Explorer"`.

## [1.0.0] - 2026-12-06

### Added
- **GPU-Accelerated Media Scanner (`src.scan_faces`):** Recursive, read-only scanner supporting `.jpg`, `.jpeg`, `.png`, `.webp`, `.heic`, `.heif`, `.bmp`, Apple/Samsung Motion Photos, and videos (`.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`), with incremental `(path, size_bytes, mtime)` resumability and cross-platform ONNX provider priority (`CUDA`, `CoreML`, `ROCm`, `CPU`).
- **Prototype-Guided Semi-Supervised Clustering (`src.cluster_faces`):** L2-normalized DBSCAN/HDBSCAN clustering paired with persistent `labeled_anchors` training exemplars so user labels and merged clusters guide future clustering runs.
- **Same-Name Auto-Merge & Training Anchors:** Naming a cluster with an existing person's name automatically merges clusters together (`POST /api/clusters/{id}/label`), plus batch duplicate cleanup (`POST /api/clusters/merge-by-name`).
- **Cross-Platform FastAPI Backend (`src.app`):** SQLite WAL + 30s busy timeout concurrency, on-the-fly EXIF-oriented previews with `Content-Disposition`, HTTP `206` Range streaming for videos & embedded Motion Photos, `/api/system` runtime metadata, and cross-platform native file manager reveal (`src.platform_utils`).
- **Video Orientation Repair Utility (`src.fix_video_orientations`):** Repairs sideways portrait video poster thumbnails and display dimensions based on container rotation metadata (`90°`/`180°`/`270°`).
- **Responsive Material You Expressive Web UI:**
  - Navigation Rail (desktop) & Bottom Bar (mobile) for Photos, People, Folders, and Settings.
  - 4 Material You palettes (*Sage Botanical*, *Warm Clay*, *Ocean Slate*, *Amethyst Dusk*) + Dark/Light mode with synchronized color transitions.
  - Direct inline person naming in People tab with autocomplete, interactive Quick-Label in Lightbox, progressive blur-up image/video load gate, wheel zoom & pan on both photos and videos, horizontal touch swipe, native right-click copy/save, and animated `ToastStack` feedback.
  - Transparent Settings **About** section with SemVer, license, GitHub repository links, and Generative AI ethics disclosure.
- **Cross-Platform Setup & English-First Documentation:** `setup.ps1`, `setup.sh`, `requirements.txt`, `requirements-cuda.txt`, `README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/SEMVER.md`, `CONTRIBUTING.md`, and MIT `LICENSE`.
