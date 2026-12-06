"""Cross-platform path resolution for source and PyInstaller frozen builds."""

import os
from pathlib import Path
import sys


def is_frozen() -> bool:
    """Return True when running inside a PyInstaller frozen executable."""
    return bool(getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"))


def get_resource_root() -> Path:
    """Return the root directory containing bundled static assets and VERSION."""
    if is_frozen():
        return Path(sys._MEIPASS)  # type: ignore[attr-defined]
    return Path(__file__).resolve().parent.parent


def _is_writable_dir(directory: Path) -> bool:
    try:
        directory.mkdir(parents=True, exist_ok=True)
        probe = directory / ".ft_write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return True
    except OSError:
        return False


def get_default_user_data_dir() -> Path:
    """Return the OS-standard per-user data directory for Face Tagger Gallery."""
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        return base / "FaceTaggerGallery" / "data"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "FaceTaggerGallery" / "data"
    xdg = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    return xdg / "face-tagger-gallery" / "data"


def get_data_dir() -> Path:
    """Resolve persistent SQLite, thumbnails, exports, models, and logs directory."""
    override = os.environ.get("FACE_TAGGER_DATA_DIR", "").strip()
    if override:
        return Path(override).expanduser().resolve()

    if not is_frozen():
        return (get_resource_root() / "data").resolve()

    exe_dir = Path(sys.executable).resolve().parent
    portable_data = exe_dir / "data"
    if portable_data.exists() or _is_writable_dir(portable_data):
        return portable_data.resolve()

    return get_default_user_data_dir().resolve()


def is_portable_mode() -> bool:
    """Return True when persistent data lives next to the app directory rather than OS user profile."""
    if os.environ.get("FACE_TAGGER_DATA_DIR", "").strip():
        return False
    if not is_frozen():
        return True
    exe_data = (Path(sys.executable).resolve().parent / "data").resolve()
    return get_data_dir() == exe_data


def get_exports_dir() -> Path:
    """Return the directory where temporary album ZIP exports are staged."""
    return get_data_dir() / "exports"


def get_logs_dir() -> Path:
    """Return the directory for desktop runtime log files."""
    return get_data_dir() / "logs"


def get_webview_dir() -> Path:
    """Return persistent WebView profile/cache storage inside the app data folder."""
    return get_data_dir() / "webview"


def get_insightface_root() -> Path:
    """
    Resolve InsightFace root directory (InsightFace stores model weights in <root>/models/buffalo_l/).

    Frozen builds always keep weights inside <data_dir>/models/ for strict portability.
    Source checkouts reuse an existing ~/.insightface/models/buffalo_l cache if already present,
    otherwise default to <data_dir>/models/.
    """
    data_dir = get_data_dir()
    if is_frozen():
        return data_dir

    local_model = data_dir / "models" / "buffalo_l"
    if local_model.exists():
        return data_dir

    legacy_home = Path.home() / ".insightface"
    if (legacy_home / "models" / "buffalo_l").exists():
        return legacy_home

    return data_dir


def get_models_dir() -> Path:
    """Return the resolved InsightFace models directory."""
    return get_insightface_root() / "models"


def get_storage_info() -> dict[str, object]:
    """Return resolved storage paths and runtime mode metadata for UI diagnostics."""
    data_dir = get_data_dir()
    return {
        "data_dir": str(data_dir),
        "db_path": str(data_dir / "faces.db"),
        "thumbs_dir": str(data_dir / "thumbs"),
        "exports_dir": str(get_exports_dir()),
        "models_dir": str(get_models_dir()),
        "webview_dir": str(get_webview_dir()),
        "logs_dir": str(get_logs_dir()),
        "portable_mode": is_portable_mode(),
        "app_mode": os.environ.get("FACE_TAGGER_RUN_MODE", "server"),
    }
