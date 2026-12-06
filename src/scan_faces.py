"""GPU-accelerated face, Motion Photo, and video scanner (read-only on source media)."""

import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener
from tqdm import tqdm

from src.db import DEFAULT_DB_PATH, DEFAULT_THUMBS_DIR, get_conn, init_db
from src.media import (
    IMAGE_EXTS,
    VIDEO_EXTS,
    detect_motion_photo,
    extract_video_frames,
    make_video_poster,
)
from src.paths import get_insightface_root


def iter_media(root_dir: Path, include_videos: bool = True):
    """Yield (path, media_type) recursively under root_dir."""
    for dirpath, _, filenames in os.walk(root_dir):
        for fn in sorted(filenames):
            p = Path(dirpath) / fn
            ext = p.suffix.lower()
            if ext in IMAGE_EXTS:
                yield p, "image"
            elif include_videos and ext in VIDEO_EXTS:
                yield p, "video"


def load_image_rgb(path: Path, max_dim: int) -> tuple[Image.Image, int, int]:
    """Open an image (including HEIC), apply EXIF transpose, and downscale in RAM if needed."""
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        orig_w, orig_h = img.size
        longest = max(orig_w, orig_h)
        if max_dim > 0 and longest > max_dim:
            scale = max_dim / float(longest)
            new_size = (max(1, int(orig_w * scale)), max(1, int(orig_h * scale)))
            img = img.resize(new_size, Image.Resampling.LANCZOS)
        return img, orig_w, orig_h


def save_face_thumb(img: Image.Image, bbox: np.ndarray, out_path: Path, size: int = 128) -> None:
    """Save a padded square crop thumbnail for UI preview."""
    w, h = img.size
    x1, y1, x2, y2 = [float(v) for v in bbox]
    bw, bh = x2 - x1, y2 - y1
    pad = 0.25 * max(bw, bh)
    cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
    half = max(bw, bh) / 2.0 + pad

    left = max(0, int(round(cx - half)))
    top = max(0, int(round(cy - half)))
    right = min(w, int(round(cx + half)))
    bottom = min(h, int(round(cy + half)))

    if right <= left or bottom <= top:
        return

    crop = ImageOps.fit(
        img.crop((left, top, right, bottom)),
        (size, size),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.5),
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    crop.save(out_path, format="JPEG", quality=85)


def init_face_analyzer():
    """Initialize InsightFace buffalo_l using the best available cross-platform ONNX provider."""
    import onnxruntime as ort
    from insightface.app import FaceAnalysis

    if hasattr(ort, "preload_dlls"):
        ort.preload_dlls()

    available = ort.get_available_providers()
    preferred = (
        "CUDAExecutionProvider",
        "CoreMLExecutionProvider",
        "ROCmExecutionProvider",
        "CPUExecutionProvider",
    )
    providers = [p for p in preferred if p in available]
    if not providers:
        providers = available

    models_root = get_insightface_root()
    models_root.mkdir(parents=True, exist_ok=True)
    print(f"[scan_faces] ONNXRuntime available providers: {available}")
    print(f"[scan_faces] Using providers: {providers}")
    print(f"[scan_faces] InsightFace models dir: {models_root / 'models'}")

    app = FaceAnalysis(name="buffalo_l", root=str(models_root), providers=providers)
    use_gpu = any(p in providers for p in ("CUDAExecutionProvider", "ROCmExecutionProvider"))
    app.prepare(ctx_id=0 if use_gpu else -1, det_size=(640, 640))
    return app


def detect_video_faces(
    video_path: Path,
    analyzer,
    min_score: float,
    min_size: int,
    max_frames: int = 6,
) -> list[tuple[Image.Image, object, np.ndarray]]:
    """
    Detect faces across evenly sampled upright video frames and deduplicate same-person
    appearances within the video (keeping highest confidence exemplar per person).
    """
    sampled = extract_video_frames(video_path, max_frames=max_frames, max_dim=1280)
    if not sampled:
        return []

    kept: list[tuple[Image.Image, object, np.ndarray]] = []
    for frame_img in sampled:
        bgr = np.asarray(frame_img)[:, :, ::-1].copy()
        detected = analyzer.get(bgr)
        for face in detected:
            score = float(getattr(face, "det_score", 0.0))
            x1, y1, x2, y2 = [float(v) for v in face.bbox]
            if score < min_score or (x2 - x1) < min_size or (y2 - y1) < min_size:
                continue

            emb = np.asarray(face.embedding, dtype=np.float32)
            norm = float(np.linalg.norm(emb))
            if norm > 0:
                emb = emb / norm

            matched_idx = None
            for k_idx, (_, _, k_emb) in enumerate(kept):
                if float(np.dot(emb, k_emb)) >= 0.60:
                    matched_idx = k_idx
                    break

            if matched_idx is not None:
                if score > float(getattr(kept[matched_idx][1], "det_score", 0.0)):
                    kept[matched_idx] = (frame_img, face, emb)
            else:
                kept.append((frame_img, face, emb))

    return kept


