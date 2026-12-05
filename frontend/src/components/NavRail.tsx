import { motion } from "framer-motion";
import type { NavTab } from "../types";
import { Icon } from "./Icon";

interface NavRailProps {
  activeTab: NavTab;
  trashCount?: number;
  onSelectTab: (tab: NavTab) => void;
}

const PRIMARY_ITEMS: { id: NavTab; label: string; icon: string }[] = [
  { id: "photos", label: "Gallery", icon: "photo_library" },
  { id: "people", label: "People", icon: "face" },
  { id: "albums", label: "Albums", icon: "photo_album" },
  { id: "folders", label: "Folders", icon: "folder" },
];

const FOOTER_ITEMS: { id: NavTab; label: string; icon: string }[] = [
  { id: "trash", label: "Trash", icon: "delete" },
  { id: "tools", label: "Settings", icon: "settings" },
];

const ALL_MOBILE_ITEMS = [...PRIMARY_ITEMS, ...FOOTER_ITEMS];

export function NavRail({ activeTab, trashCount = 0, onSelectTab }: NavRailProps) {
  function renderRailButton(item: { id: NavTab; label: string; icon: string }) {
    const active = activeTab === item.id;
    const showBadge = item.id === "trash" && trashCount > 0;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        className="group flex flex-col items-center gap-1 w-full cursor-pointer py-1 focus:outline-none"
      >
        <div className="relative w-14 h-8 flex items-center justify-center rounded-full">
          {active && (
            <motion.div
              layoutId="nav-pill"
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
              className="absolute inset-0 rounded-full"
              style={{ backgroundColor: "var(--md-secondary-container)" }}
            />
          )}
          <span
            className="relative z-10 flex items-center justify-center transition-colors duration-150"
            style={{
              color: active
                ? "var(--md-on-secondary-container)"
                : "var(--md-on-surface-variant)",
            }}
          >
            <Icon name={item.icon} filled={active} size={22} />
          </span>
          {showBadge && (
            <span
              className="absolute -top-0.5 right-2 z-20 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
              style={{
                backgroundColor: "var(--md-primary)",
                color: "var(--md-on-primary)",
              }}
            >
              {trashCount > 99 ? "99+" : trashCount}
            </span>
          )}
        </div>
        <span
          className="text-[11px] font-medium tracking-tight transition-colors duration-150"
          style={{
            color: active ? "var(--md-on-surface)" : "var(--md-on-surface-variant)",
          }}
        >
          {item.label}
        </span>
      </button>
    );
  }

  return (
    <>
      {/* Desktop Material 3 Navigation Rail */}
      <aside
        className="hidden md:flex flex-col items-center justify-between w-20 shrink-0 py-6 select-none sticky top-0 h-screen"
        style={{
          backgroundColor: "var(--md-surface-low)",
          borderRight: "1px solid var(--md-outline-variant)",
        }}
      >
        <nav className="flex flex-col items-center gap-2.5 w-full px-2" aria-label="Primary">
          {PRIMARY_ITEMS.map(renderRailButton)}
        </nav>

        <nav className="flex flex-col items-center gap-2.5 w-full px-2" aria-label="Library & Settings">
          {FOOTER_ITEMS.map(renderRailButton)}
        </nav>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-around py-1.5 px-1"
        style={{
          backgroundColor: "var(--md-surface-container)",
          borderTop: "1px solid var(--md-outline-variant)",
        }}
        aria-label="Mobile navigation"
      >
        {ALL_MOBILE_ITEMS.map((item) => {
          const active = activeTab === item.id;
          const showBadge = item.id === "trash" && trashCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-2xl cursor-pointer min-w-0"
              style={{
                color: active ? "var(--md-on-secondary-container)" : "var(--md-on-surface-variant)",
              }}
            >
              {active && (
                <motion.div
                  layoutId="mobile-nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-2xl"
                  style={{ backgroundColor: "var(--md-secondary-container)" }}
                />
              )}
              <span className="relative z-10 flex flex-col items-center gap-0.5">
                <Icon name={item.icon} filled={active} size={20} />
                <span className="text-[10px] font-medium truncate">{item.label}</span>
              </span>
              {showBadge && (
                <span
                  className="absolute top-0.5 right-1 z-20 min-w-[14px] h-3.5 px-1 rounded-full text-[9px] font-bold flex items-center justify-center"
                  style={{
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }}
                >
                  {trashCount > 99 ? "99+" : trashCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
