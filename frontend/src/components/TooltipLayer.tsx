import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { M3_EASE } from "../lib/motion";

interface ActiveTooltip {
  text: string;
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
}

export function TooltipLayer() {
  const [tip, setTip] = useState<ActiveTooltip | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; placement: "top" | "bottom" } | null>(null);

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const lastClosedAtRef = useRef<number>(0);
  const currentTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function clearTimer() {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
    }

    function hideTooltip() {
      clearTimer();
      currentTargetRef.current = null;
      setTip((prev) => {
        if (prev) lastClosedAtRef.current = Date.now();
        return null;
      });
      setCoords(null);
    }

    function scheduleForTarget(el: HTMLElement) {
      const text = el.getAttribute("data-tooltip")?.trim();
      if (!text) return;
      if (currentTargetRef.current === el) return;
      clearTimer();
      currentTargetRef.current = el;

      const warm = Date.now() - lastClosedAtRef.current < 350;
      const delay = warm ? 80 : 240;

      openTimerRef.current = window.setTimeout(() => {
        if (currentTargetRef.current !== el || !document.contains(el)) return;
        const freshText = el.getAttribute("data-tooltip")?.trim();
        if (!freshText) return;
        const r = el.getBoundingClientRect();
        setTip({
          text: freshText,
          rect: {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          },
        });
      }, delay);
    }

    function onPointerOver(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-tooltip]");
      if (target && target.getAttribute("data-tooltip")?.trim()) {
        scheduleForTarget(target);
      } else {
        hideTooltip();
      }
    }

    function onPointerOut(e: PointerEvent) {
      const leaving = currentTargetRef.current;
      if (!leaving) return;
      const nextEl = (e.relatedTarget as HTMLElement | null)?.closest<HTMLElement>("[data-tooltip]");
      if (nextEl === leaving) return;
      if (!nextEl) {
        hideTooltip();
      }
    }

    function onFocusIn(e: FocusEvent) {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-tooltip]");
      if (target && target.matches(":focus-visible")) {
        scheduleForTarget(target);
      }
    }

    function onFocusOut() {
      hideTooltip();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") hideTooltip();
    }

    window.addEventListener("pointerover", onPointerOver, true);
    window.addEventListener("pointerout", onPointerOut, true);
    window.addEventListener("pointerdown", hideTooltip, true);
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("scroll", hideTooltip, true);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      clearTimer();
      window.removeEventListener("pointerover", onPointerOver, true);
      window.removeEventListener("pointerout", onPointerOut, true);
      window.removeEventListener("pointerdown", hideTooltip, true);
      window.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("scroll", hideTooltip, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !tooltipRef.current) {
      setCoords(null);
      return;
    }
    const tipBox = tooltipRef.current.getBoundingClientRect();
    const pad = 10;
    const gap = 8;

    const idealLeft = tip.rect.left + tip.rect.width / 2 - tipBox.width / 2;
    const clampedLeft = Math.max(
      pad,
      Math.min(idealLeft, window.innerWidth - tipBox.width - pad)
    );

    const spaceAbove = tip.rect.top;
    const spaceBelow = window.innerHeight - tip.rect.bottom;
    const placement: "top" | "bottom" =
      spaceBelow >= tipBox.height + gap + pad || spaceBelow >= spaceAbove ? "bottom" : "top";

    const top =
      placement === "bottom"
        ? Math.min(tip.rect.bottom + gap, window.innerHeight - tipBox.height - pad)
        : Math.max(pad, tip.rect.top - tipBox.height - gap);

    setCoords({ left: clampedLeft, top, placement });
  }, [tip]);

  return createPortal(
    <AnimatePresence>
      {tip && (
        <motion.div
          key={tip.text}
          ref={tooltipRef}
          role="tooltip"
          initial={{
            opacity: 0,
            scale: 0.94,
            y: coords?.placement === "top" ? 4 : -4,
          }}
          animate={{
            opacity: coords ? 1 : 0,
            scale: 1,
            y: 0,
          }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.14, ease: M3_EASE }}
          style={{
            position: "fixed",
            left: coords ? coords.left : tip.rect.left,
            top: coords ? coords.top : tip.rect.bottom + 8,
            zIndex: 9999,
            backgroundColor: "var(--md-surface-highest)",
            color: "var(--md-on-surface)",
            border: "1px solid var(--md-outline-variant)",
          }}
          className="pointer-events-none select-none max-w-[260px] px-2.5 py-1.5 rounded-xl shadow-xl text-[11px] font-medium leading-snug break-words"
        >
          {tip.text}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
