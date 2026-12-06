import { AnimatePresence, motion } from "framer-motion";
import type { ToastItem, ToastTone } from "../types";
import { Icon } from "./Icon";

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

function getToneStyles(tone: ToastTone): {
  bg: string;
  fg: string;
  accent: string;
  icon: string;
} {
  switch (tone) {
    case "success":
      return {
        bg: "var(--md-primary-container)",
        fg: "var(--md-on-primary-container)",
        accent: "var(--md-primary)",
        icon: "check_circle",
      };
    case "error":
      return {
        bg: "var(--md-error-container)",
        fg: "var(--md-error)",
        accent: "var(--md-error)",
        icon: "error",
      };
    case "loading":
      return {
        bg: "var(--md-surface-highest)",
        fg: "var(--md-on-surface)",
        accent: "var(--md-primary)",
        icon: "progress_activity",
      };
    default:
      return {
        bg: "var(--md-secondary-container)",
        fg: "var(--md-on-secondary-container)",
        accent: "var(--md-primary)",
        icon: "info",
      };
  }
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-[70] flex flex-col items-end gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const style = getToneStyles(t.tone);
          const durationSec = (t.durationMs ?? 2800) / 1000;

          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              style={{
                backgroundColor: style.bg,
                color: style.fg,
                border: "1px solid var(--md-outline-variant)",
              }}
              className="pointer-events-auto relative overflow-hidden rounded-2xl px-3.5 py-2.5 shadow-2xl flex items-center gap-2.5 min-w-[210px] max-w-sm"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={t.tone}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.6, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  className="shrink-0 flex items-center justify-center"
                >
                  <Icon
                    name={style.icon}
                    size={18}
                    filled={t.tone === "success" || t.tone === "error"}
                    className={t.tone === "loading" ? "animate-spin" : ""}
                  />
                </motion.span>
              </AnimatePresence>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold leading-snug break-words">{t.message}</span>
                  {t.tone === "loading" && typeof t.progress === "number" && (
                    <span
                      className="mono text-[11px] font-semibold shrink-0"
                      style={{ color: style.accent }}
                    >
                      {Math.max(0, Math.min(100, Math.round(t.progress)))}%
                    </span>
                  )}
                </div>
                {t.detail && (
                  <div className="text-[11px] opacity-80 truncate">{t.detail}</div>
                )}
              </div>

              {t.tone !== "loading" && (
                <button
                  type="button"
                  onClick={() => onDismiss(t.id)}
                  className="w-6 h-6 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  aria-label="Dismiss notification"
                >
                  <Icon name="close" size={14} />
                </button>
              )}

              {/* Live progress bar for loading toasts */}
              {t.tone === "loading" && (
                typeof t.progress === "number" ? (
                  <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-black/15">
                    <div
                      className="h-full transition-[width] duration-200 ease-out"
                      style={{
                        width: `${Math.max(0, Math.min(100, t.progress))}%`,
                        backgroundColor: style.accent,
                      }}
                    />
                  </div>
                ) : (
                  <div className="absolute bottom-0 left-0 right-0 h-[2.5px] opacity-75 ft-skeleton" />
                )
              )}

              {/* Animated progress timer bar for auto-dismissing notifications */}
              {t.tone !== "loading" && (
                <motion.div
                  key={`${t.id}-${t.tone}-${t.message}`}
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: durationSec, ease: "linear" }}
                  style={{ backgroundColor: style.accent, transformOrigin: "left center" }}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] opacity-65"
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
