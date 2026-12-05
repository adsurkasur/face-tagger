import { motion } from "framer-motion";
import type { NavTab } from "../types";
import { Icon } from "./Icon";

interface NavRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const PRIMARY_ITEMS: { id: NavTab; label: string; icon: string }[] = [
  { id: "photos", label: "Photos", icon: "photo_library" },
  { id: "people", label: "People", icon: "face" },
  { id: "folders", label: "Folders", icon: "folder" },
];

const SETTINGS_ITEM: { id: NavTab; label: string; icon: string } = {
  id: "tools",
  label: "Settings",
  icon: "settings",
};

const ALL_MOBILE_ITEMS = [...PRIMARY_ITEMS, SETTINGS_ITEM];

export function NavRail({ activeTab, onSelectTab }: NavRailProps) {
  function renderRailButton(item: { id: NavTab; label: string; icon: string }) {
    const active = activeTab === item.id;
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
        <nav className="flex flex-col items-center gap-3 w-full px-2" aria-label="Primary">
          {PRIMARY_ITEMS.map(renderRailButton)}
        </nav>

        <nav className="flex flex-col items-center w-full px-2" aria-label="Settings">
          {renderRailButton(SETTINGS_ITEM)}
        </nav>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-around py-2 px-2"
        style={{
          backgroundColor: "var(--md-surface-container)",
          borderTop: "1px solid var(--md-outline-variant)",
        }}
        aria-label="Mobile navigation"
      >
        {ALL_MOBILE_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="relative flex flex-col items-center gap-1 px-4 py-1.5 rounded-2xl cursor-pointer"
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
                <span className="text-[11px] font-medium">{item.label}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
