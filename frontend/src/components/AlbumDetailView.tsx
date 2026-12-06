import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useGallerySelection } from "../hooks/useGallerySelection";
import {
  downloadFileWithProgress,
  formatDownloadBytes,
  type DownloadProgress,
} from "../lib/download";
import { BANNER_ANIMATE, BANNER_EXIT, BANNER_INITIAL } from "../lib/motion";
import type { AlbumDetail, PhotoItem, ToastTone } from "../types";
import { BatchActionBar } from "./BatchActionBar";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { PhotoTile } from "./PhotoTile";

interface AlbumDetailViewProps {
  albumId: number;
  lightboxOpen: boolean;
  onBack: () => void;
  onOpenPhoto: (items: PhotoItem[], index: number) => void;
  onToggleFavorite: (ids: number[], favorite: boolean) => void;
  onRequestAddToAlbum: (ids: number[]) => void;
  onRequestOrganize: (ids: number[]) => void;
  onRequestTrash: (ids: number[]) => void;
  onAlbumDeleted: () => Promise<void>;
  onRefreshAlbums?: () => Promise<void>;
  onSelectionCountChange?: (count: number) => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
}

function formatRuleBadge(album: AlbumDetail): string {
  if (album.kind !== "smart_person") return "Soft Album";
  const m = album.rule?.match;
  if (m === "only") return "Smart (Exclusive · Solo)";
  if (m === "all") return "Smart (Together · Same Frame)";
  return "Smart (Inclusive)";
}

