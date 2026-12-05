"""Media helpers: Samsung/Android Motion Photo extraction, video posters, and HTTP Range streaming."""

import mimetypes
from pathlib import Path
import struct

import cv2
from fastapi.responses import StreamingResponse
from PIL import Image

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".bmp"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
MOTION_PHOTO_EXTS = {".heic", ".heif", ".jpg", ".jpeg"}


def find_motion_mp4_slice(path: Path) -> tuple[int, int] | Path | None:
    """
    Locate a Motion Photo / Live Photo video component.
    Returns:
      - Path if a paired sidecar video (.mp4/.mov) exists alongside the image
      - (offset, length) byte slice inside the image file if embedded (Samsung MotionPhoto_Data / mpv2 / ftyp)
      - None if not a motion photo
    """
    if not path.exists():
        return None

    # 1. Check paired sidecar video (e.g., Apple Live Photo IMG_1234.HEIC + IMG_1234.MOV)
    for ext in (".mp4", ".mov", ".MP4", ".MOV"):
        sidecar = path.with_suffix(ext)
        if sidecar.exists() and sidecar.is_file():
            return sidecar

    if path.suffix.lower() not in MOTION_PHOTO_EXTS:
        return None

    try:
        file_size = path.stat().st_size
        if file_size < 4096:
            return None

        with open(path, "rb") as f:
            # Read tail first to quickly spot MotionPhoto_Data (Samsung SEF) without reading whole file if absent
            tail_read = min(file_size, 65536)
            f.seek(file_size - tail_read)
            tail = f.read(tail_read)

            marker_idx = tail.find(b"MotionPhoto_Data")
            if marker_idx != -1:
                abs_marker = (file_size - tail_read) + marker_idx
                # Fast check if 'mpv2' header with 8-byte big-endian (offset, length) follows
                if marker_idx + 28 <= len(tail) and tail[marker_idx + 16 : marker_idx + 20] == b"mpv2":
                    offset, length = struct.unpack(">II", tail[marker_idx + 20 : marker_idx + 28])
                    if 0 < offset < file_size and length > 1024 and offset + length <= file_size:
                        f.seek(offset + 4)
                        if f.read(4) == b"ftyp":
                            return (offset, length)

                # Samsung SEFT / MotionPhoto_Data without mpv2 pointer: locate embedded MP4 ftyp atom
                f.seek(0)
                data = f.read()
                for brand in (b"ftypmp42", b"ftypisom", b"ftypM4V "):
                    pos = data.find(brand, 128)
                    if pos != -1:
                        start = pos - 4
                        end = abs_marker if abs_marker > start else file_size
                        # Check for 'SEFT' / 'SEFH' trailer just before MotionPhoto_Data
                        sefh = data.rfind(b"SEFH", start, end)
                        if sefh != -1 and sefh > start:
                            end = sefh
                        if end - start > 1024:
                            return (start, end - start)

            # 2. Google / Android MicroVideo JPEG (MotionPhoto XMP + embedded MP4)
            if path.suffix.lower() in (".jpg", ".jpeg"):
                f.seek(0)
                head = f.read(min(file_size, 131072))
                if b"MotionPhoto" in head or b"MicroVideoOffset" in head:
                    f.seek(0)
                    data = f.read()
                    for brand in (b"ftypmp42", b"ftypisom", b"ftypM4V "):
                        pos = data.find(brand, 128)
                        if pos != -1:
                            start = pos - 4
                            if file_size - start > 1024:
                                return (start, file_size - start)
    except OSError:
        return None

    return None


def detect_motion_photo(path: Path) -> bool:
    """Return True if path has an embedded or paired motion video."""
    return find_motion_mp4_slice(path) is not None


