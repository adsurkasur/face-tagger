"""Repair existing edge-clamped (non-square) face thumbnails using aspect-preserving ImageOps.fit."""

import argparse
from collections import defaultdict
from pathlib import Path

from pillow_heif import register_heif_opener

from src.db import DEFAULT_DB_PATH, DEFAULT_THUMBS_DIR, get_conn, init_db
from src.scan_faces import load_image_rgb, save_face_thumb


def fix_face_thumbs(db_path: Path, thumbs_dir: Path, max_dim: int = 1600) -> int:
    register_heif_opener()
    conn = get_conn(db_path)
    init_db(conn)
    rows = conn.execute(
        """
        SELECT f.id, f.photo_id, f.bbox_x1, f.bbox_y1, f.bbox_x2, f.bbox_y2, f.thumb_path,
               p.path, p.width, p.height
        FROM faces f
        JOIN photos p ON p.id = f.photo_id
        WHERE f.thumb_path IS NOT NULL AND p.status = 'ok'
        ORDER BY f.photo_id, f.id
        """
    ).fetchall()
    conn.close()

    by_photo: dict[int, list] = defaultdict(list)
    for r in rows:
        ow = int(r["width"] or 0)
        oh = int(r["height"] or 0)
        if ow <= 0 or oh <= 0:
            continue
        longest = max(ow, oh)
        scale = max_dim / float(longest) if longest > max_dim else 1.0
        dw = max(1, int(ow * scale))
        dh = max(1, int(oh * scale))

        x1, y1, x2, y2 = float(r["bbox_x1"]), float(r["bbox_y1"]), float(r["bbox_x2"]), float(r["bbox_y2"])
        bw, bh = x2 - x1, y2 - y1
        pad = 0.25 * max(bw, bh)
        cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
        half = max(bw, bh) / 2.0 + pad
        left = max(0, int(round(cx - half)))
        top = max(0, int(round(cy - half)))
        right = min(dw, int(round(cx + half)))
        bottom = min(dh, int(round(cy + half)))

        if abs((right - left) - (bottom - top)) > 4:
            by_photo[int(r["photo_id"])].append(r)

    repaired = 0
    for pid, face_rows in by_photo.items():
        img_path = Path(face_rows[0]["path"])
        if not img_path.exists():
            continue
        try:
            img, _, _ = load_image_rgb(img_path, max_dim=max_dim)
            for r in face_rows:
                bbox = [float(r["bbox_x1"]), float(r["bbox_y1"]), float(r["bbox_x2"]), float(r["bbox_y2"])]
                save_face_thumb(img, bbox, thumbs_dir / r["thumb_path"])
                repaired += 1
        except Exception as exc:
            print(f"[fix_face_thumbs] Skipped photo_id={pid}: {exc}", flush=True)

    print(f"[fix_face_thumbs] Checked {len(rows)} faces, repaired {repaired} edge-squashed thumbnails.", flush=True)
    return repaired


def main() -> None:
    parser = argparse.ArgumentParser(description="Fix squashed edge-clamped face crop thumbnails.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--thumbs", type=Path, default=DEFAULT_THUMBS_DIR)
    args = parser.parse_args()
    fix_face_thumbs(args.db, args.thumbs)


if __name__ == "__main__":
    main()
