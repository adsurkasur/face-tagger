import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { PhotoItem } from "../types";

interface UseGallerySelectionOptions {
  items: PhotoItem[];
  disabled?: boolean;
  onOpenItem: (index: number) => void;
  onShortcutFavorite?: (ids: number[]) => void;
  onShortcutAlbum?: (ids: number[]) => void;
  onShortcutTrash?: (ids: number[]) => void;
}

export function useGallerySelection({
  items,
  disabled = false,
  onOpenItem,
  onShortcutFavorite,
  onShortcutAlbum,
  onShortcutTrash,
}: UseGallerySelectionOptions) {
  const [selectedSet, setSelectedSet] = useState<Set<number>>(() => new Set());
  const lastAnchorRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const selectedSetRef = useRef(selectedSet);
  selectedSetRef.current = selectedSet;

  // Click-hold-slide paint selection state
  const holdTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    anchorIdx: number;
    startX: number;
    startY: number;
    painting: boolean;
    additive: boolean;
    baseSet: Set<number>;
    lastHoverIdx: number;
  } | null>(null);

  const [isPainting, setIsPainting] = useState(false);

  const selectedIds = useMemo(() => Array.from(selectedSet), [selectedSet]);
  const selectionMode = selectedSet.size > 0;

  // Prune any selected IDs no longer in the items array when list changes sharply
  useEffect(() => {
    const valid = new Set(items.map((p) => p.photo_id));
    setSelectedSet((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [items]);

  const clearSelection = useCallback(() => {
    setSelectedSet(new Set());
    lastAnchorRef.current = null;
  }, []);

  const selectAll = useCallback(() => {
    setSelectedSet(new Set(itemsRef.current.map((p) => p.photo_id)));
  }, []);

  const applyRange = useCallback(
    (fromIdx: number, toIdx: number, baseSet: Set<number>) => {
      const list = itemsRef.current;
      const lo = Math.max(0, Math.min(fromIdx, toIdx));
      const hi = Math.min(list.length - 1, Math.max(fromIdx, toIdx));
      const next = new Set(baseSet);
      for (let i = lo; i <= hi; i += 1) {
        next.add(list[i].photo_id);
      }
      setSelectedSet(next);
    },
    []
  );

  const toggleIndex = useCallback(
    (idx: number, shiftKey = false) => {
      const list = itemsRef.current;
      const target = list[idx];
      if (!target) return;

      if (shiftKey && lastAnchorRef.current !== null && lastAnchorRef.current < list.length) {
        applyRange(lastAnchorRef.current, idx, selectedSetRef.current);
      } else {
        setSelectedSet((prev) => {
          const next = new Set(prev);
          if (next.has(target.photo_id)) next.delete(target.photo_id);
          else next.add(target.photo_id);
          return next;
        });
        lastAnchorRef.current = idx;
      }
    },
    [applyRange]
  );

  const handleTileClick = useCallback(
    (idx: number, e: ReactMouseEvent<HTMLElement>) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (disabled) {
        onOpenItem(idx);
        return;
      }

      const list = itemsRef.current;
      const item = list[idx];
      if (!item) return;

      if (e.shiftKey) {
        e.preventDefault();
        if (lastAnchorRef.current === null) lastAnchorRef.current = idx;
        applyRange(lastAnchorRef.current, idx, selectedSetRef.current);
        return;
      }

      if (e.ctrlKey || e.metaKey || selectedSetRef.current.size > 0) {
        e.preventDefault();
        toggleIndex(idx, false);
        return;
      }

      onOpenItem(idx);
    },
    [disabled, onOpenItem, applyRange, toggleIndex]
  );

  const cancelDragTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const handlePointerDownTile = useCallback(
    (idx: number, e: ReactPointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-tile-control="true"]')) return;

      cancelDragTimer();
      const additive = e.ctrlKey || e.metaKey || e.shiftKey || selectedSetRef.current.size > 0;
      const baseSet = additive ? new Set(selectedSetRef.current) : new Set<number>();

      dragStateRef.current = {
        anchorIdx: idx,
        startX: e.clientX,
        startY: e.clientY,
        painting: false,
        additive,
        baseSet,
        lastHoverIdx: idx,
      };

      // Hold for 180ms -> begin click-hold-slide paint selection
      holdTimerRef.current = window.setTimeout(() => {
        const ds = dragStateRef.current;
        if (!ds) return;
        ds.painting = true;
        setIsPainting(true);
        lastAnchorRef.current = ds.anchorIdx;
        applyRange(ds.anchorIdx, ds.lastHoverIdx, ds.baseSet);
      }, 180);
    },
    [disabled, cancelDragTimer, applyRange]
  );

  useEffect(() => {
    function findIdxAtPoint(x: number, y: number): number | null {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      const tile = el?.closest<HTMLElement>("[data-select-idx]");
      if (!tile) return null;
      const raw = tile.dataset.selectIdx;
      if (raw === undefined) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : null;
    }

    function onPointerMove(e: PointerEvent) {
      const ds = dragStateRef.current;
      if (!ds) return;

      const dist = Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY);
      if (!ds.painting) {
        // If user starts dragging before hold threshold:
        // - In selection mode, jump straight into paint-drag when moved > 8px
        // - Otherwise cancel the hold timer if mouse moved significantly (normal drag/scroll)
        if (dist > 8) {
          if (selectedSetRef.current.size > 0) {
            cancelDragTimer();
            ds.painting = true;
            setIsPainting(true);
            lastAnchorRef.current = ds.anchorIdx;
          } else {
            cancelDragTimer();
            dragStateRef.current = null;
            return;
          }
        } else {
          return;
        }
      }

      // Gentle viewport auto-scroll while painting near edges
      if (e.clientY < 72) {
        window.scrollBy(0, -14);
      } else if (e.clientY > window.innerHeight - 72) {
        window.scrollBy(0, 14);
      }

      const hitIdx = findIdxAtPoint(e.clientX, e.clientY);
      if (hitIdx !== null && hitIdx !== ds.lastHoverIdx) {
        ds.lastHoverIdx = hitIdx;
        applyRange(ds.anchorIdx, hitIdx, ds.baseSet);
      }
    }

    function finishDrag() {
      cancelDragTimer();
      const ds = dragStateRef.current;
      if (!ds) return;
      if (ds.painting) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      }
      dragStateRef.current = null;
      setIsPainting(false);
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, [applyRange, cancelDragTimer]);

  // Global keyboard shortcuts when gallery is active
  useEffect(() => {
    if (disabled) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        if (itemsRef.current.length > 0) {
          e.preventDefault();
          selectAll();
        }
        return;
      }

      if (selectedSetRef.current.size === 0) return;
      const ids = Array.from(selectedSetRef.current);

      if (e.key === "Escape") {
        e.preventDefault();
        clearSelection();
      } else if (e.key.toLowerCase() === "s" && onShortcutFavorite) {
        e.preventDefault();
        onShortcutFavorite(ids);
      } else if (e.key.toLowerCase() === "a" && onShortcutAlbum) {
        e.preventDefault();
        onShortcutAlbum(ids);
      } else if ((e.key === "Delete" || e.key === "Backspace") && onShortcutTrash) {
        e.preventDefault();
        onShortcutTrash(ids);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    disabled,
    selectAll,
    clearSelection,
    onShortcutFavorite,
    onShortcutAlbum,
    onShortcutTrash,
  ]);

  return {
    selectedSet,
    selectedIds,
    selectedCount: selectedSet.size,
    selectionMode,
    isPainting,
    clearSelection,
    selectAll,
    toggleIndex,
    handleTileClick,
    handlePointerDownTile,
  };
}
