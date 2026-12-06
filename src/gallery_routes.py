"""FastAPI routes for Favorites, Soft/Smart Albums, Hard Folder Organize, Settings, and Two-Stage Trash."""

from datetime import datetime, timezone
import io
import json
from pathlib import Path
import shutil
import tempfile
import threading
import time
import uuid
import zipfile

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

from src.db import DEFAULT_DB_PATH, get_conn, init_db
from src.paths import get_exports_dir
from src.file_ops import (
    _allowed_root_paths,
    browse_directories,
    create_subfolder,
    empty_trash,
    execute_organize,
    get_settings,
    move_to_trash,
    preview_organize,
    restore_from_trash,
    save_settings,
    sync_smart_albums,
    undo_batch,
)

router = APIRouter(prefix="/api", tags=["gallery-management"])

EXPORTS_DIR = get_exports_dir()
_EXPORT_JOBS: dict[str, dict] = {}
_EXPORT_LOCK = threading.Lock()


def _cleanup_old_exports(max_age_sec: float = 7200.0) -> None:
    if not EXPORTS_DIR.exists():
        return
    cutoff = time.time() - max_age_sec
    for child in EXPORTS_DIR.iterdir():
        try:
            if child.is_dir() and child.stat().st_mtime < cutoff:
                shutil.rmtree(child, ignore_errors=True)
        except OSError:
            pass


class SettingsUpdate(BaseModel):
    write_mode_enabled: bool
    allowed_roots: list[str]


class MkdirRequest(BaseModel):
    parent: str
    name: str


class FavoriteBatchRequest(BaseModel):
    photo_ids: list[int]
    favorite: bool = True


class AlbumCreateRequest(BaseModel):
    name: str
    description: str = ""
    kind: str = "soft"  # "soft" | "smart_person"
    include_labels: list[str] = []
    match: str = "any"
    photo_ids: list[int] = []


class AlbumPatchRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    cover_photo_id: int | None = None
    include_labels: list[str] | None = None
    match: str | None = None


class AlbumItemsRequest(BaseModel):
    photo_ids: list[int]
    action: str = "add"  # "add" | "remove"


class OrganizeRequest(BaseModel):
    photo_ids: list[int]
    target_folder: str
    mode: str = "move"  # "move" | "copy" | "hardlink"


class TrashMoveRequest(BaseModel):
    photo_ids: list[int]


class TrashEmptyRequest(BaseModel):
    photo_ids: list[int] | None = None
    permanent_bypass: bool = False


def _format_photo_row(conn, r) -> dict:
    p = Path(r["path"])
    labels = [
        x[0]
        for x in conn.execute(
            """
            SELECT DISTINCT TRIM(c.label)
            FROM faces f
            JOIN clusters c ON c.cluster_id = f.cluster_id
            WHERE f.photo_id = ? AND c.label IS NOT NULL AND TRIM(c.label) != '' AND COALESCE(c.ignored, 0) = 0
            ORDER BY 1
            """,
            (r["id"],),
        )
    ]
    ts = r["ts"]
    try:
        date_group = datetime.fromtimestamp(ts).strftime("%B %Y") if ts else "Unknown Date"
        day_group = datetime.fromtimestamp(ts).strftime("%a, %b %d, %Y").replace(" 0", " ") if ts else "Unknown Date"
        year_group = datetime.fromtimestamp(ts).strftime("%Y") if ts else "Unknown"
    except (OSError, ValueError):
        date_group = "Unknown Date"
        day_group = "Unknown Date"
        year_group = "Unknown"

    return {
        "photo_id": r["id"],
        "path": r["path"],
        "folder": str(p.parent.name),
        "filename": p.name,
        "width": r["width"] or 4,
        "height": r["height"] or 3,
        "mtime": ts or 0,
        "date_group": date_group,
        "day_group": day_group,
        "year_group": year_group,
        "face_count": r["face_count"] or 0,
        "media_type": r["media_type"] or "image",
        "has_motion": bool(r["has_motion"]),
        "duration": float(r["duration"] or 0.0),
        "is_favorite": bool(r["is_favorite"]) if "is_favorite" in r.keys() else False,
        "labels": labels,
        "preview_url": f"/api/photo/{r['id']}",
    }


