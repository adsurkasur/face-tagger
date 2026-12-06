import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../api";
import type { PhotoFacesResponse, PhotoItem, ToastTone } from "../types";
import { Icon } from "./Icon";
import { NameInput } from "./NameInput";

interface LightboxProps {
  items: PhotoItem[];
  index: number;
  existingNames?: string[];
  fileManagerLabel?: string;
  fileManagerName?: string;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
  onDataChanged: () => void;
  onToggleFavorite?: (item: PhotoItem) => void;
  onMoveToTrash?: (item: PhotoItem) => void | Promise<void>;
}

const SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir > 0 ? 36 : dir < 0 ? -36 : 0,
    opacity: 0,
    scale: 0.98,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -36 : dir < 0 ? 36 : 0,
    opacity: 0,
    scale: 0.98,
  }),
};

export function Lightbox({
  items,
  index,
  existingNames = [],
  fileManagerLabel = "Show in File Manager",
  fileManagerName = "File Manager",
  onClose,
  onNavigate,
  onNotify,
  onResolveToast,
  onDataChanged,
  onToggleFavorite,
  onMoveToTrash,
}: LightboxProps) {
  const item = items[index];
  const [meta, setMeta] = useState<PhotoFacesResponse | null>(null);
  const [showFaces, setShowFaces] = useState(true);
  const [showInfo, setShowInfo] = useState<boolean>(
    () => localStorage.getItem("ft-lb-info") === "1"
  );

  useEffect(() => {
    localStorage.setItem("ft-lb-info", showInfo ? "1" : "0");
  }, [showInfo]);

  // Smooth zoom & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const infoPanelRef = useRef<HTMLElement | null>(null);

  // Motion Photo playback state
  const [playingMotion, setPlayingMotion] = useState(false);
  const [motionReady, setMotionReady] = useState(false);
  const [motionMuted, setMotionMuted] = useState(true);
  const motionVideoRef = useRef<HTMLVideoElement | null>(null);

  // Progressive blur-up load gates (prevent sharp snap / torn paint before full decode)
  const [hiResReady, setHiResReady] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [showLoadHint, setShowLoadHint] = useState(false);
  const hiResImgRef = useRef<HTMLImageElement | null>(null);
  const currentPhotoIdRef = useRef<number | null>(null);

  const [dir, setDir] = useState(0);
  const [editingClusterId, setEditingClusterId] = useState<number | null>(null);
  const [labelDraft, setLabelDraft] = useState("");
  const [savingLabel, setSavingLabel] = useState(false);
  const [copyingImage, setCopyingImage] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Lock page scroll on both <html> and <body> while Lightbox is open so wheel events never scroll background
  useEffect(() => {
    const docEl = document.documentElement;
    const prevHtmlOverflow = docEl.style.overflow;
    const prevOverscroll = docEl.style.overscrollBehavior;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyPaddingRight = document.body.style.paddingRight;

    const scrollbarWidth = window.innerWidth - docEl.clientWidth;
    docEl.style.overflow = "hidden";
    docEl.style.overscrollBehavior = "none";
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      docEl.style.overflow = prevHtmlOverflow;
      docEl.style.overscrollBehavior = prevOverscroll;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.paddingRight = prevBodyPaddingRight;
    };
  }, []);

  useEffect(() => {
    if (!item) return;
    currentPhotoIdRef.current = item.photo_id;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPlayingMotion(false);
    setMotionReady(false);
    setHiResReady(false);
    setVideoReady(false);
    setShowLoadHint(false);
    setEditingClusterId(null);

    const hintTimer = window.setTimeout(() => {
      if (currentPhotoIdRef.current === item.photo_id) {
        setShowLoadHint(true);
      }
    }, 220);

    const imgEl = hiResImgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      const pid = item.photo_id;
      if (typeof imgEl.decode === "function") {
        imgEl
          .decode()
          .catch(() => {})
          .finally(() => {
            if (currentPhotoIdRef.current === pid) setHiResReady(true);
          });
      } else {
        setHiResReady(true);
      }
    }

    api.photoFaces(item.photo_id).then(setMeta).catch(() => setMeta(null));
    return () => window.clearTimeout(hintTimer);
  }, [item?.photo_id]);

  // Preloaded Motion Photo play/pause coordination for zero-flash cross-fade
  useEffect(() => {
    const v = motionVideoRef.current;
    if (!v) return;
    if (playingMotion) {
      if (v.readyState >= 3) {
        setMotionReady(true);
      }
      v.currentTime = 0;
      v.play().catch(() => {});
      return;
    }
    const timer = window.setTimeout(() => {
      v.pause();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [playingMotion, item?.photo_id]);

  // Non-passive wheel listener on Lightbox backdrop: smoothly zoom photos, videos, & motion photos; never scroll page
  useEffect(() => {
    const backdrop = backdropRef.current;
    if (!backdrop) return;

    function onWheel(e: WheelEvent) {
      if (infoPanelRef.current && infoPanelRef.current.contains(e.target as Node)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const delta = -e.deltaY * 0.0022;
      setZoom((prev) => {
        const next = Math.min(4, Math.max(1, Number((prev + delta).toFixed(3))));
        if (next <= 1.02) {
          setPan({ x: 0, y: 0 });
          return 1;
        }
        return next;
      });
    }

    backdrop.addEventListener("wheel", onWheel, { passive: false });
    return () => backdrop.removeEventListener("wheel", onWheel);
  }, []);

  function stepPhoto(delta: number) {
    setDir(delta);
    onNavigate((index + delta + items.length) % items.length);
  }

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") stepPhoto(-1);
      else if (e.key === "ArrowRight") stepPhoto(1);
      else if (e.key.toLowerCase() === "f") setShowFaces((v) => !v);
      else if (e.key.toLowerCase() === "i") setShowInfo((v) => !v);
      else if (e.key.toLowerCase() === "m" && (meta?.has_motion || item?.has_motion)) {
        setPlayingMotion((v) => !v);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [index, items.length, onClose, meta?.has_motion, item?.has_motion]);

  if (!item) return null;

  const isVideo = item.media_type === "video";
  const hasMotion = Boolean(meta?.has_motion || item.has_motion);

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handlePointerDown(e: React.PointerEvent) {
    if (e.button !== 0 || zoom <= 1) return;
    if (e.target instanceof HTMLVideoElement) {
      const rect = e.target.getBoundingClientRect();
      if (e.clientY >= rect.bottom - 52) {
        return;
      }
    }
    e.preventDefault();
    setDragging(true);
    dragMovedRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragMovedRef.current = true;
    }
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  }

  function handlePointerUp() {
    setDragging(false);
    setTimeout(() => {
      dragMovedRef.current = false;
    }, 60);
  }

  function handleStageClick(e: React.MouseEvent) {
    if (dragMovedRef.current) return;
    if (e.target === stageRef.current) {
      onClose();
    }
  }

  async function saveInlineLabel(clusterId: number, overrideLabel?: string) {
    if (savingLabel) return;
    if (clusterId === -1) {
      onNotify("Unclustered face — open People or re-cluster after naming others", "info");
      return;
    }
    const nextLabel = overrideLabel !== undefined ? overrideLabel : labelDraft;
    setSavingLabel(true);
    const tid = onNotify("Saving name...", "loading");
    try {
      const res = await api.setClusterLabel(clusterId, nextLabel, true);
      if (res.merged) {
        onResolveToast(
          tid,
          `Merged into "${res.label}" (${res.face_count ?? ""} faces)`,
          "success"
        );
      } else {
        onResolveToast(
          tid,
          res.label ? `Saved: ${res.label}` : "Cleared label",
          "success"
        );
      }
      setEditingClusterId(null);
      const updated = await api.photoFaces(item.photo_id);
      setMeta(updated);
      onDataChanged();
    } catch {
      onResolveToast(tid, "Failed to save label", "error");
    } finally {
      setSavingLabel(false);
    }
  }

  async function handleCopyImage() {
    if (copyingImage) return;
    const img = hiResImgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) {
      onNotify("Image not ready yet", "info");
      return;
    }
    setCopyingImage(true);
    const tid = onNotify("Copying image to clipboard...", "loading");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        onResolveToast(tid, "Canvas not supported", "error");
        return;
      }
      ctx.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) {
        onResolveToast(tid, "Failed to encode image", "error");
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      onResolveToast(tid, "Image copied to clipboard", "success");
    } catch {
      onResolveToast(tid, "Copy failed — try right-clicking the photo", "error");
    } finally {
      setCopyingImage(false);
    }
  }

  async function handleCopyPath() {
    try {
      await navigator.clipboard.writeText(item.path);
      onNotify("Path copied to clipboard", "success");
    } catch {
      onNotify("Failed to copy path", "error");
    }
  }

  async function handleReveal() {
    if (revealing) return;
    setRevealing(true);
    const tid = onNotify(`Opening ${fileManagerName}...`, "loading");
    try {
      const res = await api.revealPhoto(item.photo_id);
      onResolveToast(
        tid,
        `Revealed in ${res.file_manager_name || fileManagerName}`,
        "success"
      );
    } catch {
      onResolveToast(tid, `Could not open ${fileManagerName}`, "error");
    } finally {
      setRevealing(false);
    }
  }

  async function handleTrashClick() {
    if (!onMoveToTrash || trashing) return;
    setTrashing(true);
    try {
      await onMoveToTrash(item);
    } finally {
      setTrashing(false);
    }
  }

  return (
    <motion.div
      ref={backdropRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      style={{
        backgroundColor: "rgba(10, 12, 11, 0.72)",
        backdropFilter: "blur(24px) saturate(1.2)",
        WebkitBackdropFilter: "blur(24px) saturate(1.2)",
      }}
      className="fixed inset-0 z-50 flex flex-col text-white select-none"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 px-3 md:px-6 py-2.5 md:py-3 bg-gradient-to-b from-black/55 to-transparent z-20">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full shrink-0 flex items-center justify-center bg-white/10 hover:bg-white/20 cursor-pointer transition-transform active:scale-90"
            data-tooltip="Back (Esc)"
          >
            <Icon name="arrow_back" size={20} />
          </button>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-medium truncate">{item.filename}</div>
            <div className="text-[11px] sm:text-xs text-white/60">
              {index + 1} / {items.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Motion Photo Toggle */}
          {!isVideo && hasMotion && (
            <>
              <button
                type="button"
                onClick={() => setPlayingMotion((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: playingMotion
                    ? "var(--md-primary-container)"
                    : "rgba(255,255,255,0.14)",
                  color: playingMotion ? "var(--md-on-primary-container)" : "#fff",
                }}
                data-tooltip="Play / Stop Motion Photo (M)"
              >
                <Icon
                  name={playingMotion ? "pause_circle" : "motion_photos_on"}
                  size={18}
                  filled={playingMotion}
                />
                <span className="hidden sm:inline">
                  {playingMotion ? "Stop Motion" : "Play Motion"}
                </span>
              </button>

              {playingMotion && (
                <button
                  type="button"
                  onClick={() => setMotionMuted((v) => !v)}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-white/12 hover:bg-white/20 cursor-pointer"
                  data-tooltip={motionMuted ? "Unmute" : "Mute"}
                >
                  <Icon name={motionMuted ? "volume_off" : "volume_up"} size={18} />
                </button>
              )}
            </>
          )}

          {/* Face Boxes Toggle (for images) */}
          {!isVideo && !playingMotion && (
            <button
              type="button"
              onClick={() => setShowFaces((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: showFaces ? "var(--md-primary-container)" : "rgba(255,255,255,0.12)",
                color: showFaces ? "var(--md-on-primary-container)" : "#fff",
              }}
              data-tooltip="Toggle Face Boxes (F)"
            >
              <Icon name="face_retouching_natural" size={18} filled={showFaces} />
              <span className="hidden sm:inline">Faces ({meta?.faces.length ?? item.face_count})</span>
            </button>
          )}

          {/* Smooth Zoom Pill (works on photos, videos, and motion photos) */}
          <button
            type="button"
            onClick={() => (zoom > 1 ? resetZoom() : setZoom(2.2))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-white/12 hover:bg-white/20 cursor-pointer"
            data-tooltip="Scroll to zoom, or click to toggle"
          >
            <Icon name={zoom > 1 ? "zoom_out" : "zoom_in"} size={18} />
            {zoom > 1 && <span>{zoom.toFixed(1)}x</span>}
          </button>

          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(item)}
              className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: item.is_favorite
                  ? "rgba(251, 191, 36, 0.22)"
                  : "rgba(255,255,255,0.12)",
                color: item.is_favorite ? "#fcd34d" : "#fff",
              }}
              data-tooltip={item.is_favorite ? "Remove from Favorites" : "Add to Favorites"}
            >
              <Icon name="star" size={20} filled={Boolean(item.is_favorite)} />
            </button>
          )}

          {onMoveToTrash && (
            <button
              type="button"
              disabled={trashing}
              onClick={handleTrashClick}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/12 hover:bg-red-500/75 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait"
              data-tooltip={trashing ? "Moving to Trash..." : "Move to Trash"}
            >
              <Icon
                name={trashing ? "progress_activity" : "delete"}
                size={20}
                className={trashing ? "animate-spin" : ""}
              />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
            style={{
              backgroundColor: showInfo ? "var(--md-primary-container)" : "rgba(255,255,255,0.12)",
              color: showInfo ? "var(--md-on-primary-container)" : "#fff",
            }}
            data-tooltip="Photo Info (i)"
          >
            <Icon name="info" size={20} filled={showInfo} />
          </button>
        </div>
      </div>

      {/* Main Viewport + Animated Slide-Out Info Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div
          ref={stageRef}
          onClick={handleStageClick}
          onTouchStart={(e) => {
            if (zoom <= 1 && e.touches.length === 1) {
              touchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }
          }}
          onTouchEnd={(e) => {
            if (!touchStartRef.current || zoom > 1 || items.length <= 1) return;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - touchStartRef.current.x;
            const dy = t.clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (Math.abs(dx) > 55 && Math.abs(dy) < 60) {
              stepPhoto(dx < 0 ? 1 : -1);
            }
          }}
          className="flex-1 relative flex items-center justify-center p-2 sm:p-4 overflow-hidden"
        >
          {items.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stepPhoto(-1);
              }}
              className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center cursor-pointer transition-transform active:scale-90"
              data-tooltip="Previous (Left Arrow)"
            >
              <Icon name="chevron_left" size={24} />
            </button>
          )}

          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={item.photo_id}
              custom={dir}
              variants={SLIDE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              onClick={(e) => {
                if (e.target === e.currentTarget && !dragMovedRef.current) {
                  onClose();
                }
              }}
              className="flex items-center justify-center max-w-full max-h-full"
            >
              <motion.div
                animate={{ scale: zoom, x: pan.x, y: pan.y }}
                transition={{ type: "spring", stiffness: 320, damping: 32 }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (zoom > 1) resetZoom();
                  else setZoom(2.2);
                }}
                onClick={(e) => e.stopPropagation()}
                className={`relative inline-block origin-center touch-none ${
                  zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
                }`}
              >
                {isVideo ? (
                  <div className="relative overflow-hidden rounded-xl shadow-2xl bg-black flex items-center justify-center">
                    {!videoReady && (
                      <img
                        src={`${item.preview_url}?max_dim=480&v=${item.width}x${item.height}`}
                        alt=""
                        aria-hidden
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-300"
                        style={{
                          filter: "blur(12px)",
                          transform: "scale(1.03)",
                          opacity: 0.9,
                        }}
                      />
                    )}
                    <video
                      src={`/api/video/${item.photo_id}`}
                      controls
                      autoPlay
                      playsInline
                      onLoadedData={() => setVideoReady(true)}
                      onCanPlay={() => setVideoReady(true)}
                      onClick={(e) => e.stopPropagation()}
                      className="relative block max-h-[80vh] max-w-[92vw] w-auto h-auto rounded-xl transition-opacity duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
                      style={{ opacity: videoReady ? 1 : 0 }}
                    />
                    <AnimatePresence>
                      {!videoReady && showLoadHint && (
                        <motion.div
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-black/65 text-white backdrop-blur-md border border-white/10"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          <span>Buffering video...</span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ) : (
                  <div
                    className="relative overflow-hidden rounded-lg shadow-2xl"
                    style={
                      !hiResReady && item.width > 0 && item.height > 0
                        ? {
                            aspectRatio: `${item.width} / ${item.height}`,
                            minWidth: `min(86vw, calc(80vh * ${(item.width / item.height).toFixed(4)}))`,
                            backgroundColor: "rgba(255,255,255,0.04)",
                          }
                        : undefined
                    }
                  >
                    {/* Cached 480px blurred preview provides immediate dimensional frame until hi-res decodes */}
                    {!hiResReady && (
                      <img
                        src={`${item.preview_url}?max_dim=480&v=${item.width}x${item.height}`}
                        alt=""
                        aria-hidden
                        draggable={false}
                        className="block max-h-[80vh] max-w-[86vw] w-full h-full object-cover pointer-events-none transition-[filter,transform,opacity] duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
                        style={{
                          filter: "blur(14px)",
                          transform: "scale(1.03)",
                          opacity: 0.92,
                        }}
                      />
                    )}

                    {/* Decode-gated 1600px sharp image shrink-wraps cleanly with zero letterbox bars */}
                    <img
                      ref={hiResImgRef}
                      src={`${item.preview_url}?max_dim=1600&v=${item.width}x${item.height}`}
                      alt={item.filename}
                      draggable={false}
                      decoding="async"
                      onLoad={(e) => {
                        const el = e.currentTarget;
                        const pid = item.photo_id;
                        if (typeof el.decode === "function") {
                          el.decode()
                            .catch(() => {})
                            .finally(() => {
                              if (currentPhotoIdRef.current === pid) setHiResReady(true);
                            });
                        } else if (currentPhotoIdRef.current === pid) {
                          setHiResReady(true);
                        }
                      }}
                      onError={() => setHiResReady(true)}
                      className={`${
                        hiResReady ? "relative block max-h-[80vh] max-w-[86vw] w-auto h-auto" : "absolute inset-0 w-full h-full object-cover"
                      } select-auto pointer-events-auto transition-opacity duration-300 ease-[cubic-bezier(0.2,0,0,1)]`}
                      style={{ opacity: hiResReady ? 1 : 0 }}
                    />

                    {/* Subtle frosted hint only if decode takes > 220ms */}
                    <AnimatePresence>
                      {!hiResReady && showLoadHint && (
                        <motion.div
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-black/60 text-white backdrop-blur-md border border-white/10"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                          <span>Loading sharp preview...</span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Preloaded Motion Photo layer cross-fades cleanly over still image */}
                    {hasMotion && (
                      <motion.video
                        ref={motionVideoRef}
                        src={`/api/photo/${item.photo_id}/motion`}
                        preload="auto"
                        loop
                        playsInline
                        muted={motionMuted}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: playingMotion && motionReady ? 1 : 0 }}
                        transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
                        onCanPlay={() => setMotionReady(true)}
                        onPlaying={() => setMotionReady(true)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (dragMovedRef.current) return;
                          setPlayingMotion(false);
                        }}
                        style={{ pointerEvents: playingMotion ? "auto" : "none" }}
                        className="absolute inset-0 w-full h-full object-contain rounded-lg cursor-pointer"
                        data-tooltip="Click video to return to still image"
                      />
                    )}

                    {/* Interactive Face Boxes: wrapper & box outlines are click/right-click transparent so native browser image menu works anywhere */}
                    <motion.div
                      animate={{ opacity: showFaces && !playingMotion && hiResReady ? 1 : 0 }}
                      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                      className="absolute inset-0 pointer-events-none"
                    >
                      {meta &&
                        meta.faces.map((f) => {
                          const [nx1, ny1, nx2, ny2] = f.norm_bbox;
                          const left = `${(nx1 * 100).toFixed(2)}%`;
                          const top = `${(ny1 * 100).toFixed(2)}%`;
                          const width = `${((nx2 - nx1) * 100).toFixed(2)}%`;
                          const height = `${((ny2 - ny1) * 100).toFixed(2)}%`;
                          const hasLabel = Boolean(f.label && f.label.trim());

                          return (
                            <div
                              key={f.face_id}
                              style={{ left, top, width, height }}
                              className="absolute rounded-lg pointer-events-none"
                            >
                              <div
                                className="w-full h-full rounded-md pointer-events-none"
                                style={{
                                  border: hasLabel
                                    ? "2px solid var(--md-primary)"
                                    : "2px dashed rgba(255,255,255,0.7)",
                                }}
                              />
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingClusterId(f.cluster_id);
                                  setLabelDraft(f.label || "");
                                }}
                                style={{
                                  pointerEvents: showFaces && !playingMotion && hiResReady ? "auto" : "none",
                                  backgroundColor: hasLabel ? "var(--md-primary)" : "rgba(0,0,0,0.8)",
                                  color: hasLabel ? "var(--md-on-primary)" : "#fff",
                                }}
                                data-tooltip={
                                  f.cluster_id === -1
                                    ? "Unclustered face"
                                    : "Click to label this person"
                                }
                                className="absolute left-0 -bottom-6 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shadow cursor-pointer transition-transform hover:scale-105"
                              >
                                {hasLabel ? f.label : f.cluster_id === -1 ? "Noise" : `Person #${f.cluster_id}`}
                              </span>
                            </div>
                          );
                        })}
                    </motion.div>
                  </div>
                )}
              </motion.div>
            </motion.div>
          </AnimatePresence>

          {items.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stepPhoto(1);
              }}
              className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 flex items-center justify-center cursor-pointer transition-transform active:scale-90"
              data-tooltip="Next (Right Arrow)"
            >
              <Icon name="chevron_right" size={24} />
            </button>
          )}

          {/* Animated Inline Quick-Label Popover */}
          <AnimatePresence>
            {editingClusterId !== null && (
              <motion.div
                initial={{ y: 16, opacity: 0, scale: 0.96 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 16, opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full shadow-2xl w-[calc(100%-2rem)] max-w-sm"
                style={{
                  backgroundColor: "var(--md-surface-highest)",
                  color: "var(--md-on-surface)",
                  border: "1px solid var(--md-outline-variant)",
                }}
              >
                <Icon name="label" size={18} className="shrink-0" />
                <span className="text-xs font-semibold shrink-0">#{editingClusterId}:</span>
                <NameInput
                  compact
                  autoFocus
                  disabled={savingLabel}
                  value={labelDraft}
                  onChange={setLabelDraft}
                  existingNames={existingNames}
                  placeholder="Enter name..."
                  className="flex-1 min-w-0"
                  inputClassName="bg-transparent border-b border-[var(--md-primary)] text-sm px-1 py-0.5"
                  onSubmit={(val) => saveInlineLabel(editingClusterId, val)}
                  onCancel={() => setEditingClusterId(null)}
                />
                <button
                  type="button"
                  disabled={savingLabel}
                  onClick={() => saveInlineLabel(editingClusterId)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-70"
                  style={{
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }}
                >
                  {savingLabel && (
                    <Icon name="progress_activity" size={14} className="animate-spin" />
                  )}
                  <span>{savingLabel ? "Saving" : "Save"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingClusterId(null)}
                  className="p-1 rounded-full cursor-pointer shrink-0"
                >
                  <Icon name="close" size={16} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Scrim + Animated Slide-out Info Panel */}
        <AnimatePresence>
          {showInfo && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowInfo(false)}
                className="fixed inset-0 bg-black/50 z-20 md:hidden"
              />
              <motion.aside
                ref={infoPanelRef}
                initial={{ x: 320, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 320, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="fixed inset-y-0 right-0 w-full max-w-[340px] z-30 shadow-2xl md:static md:w-80 md:shrink-0 md:shadow-none p-5 overflow-y-auto flex flex-col gap-4"
                style={{
                  backgroundColor: "var(--md-surface-low)",
                  color: "var(--md-on-surface)",
                  borderLeft: "1px solid var(--md-outline-variant)",
                }}
              >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-base">Details</h3>
                <button
                  type="button"
                  onClick={() => setShowInfo(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              <div className="text-xs space-y-2.5" style={{ color: "var(--md-on-surface-variant)" }}>
                <div>
                  <div className="font-semibold text-[11px] opacity-70">FILENAME</div>
                  <div className="text-sm font-medium mt-0.5" style={{ color: "var(--md-on-surface)" }}>
                    {item.filename}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-[11px] opacity-70">TYPE &amp; DIMENSIONS</div>
                  <div className="mt-0.5">
                    {isVideo ? "Video" : hasMotion ? "Motion Photo" : "Photo"} ·{" "}
                    {meta ? `${meta.width} × ${meta.height}` : `${item.width} × ${item.height}`} ·{" "}
                    {meta ? `${(meta.size_bytes / 1024 / 1024).toFixed(2)} MB` : ""}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-[11px] opacity-70">FULL PATH</div>
                  <div
                    className="mono text-[11px] break-all mt-0.5 p-2.5 rounded-2xl"
                    style={{ backgroundColor: "var(--md-surface-container)" }}
                  >
                    {item.path}
                  </div>
                </div>
              </div>

              {meta && meta.faces.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold opacity-70 mb-2">DETECTED FACES</div>
                  <div className="flex flex-col gap-2">
                    {meta.faces.map((f) => (
                      <button
                        key={f.face_id}
                        type="button"
                        onClick={() => {
                          setEditingClusterId(f.cluster_id);
                          setLabelDraft(f.label || "");
                        }}
                        className="flex items-center gap-2.5 p-2 rounded-2xl text-left cursor-pointer transition-colors"
                        style={{ backgroundColor: "var(--md-surface-container)" }}
                      >
                        {f.thumb && (
                          <img src={`/thumbs/${f.thumb}`} alt="" className="w-9 h-9 rounded-full object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">
                            {f.label || (f.cluster_id === -1 ? "Unclustered" : `Person #${f.cluster_id}`)}
                          </div>
                          <div className="text-[11px]" style={{ color: "var(--md-on-surface-variant)" }}>
                            Score: {f.det_score}
                          </div>
                        </div>
                        <Icon name="edit" size={15} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-auto flex flex-col gap-2 pt-3">
                {!isVideo && (
                  <button
                    type="button"
                    disabled={copyingImage}
                    onClick={handleCopyImage}
                    className="w-full py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                    style={{
                      backgroundColor: "var(--md-tertiary-container)",
                      color: "var(--md-on-tertiary-container)",
                    }}
                  >
                    <Icon
                      name={copyingImage ? "progress_activity" : "image"}
                      size={16}
                      className={copyingImage ? "animate-spin" : ""}
                    />
                    <span>{copyingImage ? "Copying..." : "Copy Image"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="w-full py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: "var(--md-secondary-container)",
                    color: "var(--md-on-secondary-container)",
                  }}
                >
                  <Icon name="content_copy" size={16} />
                  <span>Copy Path</span>
                </button>
                <button
                  type="button"
                  disabled={revealing}
                  onClick={handleReveal}
                  className="w-full py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                  style={{
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }}
                >
                  <Icon
                    name={revealing ? "progress_activity" : "folder_open"}
                    size={16}
                    className={revealing ? "animate-spin" : ""}
                  />
                  <span>{revealing ? "Opening..." : fileManagerLabel}</span>
                </button>
              </div>
            </motion.aside>
            </>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
