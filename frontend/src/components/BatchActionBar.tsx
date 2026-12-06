import { AnimatePresence, motion } from "framer-motion";
import { Icon } from "./Icon";

interface BatchActionBarProps {
  selectedCount: number;
  totalCount: number;
  allSelectedFavorited?: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onFavorite?: (favorite: boolean) => void;
  onAddToAlbum?: () => void;
  onOrganize?: () => void;
  onRemoveFromAlbum?: () => void;
  onTrash?: () => void;
}

export function BatchActionBar({
  selectedCount,
  totalCount,
  allSelectedFavorited = false,
  onSelectAll,
  onClear,
  onFavorite,
  onAddToAlbum,
  onOrganize,
  onRemoveFromAlbum,
  onTrash,
}: BatchActionBarProps) {
  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ y: 28, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 28, opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
          className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] px-3 sm:px-4 py-2 rounded-full shadow-2xl flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center"
          style={{
            backgroundColor: "var(--md-surface-highest)",
            color: "var(--md-on-surface)",
            border: "1px solid var(--md-outline-variant)",
          }}
        >
          <span
            className="px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            {selectedCount} selected
          </span>

          {selectedCount < totalCount && (
            <button
              type="button"
              onClick={onSelectAll}
              className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer hover:opacity-85 whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-surface-container)",
                color: "var(--md-on-surface)",
              }}
              data-tooltip="Select all loaded items (Ctrl+A)"
            >
              All ({totalCount})
            </button>
          )}

          {onFavorite && (
            <button
              type="button"
              onClick={() => onFavorite(!allSelectedFavorited)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
              data-tooltip={allSelectedFavorited ? "Remove from Favorites (S)" : "Add to Favorites (S)"}
            >
              <Icon
                name="star"
                size={15}
                filled={allSelectedFavorited}
              />
              <span className="hidden sm:inline">
                {allSelectedFavorited ? "Unfavorite" : "Favorite"}
              </span>
            </button>
          )}

          {onAddToAlbum && (
            <button
              type="button"
              onClick={onAddToAlbum}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
              data-tooltip="Add to Soft Album (A)"
            >
              <Icon name="photo_album" size={15} />
              <span className="hidden sm:inline">Album</span>
            </button>
          )}

          {onOrganize && (
            <button
              type="button"
              onClick={onOrganize}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-primary)",
                color: "var(--md-on-primary)",
              }}
              data-tooltip="Move, Copy, or Hardlink files into a folder"
            >
              <Icon name="drive_file_move" size={15} />
              <span className="hidden sm:inline">Organize Folder</span>
            </button>
          )}

          {onRemoveFromAlbum && (
            <button
              type="button"
              onClick={onRemoveFromAlbum}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: "var(--md-tertiary-container)",
                color: "var(--md-on-tertiary-container)",
              }}
              data-tooltip="Remove selected photos from this album (keeps disk file)"
            >
              <Icon name="playlist_remove" size={15} />
              <span className="hidden sm:inline">Remove</span>
            </button>
          )}

          {onTrash && (
            <button
              type="button"
              onClick={onTrash}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap bg-red-500/20 text-red-400 hover:bg-red-500/30"
              data-tooltip="Move to Trash (Del)"
            >
              <Icon name="delete" size={15} />
              <span className="hidden sm:inline">Trash</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClear}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
            style={{ color: "var(--md-on-surface-variant)" }}
            data-tooltip="Clear selection (Esc)"
          >
            <Icon name="close" size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
