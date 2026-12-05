import { useEffect, useMemo, useRef, useState } from "react";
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
  const containerRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    const uniq = Array.from(new Set(existingNames.filter((n) => n.trim().length > 0)));
    const q = value.trim().toLowerCase();
    if (!q) return uniq.slice(0, 14);
    const starts = uniq.filter((n) => n.toLowerCase().startsWith(q));
    const contains = uniq.filter(
      (n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)
    );
    return [...starts, ...contains].slice(0, 14);
  }, [existingNames, value]);

  useEffect(() => {
    setActiveIdx(0);
    setNavigated(false);
  }, [value, open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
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
            title="Show existing people"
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

      {open && suggestions.length > 0 && (
        <div
          className={`absolute left-0 right-0 z-50 rounded-2xl overflow-hidden shadow-xl max-h-52 overflow-y-auto py-1 ${
            compact ? "bottom-full mb-2" : "top-full mt-1.5"
          }`}
          style={{
            backgroundColor: "var(--md-surface-high)",
            border: "1px solid var(--md-outline-variant)",
            color: "var(--md-on-surface)",
          }}
        >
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
                className="w-full px-3 py-1.5 text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors"
                style={{
                  backgroundColor: isHighlighted
                    ? "var(--md-secondary-container)"
                    : "transparent",
                  color: isHighlighted
                    ? "var(--md-on-secondary-container)"
                    : "var(--md-on-surface)",
                }}
              >
                <span className="truncate flex items-center gap-1.5">
                  <Icon name="person" size={14} />
                  {nm}
                </span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: "var(--md-surface-container)",
                    color: "var(--md-on-surface-variant)",
                  }}
                >
                  Merge
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
