import { useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import {
  MODAL_BACKDROP_TRANSITION,
  MODAL_PANEL_ANIMATE,
  MODAL_PANEL_EXIT,
  MODAL_PANEL_INITIAL,
  MODAL_PANEL_TRANSITION,
} from "../lib/motion";
import type { LabelSummary, SmartMatchMode, ToastTone } from "../types";
import { Icon } from "./Icon";

interface CreateAlbumModalProps {
  kind: "soft" | "smart_person";
  labels: LabelSummary[];
  onClose: () => void;
  onCreated: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
}

export function CreateAlbumModal({
  kind,
  labels,
  onClose,
  onCreated,
  onNotify,
  onResolveToast,
}: CreateAlbumModalProps) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [matchMode, setMatchMode] = useState<SmartMatchMode>("any");
  const [busy, setBusy] = useState(false);

  function toggleLabel(lbl: string) {
    if (busy) return;
    setSelectedLabels((prev) => {
      const next = prev.includes(lbl) ? prev.filter((x) => x !== lbl) : [...prev, lbl];
      if (!name.trim() && next.length === 1) {
        setName(next[0]);
      }
      if (next.length < 2 && matchMode === "all") {
        setMatchMode("any");
      }
      return next;
    });
  }

  async function handleCreate() {
    const cleanName = name.trim();
    if (!cleanName || busy) return;
    if (kind === "smart_person" && selectedLabels.length === 0) {
      onNotify("Pick at least one person for a Smart Album", "info");
      return;
    }

    setBusy(true);
    const tid = onNotify(
      kind === "smart_person"
        ? `Creating Smart Album "${cleanName}" & matching gallery...`
        : `Creating Soft Album "${cleanName}"...`,
      "loading"
    );

    try {
      const res = await api.createAlbum({
        name: cleanName,
        description: desc.trim(),
        kind,
        include_labels: selectedLabels,
        match: matchMode,
      });
      await onCreated();
      onResolveToast(
        tid,
        kind === "smart_person"
          ? `Created Smart Album "${res.name}" (${res.item_count} matched item(s))`
          : `Created Soft Album "${res.name}"`,
        "success"
      );
      onClose();
    } catch {
      onResolveToast(tid, "Failed to create album", "error");
      setBusy(false);
    }
  }

  const personPhrase =
    selectedLabels.length > 0 ? selectedLabels.join(" & ") : "the selected person";

  const modeCards: {
    id: SmartMatchMode;
    icon: string;
    title: string;
    badge: string;
    desc: string;
    hidden?: boolean;
  }[] = [
    {
      id: "any",
      icon: "groups",
      title: "Inclusive — All appearances",
      badge: "Default",
      desc: `Includes every photo & video where ${personPhrase} appear(s), including group shots with other people.`,
    },
    {
      id: "only",
      icon: "person",
      title: "Exclusive — Solo / Selected only",
      badge: "Strict",
      desc: `Only photos & videos featuring ${personPhrase} alone — excludes shots that contain other detected faces.`,
    },
    {
      id: "all",
      icon: "diversity_3",
      title: "Together — Same frame",
      badge: `${selectedLabels.length} people`,
      desc: `Only photos & videos where all ${selectedLabels.length} selected people appear together in the same shot.`,
      hidden: selectedLabels.length < 2,
    },
  ];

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
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl p-5 shadow-2xl space-y-4"
        style={{
          backgroundColor: "var(--md-surface-high)",
          color: "var(--md-on-surface)",
          border: "1px solid var(--md-outline-variant)",
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              <Icon
                name={kind === "smart_person" ? "auto_awesome" : "photo_album"}
                size={20}
              />
            </div>
            <div>
              <h3 className="text-base font-semibold">
                {kind === "smart_person"
                  ? "New Smart Person Album"
                  : "New Soft Album"}
              </h3>
              <p className="text-xs" style={{ color: "var(--md-on-surface-variant)" }}>
                {kind === "smart_person"
                  ? "Auto-collects matching photos & videos without touching disk files."
                  : "Virtual album stored in SQLite; source files stay untouched."}
              </p>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            autoFocus
            disabled={busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
            placeholder="Album title..."
            className="px-3.5 py-2.5 rounded-2xl text-sm outline-none disabled:opacity-60"
            style={{
              backgroundColor: "var(--md-surface-container)",
              border: "1px solid var(--md-outline-variant)",
            }}
          />
          <input
            type="text"
            disabled={busy}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
            placeholder="Optional description..."
            className="px-3.5 py-2.5 rounded-2xl text-sm outline-none disabled:opacity-60"
            style={{
              backgroundColor: "var(--md-surface-container)",
              border: "1px solid var(--md-outline-variant)",
            }}
          />
        </div>

        {kind === "smart_person" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold">
                1. Pick People to Auto-Include
              </div>
              {labels.length === 0 ? (
                <div
                  className="p-3 rounded-2xl text-xs opacity-75"
                  style={{ backgroundColor: "var(--md-surface-container)" }}
                >
                  Name at least one person cluster in the People tab first.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pr-1">
                  {labels.map((l) => {
                    const active = selectedLabels.includes(l.label);
                    return (
                      <button
                        key={l.label}
                        type="button"
                        disabled={busy}
                        onClick={() => toggleLabel(l.label)}
                        className="inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all disabled:opacity-60"
                        style={{
                          backgroundColor: active
                            ? "var(--md-primary)"
                            : "var(--md-surface-container)",
                          color: active
                            ? "var(--md-on-primary)"
                            : "var(--md-on-surface)",
                        }}
                      >
                        {l.cover_thumb ? (
                          <img
                            src={`/thumbs/${l.cover_thumb}`}
                            alt=""
                            className="w-5 h-5 rounded-full object-cover"
                          />
                        ) : (
                          <Icon name="person" size={16} />
                        )}
                        <span>{l.label}</span>
                        <span className="opacity-70">({l.photo_count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">
                2. Matching Rule (Inclusive vs Exclusive)
              </div>
              <div className="space-y-2">
                {modeCards
                  .filter((c) => !c.hidden)
                  .map((card) => {
                    const active = matchMode === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={busy}
                        onClick={() => setMatchMode(card.id)}
                        className="w-full p-3 rounded-2xl text-left cursor-pointer transition-all disabled:opacity-60"
                        style={{
                          backgroundColor: active
                            ? "var(--md-primary-container)"
                            : "var(--md-surface-container)",
                          color: active
                            ? "var(--md-on-primary-container)"
                            : "var(--md-on-surface)",
                          border: active
                            ? "1px solid var(--md-primary)"
                            : "1px solid transparent",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            <Icon name={card.icon} size={17} />
                            <span>{card.title}</span>
                          </div>
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0"
                            style={{
                              backgroundColor: active
                                ? "var(--md-primary)"
                                : "var(--md-surface-high)",
                              color: active
                                ? "var(--md-on-primary)"
                                : "var(--md-on-surface-variant)",
                            }}
                          >
                            {card.badge}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-85 mt-1 leading-snug">
                          {card.desc}
                        </p>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {busy && (
          <div
            className="p-3 rounded-2xl space-y-2"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div className="flex items-center gap-2 text-xs font-medium">
              <Icon name="progress_activity" size={15} className="animate-spin shrink-0" />
              <span>
                {kind === "smart_person"
                  ? "Scanning gallery matches and building Smart Album..."
                  : "Creating Soft Album..."}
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
            disabled={!name.trim() || busy || (kind === "smart_person" && selectedLabels.length === 0)}
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--md-primary)",
              color: "var(--md-on-primary)",
            }}
          >
            {busy && <Icon name="progress_activity" size={15} className="animate-spin" />}
            <span>
              {busy
                ? kind === "smart_person"
                  ? "Matching..."
                  : "Creating..."
                : "Create Album"}
            </span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
