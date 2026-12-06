"""FastAPI backend for Material You Local Face Tagger UI (Photos, Motion Photos, & Videos)."""

import calendar
from datetime import datetime, timedelta, timezone
import io
import math
from pathlib import Path
import re

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener
from pydantic import BaseModel
import uvicorn

from src import __version__
from src.db import DEFAULT_DB_PATH, DEFAULT_THUMBS_DIR, get_conn, init_db
from src.file_ops import sync_smart_albums
from src.gallery_routes import router as gallery_router
from src.media import (
    detect_motion_photo,
    find_motion_mp4_slice,
    guess_video_mime,
    make_video_poster,
    stream_byte_range,
)
from src.paths import get_data_dir, get_resource_root
from src.platform_utils import (
    get_platform_info,
    open_directory_in_file_manager,
    reveal_in_file_manager,
)

register_heif_opener()

APP_ROOT = get_resource_root()
FRONTEND_DIST = APP_ROOT / "frontend" / "dist"
FRONTEND_ASSETS = FRONTEND_DIST / "assets"

app = FastAPI(title="Face Tagger Gallery", version=__version__)
app.include_router(gallery_router)

DEFAULT_THUMBS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/thumbs", StaticFiles(directory=str(DEFAULT_THUMBS_DIR)), name="thumbs")

if FRONTEND_ASSETS.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_ASSETS)), name="assets")


class LabelUpdate(BaseModel):
    label: str
    merge_same_name: bool = True


class CoverUpdate(BaseModel):
    face_id: int


class MergeRequest(BaseModel):
    source_ids: list[int]
    target_id: int
    label: str | None = None


class ReassignRequest(BaseModel):
    target_cluster_id: int


