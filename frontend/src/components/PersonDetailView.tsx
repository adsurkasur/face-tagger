import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import { useGallerySelection } from "../hooks/useGallerySelection";
import type { ClusterDetail, PhotoItem, ToastTone } from "../types";
import { BatchActionBar } from "./BatchActionBar";
import { Icon } from "./Icon";
import { NameInput } from "./NameInput";
import { PhotoTile } from "./PhotoTile";

interface PersonDetailViewProps {
  clusterId: number;
  existingNames: string[];
  lightboxOpen: boolean;
  onBack: () => void;
  onOpenPerson: (cid: number) => void;
  onOpenLightbox: (items: PhotoItem[], idx: number) => void;
  onFilterTogether: (labelA: string, labelB: string) => void;
  onToggleFavorite: (ids: number[], favorite: boolean) => void;
  onRequestAddToAlbum: (ids: number[]) => void;
  onRequestOrganize: (ids: number[]) => void;
  onRequestTrash: (ids: number[]) => void;
  onOpenAlbum?: (albumId: number) => void;
  onSelectionCountChange?: (count: number) => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (id: number, msg: string, tone: Exclude<ToastTone, "loading">, durationMs?: number) => void;
  onDataChanged: () => void;
}

export function PersonDetailView({
  clusterId,
  existingNames,
  lightboxOpen,
  onBack,
  onOpenPerson,
  onOpenLightbox,
  onFilterTogether,
  onToggleFavorite,
  onRequestAddToAlbum,
  onRequestOrganize,
  onRequestTrash,
  onOpenAlbum,
  onSelectionCountChange,
  onNotify,
  onResolveToast,
  onDataChanged,
}: PersonDetailViewProps) {
  const [detail, setDetail] = useState<ClusterDetail | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [subTab, setSubTab] = useState<"photos" | "faces">("photos");
  const [saving, setSaving] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);
  const [creatingSmartAlbum, setCreatingSmartAlbum] = useState(false);
  const [togglingIgnore, setTogglingIgnore] = useState(false);
  const [busyFaceId, setBusyFaceId] = useState<number | null>(null);

  const photos = detail?.photos ?? [];
  const selection = useGallerySelection({
    items: photos,
    disabled: lightboxOpen || subTab !== "photos",
    onOpenItem: (idx) => onOpenLightbox(photos, idx),
    onShortcutFavorite: (ids) => {
      const sel = photos.filter((p) => ids.includes(p.photo_id));
      const allFav = sel.length > 0 && sel.every((p) => Boolean(p.is_favorite));
      onToggleFavorite(ids, !allFav);
    },
    onShortcutAlbum: onRequestAddToAlbum,
    onShortcutTrash: onRequestTrash,
  });

  useEffect(() => {
    onSelectionCountChange?.(subTab === "photos" ? selection.selectedCount : 0);
  }, [subTab, selection.selectedCount, onSelectionCountChange]);

  async function refresh() {
    const d = await api.clusterDetail(clusterId);
    setDetail(d);
    setNameInput(d.label || "");
  }

  useEffect(() => {
    refresh().catch(() => onNotify("Failed to load person details", "error"));
  }, [clusterId]);

  async function saveName(overrideVal?: string) {
    if (saving) return;
    const nextVal = overrideVal !== undefined ? overrideVal : nameInput;
    setSaving(true);
    const tid = onNotify("Saving name & training prototype...", "loading");
    try {
      const res = await api.setClusterLabel(clusterId, nextVal, true);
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
    if (togglingIgnore) return;
    setTogglingIgnore(true);
    const tid = onNotify(
      detail?.ignored ? "Restoring person cluster..." : "Hiding person cluster...",
      "loading"
    );
    try {
      const res = await api.toggleClusterIgnore(clusterId);
      await refresh();
      onDataChanged();
      onResolveToast(
        tid,
        res.ignored ? "Cluster hidden from People" : "Cluster restored",
        "info"
      );
    } catch {
      onResolveToast(tid, "Failed to update visibility", "error");
    } finally {
      setTogglingIgnore(false);
    }
  }

  async function handleSetCover(faceId: number) {
    if (busyFaceId !== null) return;
    setBusyFaceId(faceId);
    const tid = onNotify("Updating avatar cover...", "loading");
    try {
      await api.setClusterCover(clusterId, faceId);
      await refresh();
      onDataChanged();
      onResolveToast(tid, "Updated cover portrait", "success");
    } catch {
      onResolveToast(tid, "Failed to update cover", "error");
    } finally {
      setBusyFaceId(null);
    }
  }

  async function handleRemoveFace(faceId: number) {
    if (busyFaceId !== null) return;
    setBusyFaceId(faceId);
    const tid = onNotify("Removing face & updating training anchors...", "loading");
    try {
      await api.reassignFace(faceId, -1);
      await refresh();
      onDataChanged();
      onResolveToast(tid, "Removed face & updated training anchors", "info");
    } catch {
      onResolveToast(tid, "Failed to remove face", "error");
    } finally {
      setBusyFaceId(null);
    }
  }

  async function handleCreateSmartAlbum() {
    const label = detail?.label?.trim();
    if (!label) {
      onNotify("Please name this person first before creating a Smart Album", "info");
      return;
    }
    if (creatingSmartAlbum) return;
    setCreatingSmartAlbum(true);
    const tid = onNotify(`Creating Smart Album "${label}"...`, "loading");
    try {
      const res = await api.createAlbum({
        name: label,
        kind: "smart_person",
        include_labels: [label],
        match: "any",
      });
      onDataChanged();
      onResolveToast(
        tid,
        `Smart Album "${res.name}" ready (${res.item_count} items)`,
        "success"
      );
      onOpenAlbum?.(res.id);
    } catch {
      onResolveToast(tid, "Failed to create Smart Album", "error");
    } finally {
      setCreatingSmartAlbum(false);
    }
  }

  if (!detail) {
    return (
      <div className="px-4 md:px-8 pb-20 space-y-6">
        <div
          className="rounded-3xl p-5 flex items-center gap-5"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <div className="w-24 h-24 rounded-3xl shrink-0 ft-skeleton" />
          <div className="flex-1 space-y-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium" style={{ color: "var(--md-on-surface-variant)" }}>
              <Icon name="progress_activity" size={15} className="animate-spin" />
              <span>Loading person details...</span>
            </div>
            <div className="h-6 w-48 rounded-full ft-skeleton" />
            <div className="h-3.5 w-36 rounded-full ft-skeleton" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="w-36 sm:w-44 h-36 sm:h-44 rounded-xl ft-skeleton" />
          ))}
        </div>
      </div>
    );
  }

  const selectedItems = photos.filter((p) => selection.selectedSet.has(p.photo_id));
  const allSelectedFav =
    selectedItems.length > 0 && selectedItems.every((p) => Boolean(p.is_favorite));

  return (
    <div className="px-4 md:px-8 pb-32 md:pb-20">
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
              <NameInput
                value={nameInput}
                onChange={setNameInput}
                existingNames={existingNames}
                disabled={saving}
                placeholder={`Add name (#${detail.cluster_id})...`}
                className="min-w-0 w-full sm:w-auto sm:min-w-[220px]"
                inputClassName="text-lg sm:text-xl font-semibold bg-transparent border-b pb-1"
                onSubmit={(val) => saveName(val)}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => saveName()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-75"
                style={{
                  backgroundColor: savedPulse ? "var(--md-tertiary-container)" : "var(--md-primary)",
                  color: savedPulse ? "var(--md-on-tertiary-container)" : "var(--md-on-primary)",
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

        <div className="flex items-center gap-2 flex-wrap">
          {detail.label?.trim() && (
            <button
              type="button"
              disabled={creatingSmartAlbum}
              onClick={handleCreateSmartAlbum}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
              data-tooltip="Create an auto-updating Smart Album for this person"
            >
              <Icon
                name={creatingSmartAlbum ? "progress_activity" : "auto_awesome"}
                size={16}
                className={creatingSmartAlbum ? "animate-spin" : ""}
              />
              <span>{creatingSmartAlbum ? "Creating..." : "Smart Album"}</span>
            </button>
          )}
          <button
            type="button"
            disabled={togglingIgnore}
            onClick={handleToggleIgnore}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-65 disabled:cursor-wait"
            style={{
              backgroundColor: detail.ignored
                ? "var(--md-error-container)"
                : "var(--md-surface-high)",
              color: detail.ignored ? "var(--md-error)" : "var(--md-on-surface-variant)",
            }}
          >
            <Icon
              name={
                togglingIgnore
                  ? "progress_activity"
                  : detail.ignored
                  ? "visibility"
                  : "visibility_off"
              }
              size={17}
              className={togglingIgnore ? "animate-spin" : ""}
            />
            <span>
              {togglingIgnore
                ? "Updating..."
                : detail.ignored
                ? "Unhide Person"
                : "Hide Cluster"}
            </span>
          </button>
        </div>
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
            { id: "photos" as const, label: `Gallery (${detail.photos.length})` },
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
            className={`flex flex-wrap gap-2 ${
              selection.isPainting ? "cursor-crosshair select-none" : ""
            }`}
          >
            {detail.photos.map((p, idx) => (
              <PhotoTile
                key={p.photo_id}
                item={p}
                index={idx}
                selected={selection.selectedSet.has(p.photo_id)}
                selectionMode={selection.selectionMode}
                showMetaOverlay
                onClick={(e) => selection.handleTileClick(idx, e)}
                onToggleSelect={(e) => selection.toggleIndex(idx, e.shiftKey)}
                onPointerDownTile={(e) => selection.handlePointerDownTile(idx, e)}
                onToggleFavorite={() => onToggleFavorite([p.photo_id], !p.is_favorite)}
              />
            ))}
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
                      className="block shrink-0 w-full aspect-square rounded-xl overflow-hidden cursor-pointer"
                    >
                      <img
                        src={`/thumbs/${f.thumb}`}
                        alt=""
                        loading="lazy"
                        className="block w-full h-full object-cover object-center hover:scale-105 transition-transform"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        disabled={busyFaceId !== null}
                        onClick={() => handleSetCover(f.face_id)}
                        data-tooltip="Set as avatar cover"
                        className="flex-1 py-1 rounded-lg text-[11px] font-medium cursor-pointer flex items-center justify-center gap-1 disabled:opacity-55"
                        style={{
                          backgroundColor: "var(--md-surface-high)",
                          color: "var(--md-primary)",
                        }}
                      >
                        <Icon
                          name={busyFaceId === f.face_id ? "progress_activity" : "star"}
                          size={14}
                          className={busyFaceId === f.face_id ? "animate-spin" : ""}
                        />
                        <span>Cover</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyFaceId !== null}
                        onClick={() => handleRemoveFace(f.face_id)}
                        data-tooltip="Remove wrong face from cluster"
                        className="p-1 rounded-lg cursor-pointer disabled:opacity-55"
                        style={{
                          backgroundColor: "var(--md-error-container)",
                          color: "var(--md-error)",
                        }}
                      >
                        <Icon
                          name={busyFaceId === f.face_id ? "progress_activity" : "person_remove"}
                          size={14}
                          className={busyFaceId === f.face_id ? "animate-spin" : ""}
                        />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {subTab === "photos" && (
        <BatchActionBar
          selectedCount={selection.selectedCount}
          totalCount={photos.length}
          allSelectedFavorited={allSelectedFav}
          onSelectAll={selection.selectAll}
          onClear={selection.clearSelection}
          onFavorite={(fav) => onToggleFavorite(selection.selectedIds, fav)}
          onAddToAlbum={() => onRequestAddToAlbum(selection.selectedIds)}
          onOrganize={() => onRequestOrganize(selection.selectedIds)}
          onTrash={() => onRequestTrash(selection.selectedIds)}
        />
      )}
    </div>
  );
}
