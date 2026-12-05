import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import type { ClusterDetail, PhotoItem, ToastTone } from "../types";
import { Icon } from "./Icon";
import { PhotoTile } from "./PhotoTile";

interface PersonDetailViewProps {
  clusterId: number;
  existingNames: string[];
  onBack: () => void;
  onOpenPerson: (cid: number) => void;
  onOpenLightbox: (items: PhotoItem[], idx: number) => void;
  onFilterTogether: (labelA: string, labelB: string) => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (id: number, msg: string, tone: Exclude<ToastTone, "loading">, durationMs?: number) => void;
  onDataChanged: () => void;
}

export function PersonDetailView({
  clusterId,
  existingNames,
  onBack,
  onOpenPerson,
  onOpenLightbox,
  onFilterTogether,
  onNotify,
  onResolveToast,
  onDataChanged,
}: PersonDetailViewProps) {
  const [detail, setDetail] = useState<ClusterDetail | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [subTab, setSubTab] = useState<"photos" | "faces">("photos");
  const [saving, setSaving] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);

  async function refresh() {
    const d = await api.clusterDetail(clusterId);
    setDetail(d);
    setNameInput(d.label || "");
  }

  useEffect(() => {
    refresh().catch(() => onNotify("Failed to load person details", "error"));
  }, [clusterId]);

  async function saveName() {
    if (saving) return;
    setSaving(true);
    const tid = onNotify("Saving name & training prototype...", "loading");
    try {
      const res = await api.setClusterLabel(clusterId, nameInput, true);
      setSavedPulse(true);
      window.setTimeout(() => setSavedPulse(false), 1400);

      if (res.merged) {
        onResolveToast(
          tid,
          `Merged into "${res.label}" (${res.face_count ?? ""} faces)`,
          "success"
        );
        onDataChanged();
        onOpenPerson(res.cluster_id);
        return;
      }

      onResolveToast(
        tid,
        res.label ? `Saved name: ${res.label}` : "Cleared name",
        "success"
      );
      await refresh();
      onDataChanged();
    } catch {
      onResolveToast(tid, "Failed to save name", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleIgnore() {
    try {
      const res = await api.toggleClusterIgnore(clusterId);
      onNotify(res.ignored ? "Cluster hidden from People" : "Cluster restored", "info");
      await refresh();
      onDataChanged();
    } catch {
      onNotify("Failed to update visibility", "error");
    }
  }

  async function handleSetCover(faceId: number) {
    try {
      await api.setClusterCover(clusterId, faceId);
      onNotify("Updated cover portrait", "success");
      await refresh();
      onDataChanged();
    } catch {
      onNotify("Failed to update cover", "error");
    }
  }

  async function handleRemoveFace(faceId: number) {
    try {
      await api.reassignFace(faceId, -1);
      onNotify("Removed face & updated training anchors", "info");
      await refresh();
      onDataChanged();
    } catch {
      onNotify("Failed to remove face", "error");
    }
  }

  if (!detail) {
    return (
      <div className="px-4 md:px-8 py-12 text-sm flex items-center gap-2" style={{ color: "var(--md-on-surface-variant)" }}>
        <Icon name="progress_activity" size={18} className="animate-spin" />
        <span>Loading person details...</span>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-8 pb-28 md:pb-16">
      <datalist id="person-detail-existing-names">
        {existingNames.map((nm) => (
          <option key={nm} value={nm} />
        ))}
      </datalist>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium mb-5 cursor-pointer transition-transform active:scale-95"
        style={{
          backgroundColor: "var(--md-surface-container)",
          color: "var(--md-on-surface)",
        }}
      >
        <Icon name="arrow_back" size={17} />
        <span>All People</span>
      </button>

      {/* Person Hero Card */}
      <div
        className="rounded-3xl p-5 md:p-6 flex flex-wrap items-center justify-between gap-6 mb-7"
        style={{ backgroundColor: "var(--md-surface-container)" }}
      >
        <div className="flex items-center gap-5">
          <div
            className="w-24 h-24 rounded-3xl overflow-hidden shrink-0"
            style={{ backgroundColor: "var(--md-surface-high)" }}
          >
            {detail.cover_thumb ? (
              <img src={`/thumbs/${detail.cover_thumb}`} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Icon name="person" size={38} />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                list="person-detail-existing-names"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveName();
                }}
                placeholder={`Add name (#${detail.cluster_id})...`}
                className="text-lg sm:text-xl font-semibold bg-transparent border-b outline-none pb-1 min-w-0 w-full sm:w-auto sm:min-w-[200px]"
                style={{
                  borderColor: savedPulse ? "var(--md-primary)" : "var(--md-outline-variant)",
                  color: "var(--md-on-surface)",
                }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={saveName}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-75"
                style={{
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }}
              >
                <Icon
                  name={saving ? "progress_activity" : savedPulse ? "done_all" : "check"}
                  size={16}
                  className={saving ? "animate-spin" : ""}
                />
                <span>{saving ? "Saving..." : savedPulse ? "Saved!" : "Save"}</span>
              </button>
            </div>
            <div className="text-xs mt-2" style={{ color: "var(--md-on-surface-variant)" }}>
              Cluster #{detail.cluster_id} · {detail.photos.length} photos · {detail.faces.length} faces
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleIgnore}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: detail.ignored
              ? "var(--md-error-container)"
              : "var(--md-surface-high)",
            color: detail.ignored ? "var(--md-error)" : "var(--md-on-surface-variant)",
          }}
        >
          <Icon name={detail.ignored ? "visibility" : "visibility_off"} size={17} />
          <span>{detail.ignored ? "Unhide Person" : "Hide Cluster"}</span>
        </button>
      </div>

      {/* Often Photographed With */}
      {detail.cooccurrences.length > 0 && (
        <section className="mb-7">
          <h2 className="text-sm font-semibold mb-3" style={{ color: "var(--md-on-surface-variant)" }}>
            Often photographed with
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {detail.cooccurrences.map((co) => (
              <button
                key={co.cluster_id}
                type="button"
                onClick={() => {
                  if (detail.label && co.label) {
                    onFilterTogether(detail.label, co.label);
                  } else {
                    onOpenPerson(co.cluster_id);
                  }
                }}
                className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                style={{
                  backgroundColor: "var(--md-surface-container)",
                  color: "var(--md-on-surface)",
                }}
              >
                {co.cover_thumb && (
                  <img src={`/thumbs/${co.cover_thumb}`} alt="" className="w-6 h-6 rounded-full object-cover" />
                )}
                <span>{co.label || `Person #${co.cluster_id}`}</span>
                <span className="opacity-65">({co.shared_photos})</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Sliding Sub-tab Pill */}
      <div className="flex items-center justify-between mb-4">
        <div
          className="inline-flex p-1 rounded-full"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          {[
            { id: "photos" as const, label: `Photos (${detail.photos.length})` },
            { id: "faces" as const, label: `Clean Up Faces (${detail.faces.length})` },
          ].map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className="relative px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
              >
                {active && (
                  <motion.div
                    layoutId="person-subtab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full"
                    style={{ backgroundColor: "var(--md-secondary-container)" }}
                  />
                )}
                <span
                  className="relative z-10"
                  style={{
                    color: active
                      ? "var(--md-on-secondary-container)"
                      : "var(--md-on-surface-variant)",
                  }}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {subTab === "photos" ? (
          <motion.div
            key="sub-photos"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="flex flex-wrap gap-2"
          >
            {detail.photos.map((p, idx) => (
              <PhotoTile
                key={p.photo_id}
                item={p}
                showMetaOverlay
                onClick={() => onOpenLightbox(detail.photos, idx)}
              />
            ))}
            <div className="flex-[10]" />
          </motion.div>
        ) : (
          <motion.div
            key="sub-faces"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3"
          >
            <AnimatePresence>
              {detail.faces.map((f) => {
                const matchingPhotoIdx = detail.photos.findIndex((p) => p.photo_id === f.photo_id);
                return (
                  <motion.div
                    key={f.face_id}
                    layout
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-2xl p-2 flex flex-col gap-2"
                    style={{ backgroundColor: "var(--md-surface-container)" }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (matchingPhotoIdx >= 0) onOpenLightbox(detail.photos, matchingPhotoIdx);
                      }}
                      className="w-full aspect-square rounded-xl overflow-hidden cursor-pointer"
                    >
                      <img
                        src={`/thumbs/${f.thumb}`}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover hover:scale-105 transition-transform"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => handleSetCover(f.face_id)}
                        title="Set as avatar cover"
                        className="flex-1 py-1 rounded-lg text-[11px] font-medium cursor-pointer flex items-center justify-center gap-1"
                        style={{
                          backgroundColor: "var(--md-surface-high)",
                          color: "var(--md-primary)",
                        }}
                      >
                        <Icon name="star" size={14} />
                        <span>Cover</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFace(f.face_id)}
                        title="Remove wrong face from cluster"
                        className="p-1 rounded-lg cursor-pointer"
                        style={{
                          backgroundColor: "var(--md-error-container)",
                          color: "var(--md-error)",
                        }}
                      >
                        <Icon name="person_remove" size={14} />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
