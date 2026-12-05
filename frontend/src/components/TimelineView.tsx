import { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { MediaFilter, PhotoItem } from "../types";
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
  activeFolder: string;
  onClearFolder: () => void;
  onLoadMore: () => void;
  onOpenLightbox: (items: PhotoItem[], index: number) => void;
}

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
  activeFolder,
  onClearFolder,
  onLoadMore,
  onOpenLightbox,
}: TimelineViewProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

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
      const key = item.date_group || "Unknown Date";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push({ item, globalIdx: idx });
    });
    return Array.from(map.entries());
  }, [items]);

  const filterOptions: { val: MediaFilter; label: string; icon: string | null }[] = [
    { val: "all", label: "All", icon: null },
    { val: "faces", label: "Faces", icon: "face" },
    { val: "motion", label: "Motion", icon: "motion_photos_on" },
    { val: "videos", label: "Videos", icon: "movie" },
  ];

  return (
    <div className="px-4 md:px-8 pb-28 md:pb-16">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl font-semibold tracking-tight">Photos</h1>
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
                className="relative inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer"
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

      {/* Smooth Cross-Fading Timeline Container */}
      <AnimatePresence mode="wait">
        <motion.div
          key={filterKey}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: isFilterPending ? 0.35 : 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        >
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

          {/* Timeline Sections Grouped by Month */}
          <div className="flex flex-col gap-8">
            {grouped.map(([monthLabel, entries]) => (
              <section key={monthLabel}>
                <h2
                  className="text-sm font-semibold mb-3 sticky top-[72px] z-20 inline-block px-3.5 py-1 rounded-full"
                  style={{
                    backgroundColor: "var(--md-surface-container)",
                    color: "var(--md-on-surface)",
                  }}
                >
                  {monthLabel}
                </h2>

                <div className="flex flex-wrap gap-2">
                  {entries.map(({ item, globalIdx }) => (
                    <PhotoTile
                      key={item.photo_id}
                      item={item}
                      showMetaOverlay
                      onClick={() => onOpenLightbox(items, globalIdx)}
                    />
                  ))}
                  <div className="flex-[10]" />
                </div>
              </section>
            ))}
          </div>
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
            <Icon name="sync" size={16} />
            <span>Loading more... ({items.length} of {total})</span>
          </div>
        )}
      </div>
    </div>
  );
}
