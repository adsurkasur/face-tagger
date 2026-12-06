"""Unified CLI & desktop executable launcher for Face Tagger Gallery."""

import argparse
import multiprocessing
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser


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


def _open_browser_when_ready(url: str) -> None:
    deadline = time.monotonic() + 30.0
    health_url = f"{url}/api/system"
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=1.0) as resp:
                if resp.status == 200:
                    webbrowser.open(url, new=2)
                    return
        except Exception:
            time.sleep(0.25)


def _run_server(argv: list[str]) -> None:
    parser = argparse.ArgumentParser(
        prog="FaceTaggerGallery",
        description="Launch Face Tagger Gallery Web UI or run media CLI utilities.",
    )
    parser.add_argument("--version", action="store_true", help="Print version and exit.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8765, help="Preferred HTTP port (default: 8765).")
    parser.add_argument("--no-browser", action="store_true", help="Do not open browser automatically.")
    parser.add_argument("--data-dir", default="", help="Override SQLite & thumbnails data directory.")
    args = parser.parse_args(argv)

    if args.data_dir:
        os.environ["FACE_TAGGER_DATA_DIR"] = args.data_dir

    from src import __version__

    if args.version:
        print(f"Face Tagger Gallery v{__version__}")
        return

    from src.db import DEFAULT_DB_PATH
    from src.app import main as run_app

    chosen_port = _find_available_port(args.host, args.port)
    url = f"http://{args.host}:{chosen_port}"

    print(f"============================================================")
    print(f" Face Tagger Gallery v{__version__}")
    print(f" Web UI : {url}")
    print(f" Data   : {DEFAULT_DB_PATH.resolve().parent}")
    print(f" Press Ctrl+C in this window to stop the local server.")
    print(f"============================================================")

    if not args.no_browser:
        threading.Thread(target=_open_browser_when_ready, args=(url,), daemon=True).start()

    run_app(host=args.host, port=chosen_port)


def main() -> None:
    multiprocessing.freeze_support()

    argv = sys.argv[1:]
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
