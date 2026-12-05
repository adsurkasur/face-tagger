import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { PhotoItem } from "../types";
import { Icon } from "./Icon";

interface PhotoTileProps {
  item: PhotoItem;
  index?: number;
  selected?: boolean;
  selectionMode?: boolean;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  onToggleSelect?: (e: MouseEvent<HTMLElement>) => void;
  onPointerDownTile?: (e: PointerEvent<HTMLElement>) => void;
  onToggleFavorite?: (e: MouseEvent<HTMLElement>) => void;
  showMetaOverlay?: boolean;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function PhotoTile({
  item,
  index,
  selected = false,
  selectionMode = false,
  onClick,
  onToggleSelect,
  onPointerDownTile,
  onToggleFavorite,
  showMetaOverlay = false,
}: PhotoTileProps) {
  const fallbackRatio = item.width > 0 && item.height > 0 ? item.width / item.height : 1.33;
  const [naturalRatio, setNaturalRatio] = useState<number | null>(null);
  const effectiveRatio = naturalRatio ?? fallbackRatio;
  const tileRatio = Math.max(0.38, Math.min(3.2, effectiveRatio));
  const isVideo = item.media_type === "video";
  const cacheBust = `${item.width}x${item.height}`;

  const imgRef = useRef<HTMLImageElement | null>(null);
  const mountedIdRef = useRef<number>(item.photo_id);
  const [loaded, setLoaded] = useState(false);

  function syncRatioAndReveal(img: HTMLImageElement, targetId: number) {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalRatio(img.naturalWidth / img.naturalHeight);
    }
    if (typeof img.decode === "function") {
      img
        .decode()
        .catch(() => {})
        .finally(() => {
          if (mountedIdRef.current === targetId) {
            setLoaded(true);
          }
        });
    } else if (mountedIdRef.current === targetId) {
      setLoaded(true);
    }
  }

  useEffect(() => {
    mountedIdRef.current = item.photo_id;
    setNaturalRatio(null);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      syncRatioAndReveal(el, item.photo_id);
    } else {
      setLoaded(false);
    }
  }, [item.photo_id, item.width, item.height]);

  return (
    <motion.div
      role="button"
      tabIndex={0}
      data-select-idx={index}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      onClick={(e) => onClick?.(e)}
      onPointerDown={(e) => onPointerDownTile?.(e)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.(e as unknown as MouseEvent<HTMLElement>);
        }
      }}
      className="ft-tile group relative overflow-hidden rounded-xl cursor-pointer select-none focus:outline-none focus-visible:ring-2"
      style={
        {
          "--tile-ratio": tileRatio,
          backgroundColor: selected ? "var(--md-primary-container)" : "var(--md-surface-container)",
          boxShadow: selected ? "inset 0 0 0 3px var(--md-primary)" : undefined,
        } as CSSProperties
      }
    >
      {/* Tonal shimmer placeholder while image decodes */}
      <div
        aria-hidden
        className={`absolute inset-0 ft-skeleton pointer-events-none transition-opacity duration-300 ${
          loaded ? "opacity-0" : "opacity-100"
        }`}
      />

      <div
        className={`w-full h-full overflow-hidden transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
          selected ? "scale-[0.9] rounded-lg" : "scale-100"
        }`}
      >
        <img
          ref={imgRef}
          src={`${item.preview_url}?max_dim=480&v=${cacheBust}`}
          alt={item.filename}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => {
            if (imgRef.current) {
              syncRatioAndReveal(imgRef.current, item.photo_id);
            } else {
              setLoaded(true);
            }
          }}
          onError={() => setLoaded(true)}
          className={`ft-tile-img w-full h-full object-cover ${loaded ? "ft-tile-ready" : ""}`}
        />
      </div>

      {/* Multi-select checkbox (visible on hover, in selection mode, or when selected) */}
      {onToggleSelect && (
        <button
          type="button"
          data-tile-control="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(e);
          }}
          title={selected ? "Deselect" : "Select"}
          aria-label={selected ? "Deselect item" : "Select item"}
          className={`absolute top-2 left-2 z-10 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-all duration-150 ${
            selected
              ? "opacity-100 scale-100 shadow-md"
              : selectionMode
              ? "opacity-90 scale-100 bg-black/45 border border-white/75 hover:bg-black/65"
              : "opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100 bg-black/45 border border-white/75 hover:bg-black/65"
          }`}
          style={
            selected
              ? {
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }
              : undefined
          }
        >
          {selected && <Icon name="check" size={16} />}
        </button>
      )}

      {/* Top-right status badges + interactive Favorite star */}
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
        {onToggleFavorite && (
          <button
            type="button"
            data-tile-control="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(e);
            }}
            title={item.is_favorite ? "Remove from Favorites" : "Add to Favorites"}
            aria-label={item.is_favorite ? "Remove favorite" : "Mark favorite"}
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-all duration-150 ${
              item.is_favorite
                ? "opacity-100 bg-black/55 text-amber-300"
                : "opacity-0 group-hover:opacity-100 bg-black/50 text-white/90 hover:text-amber-300"
            }`}
          >
            <Icon name="star" size={15} filled={Boolean(item.is_favorite)} />
          </button>
        )}

        {showMetaOverlay && (
          <>
            {isVideo ? (
              <span className="pointer-events-none inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/65 text-white backdrop-blur-sm">
                <Icon name="play_circle" filled size={14} />
                {item.duration > 0 && <span>{formatDuration(item.duration)}</span>}
              </span>
            ) : item.has_motion ? (
              <span
                className="pointer-events-none inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/55 text-white backdrop-blur-sm"
                title="Motion Photo"
              >
                <Icon name="motion_photos_on" size={15} />
              </span>
            ) : null}
          </>
        )}
      </div>

      {showMetaOverlay && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-end justify-between gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <div className="flex flex-wrap gap-1">
            {item.labels.slice(0, 3).map((lbl) => (
              <span
                key={lbl}
                className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-black/60 text-white backdrop-blur-sm"
              >
                {lbl}
              </span>
            ))}
          </div>
          {item.face_count > 0 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] bg-black/60 text-white">
              <Icon name="face" size={13} />
              {item.face_count}
            </span>
          )}
        </div>
      )}
    </motion.div>
  );
}
