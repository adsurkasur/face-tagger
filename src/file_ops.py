"""Safe filesystem operations, album rules, hard organization, and two-stage Recycle Bin."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import sys
import uuid

from send2trash import send2trash

TRASH_DIR_NAME = ".face-tagger-trash"


def os_trash_name() -> str:
    if sys.platform == "win32":
        return "Windows Recycle Bin"
    if sys.platform == "darwin":
        return "macOS Trash"
    return "System Trash"


def detect_library_roots(conn) -> list[str]:
    """Infer top-level library root directory/directories from indexed paths."""
    rows = conn.execute(
        "SELECT COALESCE(original_path, path) AS p FROM photos WHERE status = 'ok' LIMIT 500"
    ).fetchall()
    if not rows:
        return []

    by_drive: dict[str, list[Path]] = {}
    for r in rows:
        p = Path(r["p"])
        by_drive.setdefault(p.drive.lower(), []).append(p.parent)

    roots: list[str] = []
    for paths in by_drive.values():
        try:
            common = Path(os.path.commonpath([str(x) for x in paths]))
            if common.parent == common:
                # Avoid locking to bare filesystem root when paths sit directly on drive
                roots.append(str(paths[0]))
            else:
                roots.append(str(common))
        except ValueError:
            pass
    return sorted(set(roots))


def get_settings(conn) -> dict:
    raw_write = conn.execute(
        "SELECT value FROM app_settings WHERE key = 'write_mode_enabled'"
    ).fetchone()
    raw_roots = conn.execute(
        "SELECT value FROM app_settings WHERE key = 'allowed_roots'"
    ).fetchone()

    write_mode = raw_write["value"] == "1" if raw_write else False
    try:
        allowed_roots = json.loads(raw_roots["value"]) if raw_roots else []
    except Exception:
        allowed_roots = []

    detected = detect_library_roots(conn)
    if not allowed_roots and detected:
        allowed_roots = detected

    return {
        "write_mode_enabled": write_mode,
        "allowed_roots": [str(Path(r)) for r in allowed_roots],
        "detected_roots": detected,
        "os_trash_name": os_trash_name(),
    }


def save_settings(conn, write_mode_enabled: bool, allowed_roots: list[str]) -> dict:
    clean_roots: list[str] = []
    for r in allowed_roots:
        s = r.strip()
        if not s:
            continue
        p = Path(s)
        if p.exists() and p.is_dir():
            resolved = str(p.resolve())
            if resolved not in clean_roots:
                clean_roots.append(resolved)

    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES ('write_mode_enabled', ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        ("1" if write_mode_enabled else "0",),
    )
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES ('allowed_roots', ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (json.dumps(clean_roots),),
    )
    conn.commit()
    return get_settings(conn)


def _allowed_root_paths(conn) -> list[Path]:
    s = get_settings(conn)
    return [Path(r).resolve() for r in s["allowed_roots"] if Path(r).exists()]


def is_within_allowed_roots(path: Path, allowed_roots: list[Path]) -> Path | None:
    """Return matching allowed root Path if path is inside any allowed root, else None."""
    try:
        resolved = path.resolve()
    except OSError:
        resolved = path.absolute()
    for root in allowed_roots:
        try:
            if resolved == root or resolved.is_relative_to(root):
                return root
        except Exception:
            continue
    return None


def browse_directories(path: str | None, allowed_roots: list[Path]) -> dict:
    if not allowed_roots:
        return {"current": "", "parent": None, "roots": [], "entries": []}

    roots_str = [str(r) for r in allowed_roots]
    if not path or not path.strip():
        entries = [{"name": r.name or str(r), "path": str(r)} for r in allowed_roots if r.exists()]
        return {"current": "", "parent": None, "roots": roots_str, "entries": entries}

    target = Path(path.strip()).resolve()
    matched_root = is_within_allowed_roots(target, allowed_roots)
    if matched_root is None or not target.exists() or not target.is_dir():
        raise ValueError("Directory is outside allowed library roots or does not exist.")

    entries = []
    try:
        for child in sorted(target.iterdir(), key=lambda x: x.name.lower()):
            if child.is_dir() and not child.name.startswith(".") and child.name != TRASH_DIR_NAME:
                entries.append({"name": child.name, "path": str(child)})
    except OSError:
        pass

    parent = None
    if target != matched_root:
        parent = str(target.parent)

    return {
        "current": str(target),
        "parent": parent,
        "roots": roots_str,
        "entries": entries,
    }


def create_subfolder(parent_path: str, name: str, allowed_roots: list[Path]) -> Path:
    clean_name = "".join(c for c in name.strip() if c not in '<>:"/\\|?*').strip(" .")
    if not clean_name:
        raise ValueError("Invalid folder name.")
    parent = Path(parent_path.strip()).resolve()
    if is_within_allowed_roots(parent, allowed_roots) is None or not parent.is_dir():
        raise ValueError("Parent folder is outside allowed library roots.")
    new_dir = (parent / clean_name).resolve()
    if is_within_allowed_roots(new_dir, allowed_roots) is None:
        raise ValueError("Target folder is outside allowed library roots.")
    new_dir.mkdir(parents=True, exist_ok=True)
    return new_dir


def find_paired_sidecar(media_path: Path) -> Path | None:
    """Locate paired Live Photo sidecar (.mov / .mp4) if present next to an image."""
    if media_path.suffix.lower() not in {".heic", ".heif", ".jpg", ".jpeg"}:
        return None
    for ext in (".mov", ".mp4", ".MOV", ".MP4"):
        cand = media_path.with_suffix(ext)
        if cand.exists() and cand.is_file():
            return cand
    return None


def same_volume(src: Path, dst_dir: Path) -> bool:
    if sys.platform == "win32" and src.drive and dst_dir.drive:
        if src.drive.lower() != dst_dir.drive.lower():
            return False
    try:
        probe_dst = dst_dir if dst_dir.exists() else dst_dir.parent
        return src.stat().st_dev == probe_dst.stat().st_dev
    except OSError:
        return src.drive.lower() == dst_dir.drive.lower()


def unique_destination(dest_dir: Path, filename: str) -> Path:
    """Return a non-colliding path inside dest_dir."""
    cand = dest_dir / filename
    if not cand.exists():
        return cand
    p = Path(filename)
    stem, suffix = p.stem, p.suffix
    idx = 2
    while True:
        alt = dest_dir / f"{stem} ({idx}){suffix}"
        if not alt.exists():
            return alt
        idx += 1


def _effective_path(row) -> Path:
    if row["deleted_at"] and row["trash_path"]:
        return Path(row["trash_path"])
    return Path(row["path"])


def _fetch_active_photos(conn, photo_ids: list[int]) -> list:
    if not photo_ids:
        return []
    placeholders = ",".join("?" for _ in photo_ids)
    return conn.execute(
        f"""
        SELECT id, path, size_bytes, deleted_at, original_path, trash_path
        FROM photos
        WHERE id IN ({placeholders}) AND deleted_at IS NULL
        """,
        tuple(photo_ids),
    ).fetchall()


def preview_organize(conn, photo_ids: list[int], target_folder: str, mode: str) -> dict:
    settings = get_settings(conn)
    roots = _allowed_root_paths(conn)
    target = Path(target_folder.strip()).resolve()
    within_target = is_within_allowed_roots(target, roots) is not None

    rows = _fetch_active_photos(conn, photo_ids)
    total_bytes = 0
    sidecar_count = 0
    collisions = 0
    multi_person_count = 0
    same_dir_skipped = 0
    hardlink_supported = True
    hardlink_reason = ""

    if not settings["write_mode_enabled"]:
        return {
            "can_execute": False,
            "reason": "Write Mode is disabled. Enable Write Mode in Settings -> File Management & Safety first.",
            "write_mode_enabled": False,
            "target_within_roots": within_target,
            "target_folder": str(target),
            "mode": mode,
            "count": len(rows),
            "actionable_count": 0,
            "total_bytes": 0,
            "sidecar_count": 0,
            "collisions": 0,
            "multi_person_count": 0,
            "same_dir_skipped": 0,
            "hardlink_supported": False,
            "hardlink_reason": "Write Mode is disabled.",
        }

    if not within_target:
        return {
            "can_execute": False,
            "reason": "Destination folder must be inside your Allowed Library Roots.",
            "write_mode_enabled": True,
            "target_within_roots": False,
            "target_folder": str(target),
            "mode": mode,
            "count": len(rows),
            "actionable_count": 0,
            "total_bytes": 0,
            "sidecar_count": 0,
            "collisions": 0,
            "multi_person_count": 0,
            "same_dir_skipped": 0,
            "hardlink_supported": False,
            "hardlink_reason": "Destination folder outside allowed roots.",
        }

    for r in rows:
        src = Path(r["path"]).resolve()
        if not src.exists():
            continue
        if is_within_allowed_roots(src, roots) is None:
            continue

        if src.parent == target:
            same_dir_skipped += 1
            continue

        total_bytes += int(r["size_bytes"] or src.stat().st_size)
        if find_paired_sidecar(src) is not None:
            sidecar_count += 1
        if (target / src.name).exists():
            collisions += 1

        distinct_people = conn.execute(
            """
            SELECT COUNT(DISTINCT COALESCE(TRIM(c.label), CAST(f.cluster_id AS TEXT)))
            FROM faces f
            LEFT JOIN clusters c ON c.cluster_id = f.cluster_id
            WHERE f.photo_id = ? AND f.cluster_id != -1
            """,
            (r["id"],),
        ).fetchone()[0]
        if distinct_people > 1:
            multi_person_count += 1

        if hardlink_supported and not same_volume(src, target):
            hardlink_supported = False
            hardlink_reason = "Source and destination are on different drives/volumes; hardlinks only work within one volume."

    actionable = max(0, len(rows) - same_dir_skipped)
    can_exec = actionable > 0 and (mode != "hardlink" or hardlink_supported)
    reason = ""
    if mode == "hardlink" and not hardlink_supported:
        reason = hardlink_reason
    elif actionable == 0:
        reason = "All selected items are already in the destination folder."

    return {
        "can_execute": can_exec,
        "reason": reason,
        "write_mode_enabled": True,
        "target_within_roots": True,
        "target_folder": str(target),
        "mode": mode,
        "count": len(rows),
        "actionable_count": actionable,
        "total_bytes": total_bytes,
        "sidecar_count": sidecar_count,
        "collisions": collisions,
        "multi_person_count": multi_person_count,
        "same_dir_skipped": same_dir_skipped,
        "hardlink_supported": hardlink_supported,
        "hardlink_reason": hardlink_reason,
    }


def execute_organize(conn, photo_ids: list[int], target_folder: str, mode: str) -> dict:
    if mode not in ("move", "copy", "hardlink"):
        raise ValueError("Invalid organize mode; expected move, copy, or hardlink.")

    settings = get_settings(conn)
    if not settings["write_mode_enabled"]:
        raise PermissionError("Write Mode is disabled in Settings.")

    roots = _allowed_root_paths(conn)
    target = Path(target_folder.strip()).resolve()
    if is_within_allowed_roots(target, roots) is None:
        raise PermissionError("Destination folder is outside Allowed Library Roots.")

    target.mkdir(parents=True, exist_ok=True)
    rows = _fetch_active_photos(conn, photo_ids)
    batch_id = uuid.uuid4().hex[:12]
    now_iso = datetime.now(timezone.utc).isoformat()

    processed = 0
    skipped = 0
    errors: list[str] = []

    for r in rows:
        pid = int(r["id"])
        src = Path(r["path"]).resolve()
        if not src.exists():
            errors.append(f"Missing on disk: {src.name}")
            continue
        if is_within_allowed_roots(src, roots) is None:
            errors.append(f"Outside allowed roots: {src.name}")
            continue
        if src.parent == target:
            skipped += 1
            continue

        dst = unique_destination(target, src.name)
        sidecar_src = find_paired_sidecar(src)
        sidecar_dst: Path | None = None
        if sidecar_src is not None:
            sidecar_dst = dst.with_suffix(sidecar_src.suffix)

        try:
            if mode == "move":
                shutil.move(str(src), str(dst))
                if sidecar_src is not None and sidecar_dst is not None:
                    shutil.move(str(sidecar_src), str(sidecar_dst))
                conn.execute("UPDATE photos SET path = ? WHERE id = ?", (str(dst), pid))
            elif mode == "copy":
                shutil.copy2(str(src), str(dst))
                if sidecar_src is not None and sidecar_dst is not None:
                    shutil.copy2(str(sidecar_src), str(sidecar_dst))
            else:
                if not same_volume(src, target):
                    raise OSError("Cross-volume hardlink is not supported.")
                os.link(str(src), str(dst))
                if sidecar_src is not None and sidecar_dst is not None:
                    os.link(str(sidecar_src), str(sidecar_dst))

            conn.execute(
                """
                INSERT INTO file_operations (
                    batch_id, op_type, photo_id, src_path, dst_path, sidecar_src, sidecar_dst, reverted, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    batch_id,
                    mode,
                    pid,
                    str(src),
                    str(dst),
                    str(sidecar_src) if sidecar_src else None,
                    str(sidecar_dst) if sidecar_dst else None,
                    now_iso,
                ),
            )
            processed += 1
        except Exception as exc:
            errors.append(f"{src.name}: {exc}")

    conn.commit()
    return {
        "batch_id": batch_id,
        "mode": mode,
        "target_folder": str(target),
        "processed": processed,
        "skipped": skipped,
        "errors": errors,
    }


