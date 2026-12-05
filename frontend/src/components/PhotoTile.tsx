import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { PhotoItem } from "../types";
import { Icon } from "./Icon";

interface PhotoTileProps {
  item: PhotoItem;
  onClick: () => void;
  showMetaOverlay?: boolean;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function PhotoTile({ item, onClick, showMetaOverlay = false }: PhotoTileProps) {
  const rawRatio = item.width > 0 && item.height > 0 ? item.width / item.height : 1.33;
  const tileRatio = Math.max(0.45, Math.min(2.4, rawRatio));
  const isExtremeRatio = rawRatio < 0.45 || rawRatio > 2.4;
  const isVideo = item.media_type === "video";

  const imgRef = useRef<HTMLImageElement | null>(null);
  const mountedIdRef = useRef<number>(item.photo_id);
  const [loaded, setLoaded] = useState(false);

  function revealWhenDecoded(img: HTMLImageElement, targetId: number) {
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
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      revealWhenDecoded(el, item.photo_id);
    } else {
      setLoaded(false);
    }
  }, [item.photo_id]);

  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
      whileTap={{ scale: 0.985 }}
      type="button"
      onClick={onClick}
      className="ft-tile group relative overflow-hidden rounded-xl cursor-pointer focus:outline-none"
      style={
        {
          "--tile-ratio": tileRatio,
          backgroundColor: "var(--md-surface-container)",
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

      <img
        ref={imgRef}
        src={`${item.preview_url}?max_dim=480`}
        alt={item.filename}
        loading="lazy"
        decoding="async"
        onLoad={() => {
          if (imgRef.current) {
            revealWhenDecoded(imgRef.current, item.photo_id);
          } else {
            setLoaded(true);
          }
        }}
        onError={() => setLoaded(true)}
        className={`w-full h-full ${isExtremeRatio ? "object-contain" : "object-cover"} transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] ${
          loaded ? "opacity-100 scale-100 group-hover:scale-[1.03]" : "opacity-0 scale-[1.03]"
        }`}
      />

      {showMetaOverlay && (
        <>
          {isVideo ? (
            <span className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/65 text-white backdrop-blur-sm">
              <Icon name="play_circle" filled size={14} />
              {item.duration > 0 && <span>{formatDuration(item.duration)}</span>}
            </span>
          ) : item.has_motion ? (
            <span
              className="pointer-events-none absolute top-2 right-2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/55 text-white backdrop-blur-sm"
              title="Motion Photo"
            >
              <Icon name="motion_photos_on" size={15} />
            </span>
          ) : null}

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
        </>
      )}
    </motion.button>
  );
}
