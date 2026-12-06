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
    """Resolve persistent SQLite/thumbnail storage directory safely across dev and frozen runs."""
    override = os.environ.get("FACE_TAGGER_DATA_DIR", "").strip()
    if override:
        return Path(override).expanduser().resolve()

    if not is_frozen():
        return Path("data")

    exe_dir = Path(sys.executable).resolve().parent
    portable_data = exe_dir / "data"
    if portable_data.exists() or _is_writable_dir(portable_data):
        return portable_data

    return get_default_user_data_dir()