def move_to_trash(conn, photo_ids: list[int]) -> dict:
    if not photo_ids:
        return {"batch_id": "", "moved": 0, "staged_physical": 0, "soft_hidden": 0, "errors": []}

    settings = get_settings(conn)
    write_enabled = settings["write_mode_enabled"]
    roots = _allowed_root_paths(conn)
    rows = _fetch_active_photos(conn, photo_ids)
    batch_id = uuid.uuid4().hex[:12]
    now_iso = datetime.now(timezone.utc).isoformat()

    moved = 0
    staged_physical = 0
    soft_hidden = 0
    errors: list[str] = []

    for r in rows:
        pid = int(r["id"])
        src = Path(r["path"]).resolve()
        matched_root = is_within_allowed_roots(src, roots) if write_enabled else None

        if write_enabled and matched_root is not None and src.exists():
            trash_dir = matched_root / TRASH_DIR_NAME / batch_id
            trash_dir.mkdir(parents=True, exist_ok=True)
            dst = unique_destination(trash_dir, src.name)
            sidecar_src = find_paired_sidecar(src)
            sidecar_dst = dst.with_suffix(sidecar_src.suffix) if sidecar_src else None
            try:
                shutil.move(str(src), str(dst))
                if sidecar_src is not None and sidecar_dst is not None:
                    shutil.move(str(sidecar_src), str(sidecar_dst))
                conn.execute(
                    """
                    UPDATE photos
                    SET deleted_at = ?, original_path = ?, trash_path = ?
                    WHERE id = ?
                    """,
                    (now_iso, str(src), str(dst), pid),
                )
                conn.execute(
                    """
                    INSERT INTO file_operations (
                        batch_id, op_type, photo_id, src_path, dst_path, sidecar_src, sidecar_dst, reverted, created_at
                    ) VALUES (?, 'trash', ?, ?, ?, ?, ?, 0, ?)
                    """,
                    (
                        batch_id,
                        pid,
                        str(src),
                        str(dst),
                        str(sidecar_src) if sidecar_src else None,
                        str(sidecar_dst) if sidecar_dst else None,
                        now_iso,
                    ),
                )
                moved += 1
                staged_physical += 1
            except Exception as exc:
                errors.append(f"{src.name}: {exc}")
        else:
            # Soft Trash: hide from UI cleanly without touching source file
            conn.execute(
                """
                UPDATE photos
                SET deleted_at = ?, original_path = COALESCE(original_path, path), trash_path = NULL
                WHERE id = ?
                """,
                (now_iso, pid),
            )
            conn.execute(
                """
                INSERT INTO file_operations (
                    batch_id, op_type, photo_id, src_path, dst_path, reverted, created_at
                ) VALUES (?, 'soft_trash', ?, ?, NULL, 0, ?)
                """,
                (batch_id, pid, str(src), now_iso),
            )
            moved += 1
            soft_hidden += 1

    conn.commit()
    return {
        "batch_id": batch_id,
        "moved": moved,
        "staged_physical": staged_physical,
        "soft_hidden": soft_hidden,
        "errors": errors,
    }


