"""SQLite database helpers and schema initialization for face-tagger."""

from datetime import datetime, timezone
from pathlib import Path
import sqlite3

from src.paths import get_data_dir

DATA_DIR = get_data_dir()
DEFAULT_DB_PATH = DATA_DIR / "faces.db"
DEFAULT_THUMBS_DIR = DATA_DIR / "thumbs"


def get_conn(db_path: Path | str = DEFAULT_DB_PATH) -> sqlite3.Connection:
    """Open a SQLite connection with WAL mode, busy timeout, and foreign keys enabled."""
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=30000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db(conn: sqlite3.Connection) -> None:
    """Create tables and indexes if they do not exist, and run safe migrations."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS photos (
            id INTEGER PRIMARY KEY,
            path TEXT UNIQUE NOT NULL,
            size_bytes INTEGER,
            mtime REAL,
            taken_at REAL,
            width INTEGER,
            height INTEGER,
            scanned_at TEXT,
            face_count INTEGER DEFAULT 0,
            media_type TEXT DEFAULT 'image',
            has_motion INTEGER DEFAULT 0,
            duration REAL DEFAULT 0,
            status TEXT DEFAULT 'ok',
            error_msg TEXT
        );

        CREATE TABLE IF NOT EXISTS faces (
            id INTEGER PRIMARY KEY,
            photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
            face_index INTEGER NOT NULL,
            bbox_x1 REAL,
            bbox_y1 REAL,
            bbox_x2 REAL,
            bbox_y2 REAL,
            det_score REAL,
            embedding BLOB NOT NULL,
            thumb_path TEXT,
            cluster_id INTEGER DEFAULT -1
        );

        CREATE TABLE IF NOT EXISTS clusters (
            cluster_id INTEGER PRIMARY KEY,
            label TEXT,
            face_count INTEGER DEFAULT 0,
            ignored INTEGER DEFAULT 0,
            cover_face_id INTEGER,
            updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS labeled_anchors (
            face_id INTEGER PRIMARY KEY REFERENCES faces(id) ON DELETE CASCADE,
            label TEXT NOT NULL,
            updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS albums (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            kind TEXT NOT NULL DEFAULT 'soft',
            target_folder TEXT,
            rule_json TEXT,
            cover_photo_id INTEGER,
            created_at TEXT,
            updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS album_items (
            album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
            photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
            added_at TEXT,
            PRIMARY KEY (album_id, photo_id)
        );

        CREATE TABLE IF NOT EXISTS file_operations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id TEXT NOT NULL,
            op_type TEXT NOT NULL,
            photo_id INTEGER,
            src_path TEXT NOT NULL,
            dst_path TEXT,
            sidecar_src TEXT,
            sidecar_dst TEXT,
            reverted INTEGER DEFAULT 0,
            created_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_faces_photo_id ON faces(photo_id);
        CREATE INDEX IF NOT EXISTS idx_faces_cluster_id ON faces(cluster_id);
        CREATE INDEX IF NOT EXISTS idx_labeled_anchors_label ON labeled_anchors(label);
        CREATE INDEX IF NOT EXISTS idx_album_items_photo ON album_items(photo_id);
        CREATE INDEX IF NOT EXISTS idx_file_ops_batch ON file_operations(batch_id);
        """
    )

    photo_cols = {r["name"] for r in conn.execute("PRAGMA table_info(photos)").fetchall()}
    if "taken_at" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN taken_at REAL")
    if "media_type" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN media_type TEXT DEFAULT 'image'")
    if "has_motion" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN has_motion INTEGER DEFAULT 0")
    if "duration" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN duration REAL DEFAULT 0")
    if "is_favorite" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN is_favorite INTEGER DEFAULT 0")
    if "deleted_at" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN deleted_at TEXT")
    if "original_path" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN original_path TEXT")
    if "trash_path" not in photo_cols:
        conn.execute("ALTER TABLE photos ADD COLUMN trash_path TEXT")

    conn.execute("CREATE INDEX IF NOT EXISTS idx_photos_deleted_at ON photos(deleted_at)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_photos_favorite ON photos(is_favorite)")

    cluster_cols = {r["name"] for r in conn.execute("PRAGMA table_info(clusters)").fetchall()}
    if "ignored" not in cluster_cols:
        conn.execute("ALTER TABLE clusters ADD COLUMN ignored INTEGER DEFAULT 0")
    if "cover_face_id" not in cluster_cols:
        conn.execute("ALTER TABLE clusters ADD COLUMN cover_face_id INTEGER")

    conn.commit()


def sync_anchors_from_clusters(conn: sqlite3.Connection) -> int:
    """Seed labeled_anchors from any faces currently belonging to labeled clusters."""
    now_iso = datetime.now(timezone.utc).isoformat()
    cur = conn.execute(
        """
        INSERT OR IGNORE INTO labeled_anchors (face_id, label, updated_at)
        SELECT f.id, TRIM(c.label), ?
        FROM faces f
        JOIN clusters c ON c.cluster_id = f.cluster_id
        WHERE c.cluster_id != -1
          AND c.label IS NOT NULL
          AND TRIM(c.label) != ''
        """,
        (now_iso,),
    )
    return cur.rowcount or 0
