"""Backfill multi-frame face detection & embeddings on already-indexed videos."""

import argparse
from pathlib import Path

from tqdm import tqdm

from src.db import DEFAULT_DB_PATH, DEFAULT_THUMBS_DIR, get_conn, init_db
from src.scan_faces import detect_video_faces, init_face_analyzer, save_face_thumb


def scan_video_faces(
    db_path: Path,
    thumbs_dir: Path,
    min_score: float = 0.70,
    min_size: int = 48,
    max_frames: int = 6,
    limit: int | None = None,
) -> int:
    conn = get_conn(db_path)
    init_db(conn)
    sql = """
        SELECT id, path FROM photos
        WHERE COALESCE(media_type, 'image') = 'video'
          AND status = 'ok'
          AND deleted_at IS NULL
          AND id NOT IN (SELECT DISTINCT photo_id FROM faces)
        ORDER BY id
    """
    rows = conn.execute(sql).fetchall()
    conn.close()

    if limit is not None:
        rows = rows[:limit]

    print(f"[scan_video_faces] Videos queued for face detection: {len(rows)}", flush=True)
    if not rows:
        return 0

    analyzer = init_face_analyzer()
    total_faces = 0

    for row in tqdm(rows, desc="Scanning video faces", unit="video"):
        pid = int(row["id"])
        vid_path = Path(row["path"])
        if not vid_path.exists():
            continue
        try:
            vid_faces = detect_video_faces(
                vid_path,
                analyzer,
                min_score=min_score,
                min_size=min_size,
                max_frames=max_frames,
            )
            wconn = get_conn(db_path)
            wconn.execute("UPDATE photos SET face_count = ? WHERE id = ?", (len(vid_faces), pid))
            wconn.execute("DELETE FROM faces WHERE photo_id = ?", (pid,))
            for idx, (frame_img, face, emb) in enumerate(vid_faces):
                thumb_rel = f"{pid}_{idx}.jpg"
                save_face_thumb(frame_img, face.bbox, thumbs_dir / thumb_rel)
                x1, y1, x2, y2 = [float(v) for v in face.bbox]
                wconn.execute(
                    """
                    INSERT INTO faces (
                        photo_id, face_index, bbox_x1, bbox_y1, bbox_x2, bbox_y2,
                        det_score, embedding, thumb_path, cluster_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, -1)
                    """,
                    (pid, idx, x1, y1, x2, y2, float(face.det_score), emb.tobytes(), thumb_rel),
                )
                total_faces += 1
            wconn.commit()
            wconn.close()
        except Exception as exc:
            print(f"[scan_video_faces] Skipped video id={pid}: {exc}", flush=True)

    print(f"[scan_video_faces] Done. Videos processed={len(rows)}, Faces extracted={total_faces}", flush=True)
    return total_faces


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract face embeddings from indexed videos.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--thumbs", type=Path, default=DEFAULT_THUMBS_DIR)
    parser.add_argument("--min-score", type=float, default=0.70)
    parser.add_argument("--min-size", type=int, default=48)
    parser.add_argument("--max-frames", type=int, default=6)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()
    scan_video_faces(
        db_path=args.db,
        thumbs_dir=args.thumbs,
        min_score=args.min_score,
        min_size=args.min_size,
        max_frames=args.max_frames,
        limit=args.limit,
    )


if __name__ == "__main__":
    main()