def _cleanup_empty_trash_dirs(path: Path) -> None:
    try:
        parent = path.parent
        while parent.name != TRASH_DIR_NAME and TRASH_DIR_NAME in str(parent):
            if parent.exists() and not any(parent.iterdir()):
                parent.rmdir()
                parent = parent.parent
            else:
                break
        if parent.name == TRASH_DIR_NAME and parent.exists() and not any(parent.iterdir()):
            parent.rmdir()
    except OSError:
        pass


def restore_from_trash(conn, photo_ids: list[int]) -> dict:
    if not photo_ids:
        return {"restored": 0, "errors": []}

    placeholders = ",".join("?" for _ in photo_ids)
    rows = conn.execute(
        f"""
        SELECT id, path, original_path, trash_path
        FROM photos
        WHERE id IN ({placeholders}) AND deleted_at IS NOT NULL
        """,
        tuple(photo_ids),
    ).fetchall()

    batch_id = uuid.uuid4().hex[:12]
    now_iso = datetime.now(timezone.utc).isoformat()
    restored = 0
    errors: list[str] = []

    for r in rows:
        pid = int(r["id"])
        trash_str = r["trash_path"]
        orig_str = r["original_path"] or r["path"]

        if trash_str:
            tp = Path(trash_str)
            orig = Path(orig_str)
            if tp.exists():
                orig.parent.mkdir(parents=True, exist_ok=True)
                dest = orig if not orig.exists() else unique_destination(orig.parent, orig.name)
                sidecar_tp = find_paired_sidecar(tp)
                sidecar_dest = dest.with_suffix(sidecar_tp.suffix) if sidecar_tp else None
                try:
                    shutil.move(str(tp), str(dest))
                    if sidecar_tp is not None and sidecar_dest is not None:
                        shutil.move(str(sidecar_tp), str(sidecar_dest))
                    _cleanup_empty_trash_dirs(tp)
                    conn.execute(
                        """
                        UPDATE photos
                        SET path = ?, deleted_at = NULL, original_path = NULL, trash_path = NULL
                        WHERE id = ?
                        """,
                        (str(dest), pid),
                    )
                    conn.execute(
                        """
                        INSERT INTO file_operations (
                            batch_id, op_type, photo_id, src_path, dst_path, reverted, created_at
                        ) VALUES (?, 'restore', ?, ?, ?, 0, ?)
                        """,
                        (batch_id, pid, str(tp), str(dest), now_iso),
                    )
                    restored += 1
                except Exception as exc:
                    errors.append(f"{tp.name}: {exc}")
                continue

        conn.execute(
            "UPDATE photos SET deleted_at = NULL, original_path = NULL, trash_path = NULL WHERE id = ?",
            (pid,),
        )
        restored += 1

    conn.commit()
    return {"restored": restored, "errors": errors}


