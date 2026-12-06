import { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useGallerySelection } from "../hooks/useGallerySelection";
import type { MediaFilter, PhotoItem, TimelineZoom } from "../types";
import { BatchActionBar } from "./BatchActionBar";
import { Icon } from "./Icon";
import { PhotoTile } from "./PhotoTile";

interface TimelineViewProps {
  items: PhotoItem[];
  total: number;
  page: number;
  pages: number;
  loading: boolean;
  filterKey: string;
  isFilterPending: boolean;
  mediaFilter: MediaFilter;
  onChangeMediaFilter: (val: MediaFilter) => void;
  zoom: TimelineZoom;
  onChangeZoom: (z: TimelineZoom) => void;
  activeFolder: string;
  onClearFolder: () => void;
  onLoadMore: () => void;
  lightboxOpen: boolean;
  onOpenLightbox: (items: PhotoItem[], index: number) => void;
  onToggleFavorite: (ids: number[], favorite: boolean) => void;
  onRequestAddToAlbum: (ids: number[]) => void;
  onRequestOrganize: (ids: number[]) => void;
  onRequestTrash: (ids: number[]) => void;
  onSelectionCountChange?: (count: number) => void;
}

const ZOOM_ORDER: TimelineZoom[] = ["year", "month", "day"];

export function TimelineView({
  items,
  total,
  page,
  pages,
  loading,
  filterKey,
  isFilterPending,
  mediaFilter,
  onChangeMediaFilter,
  zoom,
  onChangeZoom,
  activeFolder,
  onClearFolder,
  onLoadMore,
  lightboxOpen,
  onOpenLightbox,
  onToggleFavorite,
  onRequestAddToAlbum,
  onRequestOrganize,
  onRequestTrash,
  onSelectionCountChange,
}: TimelineViewProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const zoomCooldownRef = useRef<number>(0);
  const prevZoomIdxRef = useRef<number>(ZOOM_ORDER.indexOf(zoom));
  const curZoomIdx = ZOOM_ORDER.indexOf(zoom);
  const zoomDirection = curZoomIdx - prevZoomIdxRef.current;

  useEffect(() => {
    prevZoomIdxRef.current = curZoomIdx;
  }, [curZoomIdx]);

  const selection = useGallerySelection({
    items,
    disabled: lightboxOpen,
    onOpenItem: (idx) => onOpenLightbox(items, idx),
    onShortcutFavorite: (ids) => {
      const sel = items.filter((p) => ids.includes(p.photo_id));
      const allFav = sel.length > 0 && sel.every((p) => Boolean(p.is_favorite));
      onToggleFavorite(ids, !allFav);
    },
    onShortcutAlbum: onRequestAddToAlbum,
    onShortcutTrash: onRequestTrash,
  });

  useEffect(() => {
    onSelectionCountChange?.(selection.selectedCount);
  }, [selection.selectedCount, onSelectionCountChange]);

  // Ctrl + Wheel / trackpad pinch zoom steps smoothly Year <-> Month <-> Day
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (!e.ctrlKey || lightboxOpen) return;
      e.preventDefault();
      const now = Date.now();
      if (now - zoomCooldownRef.current < 260) return;
      const curIdx = ZOOM_ORDER.indexOf(zoom);
      if (e.deltaY < 0 && curIdx < ZOOM_ORDER.length - 1) {
        zoomCooldownRef.current = now;
        onChangeZoom(ZOOM_ORDER[curIdx + 1]);
      } else if (e.deltaY > 0 && curIdx > 0) {
        zoomCooldownRef.current = now;
        onChangeZoom(ZOOM_ORDER[curIdx - 1]);
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom, onChangeZoom, lightboxOpen]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || page >= pages || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loading && page < pages) {
          onLoadMore();
        }
      },
      { rootMargin: "600px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [page, pages, loading, onLoadMore]);

  const grouped = useMemo(() => {
    const map = new Map<string, { item: PhotoItem; globalIdx: number }[]>();
    items.forEach((item, idx) => {
      const key =
        zoom === "day"
          ? item.day_group || item.date_group || "Unknown Date"
          : zoom === "year"
          ? item.year_group || "Unknown"
          : item.date_group || "Unknown Date";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push({ item, globalIdx: idx });
    });
    return Array.from(map.entries());
  }, [items, zoom]);

  const filterOptions: { val: MediaFilter; label: string; icon: string | null }[] = [
    { val: "all", label: "All", icon: null },
    { val: "favorites", label: "Favorites", icon: "star" },
    { val: "faces", label: "Faces", icon: "face" },
    { val: "motion", label: "Motion", icon: "motion_photos_on" },
    { val: "videos", label: "Videos", icon: "movie" },
  ];

  const zoomOptions: { val: TimelineZoom; label: string }[] = [
    { val: "day", label: "Day" },
    { val: "month", label: "Month" },
    { val: "year", label: "Year" },
  ];

  const zoomClass =
    zoom === "day" ? "ft-zoom-day" : zoom === "year" ? "ft-zoom-year" : "";

  const selectedItems = items.filter((p) => selection.selectedSet.has(p.photo_id));
  const allSelectedFav =
    selectedItems.length > 0 && selectedItems.every((p) => Boolean(p.is_favorite));

  return (
    <div ref={gridContainerRef} className="px-4 md:px-8 pb-32 md:pb-20">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl font-semibold tracking-tight">Gallery</h1>
          <span className="text-sm" style={{ color: "var(--md-on-surface-variant)" }}>
            {total.toLocaleString()} items
          </span>
          <AnimatePresence>
            {activeFolder && (
              <motion.button
                initial={{ scale: 0.86, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.86, opacity: 0 }}
                transition={{ duration: 0.16 }}
                type="button"
                onClick={onClearFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: "var(--md-tertiary-container)",
                  color: "var(--md-on-tertiary-container)",
                }}
              >
                <Icon name="folder_open" size={15} />
                <span>{activeFolder.split(/[\\/]/).filter(Boolean).pop() || activeFolder}</span>
                <Icon name="close" size={14} />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {/* Google Photos-style Smooth Day / Month / Year Zoom Switcher */}
          <div
            className="inline-flex items-center p-1 rounded-full gap-0.5"
            style={{ backgroundColor: "var(--md-surface-container)" }}
            data-tooltip="Gallery Zoom (Ctrl + Scroll over grid)"
          >
            <button
              type="button"
              disabled={curZoomIdx === 0}
              onClick={() => curZoomIdx > 0 && onChangeZoom(ZOOM_ORDER[curZoomIdx - 1])}
              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{ color: "var(--md-on-surface-variant)" }}
              data-tooltip="Zoom out"
              aria-label="Zoom out gallery"
            >
              <Icon name="remove" size={15} />
            </button>
            {zoomOptions.map((z) => {
              const active = zoom === z.val;
              return (
                <button
                  key={z.val}
                  type="button"
                  onClick={() => onChangeZoom(z.val)}
                  className="relative px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                >
                  {active && (
                    <motion.div
                      layoutId="timeline-zoom-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full"
                      style={{ backgroundColor: "var(--md-primary-container)" }}
                    />
                  )}
                  <span
                    className="relative z-10"
                    style={{
                      color: active
                        ? "var(--md-on-primary-container)"
                        : "var(--md-on-surface-variant)",
                    }}
                  >
                    {z.label}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              disabled={curZoomIdx === ZOOM_ORDER.length - 1}
              onClick={() =>
                curZoomIdx < ZOOM_ORDER.length - 1 && onChangeZoom(ZOOM_ORDER[curZoomIdx + 1])
              }
              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{ color: "var(--md-on-surface-variant)" }}
              data-tooltip="Zoom in"
              aria-label="Zoom in gallery"
            >
              <Icon name="add" size={15} />
            </button>
          </div>

          {/* M3 Sliding Segmented Media Filter */}
          <div
            className="inline-flex p-1 rounded-full max-w-full overflow-x-auto"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            {filterOptions.map((opt) => {
              const active = mediaFilter === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => onChangeMediaFilter(opt.val)}
                  className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer shrink-0"
                >
                  {active && (
                    <motion.div
                      layoutId="faces-filter-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full"
                      style={{ backgroundColor: "var(--md-secondary-container)" }}
                    />
                  )}
                  <span
                    className="relative z-10 inline-flex items-center gap-1.5"
                    style={{
                      color: active
                        ? "var(--md-on-secondary-container)"
                        : "var(--md-on-surface-variant)",
                    }}
                  >
                    {opt.icon && <Icon name={opt.icon} size={15} filled={active} />}
                    <span>{opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sleek progress strip whenever filters/search reload */}
      <AnimatePresence>
        {isFilterPending && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="h-1 w-full rounded-full overflow-hidden mb-3 ft-skeleton"
          />
        )}
      </AnimatePresence>

      {/* Smooth Cross-Fading Gallery Container (zoom stays mounted so tiles smoothly animate width) */}
      <AnimatePresence mode="wait">
        <motion.div
          key={filterKey}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: isFilterPending ? 0.35 : 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        >
          {/* Initial Loading Skeleton State */}
          {loading && items.length === 0 && (
            <div className="space-y-4">
              <div
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium"
                style={{
                  backgroundColor: "var(--md-surface-container)",
                  color: "var(--md-on-surface-variant)",
                }}
              >
                <Icon name="progress_activity" size={15} className="animate-spin" />
                <span>Loading gallery...</span>
              </div>
              <div className="h-7 w-28 rounded-full ft-skeleton" />
              <div className="flex flex-wrap gap-2">
                {[1.33, 0.75, 1.5, 1.0, 0.8, 1.33, 1.77, 0.75, 1.33, 1.25, 0.75, 1.5, 1.33, 0.85, 1.6, 1.0, 1.33, 0.75].map(
                  (ratio, i) => (
                    <div
                      key={i}
                      className="ft-tile rounded-xl ft-skeleton"
                      style={{ "--tile-ratio": ratio } as React.CSSProperties}
                    />
                  )
                )}
              </div>
            </div>
          )}

          {/* Empty State */}
          {!loading && items.length === 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-3xl p-10 text-center flex flex-col items-center gap-3"
              style={{ backgroundColor: "var(--md-surface-container)" }}
            >
              <Icon name="photo_library" size={40} />
              <div className="text-base font-medium">No items match the current filter</div>
              <p className="text-sm max-w-md" style={{ color: "var(--md-on-surface-variant)" }}>
                Try clearing your search query or switching back to All.
              </p>
            </motion.div>
          )}

          {/* Gallery Sections Grouped by Zoom Granularity */}
          <motion.div
            key={`zoom-pulse-${zoom}`}
            initial={{
              scale: zoomDirection > 0 ? 0.98 : zoomDirection < 0 ? 1.02 : 1,
              opacity: zoomDirection === 0 ? 1 : 0.92,
            }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
            className={`origin-top flex flex-col ${zoom === "year" ? "gap-5" : "gap-8"} ${zoomClass} ${
              selection.isPainting ? "cursor-crosshair select-none" : ""
            }`}
          >
            {grouped.map(([groupLabel, entries]) => (
              <section key={groupLabel}>
                <h2
                  className="text-sm font-semibold mb-3 sticky top-[72px] z-20 inline-block px-3.5 py-1 rounded-full"
                  style={{
                    backgroundColor: "var(--md-surface-container)",
                    color: "var(--md-on-surface)",
                  }}
                >
                  {groupLabel}
                </h2>

                <div className={`flex flex-wrap ${zoom === "year" ? "gap-1.5" : "gap-2"}`}>
                  {entries.map(({ item, globalIdx }) => (
                    <PhotoTile
                      key={item.photo_id}
                      item={item}
                      index={globalIdx}
                      selected={selection.selectedSet.has(item.photo_id)}
                      selectionMode={selection.selectionMode}
                      showMetaOverlay={zoom !== "year"}
                      onClick={(e) => selection.handleTileClick(globalIdx, e)}
                      onToggleSelect={(e) => selection.toggleIndex(globalIdx, e.shiftKey)}
                      onPointerDownTile={(e) => selection.handlePointerDownTile(globalIdx, e)}
                      onToggleFavorite={() => onToggleFavorite([item.photo_id], !item.is_favorite)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </motion.div>
        </motion.div>
      </AnimatePresence>

      {/* Automatic Infinite Scroll Sentinel */}
      <div ref={sentinelRef} className="h-12 flex items-center justify-center mt-6">
        {loading && page < pages && (
          <div
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-medium"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface-variant)",
            }}
          >
            <Icon name="progress_activity" size={16} className="animate-spin" />
            <span>Loading more... ({items.length} of {total})</span>
          </div>
        )}
      </div>

      <BatchActionBar
        selectedCount={selection.selectedCount}
        totalCount={items.length}
        allSelectedFavorited={allSelectedFav}
        onSelectAll={selection.selectAll}
        onClear={selection.clearSelection}
        onFavorite={(fav) => onToggleFavorite(selection.selectedIds, fav)}
        onAddToAlbum={() => onRequestAddToAlbum(selection.selectedIds)}
        onOrganize={() => onRequestOrganize(selection.selectedIds)}
        onTrash={() => onRequestTrash(selection.selectedIds)}
      />
    </div>
  );
}
