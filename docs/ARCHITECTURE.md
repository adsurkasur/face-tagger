# System Architecture

This document describes the architecture, data model, ML pipeline, and UI design of **Face Tagger Gallery**.

---

## High-Level Data Flow

```mermaid
flowchart LR
    Src["Source Media (Read-Only)\nHEIC · JPEG · PNG · Motion · MP4/MOV"] -->|scan_faces| CV["Pillow / pillow-heif / OpenCV\n(EXIF + Video Rotation Fix)"]
    CV -->|RAM downscale + RGB| GPU["InsightFace buffalo_l\n(CUDA / CoreML / ROCm / CPU)"]
    GPU -->|512-D L2 Embeddings + Crops| DB[("SQLite WAL\nfaces.db")]
    CV -->|128px Crops & Posters| Thumbs["data/thumbs/"]
    DB -->|sync + prototypes + DBSCAN| Cluster["cluster_faces.py\n(Semi-Supervised Prototypes + DBSCAN)"]
    Cluster --> DB
    DB --> API["FastAPI Backend (app.py)\nREST + Range 206 + On-the-Fly Preview"]
    Thumbs --> API
    Src -->|Bytes / Motion Slices| API
    API <--> UI["React 19 + Tailwind v4 + Framer Motion\n(Material You Responsive SPA)"]
```

---

## SQLite Database Schema (`data/faces.db`)

SQLite is configured in **WAL mode** (`PRAGMA journal_mode=WAL`) with `busy_timeout=30000`, allowing concurrent UI reads and small mutations while background scans commit every 50 files.

### Tables

1. **`photos`**
   - `id` (`INTEGER PRIMARY KEY`)
   - `path` (`TEXT UNIQUE NOT NULL`) — absolute path on disk
   - `size_bytes`, `mtime`, `taken_at` — change-detection & EXIF chronological sorting
   - `width`, `height` — upright visual display dimensions (post-EXIF / post-video-rotation)
   - `media_type` (`'image' | 'video'`), `has_motion` (`0 | 1`), `duration` (`REAL` seconds)
   - `is_favorite` (`0 | 1`), `deleted_at` (`TEXT`), `original_path` (`TEXT`), `trash_path` (`TEXT`)
   - `face_count`, `scanned_at`, `status`, `error_msg`

2. **`faces`**
   - `id` (`INTEGER PRIMARY KEY`), `photo_id` (`FK -> photos.id ON DELETE CASCADE`)
   - `bbox_x1..y2`, `det_score` (`REAL`), `embedding` (`BLOB` 512 × float32 L2-normalized)
   - `thumb_path` (relative JPEG filename inside `data/thumbs/`), `cluster_id` (`-1` = noise/unclustered)

3. **`clusters`**
   - `cluster_id` (`INTEGER PRIMARY KEY`), `label` (`TEXT`), `face_count`, `ignored` (`0 | 1`), `cover_face_id`, `updated_at`

4. **`labeled_anchors`** *(Prototype Training Memory)*
   - `face_id` (`INTEGER PRIMARY KEY FK -> faces.id ON DELETE CASCADE`)
   - `label` (`TEXT NOT NULL`), `updated_at`
   - Automatically updated whenever the user labels a cluster, merges clusters, auto-merges duplicate names, or removes/reassigns individual faces.

5. **`albums` & `album_items`**
   - Stores Soft Albums (`kind = 'soft'`) and inclusive Smart Person Albums (`kind = 'smart_person'`, `rule_json` with `include_labels` + `match: 'any' | 'all'`). Smart albums sync automatically on cluster edits and re-clustering.

6. **`app_settings` & `file_operations`**
   - Persists opt-in `write_mode_enabled` (default OFF), `allowed_roots`, and reversible `batch_id` undo records for `move`, `copy`, `hardlink`, `trash`, `soft_trash`, and `restore` operations.

---

## Semi-Supervised Prototype Clustering

During `cluster_faces()`:
1. Any existing labeled clusters are synced into `labeled_anchors`.
2. Anchored faces for each canonical person form a unit centroid `c` and up to `64` diverse exemplar vectors `E`.
3. Every unanchored qualified face (`det_score >= min_score`) is scored against each person `P`:
   $$\text{score}(v, P) = 0.5 (v \cdot c_P) + 0.5 \cdot \frac{1}{k}\sum \text{top}_k(E_P \cdot v)$$
   When `score >= assign_threshold` (default `0.58`) with clear margin (`>= 0.04`) over the runner-up person, the face is assigned directly to `P`.
4. All remaining unassigned faces are clustered via `DBSCAN` (or `HDBSCAN`) with IDs allocated strictly above labeled person IDs.

---

## Media Delivery & Streaming (`src/media.py`, `src/app.py`)

- **Still Previews (`/api/photo/{id}?max_dim=480|1600`):** Decodes HEIC/HEIF/JPEG/PNG/WebP on-the-fly with EXIF auto-orientation, caches long-lived JPEG thumbnails/previews via `Cache-Control: public, max-age=86400`, and sets `Content-Disposition: inline; filename="<stem>.jpg"` so browser **Save image as...** preserves filenames.
- **Motion Photos (`/api/photo/{id}/motion`):** Detects paired Apple Live Photo `.mov`/`.mp4` sidecars, Samsung `MotionPhoto_Data` (`mpv2` pointers or SEFT/ftyp slices), and Google `MicroVideo` offsets, streaming the exact byte range with HTTP `206 Partial Content`.
- **Videos (`/api/video/{id}`):** Streams byte ranges (`256 KB` chunks) directly from disk. Video poster extraction reads `CAP_PROP_ORIENTATION_META` (`90°`/`180°`/`270°`) so portrait mobile videos always display upright.

---

## Cross-Platform Native Integration (`src/platform_utils.py`)

- **Windows (`win32`):** Invokes `explorer.exe /select,"<path>"` directly so paths containing spaces are highlighted properly.
- **macOS (`darwin`):** Invokes `open -R <path>` to reveal the item in Finder.
- **Linux/Unix:** Uses freedesktop `org.freedesktop.FileManager1.ShowItems` via `dbus-send` when available, falling back to `xdg-open <parent_dir>`.