def empty_trash(conn, photo_ids: list[int] | None = None, permanent_bypass: bool = False) -> dict:
    if photo_ids:
        placeholders = ",".join("?" for _ in photo_ids)
        rows = conn.execute(
            f"""
            SELECT id, path, size_bytes, trash_path
            FROM photos
            WHERE id IN ({placeholders}) AND deleted_at IS NOT NULL
            """,
            tuple(photo_ids),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT id, path, size_bytes, trash_path FROM photos WHERE deleted_at IS NOT NULL"
        ).fetchall()

    recycle_bin_count = 0
    permanent_count = 0
    index_only_count = 0
    freed_bytes = 0
    emptied_ids: list[int] = []
    errors: list[str] = []

    for r in rows:
        pid = int(r["id"])
        trash_str = r["trash_path"]
        fsize = int(r["size_bytes"] or 0)

        if trash_str:
            tp = Path(trash_str)
            if tp.exists():
                sidecar_tp = find_paired_sidecar(tp)
                try:
                    if permanent_bypass:
                        tp.unlink()
                        if sidecar_tp is not None and sidecar_tp.exists():
                            sidecar_tp.unlink()
                        permanent_count += 1
                    else:
                        send2trash(str(tp))
                        if sidecar_tp is not None and sidecar_tp.exists():
                            send2trash(str(sidecar_tp))
                        recycle_bin_count += 1
                    _cleanup_empty_trash_dirs(tp)
                    freed_bytes += fsize
                    emptied_ids.append(pid)
                except Exception as exc:
                    errors.append(f"{tp.name}: {exc}")
                continue

        # Soft-trashed (never moved on disk): remove DB entry only; disk file stays safe
        index_only_count += 1
        emptied_ids.append(pid)

    if emptied_ids:
        ph = ",".join("?" for _ in emptied_ids)
        conn.execute(f"DELETE FROM photos WHERE id IN ({ph})", tuple(emptied_ids))

    conn.commit()
    return {
        "emptied_count": len(emptied_ids),
        "recycle_bin_count": recycle_bin_count,
        "permanent_count": permanent_count,
        "index_only_count": index_only_count,
        "freed_bytes": freed_bytes,
        "os_trash_name": os_trash_name(),
        "errors": errors,
    }


