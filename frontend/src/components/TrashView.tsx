import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useGallerySelection } from "../hooks/useGallerySelection";
import { BANNER_ANIMATE, BANNER_EXIT, BANNER_INITIAL } from "../lib/motion";
import type { PhotoItem, ToastTone, TrashResponse } from "../types";
import { EmptyTrashModal } from "./EmptyTrashModal";
import { Icon } from "./Icon";
import { PhotoTile } from "./PhotoTile";

interface TrashViewProps {
  trash: TrashResponse;
  lightboxOpen: boolean;
  onOpenPhoto: (items: PhotoItem[], index: number) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function TrashView({
  trash,
  lightboxOpen,
  onOpenPhoto,
  onRefresh,
  onNotify,
  onResolveToast,
}: TrashViewProps) {
  const [confirmOpen, setConfirmOpen] = useState<"all" | "selected" | null>(null);
  const [busyAction, setBusyAction] = useState<"restore" | "empty" | null>(null);
  const [busyMessage, setBusyMessage] = useState("");
  const busy = busyAction !== null;

  const items = trash.items;
  const selection = useGallerySelection({
    items,
    disabled: lightboxOpen || busy,
    onOpenItem: (idx) => onOpenPhoto(items, idx),
  });

  async function handleRestore(ids: number[]) {
    if (ids.length === 0 || busy) return;
    const msg = `Restoring ${ids.length} item(s) back to library...`;
    setBusyAction("restore");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      const res = await api.restoreFromTrash(ids);
      selection.clearSelection();
      await onRefresh();
      onResolveToast(tid, `Restored ${res.restored} item(s)`, "success");
    } catch {
      onResolveToast(tid, "Failed to restore item(s)", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  async function handleEmpty(permanentBypass: boolean) {
    if (busy) return;
    const ids = confirmOpen === "selected" ? selection.selectedIds : undefined;
    const targetCount = ids ? ids.length : trash.total;
    const msg = permanentBypass
      ? `Permanently deleting ${targetCount} item(s)...`
      : `Emptying ${targetCount} item(s) to ${trash.os_trash_name}...`;

    setBusyAction("empty");
    setBusyMessage(msg);
    const tid = onNotify(msg, "loading");
    try {
      const res = await api.emptyTrash(ids, permanentBypass);
      const parts: string[] = [];
      if (res.recycle_bin_count > 0) {
        parts.push(`${res.recycle_bin_count} sent to ${res.os_trash_name}`);
      }
      if (res.permanent_count > 0) {
        parts.push(`${res.permanent_count} permanently deleted`);
      }
      if (res.index_only_count > 0) {
        parts.push(`${res.index_only_count} removed from index only`);
      }
      setConfirmOpen(null);
      selection.clearSelection();
      await onRefresh();
      onResolveToast(tid, parts.join(" · ") || "Trash emptied", "success", 4500);
    } catch {
      onResolveToast(tid, "Failed to empty trash", "error");
    } finally {
      setBusyAction(null);
      setBusyMessage("");
    }
  }

  const selectedItems = items.filter((p) => selection.selectedSet.has(p.photo_id));
  const modalStagedCount =
    confirmOpen === "selected"
      ? selectedItems.filter((x) => x.staged_on_disk).length
      : trash.staged_count;
  const modalSoftCount =
    confirmOpen === "selected"
      ? selectedItems.filter((x) => !x.staged_on_disk).length
      : trash.soft_count;
  const modalBytes =
    confirmOpen === "selected"
      ? selectedItems.reduce((acc, x) => acc + (x.staged_on_disk ? x.size_bytes : 0), 0)
      : trash.staged_bytes;

  return (
    <div className="space-y-5">
      {/* Header / Honest Stage Summary */}
      <div
        className="rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{ backgroundColor: "var(--md-surface-container)" }}
      >
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Icon name="delete" size={22} />
            <span>Trash ({trash.total})</span>
          </h2>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
            Two-stage safe disposal: items wait here first for 1-click recovery. Emptying staged
            files sends them to <strong>{trash.os_trash_name}</strong> (never silently wiped).
            {trash.staged_count > 0 && (
              <>
                {" "}
                &middot; {trash.staged_count} staged on disk ({formatBytes(trash.staged_bytes)})
              </>
            )}
            {trash.soft_count > 0 && <> &middot; {trash.soft_count} soft-hidden</>}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selection.selectedCount > 0 ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRestore(selection.selectedIds)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                style={{
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }}
              >
                <Icon
                  name={busyAction === "restore" ? "progress_activity" : "restore_from_trash"}
                  size={16}
                  className={busyAction === "restore" ? "animate-spin" : ""}
                />
                <span>
                  {busyAction === "restore"
                    ? "Restoring..."
                    : `Restore (${selection.selectedCount})`}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOpen("selected")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer bg-red-500/20 text-red-400 hover:bg-red-500/30 disabled:opacity-65 disabled:cursor-wait"
              >
                <Icon
                  name={busyAction === "empty" ? "progress_activity" : "delete_forever"}
                  size={16}
                  className={busyAction === "empty" ? "animate-spin" : ""}
                />
                <span>
                  {busyAction === "empty"
                    ? "Emptying..."
                    : `Empty Selected (${selection.selectedCount})`}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={selection.clearSelection}
                className="px-3 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--md-surface-high)" }}
              >
                Clear
              </button>
            </>
          ) : (
            items.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRestore(items.map((i) => i.photo_id))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                  style={{
                    backgroundColor: "var(--md-secondary-container)",
                    color: "var(--md-on-secondary-container)",
                  }}
                >
                  <Icon
                    name={busyAction === "restore" ? "progress_activity" : "restore_from_trash"}
                    size={16}
                    className={busyAction === "restore" ? "animate-spin" : ""}
                  />
                  <span>{busyAction === "restore" ? "Restoring..." : "Restore All"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmOpen("all")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer bg-red-500/20 text-red-400 hover:bg-red-500/30 disabled:opacity-65 disabled:cursor-wait"
                >
                  <Icon
                    name={busyAction === "empty" ? "progress_activity" : "delete_forever"}
                    size={16}
                    className={busyAction === "empty" ? "animate-spin" : ""}
                  />
                  <span>{busyAction === "empty" ? "Emptying..." : "Empty Trash"}</span>
                </button>
              </>
            )
          )}
        </div>
      </div>

      {/* Animated Progress Banner during Restore / Empty */}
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
            <div className="flex items-center gap-2.5 text-xs font-medium">
              <Icon
                name="progress_activity"
                size={17}
                className="animate-spin shrink-0"
              />
              <span>{busyMessage}</span>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden ft-skeleton" />
          </motion.div>
        )}
      </AnimatePresence>

      {items.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center space-y-2"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="auto_delete" size={40} className="opacity-55 mx-auto" />
          <div className="text-base font-semibold">Trash is empty</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--md-on-surface-variant)" }}>
            Trashed photos &amp; videos are staged safely here before being sent to your{" "}
            {trash.os_trash_name}.
          </p>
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
              showMetaOverlay
            />
          ))}
        </div>
      )}

      <AnimatePresence>
        {confirmOpen !== null && (
          <EmptyTrashModal
            stagedCount={modalStagedCount}
            softCount={modalSoftCount}
            stagedBytes={modalBytes}
            osTrashName={trash.os_trash_name}
            targetCount={confirmOpen === "selected" ? selection.selectedCount : undefined}
            busy={busy}
            onConfirm={handleEmpty}
            onClose={() => !busy && setConfirmOpen(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
