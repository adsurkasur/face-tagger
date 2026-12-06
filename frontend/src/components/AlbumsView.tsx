import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useItemSelection } from "../hooks/useItemSelection";
import {
  downloadFileWithProgress,
  formatDownloadBytes,
  type DownloadProgress,
} from "../lib/download";
import { BANNER_ANIMATE, BANNER_EXIT, BANNER_INITIAL, M3_SPRING } from "../lib/motion";
import type { AlbumSummary, LabelSummary, ToastTone } from "../types";
import { ConfirmDialog } from "./ConfirmDialog";
import { CreateAlbumModal } from "./CreateAlbumModal";
import { Icon } from "./Icon";

interface AlbumsViewProps {
  albums: AlbumSummary[];
  labels: LabelSummary[];
  loading?: boolean;
  modalOpen?: boolean;
  onOpenAlbum: (albumId: number) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
  onSelectionCountChange?: (count: number) => void;
}

function getSmartBadgeLabel(album: AlbumSummary): string {
  const m = album.rule?.match;
  if (m === "only") return "Exclusive (Solo)";
  if (m === "all") return "Together";
  return "Inclusive";
}

export function AlbumsView({
  albums,
  labels,
  loading = false,
  modalOpen = false,
  onOpenAlbum,
  onRefresh,
  onNotify,
  onResolveToast,
  onSelectionCountChange,
}: AlbumsViewProps) {
  const [createKind, setCreateKind] = useState<"soft" | "smart_person" | null>(null);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<number[] | null>(null);
  const [busyAction, setBusyAction] = useState<"sync" | "delete" | "zip" | null>(null);
  const [busyMessage, setBusyMessage] = useState("");
  const [zipProgress, setZipProgress] = useState<DownloadProgress | null>(null);
  const busy = busyAction !== null;

  const smartAlbums = useMemo(
    () => albums.filter((a) => a.kind === "smart_person"),
    [albums]
  );
  const softAlbums = useMemo(
    () => albums.filter((a) => a.kind === "soft"),
    [albums]
  );

  // Ordered display list matching rendered card indices so Shift+Click & paint-drag map 1:1
  const orderedAlbums = useMemo(
    () => [...smartAlbums, ...softAlbums],
    [smartAlbums, softAlbums]
  );

  const selection = useItemSelection({
    items: orderedAlbums,
    getId: (a) => a.id,
    disabled: Boolean(createKind || confirmDeleteIds || modalOpen || busy),
    onOpenItem: (idx) => {
      const target = orderedAlbums[idx];
      if (target) onOpenAlbum(target.id);
    },
    onShortcutDelete: (ids) => {
      if (ids.length > 0) setConfirmDeleteIds(ids);
    },
  });

  useEffect(() => {
    onSelectionCountChange?.(selection.selectedCount);
  }, [selection.selectedCount, onSelectionCountChange]);

  const selectedAlbums = useMemo(
    () => orderedAlbums.filter((a) => selection.selectedSet.has(a.id)),
    [orderedAlbums, selection.selectedSet]
  );
  const selectedSmartAlbums = selectedAlbums.filter((a) => a.kind === "smart_person");

  async function handleBatchSync() {
    if (selectedSmartAlbums.length === 0 || busy) return;
    const msg = `Syncing ${selectedSmartAlbums.length} Smart Album(s)...`;
    setBusyAction("sync");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      let totalAdded = 0;
      for (const alb of selectedSmartAlbums) {
        const res = await api.syncAlbum(alb.id);
        totalAdded += res.added;
      }
      await onRefresh();
      onResolveToast(
        tid,
        `Synced ${selectedSmartAlbums.length} Smart Album(s) (+${totalAdded} new match(es))`,
        "success"
      );
      selection.clearSelection();
    } catch {
      onResolveToast(tid, "Failed to sync selected Smart Albums", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  async function handleBatchDelete() {
    if (!confirmDeleteIds || confirmDeleteIds.length === 0 || busy) return;
    const count = confirmDeleteIds.length;
    const msg = `Deleting ${count} album(s)...`;
    setBusyAction("delete");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      for (const id of confirmDeleteIds) {
        await api.deleteAlbum(id);
      }
      setConfirmDeleteIds(null);
      selection.clearSelection();
      await onRefresh();
      onResolveToast(
        tid,
        `Deleted ${count} album(s) (media files on disk stay untouched)`,
        "success"
      );
    } catch {
      onResolveToast(tid, "Failed to delete album(s)", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  async function handleDownloadZip(album: AlbumSummary) {
    if (busy) return;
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
            const pctStr =
              prog.percent !== null ? `${prog.percent}%` : formatDownloadBytes(prog.loaded);
            setBusyMessage(`Downloading "${album.name}.zip" (${pctStr})...`);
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

  const singleZipTarget =
    selectedAlbums.length === 1 && selectedAlbums[0].item_count > 0
      ? selectedAlbums[0]
      : null;

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Create Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Albums</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
            Soft Albums &amp; Smart Person Albums keep disk files untouched. Hold &amp; slide or use
            checkboxes to select multiple albums.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => setCreateKind("soft")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: "var(--md-secondary-container)",
              color: "var(--md-on-secondary-container)",
            }}
          >
            <Icon name="create_new_folder" size={16} />
            <span>New Soft Album</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setCreateKind("smart_person")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: "var(--md-primary)",
              color: "var(--md-on-primary)",
            }}
          >
            <Icon name="auto_awesome" size={16} />
            <span>New Smart Person Album</span>
          </button>
        </div>
      </div>

      {/* Animated Progress Banner for Batch Album Actions */}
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
              {busyAction === "zip" &&
                zipProgress?.percent !== null &&
                zipProgress?.percent !== undefined && (
                  <span className="mono text-[11px] shrink-0" style={{ color: "var(--md-primary)" }}>
                    {zipProgress.percent}%
                  </span>
                )}
            </div>
            {busyAction === "zip" &&
            zipProgress?.percent !== null &&
            zipProgress?.percent !== undefined ? (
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

      {loading && albums.length === 0 ? (
        <div className="space-y-4">
          <div
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface-variant)",
            }}
          >
            <Icon name="progress_activity" size={15} className="animate-spin" />
            <span>Loading albums...</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-3xl overflow-hidden flex flex-col"
                style={{ backgroundColor: "var(--md-surface-container)" }}
              >
                <div className="aspect-[16/10] w-full ft-skeleton" />
                <div className="p-3.5 space-y-2">
                  <div className="h-4 w-2/3 rounded-full ft-skeleton" />
                  <div className="h-3 w-1/3 rounded-full ft-skeleton" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : albums.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center space-y-2"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="photo_album" size={40} className="opacity-60 mx-auto" />
          <div className="text-base font-semibold">No albums yet</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--md-on-surface-variant)" }}>
            Create a Soft Album for custom photo &amp; video collections, or a Smart Person Album
            with Inclusive or Exclusive face matching.
          </p>
        </div>
      ) : (
        <div
          className={`space-y-6 transition-opacity duration-200 ${
            busy ? "opacity-55 pointer-events-none" : ""
          } ${selection.isPainting ? "cursor-crosshair select-none" : ""}`}
        >
          {smartAlbums.length > 0 && (
            <section className="space-y-3">
              <h3
                className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                <Icon name="auto_awesome" size={15} />
                <span>Smart Person Albums ({smartAlbums.length})</span>
              </h3>
              <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                <AnimatePresence>
                  {smartAlbums.map((alb, i) => (
                    <AlbumCard
                      key={alb.id}
                      album={alb}
                      index={i}
                      selected={selection.selectedSet.has(alb.id)}
                      selectionMode={selection.selectionMode}
                      onClick={(e) => selection.handleTileClick(i, e)}
                      onToggleSelect={(e) => selection.toggleIndex(i, e.shiftKey)}
                      onPointerDownTile={(e) => selection.handlePointerDownTile(i, e)}
                    />
                  ))}
                </AnimatePresence>
              </motion.div>
            </section>
          )}

          {softAlbums.length > 0 && (
            <section className="space-y-3">
              <h3
                className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                <Icon name="photo_album" size={15} />
                <span>Soft Albums ({softAlbums.length})</span>
              </h3>
              <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                <AnimatePresence>
                  {softAlbums.map((alb, localIdx) => {
                    const globalIdx = smartAlbums.length + localIdx;
                    return (
                      <AlbumCard
                        key={alb.id}
                        album={alb}
                        index={globalIdx}
                        selected={selection.selectedSet.has(alb.id)}
                        selectionMode={selection.selectionMode}
                        onClick={(e) => selection.handleTileClick(globalIdx, e)}
                        onToggleSelect={(e) => selection.toggleIndex(globalIdx, e.shiftKey)}
                        onPointerDownTile={(e) => selection.handlePointerDownTile(globalIdx, e)}
                      />
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            </section>
          )}
        </div>
      )}

      {/* Floating Multi-Select Action Bar for Albums */}
      <AnimatePresence>
        {selection.selectedCount > 0 && (
          <motion.div
            initial={{ y: 28, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 28, opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] px-3 sm:px-4 py-2 rounded-full shadow-2xl flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center"
            style={{
              backgroundColor: "var(--md-surface-highest)",
              color: "var(--md-on-surface)",
              border: "1px solid var(--md-outline-variant)",
            }}
          >
            <span
              className="px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              {selection.selectedCount} selected
            </span>

            {selection.selectedCount < orderedAlbums.length && (
              <button
                type="button"
                disabled={busy}
                onClick={selection.selectAll}
                className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: "var(--md-surface-container)",
                  color: "var(--md-on-surface)",
                }}
              >
                All ({orderedAlbums.length})
              </button>
            )}

            {selectedSmartAlbums.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBatchSync}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon
                  name={busyAction === "sync" ? "progress_activity" : "sync"}
                  size={15}
                  className={busyAction === "sync" ? "animate-spin" : ""}
                />
                <span>{busyAction === "sync" ? "Syncing..." : "Sync Smart"}</span>
              </button>
            )}

            {singleZipTarget && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDownloadZip(singleZipTarget)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-65 disabled:cursor-wait"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon
                  name={busyAction === "zip" ? "progress_activity" : "folder_zip"}
                  size={15}
                  className={busyAction === "zip" ? "animate-spin" : ""}
                />
                <span>
                  {busyAction === "zip"
                    ? zipProgress?.percent !== null && zipProgress?.percent !== undefined
                      ? `${zipProgress.percent}%`
                      : "Zipping..."
                    : "Download ZIP"}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteIds(selection.selectedIds)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap bg-red-500/20 text-red-400 hover:bg-red-500/30"
            >
              <Icon name="delete" size={15} />
              <span>Delete ({selection.selectedCount})</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={selection.clearSelection}
              className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
              style={{ color: "var(--md-on-surface-variant)" }}
              data-tooltip="Clear selection (Esc)"
            >
              <Icon name="close" size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Smooth Modal Album Creation (zero layout shift!) */}
      <AnimatePresence>
        {createKind !== null && (
          <CreateAlbumModal
            kind={createKind}
            labels={labels}
            onClose={() => setCreateKind(null)}
            onCreated={onRefresh}
            onNotify={onNotify}
            onResolveToast={onResolveToast}
          />
        )}
      </AnimatePresence>

      {/* Rendered Delete Confirmation Modal */}
      <AnimatePresence>
        {confirmDeleteIds !== null && (
          <ConfirmDialog
            title={`Delete ${confirmDeleteIds.length} Album(s)?`}
            description={
              confirmDeleteIds.length === 1
                ? `Remove album "${
                    orderedAlbums.find((a) => a.id === confirmDeleteIds[0])?.name ?? "selected"
                  }" from your gallery albums?`
                : `Remove ${confirmDeleteIds.length} selected albums from your gallery albums?`
            }
            note="Original photos & videos on disk will NOT be deleted."
            confirmLabel={`Delete (${confirmDeleteIds.length})`}
            busyLabel="Deleting albums..."
            icon="delete_sweep"
            tone="danger"
            busy={busyAction === "delete"}
            onConfirm={handleBatchDelete}
            onClose={() => !busy && setConfirmDeleteIds(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

interface AlbumCardProps {
  album: AlbumSummary;
  index: number;
  selected: boolean;
  selectionMode: boolean;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  onToggleSelect: (e: React.MouseEvent<HTMLElement>) => void;
  onPointerDownTile: (e: React.PointerEvent<HTMLElement>) => void;
}

function AlbumCard({
  album,
  index,
  selected,
  selectionMode,
  onClick,
  onToggleSelect,
  onPointerDownTile,
}: AlbumCardProps) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={M3_SPRING}
      role="button"
      tabIndex={0}
      data-select-idx={index}
      onClick={onClick}
      onPointerDown={onPointerDownTile}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick(e as unknown as React.MouseEvent<HTMLElement>);
        }
      }}
      className="group relative rounded-3xl overflow-hidden text-left cursor-pointer select-none flex flex-col focus:outline-none focus-visible:ring-2"
      style={{
        backgroundColor: selected
          ? "var(--md-primary-container)"
          : "var(--md-surface-container)",
        boxShadow: selected ? "inset 0 0 0 2.5px var(--md-primary)" : undefined,
      }}
    >
      <div
        className="relative aspect-[16/10] w-full overflow-hidden"
        style={{ backgroundColor: "var(--md-surface-high)" }}
      >
        <div
          className={`w-full h-full overflow-hidden transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
            selected ? "scale-[0.92] rounded-2xl" : "scale-100"
          }`}
        >
          {album.cover_photo_id ? (
            <img
              src={`/api/photo/${album.cover_photo_id}?max_dim=480`}
              alt={album.name}
              loading="lazy"
              draggable={false}
              className="w-full h-full object-cover ft-tile-img ft-tile-ready"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center opacity-45">
              <Icon
                name={album.kind === "smart_person" ? "auto_awesome" : "photo_album"}
                size={36}
              />
            </div>
          )}
        </div>

        {/* Multi-select checkbox (top-left, consistent with Gallery PhotoTile) */}
        <button
          type="button"
          data-tile-control="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(e);
          }}
          data-tooltip={selected ? "Deselect album" : "Select album"}
          aria-label={selected ? "Deselect album" : "Select album"}
          className={`absolute top-2.5 left-2.5 z-10 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-all duration-150 ${
            selected
              ? "opacity-100 scale-100 shadow-md"
              : selectionMode
              ? "opacity-90 scale-100 bg-black/45 border border-white/75 hover:bg-black/65"
              : "opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100 bg-black/45 border border-white/75 hover:bg-black/65"
          }`}
          style={
            selected
              ? {
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }
              : undefined
          }
        >
          {selected && <Icon name="check" size={16} />}
        </button>

        {/* Smart rule pill moved cleanly to top-right */}
        {album.kind === "smart_person" && (
          <span
            className="pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-md"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <Icon name="auto_awesome" size={13} />
            <span>{getSmartBadgeLabel(album)}</span>
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
        <div>
          <div className="font-semibold text-sm truncate">{album.name}</div>
          {album.description && (
            <div
              className="text-xs truncate mt-0.5"
              style={{ color: "var(--md-on-surface-variant)" }}
            >
              {album.description}
            </div>
          )}
        </div>
        <div
          className="text-xs font-medium pt-1"
          style={{ color: "var(--md-on-surface-variant)" }}
        >
          {album.item_count} item(s)
          {album.rule?.include_labels?.length
            ? ` · ${album.rule.include_labels.join(", ")}`
            : ""}
        </div>
      </div>
    </motion.div>
  );
}
