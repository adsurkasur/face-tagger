"""Cross-platform OS detection and native file manager reveal utilities."""

import ctypes
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import threading

from src import __version__
from src.paths import get_storage_info


def get_platform_info() -> dict[str, object]:
    """Return runtime version, OS metadata, file manager labels, and portable storage paths."""
    if sys.platform == "win32":
        label = "Show in Explorer"
        name = "File Explorer"
    elif sys.platform == "darwin":
        label = "Reveal in Finder"
        name = "Finder"
    else:
        label = "Show in File Manager"
        name = "File Manager"

    info: dict[str, object] = {
        "version": __version__,
        "platform": sys.platform,
        "os_name": platform.system() or sys.platform,
        "file_manager_label": label,
        "file_manager_name": name,
    }
    info.update(get_storage_info())
    return info


def _reveal_windows_worker(target: str) -> None:
    """Invoke Windows Shell COM API on a background thread so HTTP never blocks on Explorer IPC."""
    try:
        ole32 = ctypes.windll.ole32
        shell32 = ctypes.windll.shell32

        ole32.CoInitialize.argtypes = [ctypes.c_void_p]
        ole32.CoInitialize.restype = ctypes.c_long
        ole32.CoUninitialize.argtypes = []
        ole32.CoUninitialize.restype = None

        shell32.ILCreateFromPathW.argtypes = [ctypes.c_wchar_p]
        shell32.ILCreateFromPathW.restype = ctypes.c_void_p
        shell32.SHOpenFolderAndSelectItems.argtypes = [
            ctypes.c_void_p,
            ctypes.c_uint,
            ctypes.c_void_p,
            ctypes.c_ulong,
        ]
        shell32.SHOpenFolderAndSelectItems.restype = ctypes.c_long
        shell32.ILFree.argtypes = [ctypes.c_void_p]
        shell32.ILFree.restype = None

        ole32.CoInitialize(None)
        pidl = shell32.ILCreateFromPathW(target)
        if pidl:
            try:
                hr = shell32.SHOpenFolderAndSelectItems(pidl, 0, None, 0)
            finally:
                shell32.ILFree(pidl)
                ole32.CoUninitialize()
            if hr == 0:
                return
        else:
            ole32.CoUninitialize()
    except Exception:
        pass

    try:
        shell32 = ctypes.windll.shell32
        rc = shell32.ShellExecuteW(None, "open", "explorer.exe", f'/select,"{target}"', None, 1)
        if rc > 32:
            return
    except Exception:
        pass

    startupinfo = subprocess.STARTUPINFO()
    startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startupinfo.wShowWindow = 1  # SW_SHOWNORMAL
    creationflags = (
        getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
        | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
    )
    subprocess.Popen(
        f'explorer.exe /select,"{target}"',
        startupinfo=startupinfo,
        creationflags=creationflags,
        close_fds=True,
    )


def _reveal_windows(resolved: Path) -> None:
    """Launch Windows File Explorer reveal cleanly without blocking the FastAPI request."""
    threading.Thread(target=_reveal_windows_worker, args=(str(resolved),), daemon=True).start()


def reveal_in_file_manager(path: Path) -> None:
    """Reveal a media file (highlighted where supported) in the OS file manager."""
    resolved = path.resolve()

    if sys.platform == "win32":
        _reveal_windows(resolved)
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


def open_directory_in_file_manager(path: Path) -> None:
    """Open a directory window directly in the OS file manager."""
    resolved = path.resolve()
    resolved.mkdir(parents=True, exist_ok=True)

    if sys.platform == "win32":
        os.startfile(str(resolved))
        return

    if sys.platform == "darwin":
        subprocess.Popen(["open", str(resolved)])
        return

    if shutil.which("xdg-open"):
        subprocess.Popen(
            ["xdg-open", str(resolved)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return

    raise RuntimeError("No supported file manager opener found on this system.")
