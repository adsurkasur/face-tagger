"""Local GPU-accelerated gallery & prototype-guided face clustering."""

from src.paths import get_resource_root

_VERSION_FILE = get_resource_root() / "VERSION"
__version__ = (
    _VERSION_FILE.read_text(encoding="utf-8").strip()
    if _VERSION_FILE.exists()
    else "1.0.0"
)