def _sync_cluster_anchors(conn, cluster_id: int, label: str | None) -> None:
    """Persist cluster faces into labeled_anchors as training exemplars (or clear if unlabeled)."""
    if label and label.strip():
        canon = label.strip()
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO labeled_anchors (face_id, label, updated_at)
            SELECT id, ?, ? FROM faces WHERE cluster_id = ?
            ON CONFLICT(face_id) DO UPDATE SET
                label = excluded.label,
                updated_at = excluded.updated_at
            """,
            (canon, now_iso, cluster_id),
        )
    else:
        conn.execute(
            "DELETE FROM labeled_anchors WHERE face_id IN (SELECT id FROM faces WHERE cluster_id = ?)",
            (cluster_id,),
        )


@app.get("/api/system")
def system_info() -> dict[str, object]:
    return get_platform_info()


@app.post("/api/system/open-data-dir")
def open_data_dir() -> dict[str, str]:
    target = get_data_dir().resolve()
    try:
        open_directory_in_file_manager(target)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    info = get_platform_info()
    return {
        "status": "ok",
        "path": str(target),
        "file_manager_name": str(info.get("file_manager_name", "File Manager")),
    }


def _photo_labels(conn, photo_id: int) -> list[str]:
    return [
        r[0]
        for r in conn.execute(
            """
            SELECT DISTINCT TRIM(c.label)
            FROM faces f
            JOIN clusters c ON c.cluster_id = f.cluster_id
            WHERE f.photo_id = ? AND c.label IS NOT NULL AND TRIM(c.label) != '' AND COALESCE(c.ignored, 0) = 0
            ORDER BY 1
            """,
            (photo_id,),
        )
    ]


def _cluster_cover_thumb(conn, cluster_id: int, cover_face_id: int | None) -> str | None:
    if cover_face_id is not None:
        row = conn.execute(
            "SELECT thumb_path FROM faces WHERE id = ? AND cluster_id = ? AND thumb_path IS NOT NULL",
            (cover_face_id, cluster_id),
        ).fetchone()
        if row:
            return row["thumb_path"]
    row = conn.execute(
        "SELECT thumb_path FROM faces WHERE cluster_id = ? AND thumb_path IS NOT NULL ORDER BY det_score DESC LIMIT 1",
        (cluster_id,),
    ).fetchone()
    return row["thumb_path"] if row else None


def _recalc_cluster_counts(conn, cluster_ids: set[int]) -> None:
    for cid in cluster_ids:
        if cid == -1:
            cnt = conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = -1").fetchone()[0]
            conn.execute("UPDATE clusters SET face_count = ? WHERE cluster_id = -1", (cnt,))
        else:
            cnt = conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = ?", (cid,)).fetchone()[0]
            if cnt == 0:
                conn.execute("DELETE FROM clusters WHERE cluster_id = ?", (cid,))
            else:
                conn.execute("UPDATE clusters SET face_count = ? WHERE cluster_id = ?", (cnt, cid))


def _format_date_group(ts: float | None) -> str:
    if not ts:
        return "Unknown Date"
    try:
        return datetime.fromtimestamp(ts).strftime("%B %Y")
    except (OSError, ValueError):
        return "Unknown Date"


def _format_day_group(ts: float | None) -> str:
    if not ts:
        return "Unknown Date"
    try:
        dt = datetime.fromtimestamp(ts)
        return dt.strftime("%a, %b %d, %Y").replace(" 0", " ")
    except (OSError, ValueError):
        return "Unknown Date"


def _format_year_group(ts: float | None) -> str:
    if not ts:
        return "Unknown"
    try:
        return datetime.fromtimestamp(ts).strftime("%Y")
    except (OSError, ValueError):
        return "Unknown"


_MONTH_MAP: dict[str, int] = {
    "jan": 1, "january": 1, "januari": 1,
    "feb": 2, "february": 2, "februari": 2,
    "mar": 3, "march": 3, "maret": 3,
    "apr": 4, "april": 4,
    "may": 5, "mei": 5,
    "jun": 6, "june": 6, "juni": 6,
    "jul": 7, "july": 7, "juli": 7,
    "aug": 8, "august": 8, "agu": 8, "agustus": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "okt": 10, "oktober": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12, "des": 12, "desember": 12,
}


def _parse_smart_search(q: str) -> tuple[list[str], list]:
    """Parse smart date expressions, media keywords, and free-text tokens into SQL clauses."""
    clauses: list[str] = []
    params: list = []
    raw = q.strip()
    if not raw:
        return clauses, params

    ts_expr = "COALESCE(p.taken_at, p.mtime)"
    working = raw

    # 1. Exact YYYY-MM-DD or YYYY/MM/DD
    def _consume_ymd(m: re.Match) -> str:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            start = datetime(y, mo, d, 0, 0, 0)
            end = start + timedelta(days=1)
            clauses.append(f"{ts_expr} >= ? AND {ts_expr} < ?")
            params.extend([start.timestamp(), end.timestamp()])
            return " "
        except ValueError:
            return m.group(0)

    working = re.sub(r"\b(19\d{2}|20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b", _consume_ymd, working)

    # 2. Month & Year YYYY-MM or YYYY/MM
    def _consume_ym(m: re.Match) -> str:
        y, mo = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12:
            days = calendar.monthrange(y, mo)[1]
            start = datetime(y, mo, 1, 0, 0, 0)
            end = start + timedelta(days=days)
            clauses.append(f"{ts_expr} >= ? AND {ts_expr} < ?")
            params.extend([start.timestamp(), end.timestamp()])
            return " "
        return m.group(0)

    working = re.sub(r"\b(19\d{2}|20\d{2})[-/](\d{1,2})\b", _consume_ym, working)

    # 3. Month name + optional Year (EN & ID)
    month_keys = "|".join(sorted(_MONTH_MAP.keys(), key=len, reverse=True))
    month_year_re = re.compile(rf"\b({month_keys})\s+(19\d{{2}}|20\d{{2}})\b", re.IGNORECASE)

    def _consume_my(m: re.Match) -> str:
        mo = _MONTH_MAP.get(m.group(1).lower())
        y = int(m.group(2))
        if mo:
            days = calendar.monthrange(y, mo)[1]
            start = datetime(y, mo, 1, 0, 0, 0)
            end = start + timedelta(days=days)
            clauses.append(f"{ts_expr} >= ? AND {ts_expr} < ?")
            params.extend([start.timestamp(), end.timestamp()])
            return " "
        return m.group(0)

    working = month_year_re.sub(_consume_my, working)

    # Year + Month name (e.g. "2024 Mei")
    year_month_re = re.compile(rf"\b(19\d{{2}}|20\d{{2}})\s+({month_keys})\b", re.IGNORECASE)

    def _consume_ym_word(m: re.Match) -> str:
        y = int(m.group(1))
        mo = _MONTH_MAP.get(m.group(2).lower())
        if mo:
            days = calendar.monthrange(y, mo)[1]
            start = datetime(y, mo, 1, 0, 0, 0)
            end = start + timedelta(days=days)
            clauses.append(f"{ts_expr} >= ? AND {ts_expr} < ?")
            params.extend([start.timestamp(), end.timestamp()])
            return " "
        return m.group(0)

    working = year_month_re.sub(_consume_ym_word, working)

    # Remaining tokens: standalone month name, standalone year, media keywords, or text search
    remaining_tokens: list[str] = []
    for tok in working.split():
        low = tok.lower()
        if low in _MONTH_MAP:
            mo = _MONTH_MAP[low]
            clauses.append(f"strftime('%m', {ts_expr}, 'unixepoch', 'localtime') = ?")
            params.append(f"{mo:02d}")
        elif re.fullmatch(r"(19\d{2}|20\d{2})", low):
            y = int(low)
            start = datetime(y, 1, 1, 0, 0, 0)
            end = datetime(y + 1, 1, 1, 0, 0, 0)
            clauses.append(f"{ts_expr} >= ? AND {ts_expr} < ?")
            params.extend([start.timestamp(), end.timestamp()])
        elif low in {"video", "videos", "clip", "clips"}:
            clauses.append("p.media_type = 'video'")
        elif low in {"motion", "live", "livephoto"}:
            clauses.append("COALESCE(p.has_motion, 0) = 1")
        elif low in {"favorite", "favorites", "fav", "starred", "star", "favorit"}:
            clauses.append("COALESCE(p.is_favorite, 0) = 1")
        elif low in {"face", "faces", "portrait", "portraits", "wajah"}:
            clauses.append("p.face_count > 0")
        else:
            remaining_tokens.append(low)

    for tok in remaining_tokens:
        needle = f"%{tok}%"
        clauses.append(
            """(
                LOWER(p.path) LIKE ?
                OR EXISTS (
                    SELECT 1 FROM faces fq
                    JOIN clusters cq ON cq.cluster_id = fq.cluster_id
                    WHERE fq.photo_id = p.id AND COALESCE(cq.ignored, 0) = 0 AND LOWER(cq.label) LIKE ?
                )
            )"""
        )
        params.extend([needle, needle])

    return clauses, params


def _row_to_photo_item(conn, r) -> dict:
    ts = r["ts"]
    return {
        "photo_id": r["id"],
        "path": r["path"],
        "folder": str(Path(r["path"]).parent.name),
        "filename": Path(r["path"]).name,
        "width": r["width"] or 4,
        "height": r["height"] or 3,
        "mtime": ts or 0,
        "date_group": _format_date_group(ts),
        "day_group": _format_day_group(ts),
        "year_group": _format_year_group(ts),
        "face_count": r["face_count"] or 0,
        "media_type": r["media_type"] or "image",
        "has_motion": bool(r["has_motion"]),
        "duration": float(r["duration"] or 0.0),
        "is_favorite": bool(r["is_favorite"]) if "is_favorite" in r.keys() else False,
        "labels": _photo_labels(conn, r["id"]),
        "preview_url": f"/api/photo/{r['id']}",
    }


@app.get("/api/stats")
def get_stats() -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    photos = conn.execute("SELECT COUNT(*) FROM photos WHERE status = 'ok' AND deleted_at IS NULL").fetchone()[0]
    photos_with_faces = conn.execute("SELECT COUNT(*) FROM photos WHERE status = 'ok' AND deleted_at IS NULL AND face_count > 0").fetchone()[0]
    videos = conn.execute("SELECT COUNT(*) FROM photos WHERE status = 'ok' AND deleted_at IS NULL AND media_type = 'video'").fetchone()[0]
    motion_photos = conn.execute("SELECT COUNT(*) FROM photos WHERE status = 'ok' AND deleted_at IS NULL AND COALESCE(has_motion, 0) = 1").fetchone()[0]
    favorites = conn.execute("SELECT COUNT(*) FROM photos WHERE status = 'ok' AND deleted_at IS NULL AND COALESCE(is_favorite, 0) = 1").fetchone()[0]
    trashed = conn.execute("SELECT COUNT(*) FROM photos WHERE deleted_at IS NOT NULL").fetchone()[0]
    faces = conn.execute(
        "SELECT COUNT(*) FROM faces f JOIN photos p ON p.id = f.photo_id WHERE p.deleted_at IS NULL"
    ).fetchone()[0]
    clusters = conn.execute(
        "SELECT COUNT(*) FROM clusters WHERE cluster_id != -1 AND COALESCE(ignored, 0) = 0"
    ).fetchone()[0]
    labeled = conn.execute(
        "SELECT COUNT(*) FROM clusters WHERE cluster_id != -1 AND COALESCE(ignored, 0) = 0 AND label IS NOT NULL AND TRIM(label) != ''"
    ).fetchone()[0]
    hidden = conn.execute(
        "SELECT COUNT(*) FROM clusters WHERE cluster_id != -1 AND COALESCE(ignored, 0) = 1"
    ).fetchone()[0]
    conn.close()
    return {
        "photos": photos,
        "photos_with_faces": photos_with_faces,
        "videos": videos,
        "motion_photos": motion_photos,
        "favorites": favorites,
        "trashed": trashed,
        "faces": faces,
        "clusters": clusters,
        "labeled_clusters": labeled,
        "hidden_clusters": hidden,
    }


@app.get("/api/clusters")
def list_clusters(include_ignored: bool = False) -> list[dict]:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    where = "WHERE cluster_id != -1" if include_ignored else "WHERE cluster_id != -1 AND COALESCE(ignored, 0) = 0"
    rows = conn.execute(
        f"SELECT cluster_id, label, face_count, COALESCE(ignored, 0) AS ignored, cover_face_id FROM clusters {where} ORDER BY face_count DESC"
    ).fetchall()
    result = []
    for row in rows:
        cid = row["cluster_id"]
        thumbs = [
            {"face_id": r["face_id"], "thumb": r["thumb_path"], "photo_id": r["photo_id"], "path": r["path"]}
            for r in conn.execute(
                """
                SELECT f.id AS face_id, f.thumb_path, f.photo_id, p.path
                FROM faces f
                JOIN photos p ON p.id = f.photo_id
                WHERE f.cluster_id = ? AND f.thumb_path IS NOT NULL AND p.deleted_at IS NULL
                ORDER BY (CASE WHEN f.id = ? THEN 1 ELSE 0 END) DESC, f.det_score DESC
                LIMIT 6
                """,
                (cid, row["cover_face_id"] or -1),
            )
        ]
        cover_thumb = _cluster_cover_thumb(conn, cid, row["cover_face_id"])
        result.append(
            {
                "cluster_id": cid,
                "label": row["label"],
                "face_count": row["face_count"],
                "ignored": bool(row["ignored"]),
                "cover_thumb": cover_thumb,
                "thumbs": thumbs,
            }
        )
    conn.close()
    return result


@app.get("/api/clusters/{cluster_id}/detail")
def cluster_detail(cluster_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    crow = conn.execute(
        "SELECT cluster_id, label, face_count, COALESCE(ignored, 0) AS ignored, cover_face_id FROM clusters WHERE cluster_id = ?",
        (cluster_id,),
    ).fetchone()
    if not crow:
        conn.close()
        raise HTTPException(status_code=404, detail="Cluster not found")

    faces = [
        {
            "face_id": r["id"],
            "photo_id": r["photo_id"],
            "thumb": r["thumb_path"],
            "det_score": round(float(r["det_score"] or 0.0), 3),
            "path": r["path"],
        }
        for r in conn.execute(
            """
            SELECT f.id, f.photo_id, f.thumb_path, f.det_score, p.path
            FROM faces f
            JOIN photos p ON p.id = f.photo_id
            WHERE f.cluster_id = ? AND p.deleted_at IS NULL
            ORDER BY f.det_score DESC
            """,
            (cluster_id,),
        )
    ]

    photos = [
        _row_to_photo_item(conn, r)
        for r in conn.execute(
            """
            SELECT DISTINCT p.id, p.path, p.width, p.height, COALESCE(p.taken_at, p.mtime) AS ts,
                            p.face_count, COALESCE(p.media_type, 'image') AS media_type,
                            COALESCE(p.has_motion, 0) AS has_motion, COALESCE(p.duration, 0) AS duration,
                            COALESCE(p.is_favorite, 0) AS is_favorite
            FROM photos p
            JOIN faces f ON f.photo_id = p.id
            WHERE f.cluster_id = ? AND p.deleted_at IS NULL
            ORDER BY ts DESC
            """,
            (cluster_id,),
        )
    ]

    co_rows = conn.execute(
        """
        SELECT c2.cluster_id, c2.label, c2.cover_face_id, COUNT(DISTINCT f1.photo_id) AS shared_photos
        FROM faces f1
        JOIN photos p1 ON p1.id = f1.photo_id AND p1.deleted_at IS NULL
        JOIN faces f2 ON f1.photo_id = f2.photo_id AND f2.cluster_id != f1.cluster_id AND f2.cluster_id != -1
        JOIN clusters c2 ON c2.cluster_id = f2.cluster_id AND COALESCE(c2.ignored, 0) = 0
        WHERE f1.cluster_id = ?
        GROUP BY c2.cluster_id
        ORDER BY shared_photos DESC
        LIMIT 12
        """,
        (cluster_id,),
    ).fetchall()

    cooccurrences = [
        {
            "cluster_id": r["cluster_id"],
            "label": r["label"],
            "cover_thumb": _cluster_cover_thumb(conn, r["cluster_id"], r["cover_face_id"]),
            "shared_photos": r["shared_photos"],
        }
        for r in co_rows
    ]

    cover_thumb = _cluster_cover_thumb(conn, cluster_id, crow["cover_face_id"])
    conn.close()
    return {
        "cluster_id": cluster_id,
        "label": crow["label"],
        "face_count": crow["face_count"],
        "ignored": bool(crow["ignored"]),
        "cover_thumb": cover_thumb,
        "faces": faces,
        "photos": photos,
        "cooccurrences": cooccurrences,
    }


@app.post("/api/clusters/{cluster_id}/label")
def update_cluster_label(cluster_id: int, body: LabelUpdate) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    clean_label = body.label.strip() or None
    now_iso = datetime.now(timezone.utc).isoformat()

    exists = conn.execute(
        "SELECT cluster_id FROM clusters WHERE cluster_id = ?",
        (cluster_id,),
    ).fetchone()
    if not exists:
        conn.close()
        raise HTTPException(status_code=404, detail="Cluster not found")

    if clean_label and body.merge_same_name:
        dup = conn.execute(
            """
            SELECT cluster_id, TRIM(label) AS label
            FROM clusters
            WHERE cluster_id != -1
              AND cluster_id != ?
              AND label IS NOT NULL
              AND LOWER(TRIM(label)) = LOWER(?)
            ORDER BY COALESCE(face_count, 0) DESC
            LIMIT 1
            """,
            (cluster_id, clean_label),
        ).fetchone()
        if dup:
            target_id = int(dup["cluster_id"])
            canon_label = dup["label"] or clean_label
            conn.execute("UPDATE faces SET cluster_id = ? WHERE cluster_id = ?", (target_id, cluster_id))
            conn.execute("DELETE FROM clusters WHERE cluster_id = ?", (cluster_id,))
            new_count = int(
                conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = ?", (target_id,)).fetchone()[0]
            )
            conn.execute(
                "UPDATE clusters SET face_count = ?, ignored = 0, updated_at = ? WHERE cluster_id = ?",
                (new_count, now_iso, target_id),
            )
            _sync_cluster_anchors(conn, target_id, canon_label)
            conn.commit()
            sync_smart_albums(conn)
            conn.close()
            return {
                "cluster_id": target_id,
                "label": canon_label,
                "merged": True,
                "merged_from": cluster_id,
                "face_count": new_count,
            }

    conn.execute(
        "UPDATE clusters SET label = ?, updated_at = ? WHERE cluster_id = ?",
        (clean_label, now_iso, cluster_id),
    )
    cnt = int(conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = ?", (cluster_id,)).fetchone()[0])
    _sync_cluster_anchors(conn, cluster_id, clean_label)
    conn.commit()
    if clean_label:
        sync_smart_albums(conn)
    conn.close()
    return {
        "cluster_id": cluster_id,
        "label": clean_label,
        "merged": False,
        "face_count": cnt,
    }


@app.post("/api/clusters/merge-by-name")
def merge_clusters_by_name() -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    now_iso = datetime.now(timezone.utc).isoformat()
    rows = conn.execute(
        """
        SELECT cluster_id, TRIM(label) AS label, COALESCE(face_count, 0) AS face_count
        FROM clusters
        WHERE cluster_id != -1 AND label IS NOT NULL AND TRIM(label) != ''
        ORDER BY COALESCE(face_count, 0) DESC, cluster_id ASC
        """
    ).fetchall()

    by_key: dict[str, list[tuple[int, str]]] = {}
    for r in rows:
        key = r["label"].casefold()
        by_key.setdefault(key, []).append((int(r["cluster_id"]), r["label"]))

    merged_groups = 0
    merged_clusters = 0
    for entries in by_key.values():
        if len(entries) < 2:
            continue
        merged_groups += 1
        target_id, canon_label = entries[0]
        sources = [cid for cid, _ in entries[1:]]
        merged_clusters += len(sources)
        placeholders = ",".join("?" for _ in sources)
        conn.execute(f"UPDATE faces SET cluster_id = ? WHERE cluster_id IN ({placeholders})", (target_id, *sources))
        conn.execute(f"DELETE FROM clusters WHERE cluster_id IN ({placeholders})", tuple(sources))
        new_count = int(conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = ?", (target_id,)).fetchone()[0])
        conn.execute(
            "UPDATE clusters SET label = ?, face_count = ?, ignored = 0, updated_at = ? WHERE cluster_id = ?",
            (canon_label, new_count, now_iso, target_id),
        )
        _sync_cluster_anchors(conn, target_id, canon_label)

    conn.commit()
    conn.close()
    return {"merged_groups": merged_groups, "merged_clusters": merged_clusters}


@app.post("/api/clusters/{cluster_id}/ignore")
def toggle_cluster_ignore(cluster_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    row = conn.execute(
        "SELECT COALESCE(ignored, 0) AS ignored FROM clusters WHERE cluster_id = ?",
        (cluster_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Cluster not found")
    new_val = 0 if row["ignored"] else 1
    conn.execute("UPDATE clusters SET ignored = ? WHERE cluster_id = ?", (new_val, cluster_id))
    conn.commit()
    conn.close()
    return {"cluster_id": cluster_id, "ignored": bool(new_val)}


@app.post("/api/clusters/{cluster_id}/cover")
def set_cluster_cover(cluster_id: int, body: CoverUpdate) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    face = conn.execute(
        "SELECT id, thumb_path FROM faces WHERE id = ? AND cluster_id = ?",
        (body.face_id, cluster_id),
    ).fetchone()
    if not face:
        conn.close()
        raise HTTPException(status_code=404, detail="Face not found in this cluster")
    conn.execute("UPDATE clusters SET cover_face_id = ? WHERE cluster_id = ?", (body.face_id, cluster_id))
    conn.commit()
    conn.close()
    return {"cluster_id": cluster_id, "cover_face_id": body.face_id, "cover_thumb": face["thumb_path"]}


@app.post("/api/clusters/merge")
def merge_clusters(body: MergeRequest) -> dict:
    sources = [cid for cid in set(body.source_ids) if cid != body.target_id and cid != -1]
    if not sources:
        raise HTTPException(status_code=400, detail="Provide at least one source cluster distinct from target_id")

    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    target = conn.execute("SELECT cluster_id, label FROM clusters WHERE cluster_id = ?", (body.target_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="Target cluster not found")

    placeholders = ",".join("?" for _ in sources)
    conn.execute(f"UPDATE faces SET cluster_id = ? WHERE cluster_id IN ({placeholders})", (body.target_id, *sources))
    conn.execute(f"DELETE FROM clusters WHERE cluster_id IN ({placeholders})", tuple(sources))

    new_count = conn.execute("SELECT COUNT(*) FROM faces WHERE cluster_id = ?", (body.target_id,)).fetchone()[0]
    effective_label = body.label.strip() or None if body.label is not None else (target["label"].strip() if target["label"] else None)
    if body.label is not None:
        conn.execute(
            "UPDATE clusters SET face_count = ?, label = ?, ignored = 0 WHERE cluster_id = ?",
            (new_count, effective_label, body.target_id),
        )
    else:
        conn.execute("UPDATE clusters SET face_count = ?, ignored = 0 WHERE cluster_id = ?", (new_count, body.target_id))

    if effective_label:
        _sync_cluster_anchors(conn, body.target_id, effective_label)

    conn.commit()
    if effective_label:
        sync_smart_albums(conn)
    conn.close()
    return {"target_id": body.target_id, "merged_sources": sources, "face_count": new_count}


@app.post("/api/faces/{face_id}/reassign")
def reassign_face(face_id: int, body: ReassignRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    face = conn.execute("SELECT id, cluster_id FROM faces WHERE id = ?", (face_id,)).fetchone()
    if not face:
        conn.close()
        raise HTTPException(status_code=404, detail="Face not found")

    old_cid = face["cluster_id"]
    target_cid = body.target_cluster_id
    target_label: str | None = None
    if target_cid != -1:
        trow = conn.execute("SELECT label FROM clusters WHERE cluster_id = ?", (target_cid,)).fetchone()
        if not trow:
            conn.close()
            raise HTTPException(status_code=404, detail="Target cluster not found")
        target_label = trow["label"].strip() if trow["label"] else None

    conn.execute("UPDATE faces SET cluster_id = ? WHERE id = ?", (target_cid, face_id))
    if target_cid == -1 or not target_label:
        conn.execute("DELETE FROM labeled_anchors WHERE face_id = ?", (face_id,))
    else:
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO labeled_anchors (face_id, label, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(face_id) DO UPDATE SET label = excluded.label, updated_at = excluded.updated_at
            """,
            (face_id, target_label, now_iso),
        )

    _recalc_cluster_counts(conn, {old_cid, target_cid})
    conn.commit()
    conn.close()
    return {"face_id": face_id, "old_cluster_id": old_cid, "new_cluster_id": target_cid}