def scan_directory(
    root_dir: Path,
    db_path: Path,
    thumbs_dir: Path,
    min_score: float,
    min_size: int,
    max_dim: int,
    limit: int | None,
    include_videos: bool = True,
    videos_only: bool = False,
    video_faces: bool = True,
) -> None:
    """Scan photos & videos in root_dir, extract face embeddings & video posters, and store in SQLite."""
    register_heif_opener()

    if not root_dir.exists():
        print(f"Error: root_dir does not exist: {root_dir}", file=sys.stderr)
        sys.exit(1)

    thumbs_dir.mkdir(parents=True, exist_ok=True)
    conn = get_conn(db_path)
    init_db(conn)

    existing = {
        row["path"]: (row["id"], row["size_bytes"], row["mtime"], row["status"])
        for row in conn.execute("SELECT id, path, size_bytes, mtime, status FROM photos")
    }

    candidates = []
    skipped = 0
    for media_path, mtype in iter_media(root_dir, include_videos=include_videos or videos_only):
        if videos_only and mtype != "video":
            continue
        str_path = str(media_path)
        try:
            st = media_path.stat()
        except OSError:
            continue
        prev = existing.get(str_path)
        if prev and prev[3] == "ok" and prev[1] == st.st_size and abs((prev[2] or 0.0) - st.st_mtime) < 1e-3:
            skipped += 1
            continue
        candidates.append((media_path, mtype, st.st_size, st.st_mtime))
        if limit is not None and len(candidates) >= limit:
            break

    print(f"[scan_faces] Already indexed (unchanged): {skipped} | Queued: {len(candidates)}")
    if not candidates:
        conn.close()
        return

    has_images = any(m == "image" for _, m, _, _ in candidates)
    has_videos = any(m == "video" for _, m, _, _ in candidates)
    analyzer = init_face_analyzer() if (has_images or (has_videos and video_faces)) else None

    processed = 0
    total_faces = 0
    total_videos = 0
    errors = 0

    for media_path, mtype, size_bytes, mtime in tqdm(candidates, desc="Scanning media", unit="file"):
        str_path = str(media_path)
        now_iso = datetime.now(timezone.utc).isoformat()
        try:
            if mtype == "video":
                conn.execute(
                    """
                    INSERT INTO photos (path, size_bytes, mtime, scanned_at, face_count, media_type, has_motion, duration, status, error_msg)
                    VALUES (?, ?, ?, ?, 0, 'video', 0, 0, 'ok', NULL)
                    ON CONFLICT(path) DO UPDATE SET
                        size_bytes=excluded.size_bytes,
                        mtime=excluded.mtime,
                        scanned_at=excluded.scanned_at,
                        media_type='video',
                        status='ok',
                        error_msg=NULL
                    """,
                    (str_path, size_bytes, mtime, now_iso),
                )
                photo_id = conn.execute("SELECT id FROM photos WHERE path = ?", (str_path,)).fetchone()["id"]
                poster_path = thumbs_dir / f"vid_{photo_id}.jpg"
                w, h, dur = make_video_poster(media_path, poster_path)

                vid_faces = (
                    detect_video_faces(media_path, analyzer, min_score=min_score, min_size=min_size)
                    if (video_faces and analyzer is not None)
                    else []
                )
                conn.execute(
                    "UPDATE photos SET width = ?, height = ?, duration = ?, face_count = ? WHERE id = ?",
                    (w, h, dur, len(vid_faces), photo_id),
                )
                conn.execute("DELETE FROM faces WHERE photo_id = ?", (photo_id,))
                for idx, (frame_img, face, emb) in enumerate(vid_faces):
                    thumb_rel = f"{photo_id}_{idx}.jpg"
                    save_face_thumb(frame_img, face.bbox, thumbs_dir / thumb_rel)
                    x1, y1, x2, y2 = [float(v) for v in face.bbox]
                    conn.execute(
                        """
                        INSERT INTO faces (
                            photo_id, face_index, bbox_x1, bbox_y1, bbox_x2, bbox_y2,
                            det_score, embedding, thumb_path, cluster_id
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, -1)
                        """,
                        (photo_id, idx, x1, y1, x2, y2, float(face.det_score), emb.tobytes(), thumb_rel),
                    )
                    total_faces += 1
                total_videos += 1
            else:
                img, orig_w, orig_h = load_image_rgb(media_path, max_dim=max_dim)
                has_motion = 1 if detect_motion_photo(media_path) else 0
                bgr = np.asarray(img)[:, :, ::-1].copy()
                detected = analyzer.get(bgr) if analyzer else []

                valid_faces = []
                for face in detected:
                    score = float(getattr(face, "det_score", 0.0))
                    x1, y1, x2, y2 = [float(v) for v in face.bbox]
                    if score >= min_score and (x2 - x1) >= min_size and (y2 - y1) >= min_size:
                        valid_faces.append(face)

                conn.execute(
                    """
                    INSERT INTO photos (path, size_bytes, mtime, width, height, scanned_at, face_count, media_type, has_motion, duration, status, error_msg)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'image', ?, 0, 'ok', NULL)
                    ON CONFLICT(path) DO UPDATE SET
                        size_bytes=excluded.size_bytes,
                        mtime=excluded.mtime,
                        width=excluded.width,
                        height=excluded.height,
                        scanned_at=excluded.scanned_at,
                        face_count=excluded.face_count,
                        media_type='image',
                        has_motion=excluded.has_motion,
                        status='ok',
                        error_msg=NULL
                    """,
                    (str_path, size_bytes, mtime, orig_w, orig_h, now_iso, len(valid_faces), has_motion),
                )
                photo_id = conn.execute("SELECT id FROM photos WHERE path = ?", (str_path,)).fetchone()["id"]
                conn.execute("DELETE FROM faces WHERE photo_id = ?", (photo_id,))

                for idx, face in enumerate(valid_faces):
                    emb = np.asarray(face.embedding, dtype=np.float32)
                    norm = float(np.linalg.norm(emb))
                    if norm > 0:
                        emb = emb / norm

                    thumb_rel = f"{photo_id}_{idx}.jpg"
                    save_face_thumb(img, face.bbox, thumbs_dir / thumb_rel)

                    x1, y1, x2, y2 = [float(v) for v in face.bbox]
                    conn.execute(
                        """
                        INSERT INTO faces (
                            photo_id, face_index, bbox_x1, bbox_y1, bbox_x2, bbox_y2,
                            det_score, embedding, thumb_path, cluster_id
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, -1)
                        """,
                        (photo_id, idx, x1, y1, x2, y2, float(face.det_score), emb.tobytes(), thumb_rel),
                    )
                    total_faces += 1

        except Exception as exc:
            errors += 1
            conn.execute(
                """
                INSERT INTO photos (path, size_bytes, mtime, scanned_at, face_count, media_type, status, error_msg)
                VALUES (?, ?, ?, ?, 0, ?, 'error', ?)
                ON CONFLICT(path) DO UPDATE SET
                    size_bytes=excluded.size_bytes,
                    mtime=excluded.mtime,
                    scanned_at=excluded.scanned_at,
                    face_count=0,
                    media_type=excluded.media_type,
                    status='error',
                    error_msg=excluded.error_msg
                """,
                (str_path, size_bytes, mtime, now_iso, mtype, str(exc)[:500]),
            )

        processed += 1
        conn.commit()

    conn.commit()
    conn.close()
    print(f"[scan_faces] Done. Processed={processed}, Faces={total_faces}, Videos={total_videos}, Errors={errors}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Scan photos and videos using InsightFace on GPU.")
    parser.add_argument("root_dir", type=Path, help="Root folder containing media (read-only).")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="Path to SQLite database.")
    parser.add_argument("--thumbs", type=Path, default=DEFAULT_THUMBS_DIR, help="Path to thumbnails folder.")
    parser.add_argument("--min-score", type=float, default=0.70, help="Minimum detection score.")
    parser.add_argument("--min-size", type=int, default=48, help="Minimum face bounding box size in px.")
    parser.add_argument("--max-dim", type=int, default=1600, help="Max image dimension during detection.")
    parser.add_argument("--limit", type=int, default=None, help="Optional max files to scan (for testing).")
    parser.add_argument("--no-videos", action="store_true", help="Skip video indexing.")
    parser.add_argument("--videos-only", action="store_true", help="Index only videos.")
    parser.add_argument("--no-video-faces", action="store_true", help="Skip multi-frame face extraction on videos.")
    args = parser.parse_args()

    scan_directory(
        root_dir=args.root_dir,
        db_path=args.db,
        thumbs_dir=args.thumbs,
        min_score=args.min_score,
        min_size=args.min_size,
        max_dim=args.max_dim,
        limit=args.limit,
        include_videos=not args.no_videos,
        videos_only=args.videos_only,
        video_faces=not args.no_video_faces,
    )


if __name__ == "__main__":
    main()