@router.get("/settings")
def api_get_settings() -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = get_settings(conn)
    conn.close()
    return res


@router.post("/settings")
def api_save_settings(body: SettingsUpdate) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = save_settings(conn, body.write_mode_enabled, body.allowed_roots)
    conn.close()
    return res


@router.get("/fs/browse")
def api_fs_browse(path: str | None = None) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    roots = _allowed_root_paths(conn)
    conn.close()
    try:
        return browse_directories(path, roots)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/fs/mkdir")
def api_fs_mkdir(body: MkdirRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    settings = get_settings(conn)
    if not settings["write_mode_enabled"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Write Mode is disabled in Settings.")
    roots = _allowed_root_paths(conn)
    conn.close()
    try:
        created = create_subfolder(body.parent, body.name, roots)
        return {"name": created.name, "path": str(created)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/photos/favorite")
def api_set_favorite(body: FavoriteBatchRequest) -> dict:
    if not body.photo_ids:
        return {"updated": 0, "favorite": body.favorite}
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    placeholders = ",".join("?" for _ in body.photo_ids)
    val = 1 if body.favorite else 0
    cur = conn.execute(
        f"UPDATE photos SET is_favorite = ? WHERE id IN ({placeholders}) AND deleted_at IS NULL",
        (val, *body.photo_ids),
    )
    conn.commit()
    conn.close()
    return {"updated": cur.rowcount or 0, "favorite": body.favorite}


@router.get("/albums")
def api_list_albums() -> list[dict]:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute(
        "SELECT id, name, description, kind, target_folder, rule_json, cover_photo_id, created_at, updated_at FROM albums ORDER BY updated_at DESC, id DESC"
    ).fetchall()

    out = []
    for r in rows:
        aid = int(r["id"])
        cnt = int(
            conn.execute(
                """
                SELECT COUNT(*)
                FROM album_items ai
                JOIN photos p ON p.id = ai.photo_id
                WHERE ai.album_id = ? AND p.status = 'ok' AND p.deleted_at IS NULL
                """,
                (aid,),
            ).fetchone()[0]
        )
        cover_id = r["cover_photo_id"]
        if cover_id is not None:
            valid = conn.execute(
                """
                SELECT 1 FROM album_items ai
                JOIN photos p ON p.id = ai.photo_id
                WHERE ai.album_id = ? AND ai.photo_id = ? AND p.deleted_at IS NULL
                """,
                (aid, cover_id),
            ).fetchone()
            if not valid:
                cover_id = None
        if cover_id is None:
            first_row = conn.execute(
                """
                SELECT ai.photo_id
                FROM album_items ai
                JOIN photos p ON p.id = ai.photo_id
                WHERE ai.album_id = ? AND p.status = 'ok' AND p.deleted_at IS NULL
                ORDER BY COALESCE(p.taken_at, p.mtime) DESC LIMIT 1
                """,
                (aid,),
            ).fetchone()
            cover_id = int(first_row["photo_id"]) if first_row else None

        try:
            rule = json.loads(r["rule_json"]) if r["rule_json"] else None
        except Exception:
            rule = None

        out.append(
            {
                "id": aid,
                "name": r["name"],
                "description": r["description"] or "",
                "kind": r["kind"],
                "target_folder": r["target_folder"],
                "rule": rule,
                "cover_photo_id": cover_id,
                "item_count": cnt,
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
        )
    conn.close()
    return out


@router.post("/albums")
def api_create_album(body: AlbumCreateRequest) -> dict:
    clean_name = body.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Album name is required.")
    kind = body.kind if body.kind in ("soft", "smart_person") else "soft"
    now_iso = datetime.now(timezone.utc).isoformat()
    rule_json = (
        json.dumps({"include_labels": [l.strip() for l in body.include_labels if l.strip()], "match": body.match})
        if kind == "smart_person"
        else None
    )

    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    cur = conn.execute(
        """
        INSERT INTO albums (name, description, kind, rule_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (clean_name, body.description.strip(), kind, rule_json, now_iso, now_iso),
    )
    album_id = int(cur.lastrowid)

    if body.photo_ids:
        for pid in body.photo_ids:
            conn.execute(
                "INSERT OR IGNORE INTO album_items (album_id, photo_id, added_at) VALUES (?, ?, ?)",
                (album_id, pid, now_iso),
            )
    conn.commit()

    synced = 0
    if kind == "smart_person":
        synced = sync_smart_albums(conn, album_id=album_id)

    cnt = int(
        conn.execute(
            "SELECT COUNT(*) FROM album_items WHERE album_id = ?",
            (album_id,),
        ).fetchone()[0]
    )
    conn.close()
    return {
        "id": album_id,
        "name": clean_name,
        "kind": kind,
        "item_count": cnt,
        "synced_added": synced,
    }


@router.get("/albums/{album_id}")
def api_get_album(album_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    row = conn.execute(
        "SELECT id, name, description, kind, target_folder, rule_json, cover_photo_id, created_at, updated_at FROM albums WHERE id = ?",
        (album_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Album not found")

    photo_rows = conn.execute(
        """
        SELECT p.id, p.path, p.width, p.height, COALESCE(p.taken_at, p.mtime) AS ts,
               p.face_count, COALESCE(p.media_type, 'image') AS media_type,
               COALESCE(p.has_motion, 0) AS has_motion, COALESCE(p.duration, 0) AS duration,
               COALESCE(p.is_favorite, 0) AS is_favorite
        FROM album_items ai
        JOIN photos p ON p.id = ai.photo_id
        WHERE ai.album_id = ? AND p.status = 'ok' AND p.deleted_at IS NULL
        ORDER BY ts DESC, p.id DESC
        """,
        (album_id,),
    ).fetchall()

    items = [_format_photo_row(conn, pr) for pr in photo_rows]
    try:
        rule = json.loads(row["rule_json"]) if row["rule_json"] else None
    except Exception:
        rule = None
    conn.close()
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "description": row["description"] or "",
        "kind": row["kind"],
        "target_folder": row["target_folder"],
        "rule": rule,
        "cover_photo_id": row["cover_photo_id"] or (items[0]["photo_id"] if items else None),
        "item_count": len(items),
        "items": items,
    }


@router.patch("/albums/{album_id}")
def api_patch_album(album_id: int, body: AlbumPatchRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    row = conn.execute("SELECT id, rule_json FROM albums WHERE id = ?", (album_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Album not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    if body.name is not None and body.name.strip():
        conn.execute("UPDATE albums SET name = ?, updated_at = ? WHERE id = ?", (body.name.strip(), now_iso, album_id))
    if body.description is not None:
        conn.execute("UPDATE albums SET description = ?, updated_at = ? WHERE id = ?", (body.description.strip(), now_iso, album_id))
    if body.cover_photo_id is not None:
        conn.execute("UPDATE albums SET cover_photo_id = ?, updated_at = ? WHERE id = ?", (body.cover_photo_id, now_iso, album_id))
    if body.include_labels is not None:
        try:
            existing_rule = json.loads(row["rule_json"]) if row["rule_json"] else {}
        except Exception:
            existing_rule = {}
        new_rule = {
            "include_labels": [l.strip() for l in body.include_labels if l.strip()],
            "match": body.match or existing_rule.get("match", "any"),
        }
        conn.execute("UPDATE albums SET rule_json = ?, updated_at = ? WHERE id = ?", (json.dumps(new_rule), now_iso, album_id))
    conn.commit()
    conn.close()
    return {"id": album_id, "status": "ok"}


@router.delete("/albums/{album_id}")
def api_delete_album(album_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    cur = conn.execute("DELETE FROM albums WHERE id = ?", (album_id,))
    conn.commit()
    conn.close()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Album not found")
    return {"id": album_id, "deleted": True}


@router.post("/albums/{album_id}/items")
def api_album_items(album_id: int, body: AlbumItemsRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    row = conn.execute("SELECT id FROM albums WHERE id = ?", (album_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Album not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    changed = 0
    if body.action == "remove":
        if body.photo_ids:
            ph = ",".join("?" for _ in body.photo_ids)
            cur = conn.execute(
                f"DELETE FROM album_items WHERE album_id = ? AND photo_id IN ({ph})",
                (album_id, *body.photo_ids),
            )
            changed = cur.rowcount or 0
    else:
        for pid in body.photo_ids:
            cur = conn.execute(
                "INSERT OR IGNORE INTO album_items (album_id, photo_id, added_at) VALUES (?, ?, ?)",
                (album_id, pid, now_iso),
            )
            changed += cur.rowcount or 0

    conn.execute("UPDATE albums SET updated_at = ? WHERE id = ?", (now_iso, album_id))
    cnt = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM album_items ai
            JOIN photos p ON p.id = ai.photo_id
            WHERE ai.album_id = ? AND p.deleted_at IS NULL
            """,
            (album_id,),
        ).fetchone()[0]
    )
    conn.commit()
    conn.close()
    return {"album_id": album_id, "changed": changed, "item_count": cnt}


@router.post("/albums/{album_id}/sync")
def api_sync_album(album_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    added = sync_smart_albums(conn, album_id=album_id)
    cnt = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM album_items ai
            JOIN photos p ON p.id = ai.photo_id
            WHERE ai.album_id = ? AND p.deleted_at IS NULL
            """,
            (album_id,),
        ).fetchone()[0]
    )
    conn.close()
    return {"album_id": album_id, "added": added, "item_count": cnt}


@router.post("/albums/{album_id}/export-zip/start")
def api_start_album_zip(album_id: int) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    alb = conn.execute("SELECT name FROM albums WHERE id = ?", (album_id,)).fetchone()
    if not alb:
        conn.close()
        raise HTTPException(status_code=404, detail="Album not found")

    rows = conn.execute(
        """
        SELECT p.path, p.size_bytes
        FROM album_items ai
        JOIN photos p ON p.id = ai.photo_id
        WHERE ai.album_id = ? AND p.status = 'ok' AND p.deleted_at IS NULL
        """,
        (album_id,),
    ).fetchall()
    conn.close()

    files: list[tuple[Path, int]] = []
    total_bytes = 0
    for r in rows:
        p = Path(r["path"])
        if not p.exists():
            continue
        try:
            sz = int(r["size_bytes"] or p.stat().st_size)
        except OSError:
            sz = 0
        files.append((p, sz))
        total_bytes += sz

    safe_name = "".join(c if c.isalnum() or c in ("-", "_", " ") else "_" for c in alb["name"]).strip() or f"album_{album_id}"
    job_id = uuid.uuid4().hex[:12]
    job_dir = EXPORTS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    zip_filename = f"{safe_name}.zip"
    zip_path = job_dir / zip_filename

    _cleanup_old_exports()

    job_state = {
        "job_id": job_id,
        "album_id": album_id,
        "status": "building",
        "filename": zip_filename,
        "total_files": len(files),
        "done_files": 0,
        "total_bytes": total_bytes,
        "done_bytes": 0,
        "percent": 0 if files else 100,
        "current_file": "",
        "zip_size_bytes": 0,
        "error": None,
        "_zip_path": str(zip_path),
    }

    with _EXPORT_LOCK:
        _EXPORT_JOBS[job_id] = job_state

    def _build_zip_worker() -> None:
        done_files = 0
        done_bytes = 0
        used_names: set[str] = set()
        try:
            with zipfile.ZipFile(
                str(zip_path), "w", compression=zipfile.ZIP_STORED, allowZip64=True
            ) as zf:
                for p, sz in files:
                    arc = p.name
                    idx = 2
                    while arc in used_names:
                        arc = f"{p.stem} ({idx}){p.suffix}"
                        idx += 1
                    used_names.add(arc)
                    with _EXPORT_LOCK:
                        _EXPORT_JOBS[job_id]["current_file"] = arc
                    zf.write(str(p), arcname=arc)
                    done_files += 1
                    done_bytes += sz
                    pct = (
                        min(99, int(round((done_bytes / total_bytes) * 100)))
                        if total_bytes > 0
                        else int(round((done_files / max(1, len(files))) * 100))
                    )
                    with _EXPORT_LOCK:
                        _EXPORT_JOBS[job_id]["done_files"] = done_files
                        _EXPORT_JOBS[job_id]["done_bytes"] = done_bytes
                        _EXPORT_JOBS[job_id]["percent"] = pct

            final_size = zip_path.stat().st_size if zip_path.exists() else 0
            with _EXPORT_LOCK:
                _EXPORT_JOBS[job_id]["status"] = "ready"
                _EXPORT_JOBS[job_id]["percent"] = 100
                _EXPORT_JOBS[job_id]["current_file"] = ""
                _EXPORT_JOBS[job_id]["zip_size_bytes"] = final_size
        except Exception as exc:
            with _EXPORT_LOCK:
                _EXPORT_JOBS[job_id]["status"] = "error"
                _EXPORT_JOBS[job_id]["error"] = str(exc)

    thread = threading.Thread(target=_build_zip_worker, daemon=True)
    thread.start()

    return {k: v for k, v in job_state.items() if not k.startswith("_")}


@router.get("/exports/{job_id}/status")
def api_export_status(job_id: str) -> dict:
    with _EXPORT_LOCK:
        job = _EXPORT_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Export job not found")
        return {k: v for k, v in job.items() if not k.startswith("_")}


@router.get("/exports/{job_id}/download")
def api_export_download(job_id: str):
    with _EXPORT_LOCK:
        job = _EXPORT_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Export job not found")
        status = job["status"]
        zip_path = Path(job["_zip_path"])
        filename = job["filename"]

    if status == "error":
        raise HTTPException(status_code=500, detail=job.get("error") or "ZIP build failed")
    if status != "ready" or not zip_path.exists():
        raise HTTPException(status_code=409, detail="ZIP archive is still packaging")

    return FileResponse(
        path=str(zip_path),
        media_type="application/zip",
        filename=filename,
    )


@router.get("/albums/{album_id}/export-zip")
def api_export_album_zip(album_id: int):
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    alb = conn.execute("SELECT name FROM albums WHERE id = ?", (album_id,)).fetchone()
    if not alb:
        conn.close()
        raise HTTPException(status_code=404, detail="Album not found")

    rows = conn.execute(
        """
        SELECT p.path
        FROM album_items ai
        JOIN photos p ON p.id = ai.photo_id
        WHERE ai.album_id = ? AND p.status = 'ok' AND p.deleted_at IS NULL
        """,
        (album_id,),
    ).fetchall()
    conn.close()

    safe_name = "".join(c if c.isalnum() or c in ("-", "_", " ") else "_" for c in alb["name"]).strip() or f"album_{album_id}"
    tmp = tempfile.SpooledTemporaryFile(max_size=64 * 1024 * 1024)
    used_names: set[str] = set()
    try:
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_STORED) as zf:
            for r in rows:
                p = Path(r["path"])
                if not p.exists():
                    continue
                arc = p.name
                idx = 2
                while arc in used_names:
                    arc = f"{p.stem} ({idx}){p.suffix}"
                    idx += 1
                used_names.add(arc)
                zf.write(str(p), arcname=arc)
        tmp.seek(0, 2)
        total_size = tmp.tell()
        tmp.seek(0)
    except Exception:
        tmp.close()
        raise

    def _iter_chunks():
        try:
            while True:
                chunk = tmp.read(256 * 1024)
                if not chunk:
                    break
                yield chunk
        finally:
            tmp.close()

    return StreamingResponse(
        _iter_chunks(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.zip"',
            "Content-Length": str(total_size),
            "X-Item-Count": str(len(used_names)),
        },
    )


@router.post("/ops/organize/preview")
def api_organize_preview(body: OrganizeRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = preview_organize(conn, body.photo_ids, body.target_folder, body.mode)
    conn.close()
    return res


@router.post("/ops/organize/execute")
def api_organize_execute(body: OrganizeRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    try:
        res = execute_organize(conn, body.photo_ids, body.target_folder, body.mode)
    except (ValueError, PermissionError) as exc:
        conn.close()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    conn.close()
    return res


@router.get("/ops/history")
def api_ops_history() -> list[dict]:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute(
        """
        SELECT batch_id, op_type, COUNT(*) AS count, SUM(reverted) AS reverted_count,
               MIN(dst_path) AS sample_dst, MIN(src_path) AS sample_src, MAX(created_at) AS created_at
        FROM file_operations
        GROUP BY batch_id
        ORDER BY MAX(id) DESC
        LIMIT 30
        """
    ).fetchall()
    conn.close()
    return [
        {
            "batch_id": r["batch_id"],
            "op_type": r["op_type"],
            "count": int(r["count"]),
            "reverted": int(r["reverted_count"] or 0) >= int(r["count"]),
            "sample_src": r["sample_src"],
            "sample_dst": r["sample_dst"],
            "created_at": r["created_at"],
        }
        for r in rows
    ]


@router.post("/ops/undo/{batch_id}")
def api_ops_undo(batch_id: str) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    try:
        res = undo_batch(conn, batch_id)
    except ValueError as exc:
        conn.close()
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    conn.close()
    return res


@router.get("/trash")
def api_list_trash() -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    rows = conn.execute(
        """
        SELECT p.id, p.path, p.width, p.height, COALESCE(p.taken_at, p.mtime) AS ts,
               p.face_count, COALESCE(p.media_type, 'image') AS media_type,
               COALESCE(p.has_motion, 0) AS has_motion, COALESCE(p.duration, 0) AS duration,
               COALESCE(p.is_favorite, 0) AS is_favorite,
               p.size_bytes, p.deleted_at, p.original_path, p.trash_path
        FROM photos p
        WHERE p.deleted_at IS NOT NULL
        ORDER BY p.deleted_at DESC, p.id DESC
        """
    ).fetchall()

    items = []
    staged_count = 0
    soft_count = 0
    staged_bytes = 0
    for r in rows:
        item = _format_photo_row(conn, r)
        is_staged = bool(r["trash_path"])
        if is_staged:
            staged_count += 1
            staged_bytes += int(r["size_bytes"] or 0)
        else:
            soft_count += 1
        item["deleted_at"] = r["deleted_at"]
        item["original_path"] = r["original_path"] or r["path"]
        item["staged_on_disk"] = is_staged
        item["size_bytes"] = int(r["size_bytes"] or 0)
        items.append(item)

    settings = get_settings(conn)
    conn.close()
    return {
        "total": len(items),
        "staged_count": staged_count,
        "soft_count": soft_count,
        "staged_bytes": staged_bytes,
        "os_trash_name": settings["os_trash_name"],
        "items": items,
    }


@router.post("/trash/move")
def api_trash_move(body: TrashMoveRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = move_to_trash(conn, body.photo_ids)
    conn.close()
    return res


@router.post("/trash/restore")
def api_trash_restore(body: TrashMoveRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = restore_from_trash(conn, body.photo_ids)
    conn.close()
    return res


@router.post("/trash/empty")
def api_trash_empty(body: TrashEmptyRequest) -> dict:
    conn = get_conn(DEFAULT_DB_PATH)
    init_db(conn)
    res = empty_trash(conn, body.photo_ids, permanent_bypass=body.permanent_bypass)
    conn.close()
    return res