@app.get("/api/timeline")
def get_timeline(
    page: int = 1,
    limit: int = 60,
    only_faces: bool = False,
    media_filter: str = "all",
    folder: str = "",
    q: str = "",
    labels: str = "",
) -> dict:
    page = max(1, page)
    limit = min(240, max(1, limit))
    offset = (page - 1) * limit

    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)

    clauses = ["p.status = 'ok'", "p.deleted_at IS NULL"]
    params: list = []

    if only_faces or media_filter == "faces":
        clauses.append("p.face_count > 0")
    elif media_filter == "videos":
        clauses.append("COALESCE(p.media_type, 'image') = 'video'")
    elif media_filter == "motion":
        clauses.append("COALESCE(p.has_motion, 0) = 1")
    elif media_filter == "favorites":
        clauses.append("COALESCE(p.is_favorite, 0) = 1")

    if folder.strip():
        clauses.append("LOWER(p.path) LIKE ?")
        params.append(f"%{folder.strip().lower()}%")
    if q.strip():
        smart_clauses, smart_params = _parse_smart_search(q)
        clauses.extend(smart_clauses)
        params.extend(smart_params)

    requested_labels = [lbl.strip() for lbl in labels.split(",") if lbl.strip()]
    if requested_labels:
        placeholders = ",".join("?" for _ in requested_labels)
        clauses.append(
            f"""p.id IN (
                SELECT fl.photo_id
                FROM faces fl
                JOIN clusters cl ON cl.cluster_id = fl.cluster_id
                WHERE COALESCE(cl.ignored, 0) = 0 AND TRIM(cl.label) IN ({placeholders})
                GROUP BY fl.photo_id
                HAVING COUNT(DISTINCT TRIM(cl.label)) = ?
            )"""
        )
        params.extend(requested_labels)
        params.append(len(set(requested_labels)))

    where_sql = " AND ".join(clauses)
    total = conn.execute(f"SELECT COUNT(*) FROM photos p WHERE {where_sql}", tuple(params)).fetchone()[0]

    rows = conn.execute(
        f"""
        SELECT p.id, p.path, p.width, p.height, COALESCE(p.taken_at, p.mtime) AS ts,
               p.face_count, COALESCE(p.media_type, 'image') AS media_type,
               COALESCE(p.has_motion, 0) AS has_motion, COALESCE(p.duration, 0) AS duration,
               COALESCE(p.is_favorite, 0) AS is_favorite
        FROM photos p
        WHERE {where_sql}
        ORDER BY ts DESC, p.id DESC
        LIMIT ? OFFSET ?
        """,
        (*params, limit, offset),
    ).fetchall()

    items = [_row_to_photo_item(conn, r) for r in rows]
    conn.close()
    pages = max(1, math.ceil(total / limit))
    return {"total": total, "page": page, "pages": pages, "items": items}


