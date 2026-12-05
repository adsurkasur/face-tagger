import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import {
  MODAL_BACKDROP_TRANSITION,
  MODAL_PANEL_ANIMATE,
  MODAL_PANEL_EXIT,
  MODAL_PANEL_INITIAL,
  MODAL_PANEL_TRANSITION,
} from "../lib/motion";
import type { AlbumSummary, ToastTone } from "../types";
import { Icon } from "./Icon";

interface AddToAlbumModalProps {
  photoIds: number[];
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
}

export function AddToAlbumModal({
  photoIds,
  onClose,
  onSuccess,
  onNotify,
  onResolveToast,
}: AddToAlbumModalProps) {
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingName, setCreatingName] = useState("");
  const [creatingDesc, setCreatingDesc] = useState("");
  const [busyTargetId, setBusyTargetId] = useState<number | "create" | null>(null);
  const busy = busyTargetId !== null;

  useEffect(() => {
    api
      .albums()
      .then((list) => setAlbums(list.filter((a) => a.kind === "soft")))
      .catch(() => onNotify("Failed to load albums", "error"))
      .finally(() => setLoading(false));
  }, [onNotify]);

  async function addToExisting(album: AlbumSummary) {
    if (busy) return;
    setBusyTargetId(album.id);
    const tid = onNotify(`Adding ${photoIds.length} item(s) to "${album.name}"...`, "loading");
    try {
      const res = await api.updateAlbumItems(album.id, photoIds, "add");
      await onSuccess();
      onResolveToast(
        tid,
        `Added ${res.changed} item(s) to "${album.name}" (${res.item_count} total)`,
        "success"
      );
      onClose();
    } catch {
      onResolveToast(tid, "Failed to add items to album", "error");
      setBusyTargetId(null);
    }
  }

  async function createAndAdd() {
    const clean = creatingName.trim();
    if (!clean || busy) return;
    setBusyTargetId("create");
    const tid = onNotify(`Creating Soft Album "${clean}"...`, "loading");
    try {
      const res = await api.createAlbum({
        name: clean,
        description: creatingDesc.trim(),
        kind: "soft",
        photo_ids: photoIds,
      });
      await onSuccess();
      onResolveToast(
        tid,
        `Created Soft Album "${res.name}" with ${res.item_count} item(s)`,
        "success"
      );
      onClose();
    } catch {
      onResolveToast(tid, "Failed to create album", "error");
      setBusyTargetId(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={MODAL_BACKDROP_TRANSITION}
      onClick={() => !busy && onClose()}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={MODAL_PANEL_INITIAL}
        animate={MODAL_PANEL_ANIMATE}
        exit={MODAL_PANEL_EXIT}
        transition={MODAL_PANEL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl p-5 shadow-2xl space-y-4"
        style={{
          backgroundColor: "var(--md-surface-high)",
          color: "var(--md-on-surface)",
          border: "1px solid var(--md-outline-variant)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <Icon name="photo_album" size={20} />
              <span>Add to Soft Album</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
              {photoIds.length} selected item(s). Source files stay untouched on disk.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => !busy && onClose()}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Create new soft album inline */}
        <div
          className="p-3.5 rounded-2xl space-y-2.5"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <div className="text-xs font-semibold">Create New Soft Album</div>
          <input
            type="text"
            disabled={busy}
            value={creatingName}
            onChange={(e) => setCreatingName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") createAndAdd();
            }}
            placeholder="Album name (e.g. Bali Trip, Best Portraits)"
            className="w-full px-3 py-2 rounded-xl text-sm outline-none disabled:opacity-60"
            style={{
              backgroundColor: "var(--md-surface-high)",
              border: "1px solid var(--md-outline-variant)",
            }}
          />
          <div className="flex items-center gap-2">
            <input
              type="text"
              disabled={busy}
              value={creatingDesc}
              onChange={(e) => setCreatingDesc(e.target.value)}
              placeholder="Optional description..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs outline-none disabled:opacity-60"
              style={{
                backgroundColor: "var(--md-surface-high)",
                border: "1px solid var(--md-outline-variant)",
              }}
            />
            <button
              type="button"
              disabled={!creatingName.trim() || busy}
              onClick={createAndAdd}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
              style={{
                backgroundColor: "var(--md-primary)",
                color: "var(--md-on-primary)",
              }}
            >
              {busyTargetId === "create" && (
                <Icon name="progress_activity" size={14} className="animate-spin" />
              )}
              <span>{busyTargetId === "create" ? "Creating..." : "Create & Add"}</span>
            </button>
          </div>
        </div>

        {busy && (
          <div className="h-1.5 w-full rounded-full overflow-hidden ft-skeleton" />
        )}

        {/* Existing Soft Albums */}
        <div className="space-y-2">
          <div className="text-xs font-semibold" style={{ color: "var(--md-on-surface-variant)" }}>
            Existing Soft Albums
          </div>
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-2xl ft-skeleton" />
              ))}
            </div>
          ) : albums.length === 0 ? (
            <div className="text-xs py-4 text-center opacity-70">
              No soft albums yet. Create one above!
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {albums.map((alb) => {
                const isRowBusy = busyTargetId === alb.id;
                return (
                  <button
                    key={alb.id}
                    type="button"
                    disabled={busy}
                    onClick={() => addToExisting(alb)}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-2xl text-left cursor-pointer transition-colors hover:opacity-90 disabled:opacity-60"
                    style={{ backgroundColor: "var(--md-surface-container)" }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {alb.cover_photo_id ? (
                        <img
                          src={`/api/photo/${alb.cover_photo_id}?max_dim=120`}
                          alt=""
                          className="w-10 h-10 rounded-xl object-cover shrink-0"
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: "var(--md-surface-high)" }}
                        >
                          <Icon name="photo_album" size={18} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{alb.name}</div>
                        <div className="text-[11px]" style={{ color: "var(--md-on-surface-variant)" }}>
                          {alb.item_count} item(s)
                        </div>
                      </div>
                    </div>
                    <Icon
                      name={isRowBusy ? "progress_activity" : "add"}
                      size={18}
                      className={isRowBusy ? "animate-spin" : ""}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
