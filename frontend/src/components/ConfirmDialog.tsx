import { motion } from "framer-motion";
import {
  MODAL_BACKDROP_TRANSITION,
  MODAL_PANEL_ANIMATE,
  MODAL_PANEL_EXIT,
  MODAL_PANEL_INITIAL,
  MODAL_PANEL_TRANSITION,
} from "../lib/motion";
import { Icon } from "./Icon";

interface ConfirmDialogProps {
  title: string;
  description: string;
  note?: string;
  confirmLabel?: string;
  busyLabel?: string;
  cancelLabel?: string;
  icon?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  description,
  note,
  confirmLabel = "Confirm",
  busyLabel = "Working...",
  cancelLabel = "Cancel",
  icon = "help",
  tone = "primary",
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const isDanger = tone === "danger";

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
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                isDanger ? "bg-red-500/20 text-red-400" : ""
              }`}
              style={
                !isDanger
                  ? {
                      backgroundColor: "var(--md-primary-container)",
                      color: "var(--md-on-primary-container)",
                    }
                  : undefined
              }
            >
              <Icon name={icon} size={21} />
            </div>
            <div>
              <h3 className="text-base font-semibold leading-snug">{title}</h3>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => !busy && onClose()}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div
          className="p-3.5 rounded-2xl text-xs space-y-2 leading-relaxed"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <p>{description}</p>
          {note && (
            <div className="flex items-start gap-1.5 text-[11px] opacity-85 pt-1">
              <Icon name="verified_user" size={15} className="shrink-0 mt-0.5 text-emerald-400" />
              <span>{note}</span>
            </div>
          )}
        </div>

        {busy && (
          <div
            className="p-3 rounded-2xl space-y-2"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div className="flex items-center gap-2 text-xs font-medium">
              <Icon name="progress_activity" size={15} className="animate-spin shrink-0" />
              <span>{busyLabel}</span>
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
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
              isDanger ? "bg-red-600 hover:bg-red-500 text-white" : ""
            }`}
            style={
              !isDanger
                ? {
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }
                : undefined
            }
          >
            {busy && <Icon name="progress_activity" size={15} className="animate-spin" />}
            <span>{busy ? busyLabel : confirmLabel}</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