def _rotate_frame_by_meta(frame, auto_oriented: bool, rotation: int):
    """Apply container rotation metadata when OpenCV did not auto-rotate."""
    if not auto_oriented and rotation in (90, 180, 270):
        if rotation == 90:
            return cv2.rotate(frame, cv2.ROTATE_90_CLOCKWISE)
        if rotation == 180:
            return cv2.rotate(frame, cv2.ROTATE_180)
        return cv2.rotate(frame, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return frame


def make_video_poster(video_path: Path, out_path: Path, max_dim: int = 800) -> tuple[int, int, float]:
    """Extract an orientation-corrected poster JPEG frame and true visual (width, height, duration_sec)."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frame_count = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0)
        duration = (frame_count / fps) if (fps > 0 and frame_count > 0) else 0.0

        auto_oriented = bool(cap.get(cv2.CAP_PROP_ORIENTATION_AUTO))
        rotation = int(round(cap.get(cv2.CAP_PROP_ORIENTATION_META) or 0)) % 360

        # Seek ~10% in (avoid all-black first frames), fallback to frame 0
        if frame_count > 10:
            cap.set(cv2.CAP_PROP_POS_FRAMES, min(int(frame_count * 0.1), 60))
        ok, frame = cap.read()
        if not ok or frame is None:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ok, frame = cap.read()
        if not ok or frame is None:
            raise RuntimeError(f"Could not read frame from video: {video_path}")

        frame = _rotate_frame_by_meta(frame, auto_oriented, rotation)

        # Always take visual display dimensions after orientation correction
        height, width = frame.shape[:2]

        rgb = frame[:, :, ::-1]
        img = Image.fromarray(rgb)
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(out_path, format="JPEG", quality=85)
        return int(width), int(height), duration
    finally:
        cap.release()


def extract_video_frames(
    video_path: Path,
    max_frames: int = 6,
    max_dim: int = 1280,
) -> list[Image.Image]:
    """Sample evenly spaced orientation-corrected RGB frames across a video for face analysis."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    frames: list[Image.Image] = []
    try:
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        auto_oriented = bool(cap.get(cv2.CAP_PROP_ORIENTATION_AUTO))
        rotation = int(round(cap.get(cv2.CAP_PROP_ORIENTATION_META) or 0)) % 360

        if frame_count <= 1:
            indices = [0]
        else:
            count = min(max_frames, max(1, frame_count))
            if count == 1:
                indices = [min(frame_count - 1, max(0, int(frame_count * 0.1)))]
            else:
                start_f = int(frame_count * 0.08)
                end_f = max(start_f, int(frame_count * 0.92))
                step = (end_f - start_f) / float(count - 1) if end_f > start_f else 0.0
                indices = sorted({min(frame_count - 1, int(round(start_f + i * step))) for i in range(count)})

        for fidx in indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            frame = _rotate_frame_by_meta(frame, auto_oriented, rotation)
            rgb = frame[:, :, ::-1]
            img = Image.fromarray(rgb)
            longest = max(img.size)
            if max_dim > 0 and longest > max_dim:
                scale = max_dim / float(longest)
                img = img.resize(
                    (max(1, int(img.size[0] * scale)), max(1, int(img.size[1] * scale))),
                    Image.Resampling.LANCZOS,
                )
            frames.append(img)
    finally:
        cap.release()

    return frames


def guess_video_mime(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".mp4":
        return "video/mp4"
    if ext == ".mov":
        return "video/quicktime"
    if ext == ".webm":
        return "video/webm"
    if ext == ".mkv":
        return "video/x-matroska"
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "video/mp4"


def stream_byte_range(
    file_path: Path,
    start_offset: int,
    total_length: int,
    range_header: str | None,
    media_type: str = "video/mp4",
) -> StreamingResponse:
    """Stream a byte slice of a file supporting HTTP Range (206 Partial Content)."""
    start = 0
    end = total_length - 1
    status_code = 200

    if range_header and range_header.startswith("bytes="):
        spec = range_header.split("=", 1)[1].split(",", 1)[0].strip()
        if "-" in spec:
            s_part, e_part = spec.split("-", 1)
            if s_part:
                start = max(0, int(s_part))
                end = int(e_part) if e_part else total_length - 1
            elif e_part:
                suffix_len = int(e_part)
                start = max(0, total_length - suffix_len)
                end = total_length - 1
            end = min(end, total_length - 1)
            if start <= end:
                status_code = 206

    content_length = max(0, end - start + 1)

    def iter_chunks():
        chunk_size = 262144  # 256 KB
        with open(file_path, "rb") as f:
            f.seek(start_offset + start)
            remaining = content_length
            while remaining > 0:
                chunk = f.read(min(chunk_size, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(content_length),
        "Cache-Control": "public, max-age=86400",
    }
    if status_code == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{total_length}"

    return StreamingResponse(iter_chunks(), status_code=status_code, media_type=media_type, headers=headers)
