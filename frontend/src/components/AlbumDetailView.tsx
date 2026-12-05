import { useEffect, useState } from "react";
import { api } from "../api";
import { useGallerySelection } from "../hooks/useGallerySelection";
import type { AlbumDetail, PhotoItem, ToastTone } from "../types";
import { BatchActionBar } from "./BatchActionBar";
import { Icon } from "./Icon";
import { PhotoTile } from "./PhotoTile";

interface AlbumDetailViewProps {
  albumId: number;
  lightboxOpen: boolean;
  onBack: () => void;
  onOpenPhoto: (items: PhotoItem[], index: number) => void;
  onToggleFavorite: (ids: number[], favorite: boolean) => void;
  onRequestAddToAlbum: (ids: number[]) => void;
  onRequestOrganize: (ids: number[]) => void;
  onRequestTrash: (ids: number[]) => void;
  onAlbumDeleted: () => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
}

export function AlbumDetailView({
  albumId,
  lightboxOpen,
  onBack,
  onOpenPhoto,
  onToggleFavorite,
  onRequestAddToAlbum,
  onRequestOrganize,
  onRequestTrash,
  onAlbumDeleted,
  onNotify,
}: AlbumDetailViewProps) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await api.albumDetail(albumId);
      setAlbum(data);
    } catch {
      onNotify("Failed to load album", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albumId]);

  const items = album?.items ?? [];
  const selection = useGallerySelection({
    items,
    disabled: lightboxOpen,
    onOpenItem: (idx) => onOpenPhoto(items, idx),
    onShortcutFavorite: (ids) => {
      const selected = items.filter((p) => ids.includes(p.photo_id));
      const allFav = selected.length > 0 && selected.every((p) => p.is_favorite);
      onToggleFavorite(ids, !allFav);
    },
    onShortcutAlbum: onRequestAddToAlbum,
    onShortcutTrash: onRequestTrash,
  });

  async function handleSync() {
    if (!album || syncing) return;
    setSyncing(true);
    try {
      const res = await api.syncAlbum(album.id);
      onNotify(
        `Synced "${album.name}": +${res.added} new match(es), ${res.item_count} total`,
        "success"
      );
      await load();
    } catch {
      onNotify("Failed to sync smart album", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRemoveFromAlbum(ids: number[]) {
    if (!album || ids.length === 0) return;
    try {
      await api.updateAlbumItems(album.id, ids, "remove");
      onNotify(`Removed ${ids.length} item(s) from album (disk files intact)`, "success");
      selection.clearSelection();
      await load();
    } catch {
      onNotify("Failed to remove items from album", "error");
    }
  }

  async function handleDeleteAlbum() {
    if (!album) return;
    if (!window.confirm(`Delete album "${album.name}"? Media files on disk will NOT be deleted.`)) {
      return;
    }
    try {
      await api.deleteAlbum(album.id);
      onNotify(`Deleted album "${album.name}" (disk files untouched)`, "success");
      onAlbumDeleted();
    } catch {
      onNotify("Failed to delete album", "error");
    }
  }

  if (loading && !album) {
    return (
      <div className="p-8 text-center text-sm" style={{ color: "var(--md-on-surface-variant)" }}>
        Loading album...
      </div>
    );
  }

  if (!album) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="text-sm">Album not found.</div>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
          style={{ backgroundColor: "var(--md-primary)", color: "var(--md-on-primary)" }}
        >
          Back to Albums
        </button>
      </div>
    );
  }

  const selectedItems = items.filter((p) => selection.selectedSet.has(p.photo_id));
  const allSelectedFav =
    selectedItems.length > 0 && selectedItems.every((p) => Boolean(p.is_favorite));

  return (
    <div className="space-y-5">
      <div
        className="rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{ backgroundColor: "var(--md-surface-container)" }}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
            style={{ backgroundColor: "var(--md-surface-high)" }}
            title="Back to Albums"
          >
            <Icon name="arrow_back" size={20} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-semibold truncate">{album.name}</h2>
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                style={{
                  backgroundColor: "var(--md-primary-container)",
                  color: "var(--md-on-primary-container)",
                }}
              >
                {album.kind === "smart_person"
                  ? `Smart (${album.rule?.match === "all" ? "All Together" : "Inclusive"})`
                  : "Soft Album"}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: "var(--md-on-surface-variant)" }}>
              {album.item_count} item(s)
              {album.description ? ` · ${album.description}` : ""}
              {album.rule?.include_labels?.length
                ? ` · People: ${album.rule.include_labels.join(", ")}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {album.kind === "smart_person" && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon name="sync" size={16} className={syncing ? "animate-spin" : ""} />
              <span>{syncing ? "Syncing..." : "Sync Smart Matches"}</span>
            </button>
          )}
          {items.length > 0 && (
            <>
              <a
                href={`/api/albums/${album.id}/export-zip`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon name="folder_zip" size={16} />
                <span>Download ZIP</span>
              </a>
              <button
                type="button"
                onClick={() => onRequestOrganize(items.map((p) => p.photo_id))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--md-primary)",
                  color: "var(--md-on-primary)",
                }}
              >
                <Icon name="drive_file_move" size={16} />
                <span>Organize All to Folder</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleDeleteAlbum}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-semibold cursor-pointer bg-red-500/15 text-red-400 hover:bg-red-500/25"
          >
            <Icon name="delete" size={16} />
            <span>Delete Album</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center text-sm"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          This album is empty. Select photos from Photos or People tabs to add items here.
        </div>
      ) : (
        <div
          className={`flex flex-wrap gap-2 sm:gap-2.5 ${
            selection.isPainting ? "cursor-crosshair select-none" : ""
          }`}
        >
          {items.map((p, idx) => (
            <PhotoTile
              key={p.photo_id}
              item={p}
              index={idx}
              selected={selection.selectedSet.has(p.photo_id)}
              selectionMode={selection.selectionMode}
              onClick={(e) => selection.handleTileClick(idx, e)}
              onToggleSelect={(e) => selection.toggleIndex(idx, e.shiftKey)}
              onPointerDownTile={(e) => selection.handlePointerDownTile(idx, e)}
              onToggleFavorite={() => onToggleFavorite([p.photo_id], !p.is_favorite)}
              showMetaOverlay
            />
          ))}
        </div>
      )}

      <BatchActionBar
        selectedCount={selection.selectedCount}
        totalCount={items.length}
        allSelectedFavorited={allSelectedFav}
        onSelectAll={selection.selectAll}
        onClear={selection.clearSelection}
        onFavorite={(fav) => onToggleFavorite(selection.selectedIds, fav)}
        onAddToAlbum={() => onRequestAddToAlbum(selection.selectedIds)}
        onOrganize={() => onRequestOrganize(selection.selectedIds)}
        onRemoveFromAlbum={() => handleRemoveFromAlbum(selection.selectedIds)}
        onTrash={() => onRequestTrash(selection.selectedIds)}
      />
    </div>
  );
}