def undo_batch(conn, batch_id: str) -> dict:
    rows = conn.execute(
        """
        SELECT id, op_type, photo_id, src_path, dst_path, sidecar_src, sidecar_dst, reverted
        FROM file_operations
        WHERE batch_id = ? AND reverted = 0
        ORDER BY id DESC
        """,
        (batch_id,),
    ).fetchall()
    if not rows:
        raise ValueError("Operation batch not found or already reverted.")

    reverted_count = 0
    errors: list[str] = []

    for r in rows:
        op_id = int(r["id"])
        op = r["op_type"]
        pid = r["photo_id"]
        src = Path(r["src_path"])
        dst = Path(r["dst_path"]) if r["dst_path"] else None
        sc_src = Path(r["sidecar_src"]) if r["sidecar_src"] else None
        sc_dst = Path(r["sidecar_dst"]) if r["sidecar_dst"] else None

        try:
            if op == "move" and dst is not None:
                if dst.exists():
                    src.parent.mkdir(parents=True, exist_ok=True)
                    restored_dest = src if not src.exists() else unique_destination(src.parent, src.name)
                    shutil.move(str(dst), str(restored_dest))
                    if sc_dst is not None and sc_dst.exists() and sc_src is not None:
                        shutil.move(str(sc_dst), str(restored_dest.with_suffix(sc_src.suffix)))
                    if pid is not None:
                        conn.execute("UPDATE photos SET path = ? WHERE id = ?", (str(restored_dest), pid))
            elif op in ("copy", "hardlink") and dst is not None:
                if dst.exists():
                    dst.unlink()
                if sc_dst is not None and sc_dst.exists():
                    sc_dst.unlink()
            elif op == "trash" and dst is not None:
                if dst.exists():
                    src.parent.mkdir(parents=True, exist_ok=True)
                    restored_dest = src if not src.exists() else unique_destination(src.parent, src.name)
                    shutil.move(str(dst), str(restored_dest))
                    if sc_dst is not None and sc_dst.exists() and sc_src is not None:
                        shutil.move(str(sc_dst), str(restored_dest.with_suffix(sc_src.suffix)))
                    _cleanup_empty_trash_dirs(dst)
                    if pid is not None:
                        conn.execute(
                            "UPDATE photos SET path = ?, deleted_at = NULL, original_path = NULL, trash_path = NULL WHERE id = ?",
                            (str(restored_dest), pid),
                        )
            elif op == "soft_trash":
                if pid is not None:
                    conn.execute(
                        "UPDATE photos SET deleted_at = NULL, original_path = NULL, trash_path = NULL WHERE id = ?",
                        (pid,),
                    )

            conn.execute("UPDATE file_operations SET reverted = 1 WHERE id = ?", (op_id,))
            reverted_count += 1
        except Exception as exc:
            errors.append(f"op#{op_id}: {exc}")

    conn.commit()
    return {
        "batch_id": batch_id,
        "reverted": reverted_count,
        "reverted_count": reverted_count,
        "errors": errors,
    }


