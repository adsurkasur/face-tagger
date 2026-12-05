"""Regenerate upright poster thumbnails and visual dimensions for rotated or poster-less videos."""

import argparse
from pathlib import Path

import cv2

from src.db import DEFAULT_DB_PATH, DEFAULT_THUMBS_DIR, get_conn, init_db
from src.media import make_video_poster


def fix_video_orientations(db_path: Path, thumbs_dir: Path) -> int:
    conn = get_conn(db_path)
    init_db(conn)
    rows = conn.execute(
        "SELECT id, path, width, height FROM photos WHERE COALESCE(media_type, 'image') = 'video' AND status = 'ok'"
    ).fetchall()
    conn.close()

    checked = 0
    updated = 0
    for row in rows:
        checked += 1
        vid_id = int(row["id"])
        vid_path = Path(row["path"])
        if not vid_path.exists():
            continue
        poster_path = thumbs_dir / f"vid_{vid_id}.jpg"

        cap = cv2.VideoCapture(str(vid_path))
        if not cap.isOpened():
            continue
        try:
            raw_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            raw_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            rotation = int(round(cap.get(cv2.CAP_PROP_ORIENTATION_META) or 0)) % 360
        finally:
            cap.release()

        expected_w, expected_h = (raw_h, raw_w) if rotation in (90, 270) else (raw_w, raw_h)
        needs_fix = (not poster_path.exists()) or rotation in (90, 180, 270) or (
            expected_w > 0 and expected_h > 0 and (row["width"] != expected_w or row["height"] != expected_h)
        )
        if not needs_fix:
            continue

        try:
            w, h, dur = make_video_poster(vid_path, poster_path)
            wconn = get_conn(db_path)
            wconn.execute(
                "UPDATE photos SET width = ?, height = ?, duration = ? WHERE id = ?",
                (w, h, dur, vid_id),
            )
            wconn.commit()
            wconn.close()
            updated += 1
        except Exception as exc:
            print(f"[fix_video_orientations] Skipped id={vid_id} ({vid_path.name}): {exc}", flush=True)

    print(f"[fix_video_orientations] Checked {checked} videos, repaired {updated} posters/dimensions.", flush=True)
    return updated


def main() -> None:
    parser = argparse.ArgumentParser(description="Fix video poster rotation & display dimensions in SQLite.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--thumbs", type=Path, default=DEFAULT_THUMBS_DIR)
    args = parser.parse_args()
    fix_video_orientations(args.db, args.thumbs)


if __name__ == "__main__":
    main()
