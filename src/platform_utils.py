"""Cross-platform OS detection and native file manager reveal utilities."""

from pathlib import Path
import platform
import shutil
import subprocess
import sys

from src import __version__


def get_platform_info() -> dict[str, str]:
    """Return runtime version, OS metadata, and native file manager action label."""
    if sys.platform == "win32":
        label = "Show in Explorer"
    elif sys.platform == "darwin":
        label = "Reveal in Finder"
    else:
        label = "Show in File Manager"

    return {
        "version": __version__,
        "platform": sys.platform,
        "os_name": platform.system() or sys.platform,
        "file_manager_label": label,
    }


def reveal_in_file_manager(path: Path) -> None:
    """Reveal a media file (highlighted where supported) in the OS file manager."""
    resolved = path.resolve()

    if sys.platform == "win32":
        # Raw command string avoids list2cmdline escaping quotes inside `/select,"path"`
        subprocess.Popen(f'explorer.exe /select,"{resolved}"')
        return

    if sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(resolved)])
        return

    # Linux / Unix: prefer freedesktop FileManager1 D-Bus ShowItems to highlight the exact file
    if shutil.which("dbus-send"):
        try:
            subprocess.Popen(
                [
                    "dbus-send",
                    "--session",
                    "--dest=org.freedesktop.FileManager1",
                    "--type=method_call",
                    "/org/freedesktop/FileManager1",
                    "org.freedesktop.FileManager1.ShowItems",
                    f"array:string:{resolved.as_uri()}",
                    "string:",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        except OSError:
            pass

    if shutil.which("xdg-open"):
        subprocess.Popen(
            ["xdg-open", str(resolved.parent)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return

    raise RuntimeError("No supported file manager opener found on this system.")
