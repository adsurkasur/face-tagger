import type { PhotoItem } from "../types";
import { useItemSelection } from "./useItemSelection";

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
  return useItemSelection({
    items,
    getId: (item) => item.photo_id,
    disabled,
    onOpenItem,
    onShortcutFavorite,
    onShortcutAlbum,
    onShortcutDelete: onShortcutTrash,
  });
}