@app.get("/api/photos/{photo_id}/faces")
def get_photo_faces(photo_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    prow = conn.execute(
        """
        SELECT id, path, size_bytes, width, height, COALESCE(taken_at, mtime) AS ts,
               COALESCE(media_type, 'image') AS media_type,
               COALESCE(has_motion, 0) AS has_motion,
               COALESCE(duration, 0) AS duration
        FROM photos WHERE id = ?
        """,
        (photo_id,),
    ).fetchone()
    if not prow:
        conn.close()
        raise HTTPException(status_code=404, detail="Photo not found")

    has_motion = bool(prow["has_motion"])
    if prow["media_type"] != "video" and not has_motion:
        if detect_motion_photo(Path(prow["path"])):
            has_motion = True
            conn.execute("UPDATE photos SET has_motion = 1 WHERE id = ?", (photo_id,))
            conn.commit()

    orig_w = float(prow["width"] or 1)
    orig_h = float(prow["height"] or 1)
    longest = max(orig_w, orig_h)
    scale = min(1.0, 1600.0 / longest) if longest > 0 else 1.0
    det_w = max(1.0, orig_w * scale)
    det_h = max(1.0, orig_h * scale)

    face_rows = conn.execute(
        """
        SELECT f.id, f.cluster_id, f.bbox_x1, f.bbox_y1, f.bbox_x2, f.bbox_y2, f.det_score, f.thumb_path,
               c.label, COALESCE(c.ignored, 0) AS ignored
        FROM faces f
        LEFT JOIN clusters c ON c.cluster_id = f.cluster_id
        WHERE f.photo_id = ?
        ORDER BY f.face_index
        """,
        (photo_id,),
    ).fetchall()

    faces = []
    for f in face_rows:
        x1, y1, x2, y2 = f["bbox_x1"] or 0, f["bbox_y1"] or 0, f["bbox_x2"] or 0, f["bbox_y2"] or 0
        nx1 = max(0.0, min(1.0, x1 / det_w))
        ny1 = max(0.0, min(1.0, y1 / det_h))
        nx2 = max(0.0, min(1.0, x2 / det_w))
        ny2 = max(0.0, min(1.0, y2 / det_h))
        faces.append(
            {
                "face_id": f["id"],
                "cluster_id": f["cluster_id"],
                "label": f["label"],
                "ignored": bool(f["ignored"]),
                "det_score": round(float(f["det_score"] or 0.0), 3),
                "thumb": f["thumb_path"],
                "bbox": [x1, y1, x2, y2],
                "norm_bbox": [nx1, ny1, nx2, ny2],
            }
        )

    conn.close()
    return {
        "photo_id": prow["id"],
        "path": prow["path"],
        "filename": Path(prow["path"]).name,
        "folder": str(Path(prow["path"]).parent),
        "size_bytes": prow["size_bytes"] or 0,
        "width": int(orig_w),
        "height": int(orig_h),
        "mtime": prow["ts"] or 0,
        "media_type": prow["media_type"],
        "has_motion": has_motion,
        "duration": float(prow["duration"] or 0.0),
        "faces": faces,
    }


@app.get("/api/photo/{photo_id}")
def get_photo_preview(photo_id: int, max_dim: int = Query(1600, ge=128, le=2400)):
    conn = get_conn(DEFAULT_DB_PATH)
    row = conn.execute(
        "SELECT path, trash_path, deleted_at, width, height, COALESCE(media_type, 'image') AS media_type FROM photos WHERE id = ?",
        (photo_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Photo not found")

    active_path = row["trash_path"] if (row["deleted_at"] and row["trash_path"]) else row["path"]
    media_path = Path(active_path)
    if not media_path.exists():
        conn.close()
        raise HTTPException(status_code=404, detail="Source file missing on disk")

    if row["media_type"] == "video":
        poster_path = DEFAULT_THUMBS_DIR / f"vid_{photo_id}.jpg"
        needs_poster = not poster_path.exists()
        if not needs_poster and (row["width"] or 0) > 0 and (row["height"] or 0) > 0:
            try:
                with Image.open(poster_path) as pimg:
                    pw, ph = pimg.size
                if (int(row["width"]) > int(row["height"])) != (pw > ph):
                    needs_poster = True
            except Exception:
                needs_poster = True
        if needs_poster:
            w, h, dur = make_video_poster(media_path, poster_path)
            conn.execute(
                "UPDATE photos SET width = ?, height = ?, duration = ? WHERE id = ?",
                (w, h, dur, photo_id),
            )
            conn.commit()
        source_img_path = poster_path
    else:
        source_img_path = media_path
    conn.close()

    safe_stem = "".join(
        c if c.isalnum() or c in ("-", "_", " ", ".") else "_"
        for c in Path(row["path"]).stem
    ).strip() or f"photo_{photo_id}"

    with Image.open(source_img_path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        buf.seek(0)
        return StreamingResponse(
            buf,
            media_type="image/jpeg",
            headers={
                "Cache-Control": "public, max-age=86400",
                "Content-Disposition": f'inline; filename="{safe_stem}.jpg"',
            },
        )


@app.get("/api/video/{photo_id}")
def stream_video(photo_id: int, request: Request):
    conn = get_conn(DEFAULT_DB_PATH)
    row = conn.execute("SELECT path, trash_path, deleted_at FROM photos WHERE id = ?", (photo_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Video not found")

    active_path = row["trash_path"] if (row["deleted_at"] and row["trash_path"]) else row["path"]
    video_path = Path(active_path)
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Video missing on disk")

    size = video_path.stat().st_size
    return stream_byte_range(
        video_path,
        start_offset=0,
        total_length=size,
        range_header=request.headers.get("range"),
        media_type=guess_video_mime(video_path),
    )


@app.get("/api/photo/{photo_id}/motion")
def stream_motion_photo(photo_id: int, request: Request):
    conn = get_conn(DEFAULT_DB_PATH)
    row = conn.execute("SELECT path, trash_path, deleted_at FROM photos WHERE id = ?", (photo_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Photo not found")

    active_path = row["trash_path"] if (row["deleted_at"] and row["trash_path"]) else row["path"]
    photo_path = Path(active_path)
    slice_info = find_motion_mp4_slice(photo_path)
    if slice_info is None:
        raise HTTPException(status_code=404, detail="Not a Motion Photo")

    range_header = request.headers.get("range")
    if isinstance(slice_info, Path):
        return stream_byte_range(
            slice_info,
            start_offset=0,
            total_length=slice_info.stat().st_size,
            range_header=range_header,
            media_type=guess_video_mime(slice_info),
        )

    offset, length = slice_info
    return stream_byte_range(
        photo_path,
        start_offset=offset,
        total_length=length,
        range_header=range_header,
        media_type="video/mp4",
    )


@app.post("/api/photo/{photo_id}/reveal")
def reveal_photo_in_explorer(photo_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    row = conn.execute("SELECT path FROM photos WHERE id = ?", (photo_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Photo not found")

    photo_path = Path(row["path"])
    if not photo_path.exists():
        raise HTTPException(status_code=404, detail="Source file missing on disk")

    try:
        reveal_in_file_manager(photo_path)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    info = get_platform_info()
    return {
        "status": "ok",
        "path": str(photo_path),
        "file_manager": info["file_manager_label"],
        "file_manager_name": info["file_manager_name"],
    }


@app.get("/api/folders")
def list_folders() -> list[dict]:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute("SELECT id, path, face_count FROM photos WHERE status = 'ok' AND deleted_at IS NULL").fetchall()
    conn.close()

    buckets: dict[str, dict] = {}
    for r in rows:
        parent = str(Path(r["path"]).parent)
        if parent not in buckets:
            buckets[parent] = {
                "folder": parent,
                "name": Path(parent).name or parent,
                "count": 0,
                "with_faces": 0,
                "sample_photo_id": r["id"],
            }
        buckets[parent]["count"] += 1
        if (r["face_count"] or 0) > 0:
            buckets[parent]["with_faces"] += 1

    return sorted(buckets.values(), key=lambda x: x["count"], reverse=True)


@app.get("/api/labels")
def list_labels() -> list[dict]:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute(
        """
        SELECT TRIM(c.label) AS label, SUM(c.face_count) AS face_count,
               COUNT(DISTINCT p.id) AS photo_count
        FROM clusters c
        LEFT JOIN faces f ON f.cluster_id = c.cluster_id
        LEFT JOIN photos p ON p.id = f.photo_id AND p.deleted_at IS NULL
        WHERE c.cluster_id != -1 AND COALESCE(c.ignored, 0) = 0 AND c.label IS NOT NULL AND TRIM(c.label) != ''
        GROUP BY TRIM(c.label)
        ORDER BY face_count DESC
        """
    ).fetchall()
    result = []
    for r in rows:
        thumb_row = conn.execute(
            """
            SELECT f.thumb_path
            FROM faces f
            JOIN clusters c ON c.cluster_id = f.cluster_id
            WHERE TRIM(c.label) = ? AND f.thumb_path IS NOT NULL
            ORDER BY f.det_score DESC LIMIT 1
            """,
            (r["label"],),
        ).fetchone()
        result.append(
            {
                "label": r["label"],
                "face_count": r["face_count"],
                "photo_count": r["photo_count"],
                "cover_thumb": thumb_row["thumb_path"] if thumb_row else None,
            }
        )
    conn.close()
    return result


@app.post("/api/recluster")
def api_recluster(eps: float = 0.92, min_samples: int = 3, min_score: float = 0.70) -> dict:
    from src.cluster_faces import cluster_faces

    cluster_faces(
        db_path=DEFAULT_DB_PATH,
        method="dbscan",
        min_cluster_size=4,
        min_samples=min_samples,
        eps=eps,
        min_score=min_score,
    )
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    sync_smart_albums(conn)
    conn.close()
    return get_stats()


@app.get("/api/export")
def export_json() -> JSONResponse:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute(
        """
        SELECT p.path, TRIM(c.label) AS label
        FROM photos p
        JOIN faces f ON f.photo_id = p.id
        JOIN clusters c ON c.cluster_id = f.cluster_id
        WHERE p.deleted_at IS NULL AND COALESCE(c.ignored, 0) = 0 AND c.label IS NOT NULL AND TRIM(c.label) != ''
        ORDER BY p.path, label
        """
    ).fetchall()
    conn.close()

    mapping: dict[str, list[str]] = {}
    for row in rows:
        mapping.setdefault(row["path"], [])
        if row["label"] not in mapping[row["path"]]:
            mapping[row["path"]].append(row["label"])
    return JSONResponse(mapping)


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith(("api/", "thumbs/", "assets/")):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return HTMLResponse(
        "<h2>Frontend not built yet.</h2><p>Run <code>npm run build</code> inside <code>frontend/</code>.</p>",
        status_code=503,
    )


def main(host: str = "127.0.0.1", port: int = 8765) -> None:
    uvicorn.run(app, host=host, port=port, reload=False, log_level="info")


if __name__ == "__main__":
    main()
