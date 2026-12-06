# Changelog

All notable changes to **Face Tagger Gallery** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning 2.0.0](https://semver.org/).

## [1.3.0] - 2026-12-06

### Added
- **Native Portable Desktop Window (`src/launcher.py`, `packaging/face-tagger.spec`):** Launches **Face Tagger Gallery** directly inside a standalone desktop window powered by `pywebview` (Edge WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux) with `console=False`, custom app icon, enabled downloads (`ALLOW_DOWNLOADS`), external link routing, and `--browser` / `--headless` / `--debug` CLI flags.
- **Self-Contained Portable Data Architecture (`src/paths.py`, `src/scan_faces.py`, `ToolsView.tsx`):** Consolidated all application state (`faces.db`, `thumbs/`, `models/` for InsightFace `buffalo_l`, `exports/`, `webview/` persistence, and `logs/app.log`) inside `<app-folder>/data/`, surfaced via `/api/system` and **Settings → App Data Storage** with 1-click **Open Data Folder** (`/api/system/open-data-dir`) and **Copy Path**.
- **Unified Determinate Progress in `ToastStack` (`ToastStack.tsx`, `App.tsx`):** Upgraded bottom-right toasts to render live sub-detail text and real-time determinate percentage progress bars (used for ZIP packaging) cleanly in one place.

### Changed
- **Portable-Only Packaging & CI Release Pipeline (`scripts/build_exe.ps1`, `.github/workflows/release.yml`):** Removed the Inno Setup Windows installer to distribute clean portable archives only (`windows-x64-portable.zip`, `linux-x64.tar.gz`, `macos-arm64.tar.gz`, `SHA256SUMS.txt`).

### Removed
- **UI Redundancy Cleanup:** Eliminated duplicate inline progress banners in `AlbumsView`, `AlbumDetailView`, and `TrashView`, redundant internal progress strips across modals (`ConfirmDialog`, `EmptyTrashModal`, `CreateAlbumModal`, `AddToAlbumModal`, `OrganizeFolderModal`) and Settings Re-Cluster, Timeline filter shimmer bar, and duplicate error/ignore toasts in `PeopleView`, consolidating all live status and progress into bottom-right `ToastStack` alongside button click-guard spinners.

## [1.2.0] - 2026-12-06

### Added
- **Standalone Desktop Executable & Windows Installer (`src/launcher.py`, `src/paths.py`, `packaging/`):** Package Face Tagger Gallery into standalone executables (`FaceTaggerGallery.exe` + Inno Setup per-user Windows Installer `.exe`, plus Linux/macOS builds) with zero Python/Node prerequisite required, automatic free-port detection & browser launch, and unified CLI subcommands (`scan`, `scan-videos`, `cluster`, `fix-videos`).
- **GitHub Actions CI & Automated Tag Release Pipeline (`.github/workflows/ci.yml`, `.github/workflows/release.yml`):** Automated TypeScript/Vite build + FastAPI smoke tests on every push/PR, and cross-platform executable + Windows Installer + `SHA256SUMS.txt` GitHub Releases published automatically when pushing `v*.*.*` tags.
- **Two-Step Background ZIP Export with Resumable `FileResponse` (`src/gallery_routes.py`, `frontend/src/lib/download.ts`):** Large multi-GB album exports (`ZIP_STORED` + `Zip64`) package asynchronously with real-time file/byte progress polling (`POST /api/albums/{id}/export-zip/start`, `GET /api/exports/{job_id}/status`) and download via HTTP `206` range-capable `FileResponse`.
- **100% Rendered Material You Tooltips, Confirm Dialogs & Portal Name Autocomplete (`TooltipLayer.tsx`, `ConfirmDialog.tsx`, `CreateAlbumModal.tsx`, `NameInput.tsx`):** Eliminated all native HTML `title=` hover tooltips and `window.confirm` browser dialogs in favor of rendered Material You portals, wide readable person autocomplete, and full multi-select on the **Albums** tab.
- **Exclusive Smart Person Albums (`match: "only"`), Renamed `"Gallery"` Tab & Smooth Zoom:** Added solo/exclusive person matching alongside Inclusive & Together modes, smooth non-remounting Day/Month/Year zoom transitions, and consistent skeleton loaders across every view.

### Performance
- **Lazy Clustering Imports (`src/app.py`):** Moved `cluster_faces` (`scikit-learn` / `scipy`) to on-demand import inside `/api/recluster` for significantly faster server & `.exe` startup.

## [1.1.0] - 2026-12-06

### Added
- **Multi-Select Gallery Gestures & Batch Action Bar (`useGallerySelection.ts`, `BatchActionBar.tsx`):** Full Google Photos-style selection across Timeline, Person Detail, Album Detail, and Trash using hover/mode checkboxes, `Ctrl/Cmd+Click` toggle, `Shift+Click` range select, **click-hold-slide** paint-drag selection across tiles (`180ms` hold or drag in selection mode), plus keyboard shortcuts (`Ctrl/Cmd+A`, `Esc`, `S` favorite, `A` album, `Delete` trash, `Ctrl/Cmd+Z` undo).
- **Favorites, Soft Albums & Inclusive Smart Person Albums (`AlbumsView.tsx`, `AlbumDetailView.tsx`, `AddToAlbumModal.tsx`):** Favorite toggle (`is_favorite`) across tiles, Lightbox, and `Favorites` filter pill; Soft Albums stored in SQLite without modifying disk files; Smart Person Albums defaulting to inclusive `any` matching (plus `all` together option) with automatic sync on scan/re-cluster/rename/merge and streaming ZIP export (`/api/albums/{id}/export-zip`).
- **Guarded Hard Folder Organization (`OrganizeFolderModal.tsx`, `src/file_ops.py`):** Opt-in Write Mode (OFF by default) + Allowed Library Root boundary validation; per-operation **Move**, **Copy**, or same-volume **Hardlink** selector; interactive folder tree browser + **New Folder**; Live Dry-Run Preview (count, byte size, paired Live Photo sidecars, collisions, multi-person warning); `file_operations` journal and 1-click Undo (`Ctrl/Cmd+Z`).
- **Two-Stage Honest Trash / Recycle Bin (`TrashView.tsx`, `EmptyTrashModal.tsx`):** Stage 1 stages files into `.face-tagger-trash/<batch_id>/` (or Soft Trash DB-hide when Write Mode is OFF) with 1-click Restore; Stage 2 **Empty Trash** displays an honest confirmation modal explicitly explaining transfer to OS Trash (`Windows Recycle Bin` / `macOS Trash` / `System Trash`) via `send2trash`, plus an explicit opt-in checkbox to bypass permanently.
- **Video Multi-Frame Face Detection & Clustering (`src/media.py`, `src/scan_faces.py`, `src/scan_video_faces.py`):** Samples up to 6 rotation-corrected frames per video, deduplicates per-person embeddings per clip (`cos >= 0.60`), saves aspect-safe `1:1` crops, and includes indexed videos seamlessly in People & prototype clustering.
- **Smart Date/Keyword Search & Day/Month/Year Timeline Zoom (`src/app.py`, `TimelineView.tsx`):** Search supports `YYYY-MM-DD`, `YYYY-MM`, English/Indonesian month names + years, standalone years, and keywords (`video`, `motion`, `favorite`, `face`); Timeline adds `Day` / `Month` / `Year` zoom pills plus `Ctrl+Wheel` grid zooming.
- **Real Interactive Name Autocomplete (`NameInput.tsx`) & Back-to-Top (`BackToTopButton.tsx`):** Replaced misleading browser `<datalist>` arrows with a functional Material You autocomplete dropdown, plus a compact floating Back-to-Top button that dynamically lifts above active batch bars.

### Fixed
- **Zero-Letterbox Gallery Tiles & Smooth Hover Scale (`index.css`, `PhotoTile.tsx`, `Lightbox.tsx`):** Eliminated black letterbox bars in both tiles and sharp Lightbox frames by dynamically syncing aspect ratios and removing fixed tall wrappers; animated explicit GPU `transform: scale(1.045)` to prevent Tailwind v4 `scale` snapping.
- **Stale Video Portrait Thumbnails:** Added dimension-versioned cache busting (`&v=WxH`) and server-side orientation mismatch regeneration in `/api/photo/{id}`.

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