export function AlbumDetailView({
  albumId,
  lightboxOpen,
  onBack,
  onOpenPhoto,
  onToggleFavorite,
  onRequestAddToAlbum,
  onRequestOrganize,
  onRequestTrash,
  onAlbumDeleted,
  onRefreshAlbums,
  onSelectionCountChange,
  onNotify,
  onResolveToast,
}: AlbumDetailViewProps) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<"sync" | "remove" | "delete" | "zip" | null>(null);
  const [busyMessage, setBusyMessage] = useState("");
  const [zipProgress, setZipProgress] = useState<DownloadProgress | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const busy = busyAction !== null;

  async function load() {
    setLoading(true);
    try {
      const data = await api.albumDetail(albumId);
      setAlbum(data);
    } catch {
      onNotify("Failed to load album", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albumId]);

  const items = album?.items ?? [];
  const selection = useGallerySelection({
    items,
    disabled: lightboxOpen || confirmDeleteOpen || busy,
    onOpenItem: (idx) => onOpenPhoto(items, idx),
    onShortcutFavorite: (ids) => {
      const selected = items.filter((p) => ids.includes(p.photo_id));
      const allFav = selected.length > 0 && selected.every((p) => Boolean(p.is_favorite));
      onToggleFavorite(ids, !allFav);
    },
    onShortcutAlbum: onRequestAddToAlbum,
    onShortcutTrash: onRequestTrash,
  });

  useEffect(() => {
    onSelectionCountChange?.(selection.selectedCount);
  }, [selection.selectedCount, onSelectionCountChange]);

  async function handleSync() {
    if (!album || busy) return;
    const msg = `Syncing Smart Album "${album.name}"...`;
    setBusyAction("sync");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      const res = await api.syncAlbum(album.id);
      await load();
      await onRefreshAlbums?.();
      onResolveToast(
        tid,
        `Synced "${album.name}": +${res.added} new match(es), ${res.item_count} total`,
        "success"
      );
    } catch {
      onResolveToast(tid, "Failed to sync Smart Album", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  async function handleRemoveFromAlbum(ids: number[]) {
    if (!album || ids.length === 0 || busy) return;
    const msg = `Removing ${ids.length} item(s) from "${album.name}"...`;
    setBusyAction("remove");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      await api.updateAlbumItems(album.id, ids, "remove");
      selection.clearSelection();
      await load();
      await onRefreshAlbums?.();
      onResolveToast(
        tid,
        `Removed ${ids.length} item(s) from album (disk files intact)`,
        "success"
      );
    } catch {
      onResolveToast(tid, "Failed to remove items from album", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  async function handleDownloadZip() {
    if (!album || busy) return;
    setBusyAction("zip");
    setZipProgress({ phase: "packaging", loaded: 0, total: 0, percent: null });
    setBusyMessage(`Packaging "${album.name}.zip" (${album.item_count} item(s))...`);
    const tid = onNotify(`Packaging "${album.name}.zip"...`, "loading");
    try {
      const result = await downloadFileWithProgress(
        `/api/albums/${album.id}/export-zip`,
        `${album.name}.zip`,
        (prog) => {
          setZipProgress(prog);
          if (prog.phase === "downloading") {
            const pctStr = prog.percent !== null ? `${prog.percent}%` : formatDownloadBytes(prog.loaded);
            setBusyMessage(
              `Downloading "${album.name}.zip" (${pctStr}${
                prog.total > 0 ? ` · ${formatDownloadBytes(prog.loaded)} / ${formatDownloadBytes(prog.total)}` : ""
              })...`
            );
          }
        }
      );
      onResolveToast(
        tid,
        `Downloaded "${result.filename}" (${formatDownloadBytes(result.sizeBytes)})`,
        "success",
        3800
      );
    } catch {
      onResolveToast(tid, "Failed to export album ZIP", "error");
    } finally {
      setBusyAction(null);
      setZipProgress(null);
      setBusyMessage("");
    }
  }

  async function handleDeleteAlbum() {
    if (!album || busy) return;
    const msg = `Deleting album "${album.name}"...`;
    setBusyAction("delete");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      await api.deleteAlbum(album.id);
      setConfirmDeleteOpen(false);
      await onAlbumDeleted();
      onResolveToast(
        tid,
        `Deleted album "${album.name}" (disk files untouched)`,
        "success"
      );
    } catch {
      onResolveToast(tid, "Failed to delete album", "error");
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  if (loading && !album) {
    return (
      <div className="space-y-5">
        <div
          className="rounded-3xl p-5 flex items-center gap-3"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="progress_activity" size={20} className="animate-spin" />
          <span className="text-sm font-medium">Loading album items...</span>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="w-36 sm:w-44 h-36 sm:h-44 rounded-xl ft-skeleton"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!album) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="text-sm">Album not found.</div>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: "var(--md-primary)", color: "var(--md-on-primary)" }}
        >
          Back to Albums
        </button>
      </div>
    );
  }

  const selectedItems = items.filter((p) => selection.selectedSet.has(p.photo_id));
  const allSelectedFav =
    selectedItems.length > 0 && selectedItems.every((p) => Boolean(p.is_favorite));

  return (
    <div className="space-y-5">
      <div
        className="rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{ backgroundColor: "var(--md-surface-container)" }}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            disabled={busy}
            onClick={onBack}
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "var(--md-surface-high)" }}
            data-tooltip="Back to Albums"
          >
            <Icon name="arrow_back" size={20} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-semibold truncate">{album.name}</h2>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                style={{
                  backgroundColor: "var(--md-primary-container)",
                  color: "var(--md-on-primary-container)",
                }}
              >
                {formatRuleBadge(album)}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: "var(--md-on-surface-variant)" }}>
              {album.item_count} item(s)
              {album.description ? ` · ${album.description}` : ""}
              {album.rule?.include_labels?.length
                ? ` · People: ${album.rule.include_labels.join(", ")}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {album.kind === "smart_person" && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSync}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon
                name={busyAction === "sync" ? "progress_activity" : "sync"}
                size={16}
                className={busyAction === "sync" ? "animate-spin" : ""}
              />
              <span>{busyAction === "sync" ? "Syncing..." : "Sync Smart Matches"}</span>
            </button>
          )}
          {items.length > 0 && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon
                  name={busyAction === "zip" ? "progress_activity" : "folder_zip"}
                  size={16}
                  className={busyAction === "zip" ? "animate-spin" : ""}
                />
                <span>
                  {busyAction === "zip"
                    ? zipProgress?.percent !== null && zipProgress?.percent !== undefined
                      ? `Downloading ${zipProgress.percent}%`
                      : "Packaging ZIP..."
                    : "Download ZIP"}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onRequestOrganize(items.map((p) => p.photo_id))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }}
              >
                <Icon name="drive_file_move" size={16} />
                <span>Organize All to Folder</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-semibold cursor-pointer bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-60"
          >
            <Icon name="delete" size={16} />
            <span>Delete Album</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {busyAction !== null && (
          <motion.div
            initial={BANNER_INITIAL}
            animate={BANNER_ANIMATE}
            exit={BANNER_EXIT}
            transition={{ duration: 0.18 }}
            className="rounded-2xl px-4 py-3 space-y-2"
            style={{
              backgroundColor: "var(--md-surface-high)",
              border: "1px solid var(--md-outline-variant)",
            }}
          >
            <div className="flex items-center justify-between gap-2.5 text-xs font-medium">
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name="progress_activity" size={17} className="animate-spin shrink-0" />
                <span className="truncate">{busyMessage}</span>
              </div>
              {busyAction === "zip" && zipProgress?.percent !== null && zipProgress?.percent !== undefined && (
                <span className="mono text-[11px] shrink-0" style={{ color: "var(--md-primary)" }}>
                  {zipProgress.percent}%
                </span>
              )}
            </div>
            {busyAction === "zip" && zipProgress?.percent !== null && zipProgress?.percent !== undefined ? (
              <div
                className="h-1.5 w-full rounded-full overflow-hidden"
                style={{ backgroundColor: "var(--md-surface-container)" }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-150 ease-out"
                  style={{
                    width: `${zipProgress.percent}%`,
                    backgroundColor: "var(--md-primary)",
                  }}
                />
              </div>
            ) : (
              <div className="h-1.5 w-full rounded-full overflow-hidden ft-skeleton" />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {items.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center text-sm"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          This album is empty. Select photos or videos from Gallery or People tabs to add items here.
        </div>
      ) : (
        <div
          className={`flex flex-wrap gap-2 sm:gap-2.5 transition-opacity duration-200 ${
            busy ? "opacity-50 pointer-events-none" : ""
          } ${selection.isPainting ? "cursor-crosshair select-none" : ""}`}
        >
          {items.map((p, idx) => (
            <PhotoTile
              key={p.photo_id}
              item={p}
              index={idx}
              selected={selection.selectedSet.has(p.photo_id)}
              selectionMode={selection.selectionMode}
              onClick={(e) => selection.handleTileClick(idx, e)}
              onToggleSelect={(e) => selection.toggleIndex(idx, e.shiftKey)}
              onPointerDownTile={(e) => selection.handlePointerDownTile(idx, e)}
              onToggleFavorite={() => onToggleFavorite([p.photo_id], !p.is_favorite)}
              showMetaOverlay
            />
          ))}
        </div>
      )}

      <BatchActionBar
        selectedCount={selection.selectedCount}
        totalCount={items.length}
        allSelectedFavorited={allSelectedFav}
        onSelectAll={selection.selectAll}
        onClear={selection.clearSelection}
        onFavorite={(fav) => onToggleFavorite(selection.selectedIds, fav)}
        onAddToAlbum={() => onRequestAddToAlbum(selection.selectedIds)}
        onOrganize={() => onRequestOrganize(selection.selectedIds)}
        onRemoveFromAlbum={() => handleRemoveFromAlbum(selection.selectedIds)}
        onTrash={() => onRequestTrash(selection.selectedIds)}
      />

      <AnimatePresence>
        {confirmDeleteOpen && (
          <ConfirmDialog
            title={`Delete "${album.name}"?`}
            description={`This removes the album "${album.name}" (${album.item_count} item(s)) from your Albums tab.`}
            note="Original photos & videos on disk will NOT be deleted."
            confirmLabel="Delete Album"
            busyLabel="Deleting album..."
            icon="delete_forever"
            tone="danger"
            busy={busyAction === "delete"}
            onConfirm={handleDeleteAlbum}
            onClose={() => !busy && setConfirmDeleteOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
