import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { ClusterItem, ToastTone } from "../types";
import { Icon } from "./Icon";
import { NameInput } from "./NameInput";

interface PeopleViewProps {
  clusters: ClusterItem[];
  loading?: boolean;
  showHidden: boolean;
  onToggleShowHidden: (val: boolean) => void;
  onOpenPerson: (clusterId: number) => void;
  onQuickLabel: (clusterId: number, label: string) => Promise<void>;
  onMerge: (sourceIds: number[], targetId: number, label?: string) => Promise<void>;
  onToggleIgnore: (clusterId: number) => Promise<void>;
  onMergeByName: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast?: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
  onSelectionCountChange?: (count: number) => void;
}

export function PeopleView({
  clusters,
  loading = false,
  showHidden,
  onToggleShowHidden,
  onOpenPerson,
  onQuickLabel,
  onMerge,
  onToggleIgnore,
  onMergeByName,
  onNotify,
  onResolveToast,
  onSelectionCountChange,
}: PeopleViewProps) {
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    onSelectionCountChange?.(selectMode ? selectedIds.length : 0);
  }, [selectMode, selectedIds.length, onSelectionCountChange]);
  const [merging, setMerging] = useState(false);
  const [hidingSelected, setHidingSelected] = useState(false);
  const [mergingByName, setMergingByName] = useState(false);
  const [editingCid, setEditingCid] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");
  const [savingCid, setSavingCid] = useState<number | null>(null);
  const [justSavedCid, setJustSavedCid] = useState<number | null>(null);

  const { named, unnamed, hidden, existingNames, hasDuplicateNames } = useMemo(() => {
    const n: ClusterItem[] = [];
    const u: ClusterItem[] = [];
    const h: ClusterItem[] = [];
    const nameSet = new Set<string>();
    const lowerCounts = new Map<string, number>();

    for (const c of clusters) {
      const clean = c.label?.trim() || "";
      if (clean) {
        nameSet.add(clean);
        const low = clean.toLowerCase();
        lowerCounts.set(low, (lowerCounts.get(low) ?? 0) + 1);
      }
      if (c.ignored) h.push(c);
      else if (clean) n.push(c);
      else u.push(c);
    }

    const dups = Array.from(lowerCounts.values()).some((cnt) => cnt > 1);
    return {
      named: n,
      unnamed: u,
      hidden: h,
      existingNames: Array.from(nameSet).sort((a, b) => a.localeCompare(b)),
      hasDuplicateNames: dups,
    };
  }, [clusters]);

  function startInlineEdit(c: ClusterItem) {
    if (selectMode || savingCid !== null) return;
    setEditingCid(c.cluster_id);
    setDraftName(c.label?.trim() || "");
  }

  async function commitInlineEdit(c: ClusterItem, overrideName?: string) {
    const clean = (overrideName !== undefined ? overrideName : draftName).trim();
    const prev = c.label?.trim() || "";
    if (clean === prev) {
      setEditingCid(null);
      return;
    }
    setSavingCid(c.cluster_id);
    try {
      await onQuickLabel(c.cluster_id, clean);
      setEditingCid(null);
      setJustSavedCid(c.cluster_id);
      window.setTimeout(() => setJustSavedCid((cur) => (cur === c.cluster_id ? null : cur)), 1400);
    } finally {
      setSavingCid(null);
    }
  }

  function toggleSelect(cid: number) {
    setSelectedIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  }

  async function handleMergeSelected() {
    if (selectedIds.length < 2) return;
    setMerging(true);
    try {
      const selectedItems = clusters.filter((c) => selectedIds.includes(c.cluster_id));
      const labeled = selectedItems.find((c) => c.label && c.label.trim());
      const target = labeled ?? selectedItems[0];
      const sources = selectedIds.filter((id) => id !== target.cluster_id);
      await onMerge(sources, target.cluster_id, target.label ?? undefined);
      setSelectedIds([]);
      setSelectMode(false);
    } catch {
      onNotify("Could not merge selected clusters", "error");
    } finally {
      setMerging(false);
    }
  }

  async function handleHideSelected() {
    if (selectedIds.length === 0 || merging || hidingSelected) return;
    setHidingSelected(true);
    const tid = onNotify(`Updating visibility for ${selectedIds.length} cluster(s)...`, "loading");
    try {
      for (const cid of selectedIds) {
        await onToggleIgnore(cid);
      }
      setSelectedIds([]);
      setSelectMode(false);
      onResolveToast?.(tid, "Updated cluster visibility", "success");
    } catch {
      onResolveToast?.(tid, "Failed to update cluster visibility", "error");
      if (!onResolveToast) onNotify("Failed to update cluster visibility", "error");
    } finally {
      setHidingSelected(false);
    }
  }

  async function handleRunMergeByName() {
    if (mergingByName) return;
    setMergingByName(true);
    try {
      await onMergeByName();
    } finally {
      setMergingByName(false);
    }
  }

  function renderAvatarCard(c: ClusterItem) {
    const isSelected = selectedIds.includes(c.cluster_id);
    const hasName = Boolean(c.label && c.label.trim());
    const isEditing = editingCid === c.cluster_id;
    const isSaving = savingCid === c.cluster_id;
    const isJustSaved = justSavedCid === c.cluster_id;

    return (
      <div
        key={c.cluster_id}
        className="group flex flex-col items-center text-center"
      >
        <button
          type="button"
          onClick={() => (selectMode ? toggleSelect(c.cluster_id) : onOpenPerson(c.cluster_id))}
          className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-[28px] overflow-hidden cursor-pointer transition-transform duration-200 hover:scale-[1.03] active:scale-95"
          style={{
            backgroundColor: "var(--md-surface-container)",
            outline: isSelected || isJustSaved
              ? "3px solid var(--md-primary)"
              : hasName
              ? "2px solid var(--md-primary-container)"
              : "none",
            outlineOffset: "3px",
          }}
        >
          {c.cover_thumb ? (
            <img
              src={`/thumbs/${c.cover_thumb}`}
              alt={c.label || `Person #${c.cluster_id}`}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Icon name="person" size={40} />
            </div>
          )}

          {selectMode && (
            <div
              className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center shadow"
              style={{
                backgroundColor: isSelected ? "var(--md-primary)" : "rgba(0,0,0,0.55)",
                color: isSelected ? "var(--md-on-primary)" : "#fff",
              }}
            >
              <Icon name={isSelected ? "check" : "radio_button_unchecked"} size={18} />
            </div>
          )}

          <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/65 text-white backdrop-blur-sm">
            {c.face_count}
          </span>
        </button>

        {/* Direct inline name editor when clicking "Add name #x" or existing name */}
        <div className="mt-2.5 w-full max-w-[144px] min-h-[28px] flex items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            {isEditing ? (
              <motion.form
                key="edit"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.14 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  commitInlineEdit(c);
                }}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full w-full"
                style={{
                  backgroundColor: "var(--md-surface-high)",
                  boxShadow: "0 0 0 2px var(--md-primary)",
                }}
              >
                <NameInput
                  compact
                  autoFocus
                  disabled={isSaving}
                  value={draftName}
                  onChange={setDraftName}
                  existingNames={existingNames}
                  placeholder="Name..."
                  className="flex-1 min-w-0"
                  inputClassName="bg-transparent text-xs font-medium text-[var(--md-on-surface)]"
                  onSubmit={(val) => commitInlineEdit(c, val)}
                  onCancel={() => setEditingCid(null)}
                />
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }}
                  data-tooltip="Save name"
                >
                  <Icon
                    name={isSaving ? "progress_activity" : "check"}
                    size={13}
                    className={isSaving ? "animate-spin" : ""}
                  />
                </button>
              </motion.form>
            ) : (
              <motion.button
                key="label"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                type="button"
                disabled={selectMode}
                onClick={() => startInlineEdit(c)}
                className="inline-flex items-center justify-center gap-1 max-w-full px-2 py-0.5 rounded-full text-sm font-medium transition-colors cursor-pointer hover:opacity-85 disabled:cursor-default"
                style={{
                  color: hasName ? "var(--md-on-surface)" : "var(--md-primary)",
                  backgroundColor: hasName ? "transparent" : "var(--md-surface-container)",
                }}
                data-tooltip={selectMode ? undefined : "Click to name directly"}
              >
                <span className="truncate">
                  {hasName ? c.label : `Add name #${c.cluster_id}`}
                </span>
                {!selectMode && (
                  <Icon
                    name="edit"
                    size={13}
                    className="opacity-0 group-hover:opacity-70 transition-opacity shrink-0"
                  />
                )}
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-8 pb-28 md:pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">People</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
            Click a photo to explore, or click any name pill to tag &amp; merge directly
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDuplicateNames && (
            <button
              type="button"
              disabled={mergingByName}
              onClick={handleRunMergeByName}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-65 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-tertiary-container)",
                color: "var(--md-on-tertiary-container)",
              }}
            >
              <Icon
                name={mergingByName ? "progress_activity" : "merge"}
                size={17}
                className={mergingByName ? "animate-spin" : ""}
              />
              <span>{mergingByName ? "Merging..." : "Merge Same Names"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingCid(null);
              setSelectMode(!selectMode);
              setSelectedIds([]);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: selectMode
                ? "var(--md-primary-container)"
                : "var(--md-surface-container)",
              color: selectMode
                ? "var(--md-on-primary-container)"
                : "var(--md-on-surface)",
            }}
          >
            <Icon name={selectMode ? "close" : "checklist"} size={18} />
            <span>{selectMode ? "Cancel Select" : "Select & Merge"}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleShowHidden(!showHidden)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: showHidden
                ? "var(--md-secondary-container)"
                : "var(--md-surface-container)",
              color: showHidden
                ? "var(--md-on-secondary-container)"
                : "var(--md-on-surface-variant)",
            }}
          >
            <Icon name={showHidden ? "visibility" : "visibility_off"} size={17} />
            <span>{showHidden ? "Hide Hidden" : "Show Hidden"}</span>
          </button>
        </div>
      </div>

      {loading && clusters.length === 0 ? (
        <div className="space-y-5">
          <div
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface-variant)",
            }}
          >
            <Icon name="progress_activity" size={15} className="animate-spin" />
            <span>Loading people...</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 sm:gap-6">
            {Array.from({ length: 14 }).map((_, idx) => (
              <div key={idx} className="flex flex-col items-center gap-2.5">
                <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-[28px] ft-skeleton" />
                <div className="h-4 w-20 rounded-full ft-skeleton" />
              </div>
            ))}
          </div>
        </div>
      ) : clusters.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center space-y-2"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="face" size={40} className="opacity-55 mx-auto" />
          <div className="text-base font-semibold">No face clusters found</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--md-on-surface-variant)" }}>
            Scan your media library and run clustering to discover people.
          </p>
        </div>
      ) : (
        <>
          {named.length > 0 && (
            <section className="mb-9">
              <h2 className="text-sm font-semibold mb-4" style={{ color: "var(--md-primary)" }}>
                Named ({named.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 sm:gap-6">
                {named.map(renderAvatarCard)}
              </div>
            </section>
          )}

          {unnamed.length > 0 && (
            <section className="mb-9">
              <h2 className="text-sm font-semibold mb-4" style={{ color: "var(--md-on-surface-variant)" }}>
                Needs a name ({unnamed.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 sm:gap-6">
                {unnamed.map(renderAvatarCard)}
              </div>
            </section>
          )}

          <AnimatePresence>
            {showHidden && hidden.length > 0 && (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 0.78, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="mb-9"
              >
                <h2 className="text-sm font-semibold mb-4" style={{ color: "var(--md-on-surface-variant)" }}>
                  Hidden ({hidden.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4 sm:gap-6">
                  {hidden.map(renderAvatarCard)}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </>
      )}

      <AnimatePresence>
        {selectMode && selectedIds.length > 0 && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full shadow-2xl max-w-[calc(100vw-1.5rem)]"
            style={{
              backgroundColor: "var(--md-surface-highest)",
              border: "1px solid var(--md-outline-variant)",
            }}
          >
            <span className="text-xs sm:text-sm font-semibold px-1">{selectedIds.length} selected</span>

            {selectedIds.length >= 2 && (
              <button
                type="button"
                disabled={merging}
                onClick={handleMergeSelected}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }}
              >
                <Icon
                  name={merging ? "progress_activity" : "merge"}
                  size={17}
                  className={merging ? "animate-spin" : ""}
                />
                <span>{merging ? "Merging..." : "Merge into 1"}</span>
              </button>
            )}

            <button
              type="button"
              disabled={merging || hidingSelected}
              onClick={handleHideSelected}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer disabled:opacity-65 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon
                name={hidingSelected ? "progress_activity" : "visibility_off"}
                size={17}
                className={hidingSelected ? "animate-spin" : ""}
              />
              <span>{hidingSelected ? "Updating..." : "Toggle Hide"}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              data-tooltip="Clear selection"
            >
              <Icon name="close" size={18} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
