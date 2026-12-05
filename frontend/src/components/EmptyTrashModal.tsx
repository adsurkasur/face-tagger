import { useState } from "react";
import { motion } from "framer-motion";
import {
  MODAL_BACKDROP_TRANSITION,
  MODAL_PANEL_ANIMATE,
  MODAL_PANEL_EXIT,
  MODAL_PANEL_INITIAL,
  MODAL_PANEL_TRANSITION,
} from "../lib/motion";
import { Icon } from "./Icon";

interface EmptyTrashModalProps {
  stagedCount: number;
  softCount: number;
  stagedBytes: number;
  osTrashName: string;
  targetCount?: number;
  busy?: boolean;
  onConfirm: (permanentBypass: boolean) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function EmptyTrashModal({
  stagedCount,
  softCount,
  stagedBytes,
  osTrashName,
  targetCount,
  busy = false,
  onConfirm,
  onClose,
}: EmptyTrashModalProps) {
  const [permanentBypass, setPermanentBypass] = useState(false);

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
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full flex items-center justify-center bg-red-500/20 text-red-400 shrink-0">
              <Icon name="delete_forever" size={22} />
            </div>
            <div>
              <h3 className="text-lg font-semibold">
                {targetCount !== undefined
                  ? `Empty ${targetCount} Trashed Item(s)?`
                  : "Empty App Trash?"}
              </h3>
              <p className="text-xs" style={{ color: "var(--md-on-surface-variant)" }}>
                Here is exactly what will happen to your files:
              </p>
            </div>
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

        <div
          className="p-3.5 rounded-2xl text-xs space-y-2 leading-relaxed"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          {stagedCount > 0 && (
            <div className="flex items-start gap-2">
              <Icon
                name={permanentBypass ? "warning" : "recycling"}
                size={17}
                className={permanentBypass ? "text-red-400 shrink-0 mt-0.5" : "text-emerald-400 shrink-0 mt-0.5"}
              />
              <div>
                <strong>{stagedCount} staged file(s)</strong> ({formatBytes(stagedBytes)}) on disk
                {permanentBypass ? (
                  <>
                    {" "}
                    will be <strong className="text-red-400">PERMANENTLY ERASED</strong>{" "}
                    from disk immediately without going to {osTrashName}.
                  </>
                ) : (
                  <>
                    {" "}
                    will be sent to your <strong>{osTrashName}</strong> (via OS Trash). You can
                    still recover them from {osTrashName} until you empty your system trash.
                  </>
                )}
              </div>
            </div>
          )}

          {softCount > 0 && (
            <div className="flex items-start gap-2">
              <Icon name="database" size={17} className="text-sky-400 shrink-0 mt-0.5" />
              <div>
                <strong>{softCount} soft-trashed item(s)</strong> were never moved on disk
                (Read-Only Mode). Only their app index &amp; face entries will be removed; the
                original media files stay untouched on disk.
              </div>
            </div>
          )}
        </div>

        {stagedCount > 0 && (
          <label
            className="flex items-start gap-2.5 p-3 rounded-2xl text-xs cursor-pointer"
            style={{
              backgroundColor: permanentBypass
                ? "rgba(239, 68, 68, 0.14)"
                : "var(--md-surface-container)",
              border: permanentBypass
                ? "1px solid rgba(239, 68, 68, 0.45)"
                : "1px solid transparent",
            }}
          >
            <input
              type="checkbox"
              disabled={busy}
              checked={permanentBypass}
              onChange={(e) => setPermanentBypass(e.target.checked)}
              className="mt-0.5 accent-red-500 cursor-pointer disabled:cursor-not-allowed"
            />
            <span>
              <strong className={permanentBypass ? "text-red-400" : undefined}>
                Bypass {osTrashName} &amp; permanently delete
              </strong>
              <span className="block opacity-75 mt-0.5">
                Skip OS Trash and unlink staged files irreversibly to free space immediately.
              </span>
            </span>
          </label>
        )}

        {busy && (
          <div
            className="p-3 rounded-2xl space-y-2"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div className="flex items-center gap-2 text-xs font-medium">
              <Icon
                name="progress_activity"
                size={15}
                className="animate-spin shrink-0"
              />
              <span>
                {permanentBypass
                  ? "Permanently deleting staged files..."
                  : stagedCount > 0
                  ? `Sending files to ${osTrashName}...`
                  : "Removing items from app index..."}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden ft-skeleton" />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => !busy && onClose()}
            className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(permanentBypass)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
              permanentBypass
                ? "bg-red-600 hover:bg-red-500 text-white"
                : ""
            }`}
            style={
              !permanentBypass
                ? {
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }
                : undefined
            }
          >
            {busy && <Icon name="progress_activity" size={15} className="animate-spin" />}
            <span>
              {busy
                ? permanentBypass
                  ? "Deleting..."
                  : stagedCount > 0
                  ? "Sending..."
                  : "Removing..."
                : permanentBypass
                ? "Permanently Delete"
                : stagedCount > 0
                ? `Send to ${osTrashName}`
                : "Remove from App"}
            </span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
