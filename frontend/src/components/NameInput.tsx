import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { M3_EASE } from "../lib/motion";
import { Icon } from "./Icon";

interface NameInputProps {
  value: string;
  onChange: (val: string) => void;
  existingNames: string[];
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onSubmit?: (val: string) => void;
  onCancel?: () => void;
  className?: string;
  inputClassName?: string;
  compact?: boolean;
}

interface MenuLayout {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  openUpward: boolean;
}

export function NameInput({
  value,
  onChange,
  existingNames,
  placeholder = "Person name...",
  disabled = false,
  autoFocus = false,
  onSubmit,
  onCancel,
  className = "",
  inputClassName = "",
  compact = false,
}: NameInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const [menuLayout, setMenuLayout] = useState<MenuLayout | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    const uniq = Array.from(new Set(existingNames.filter((n) => n.trim().length > 0)));
    const q = value.trim().toLowerCase();
    if (!q) return uniq.slice(0, 16);
    const starts = uniq.filter((n) => n.toLowerCase().startsWith(q));
    const contains = uniq.filter(
      (n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)
    );
    return [...starts, ...contains].slice(0, 16);
  }, [existingNames, value]);

  useEffect(() => {
    setActiveIdx(0);
    setNavigated(false);
  }, [value, open]);

  useLayoutEffect(() => {
    if (!open || suggestions.length === 0) {
      setMenuLayout(null);
      return;
    }

    function updatePosition() {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pad = 12;
      const gap = 8;

      const width = Math.min(280, Math.max(rect.width, 232), vw - pad * 2);
      const centerLeft = rect.left + rect.width / 2 - width / 2;
      const left = Math.max(pad, Math.min(centerLeft, vw - width - pad));

      const spaceBelow = vh - rect.bottom - pad - gap;
      const spaceAbove = rect.top - pad - gap;
      const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
      const availableHeight = openUpward ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(140, Math.min(240, availableHeight));

      setMenuLayout({
        left,
        width,
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? vh - rect.top + gap : undefined,
        maxHeight,
        openUpward,
      });
    }

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, suggestions.length]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function pick(name: string) {
    onChange(name);
    setOpen(false);
    onSubmit?.(name);
  }

  return (
    <div ref={containerRef} className={`relative min-w-0 ${className}`}>
      <div className="flex items-center min-w-0">
        <input
          type="text"
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              if (suggestions.length > 0) {
                e.preventDefault();
                setOpen(true);
                setNavigated(true);
                setActiveIdx((i) => (open ? Math.min(suggestions.length - 1, i + 1) : 0));
              }
            } else if (e.key === "ArrowUp") {
              if (open && suggestions.length > 0) {
                e.preventDefault();
                setNavigated(true);
                setActiveIdx((i) => Math.max(0, i - 1));
              }
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && navigated && suggestions[activeIdx]) {
                pick(suggestions[activeIdx]);
              } else {
                onSubmit?.(value);
                setOpen(false);
              }
            } else if (e.key === "Escape") {
              if (open) {
                e.stopPropagation();
                setOpen(false);
              } else {
                onCancel?.();
              }
            }
          }}
          placeholder={placeholder}
          className={`min-w-0 flex-1 outline-none ${inputClassName}`}
        />
        {existingNames.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen((v) => !v)}
            tabIndex={-1}
            data-tooltip="Show existing people"
            aria-label="Show existing people"
            className={`shrink-0 flex items-center justify-center rounded-full cursor-pointer transition-transform ${
              compact ? "w-6 h-6" : "w-7 h-7"
            }`}
            style={{ color: "var(--md-on-surface-variant)" }}
          >
            <Icon
              name={open ? "expand_less" : "expand_more"}
              size={compact ? 17 : 19}
            />
          </button>
        )}
      </div>

      {createPortal(
        <AnimatePresence>
          {open && suggestions.length > 0 && menuLayout && (
            <motion.div
              ref={menuRef}
              initial={{
                opacity: 0,
                scale: 0.96,
                y: menuLayout.openUpward ? 6 : -6,
              }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: 0.96,
                y: menuLayout.openUpward ? 6 : -6,
              }}
              transition={{ duration: 0.14, ease: M3_EASE }}
              style={{
                position: "fixed",
                left: menuLayout.left,
                width: menuLayout.width,
                top: menuLayout.top,
                bottom: menuLayout.bottom,
                maxHeight: menuLayout.maxHeight,
                zIndex: 9990,
                backgroundColor: "var(--md-surface-highest)",
                border: "1px solid var(--md-outline-variant)",
                color: "var(--md-on-surface)",
              }}
              className="rounded-2xl shadow-2xl overflow-y-auto py-1"
            >
              <div
                className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                Pick existing person to merge
              </div>
              {suggestions.map((nm, idx) => {
                const isHighlighted = idx === activeIdx;
                return (
                  <button
                    key={nm}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(nm);
                    }}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className="w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isHighlighted
                        ? "var(--md-secondary-container)"
                        : "transparent",
                      color: isHighlighted
                        ? "var(--md-on-secondary-container)"
                        : "var(--md-on-surface)",
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate flex items-center gap-2">
                      <Icon name="person" size={15} className="shrink-0 opacity-80" />
                      <span className="truncate">{nm}</span>
                    </span>
                    <Icon
                      name="merge"
                      size={14}
                      className={`shrink-0 transition-opacity ${
                        isHighlighted ? "opacity-80" : "opacity-30"
                      }`}
                    />
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