def sync_smart_albums(conn, album_id: int | None = None) -> int:
    """Evaluate inclusive smart album person rules and populate album_items."""
    if album_id is not None:
        albums = conn.execute(
            "SELECT id, rule_json FROM albums WHERE id = ? AND kind = 'smart_person' AND rule_json IS NOT NULL",
            (album_id,),
        ).fetchall()
    else:
        albums = conn.execute(
            "SELECT id, rule_json FROM albums WHERE kind = 'smart_person' AND rule_json IS NOT NULL"
        ).fetchall()

    now_iso = datetime.now(timezone.utc).isoformat()
    total_added = 0

    for alb in albums:
        aid = int(alb["id"])
        try:
            rule = json.loads(alb["rule_json"])
        except Exception:
            continue
        labels = [str(lbl).strip() for lbl in rule.get("include_labels", []) if str(lbl).strip()]
        if not labels:
            continue
        match_mode = rule.get("match", "any")
        placeholders = ",".join("?" for _ in labels)

        if match_mode == "all":
            matched_rows = conn.execute(
                f"""
                SELECT DISTINCT p.id
                FROM photos p
                WHERE p.status = 'ok' AND p.deleted_at IS NULL
                  AND p.id IN (
                    SELECT fl.photo_id
                    FROM faces fl
                    JOIN clusters cl ON cl.cluster_id = fl.cluster_id
                    WHERE COALESCE(cl.ignored, 0) = 0 AND LOWER(TRIM(cl.label)) IN ({placeholders})
                    GROUP BY fl.photo_id
                    HAVING COUNT(DISTINCT LOWER(TRIM(cl.label))) = ?
                  )
                """,
                (*[l.lower() for l in labels], len({l.lower() for l in labels})),
            ).fetchall()
        elif match_mode == "only":
            # Exclusive match: solo / only the selected person(s) with no other non-ignored faces
            lower_labels = tuple(l.lower() for l in labels)
            matched_rows = conn.execute(
                f"""
                SELECT DISTINCT p.id
                FROM photos p
                JOIN faces fl ON fl.photo_id = p.id
                JOIN clusters cl ON cl.cluster_id = fl.cluster_id
                WHERE p.status = 'ok' AND p.deleted_at IS NULL
                  AND COALESCE(cl.ignored, 0) = 0
                  AND LOWER(TRIM(cl.label)) IN ({placeholders})
                  AND NOT EXISTS (
                    SELECT 1
                    FROM faces f_other
                    LEFT JOIN clusters cl_other ON cl_other.cluster_id = f_other.cluster_id
                    WHERE f_other.photo_id = p.id
                      AND COALESCE(cl_other.ignored, 0) = 0
                      AND (
                        cl_other.label IS NULL
                        OR TRIM(cl_other.label) = ''
                        OR LOWER(TRIM(cl_other.label)) NOT IN ({placeholders})
                      )
                  )
                """,
                (*lower_labels, *lower_labels),
            ).fetchall()
        else:
            # Inclusive match (any photo containing at least one selected person, including group photos)
            matched_rows = conn.execute(
                f"""
                SELECT DISTINCT p.id
                FROM photos p
                JOIN faces fl ON fl.photo_id = p.id
                JOIN clusters cl ON cl.cluster_id = fl.cluster_id
                WHERE p.status = 'ok' AND p.deleted_at IS NULL
                  AND COALESCE(cl.ignored, 0) = 0
                  AND LOWER(TRIM(cl.label)) IN ({placeholders})
                """,
                tuple(l.lower() for l in labels),
            ).fetchall()

        for mr in matched_rows:
            cur = conn.execute(
                "INSERT OR IGNORE INTO album_items (album_id, photo_id, added_at) VALUES (?, ?, ?)",
                (aid, int(mr["id"]), now_iso),
            )
            total_added += cur.rowcount or 0

        conn.execute("UPDATE albums SET updated_at = ? WHERE id = ?", (now_iso, aid))

    conn.commit()
    return total_added
