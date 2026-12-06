"""Unified native desktop window & CLI launcher for Face Tagger Gallery."""

import argparse
import ctypes
import multiprocessing
import os
from pathlib import Path
import socket
import sys
import threading
import time
import urllib.request
import webbrowser

_MAX_LOG_BYTES = 5 * 1024 * 1024


def _configure_stdio_for_windowed(cli_mode: bool) -> None:
    """Ensure sys.stdout and sys.stderr are valid streams when launched with console=False."""
    if sys.stdout is not None and sys.stderr is not None:
        return

    if cli_mode and sys.platform == "win32":
        try:
            kernel32 = ctypes.windll.kernel32
            if kernel32.AttachConsole(-1):
                con_out = open("CONOUT$", "w", encoding="utf-8", errors="replace", buffering=1)
                if sys.stdout is None:
                    sys.stdout = con_out
                if sys.stderr is None:
                    sys.stderr = con_out
                return
        except Exception:
            pass

    from src.paths import get_logs_dir

    logs_dir = get_logs_dir()
    logs_dir.mkdir(parents=True, exist_ok=True)
    log_file = logs_dir / "app.log"
    try:
        if log_file.exists() and log_file.stat().st_size > _MAX_LOG_BYTES:
            prev_log = logs_dir / "app.prev.log"
            prev_log.unlink(missing_ok=True)
            log_file.rename(prev_log)
    except OSError:
        pass

    stream = open(log_file, "a", encoding="utf-8", errors="replace", buffering=1)
    if sys.stdout is None:
        sys.stdout = stream
    if sys.stderr is None:
        sys.stderr = stream


def _find_available_port(host: str, preferred_port: int, max_offset: int = 34) -> int:
    for offset in range(max_offset + 1):
        candidate = preferred_port + offset
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.25)
            try:
                sock.bind((host, candidate))
                return candidate
            except OSError:
                continue
    return preferred_port


def _wait_for_server_ready(url: str, timeout_sec: float = 20.0) -> bool:
    deadline = time.monotonic() + timeout_sec
    health_url = f"{url}/api/system"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.monotonic() < deadline:
        try:
            with opener.open(health_url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.12)
    return False


def _start_embedded_server(host: str, port: int, desktop_mode: bool):
    import uvicorn
    import uvicorn.config
    from src.app import app

    no_tty = not (hasattr(sys.stdout, "isatty") and sys.stdout.isatty())
    config = uvicorn.Config(
        app,
        host=host,
        port=port,
        reload=False,
        log_level="warning" if desktop_mode else "info",
        log_config=None if no_tty else uvicorn.config.LOGGING_CONFIG,
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    return server, thread


def _launch_desktop_window(url: str, debug: bool = False) -> None:
    import webview
    from src.paths import get_resource_root, get_webview_dir

    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True

    webview_storage = get_webview_dir()
    webview_storage.mkdir(parents=True, exist_ok=True)

    icon_name = "icon.ico" if sys.platform == "win32" else "icon.png"
    icon_path = get_resource_root() / "packaging" / icon_name

    webview.create_window(
        "Face Tagger Gallery",
        url=url,
        width=1360,
        height=860,
        min_size=(900, 620),
        background_color="#111411",
    )
    webview.start(
        debug=debug,
        private_mode=False,
        storage_path=str(webview_storage),
        icon=str(icon_path) if icon_path.exists() else None,
    )


def _run_server(argv: list[str]) -> None:
    parser = argparse.ArgumentParser(
        prog="FaceTaggerGallery",
        description="Launch Face Tagger Gallery desktop app or run media CLI utilities.",
    )
    parser.add_argument("--version", action="store_true", help="Print version and exit.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8765, help="Preferred HTTP port (default: 8765).")
    parser.add_argument(
        "--browser",
        action="store_true",
        help="Open in default web browser instead of native desktop window.",
    )
    parser.add_argument(
        "--headless",
        "--no-browser",
        dest="headless",
        action="store_true",
        help="Run HTTP server only without opening a desktop window or browser.",
    )
    parser.add_argument("--debug", action="store_true", help="Enable WebView DevTools.")
    parser.add_argument("--data-dir", default="", help="Override persistent app data directory.")
    args = parser.parse_args(argv)

    if args.data_dir:
        os.environ["FACE_TAGGER_DATA_DIR"] = args.data_dir

    run_mode = "server" if args.headless else "browser" if args.browser else "desktop"
    os.environ["FACE_TAGGER_RUN_MODE"] = run_mode

    from src import __version__

    if args.version:
        print(f"Face Tagger Gallery v{__version__}")
        return

    from src.db import DEFAULT_DB_PATH

    chosen_port = _find_available_port(args.host, args.port)
    url = f"http://{args.host}:{chosen_port}"

    print("============================================================")
    print(f" Face Tagger Gallery v{__version__}")
    print(f" Mode   : {run_mode}")
    print(f" URL    : {url}")
    print(f" Data   : {DEFAULT_DB_PATH.resolve().parent}")
    print("============================================================")

    desktop_mode = run_mode == "desktop"
    server, server_thread = _start_embedded_server(args.host, chosen_port, desktop_mode=desktop_mode)

    if not _wait_for_server_ready(url):
        print(f"[launcher] Warning: server healthcheck timed out for {url}", flush=True)

    if run_mode == "headless" or args.headless:
        try:
            while server_thread.is_alive():
                server_thread.join(timeout=0.5)
        except KeyboardInterrupt:
            server.should_exit = True
            server_thread.join(timeout=5.0)
        return

    if run_mode == "browser":
        webbrowser.open(url, new=2)
        try:
            while server_thread.is_alive():
                server_thread.join(timeout=0.5)
        except KeyboardInterrupt:
            server.should_exit = True
            server_thread.join(timeout=5.0)
        return

    try:
        _launch_desktop_window(url, debug=args.debug)
    except Exception as exc:
        print(f"[launcher] Native desktop window unavailable ({exc}); falling back to browser.", flush=True)
        os.environ["FACE_TAGGER_RUN_MODE"] = "browser"
        webbrowser.open(url, new=2)
        try:
            while server_thread.is_alive():
                server_thread.join(timeout=0.5)
        except KeyboardInterrupt:
            pass
    finally:
        server.should_exit = True
        server_thread.join(timeout=5.0)


def main() -> None:
    multiprocessing.freeze_support()

    argv = sys.argv[1:]
    subcommands = {"scan", "scan-videos", "cluster", "fix-videos"}
    cli_mode = bool(
        (argv and argv[0] in subcommands)
        or any(flag in argv for flag in ("--version", "--help", "-h", "--headless", "--no-browser"))
    )
    _configure_stdio_for_windowed(cli_mode=cli_mode)

    if argv and argv[0] == "scan":
        sys.argv = [sys.argv[0], *argv[1:]]
        from src.scan_faces import main as scan_main

        scan_main()
        return

    if argv and argv[0] == "scan-videos":
        sys.argv = [sys.argv[0], *argv[1:]]
        from src.scan_video_faces import main as scan_video_main

        scan_video_main()
        return

    if argv and argv[0] == "cluster":
        sys.argv = [sys.argv[0], *argv[1:]]
        from src.cluster_faces import main as cluster_main

        cluster_main()
        return

    if argv and argv[0] == "fix-videos":
        sys.argv = [sys.argv[0], *argv[1:]]
        from src.fix_video_orientations import main as fix_videos_main

        fix_videos_main()
        return

    _run_server(argv)


if __name__ == "__main__":
    main()
