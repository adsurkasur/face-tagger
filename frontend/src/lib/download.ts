import { api } from "../api";
import type { ZipExportJob } from "../types";

export interface DownloadProgress {
  phase: "packaging" | "downloading";
  loaded: number;
  total: number;
  percent: number | null;
}

export function formatDownloadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function parseFilenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1].trim().replace(/^["']|["']$/g, ""));
    } catch {
      return utf8[1];
    }
  }
  const plain = header.match(/filename=([^;]+)/i);
  if (plain?.[1]) {
    return plain[1].trim().replace(/^["']|["']$/g, "") || fallback;
  }
  return fallback;
}

export async function downloadFileWithProgress(
  url: string,
  fallbackFilename: string,
  onProgress?: (progress: DownloadProgress) => void
): Promise<{ filename: string; sizeBytes: number }> {
  onProgress?.({ phase: "packaging", loaded: 0, total: 0, percent: null });

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }

  const filename = parseFilenameFromDisposition(
    res.headers.get("Content-Disposition"),
    fallbackFilename
  );
  const contentLengthHeader = res.headers.get("Content-Length");
  const total = contentLengthHeader ? Number(contentLengthHeader) || 0 : 0;

  let blob: Blob;
  let loaded = 0;

  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const percent =
          total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
        onProgress?.({ phase: "downloading", loaded, total, percent });
      }
    }
    blob = new Blob(chunks, {
      type: res.headers.get("Content-Type") || "application/octet-stream",
    });
  } else {
    blob = await res.blob();
    loaded = blob.size;
    onProgress?.({ phase: "downloading", loaded, total: loaded, percent: 100 });
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }

  return { filename, sizeBytes: loaded };
}

export async function exportAlbumZipWithProgress(
  albumId: number,
  onProgress?: (job: ZipExportJob) => void
): Promise<ZipExportJob> {
  let job = await api.startAlbumZip(albumId);
  onProgress?.(job);

  while (job.status === "building") {
    await new Promise((r) => window.setTimeout(r, 400));
    job = await api.exportStatus(job.job_id);
    onProgress?.(job);
  }

  if (job.status === "error") {
    throw new Error(job.error || "ZIP packaging failed");
  }

  // Trigger clean native download directly from the pre-built FileResponse endpoint (supports Range/IDM)
  const a = document.createElement("a");
  a.href = `/api/exports/${job.job_id}/download`;
  a.download = job.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  return job;
}
