import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { LabelSummary, Stats } from "../types";
import { Icon } from "./Icon";

interface TopSearchBarProps {
  query: string;
  searching?: boolean;
  onChangeQuery: (q: string) => void;
  selectedLabels: string[];
  onToggleLabel: (label: string) => void;
  onClearFilters: () => void;
  availableLabels: LabelSummary[];
  stats: Stats | null;
}

const SMART_HINTS = ["favorite", "video", "motion", "face", "2025", "2024"];

export function TopSearchBar({
  query,
  searching = false,
  onChangeQuery,
  selectedLabels,
  onToggleLabel,
  onClearFilters,
  availableLabels,
  stats,
}: TopSearchBarProps) {
  const [focused, setFocused] = useState(false);

  return (
    <header className="sticky top-0 z-30 pt-4 pb-3 px-4 md:px-8" style={{ backgroundColor: "var(--md-surface)" }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Material 3 Floating Pill Search Bar */}
        <div className="relative min-w-0 w-full sm:flex-1 max-w-2xl">
          <div
            className="flex items-center gap-3 h-12 px-4 rounded-full transition-shadow duration-200"
            style={{
              backgroundColor: "var(--md-surface-high)",
              boxShadow: focused ? "0 0 0 2px var(--md-primary)" : "none",
            }}
          >
            <Icon
              name={searching ? "progress_activity" : "search"}
              size={20}
              className={`shrink-0 ${searching ? "animate-spin" : ""}`}
            />
            <input
              type="text"
              value={query}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 180)}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder="Search people, dates (2025, Jan 2024, 2025-08), folders, video/favorite..."
              className="w-full bg-transparent outline-none text-sm"
              style={{ color: "var(--md-on-surface)" }}
            />
            <AnimatePresence>
              {(query || selectedLabels.length > 0) && (
                <motion.button
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  type="button"
                  onClick={onClearFilters}
                  className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ color: "var(--md-on-surface-variant)" }}
                  data-tooltip="Clear filters"
                >
                  <Icon name="close" size={18} />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* Quick Smart Filters & Person Chips Dropdown when focused */}
          <AnimatePresence>
            {focused && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                className="absolute left-0 right-0 mt-2 p-3.5 rounded-3xl shadow-xl z-40 space-y-3"
                style={{
                  backgroundColor: "var(--md-surface-highest)",
                  border: "1px solid var(--md-outline-variant)",
                }}
              >
                <div>
                  <div className="text-[11px] font-semibold mb-1.5 px-1" style={{ color: "var(--md-on-surface-variant)" }}>
                    Smart date &amp; media filters (combine with spaces)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SMART_HINTS.map((hint) => (
                      <button
                        key={hint}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const trimmed = query.trim();
                          if (trimmed.toLowerCase().includes(hint)) return;
                          onChangeQuery(trimmed ? `${trimmed} ${hint}` : hint);
                        }}
                        className="px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: "var(--md-surface-container)",
                          color: "var(--md-on-surface)",
                        }}
                      >
                        {hint}
                      </button>
                    ))}
                  </div>
                </div>

                {availableLabels.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold mb-1.5 px-1" style={{ color: "var(--md-on-surface-variant)" }}>
                      Filter by named people (combine multiple)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableLabels.map((lbl) => {
                        const active = selectedLabels.includes(lbl.label);
                        return (
                          <button
                            key={lbl.label}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              onToggleLabel(lbl.label);
                            }}
                            className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-transform active:scale-95"
                            style={{
                              backgroundColor: active
                                ? "var(--md-primary-container)"
                                : "var(--md-surface-container)",
                              color: active
                                ? "var(--md-on-primary-container)"
                                : "var(--md-on-surface)",
                            }}
                          >
                            {lbl.cover_thumb ? (
                              <img
                                src={`/thumbs/${lbl.cover_thumb}`}
                                alt=""
                                className="w-5 h-5 rounded-full object-cover"
                              />
                            ) : (
                              <Icon name="person" size={16} />
                            )}
                            <span>{lbl.label}</span>
                            <span className="opacity-70">{lbl.photo_count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Live Index Counter */}
        {stats && (
          <div
            className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface-variant)",
            }}
          >
            <Icon name="verified" size={16} />
            <span>
              {stats.photos.toLocaleString()} items · {stats.clusters} people
            </span>
          </div>
        )}
      </div>

      {/* Animated Active Filter Chips Bar */}
      <AnimatePresence>
        {selectedLabels.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="flex flex-wrap items-center gap-2 mt-2.5 overflow-hidden"
          >
            <span className="text-xs" style={{ color: "var(--md-on-surface-variant)" }}>
              Showing items with:
            </span>
            {selectedLabels.map((lbl) => (
              <motion.button
                key={lbl}
                layout
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.85, opacity: 0 }}
                transition={{ duration: 0.16 }}
                type="button"
                onClick={() => onToggleLabel(lbl)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: "var(--md-primary-container)",
                  color: "var(--md-on-primary-container)",
                }}
              >
                <span>{lbl}</span>
                <Icon name="close" size={14} />
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
