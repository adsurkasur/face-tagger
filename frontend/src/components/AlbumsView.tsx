import { useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import type { AlbumSummary, LabelSummary, ToastTone } from "../types";
import { Icon } from "./Icon";

interface AlbumsViewProps {
  albums: AlbumSummary[];
  labels: LabelSummary[];
  onOpenAlbum: (albumId: number) => void;
  onRefresh: () => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
}

export function AlbumsView({
  albums,
  labels,
  onOpenAlbum,
  onRefresh,
  onNotify,
}: AlbumsViewProps) {
  const [showCreate, setShowCreate] = useState<"soft" | "smart_person" | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [matchMode, setMatchMode] = useState<"any" | "all">("any");
  const [busy, setBusy] = useState(false);

  function resetForm() {
    setShowCreate(null);
    setName("");
    setDesc("");
    setSelectedLabels([]);
    setMatchMode("any");
  }

  function toggleLabel(lbl: string) {
    setSelectedLabels((prev) => {
      const next = prev.includes(lbl) ? prev.filter((x) => x !== lbl) : [...prev, lbl];
      if (!name.trim() && next.length === 1) {
        setName(next[0]);
      }
      return next;
    });
  }

  async function handleCreate() {
    if (!showCreate || !name.trim() || busy) return;
    if (showCreate === "smart_person" && selectedLabels.length === 0) {
      onNotify("Pick at least one person for a Smart Album", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await api.createAlbum({
        name: name.trim(),
        description: desc.trim(),
        kind: showCreate,
        include_labels: selectedLabels,
        match: matchMode,
      });
      onNotify(
        showCreate === "smart_person"
          ? `Created Smart Album "${res.name}" (${res.item_count} matched photos/videos)`
          : `Created Soft Album "${res.name}"`,
        "success"
      );
      resetForm();
      onRefresh();
    } catch {
      onNotify("Failed to create album", "error");
    } finally {
      setBusy(false);
    }
  }

  const softAlbums = albums.filter((a) => a.kind === "soft");
  const smartAlbums = albums.filter((a) => a.kind === "smart_person");

  return (
    <div className="space-y-6">
      {/* Header & Create Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Albums</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
            Soft Albums &amp; Inclusive Smart Person Albums keep disk files untouched until you
            explicitly organize or export them.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowCreate("soft");
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--md-secondary-container)",
              color: "var(--md-on-secondary-container)",
            }}
          >
            <Icon name="create_new_folder" size={16} />
            <span>New Soft Album</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowCreate("smart_person");
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--md-primary)",
              color: "var(--md-on-primary)",
            }}
          >
            <Icon name="auto_awesome" size={16} />
            <span>New Smart Person Album</span>
          </button>
        </div>
      </div>

      {/* Inline Creation Card */}
      {showCreate && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-5 rounded-3xl space-y-4"
          style={{
            backgroundColor: "var(--md-surface-container)",
            border: "1px solid var(--md-outline-variant)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Icon
                name={showCreate === "smart_person" ? "auto_awesome" : "photo_album"}
                size={19}
              />
              <span>
                {showCreate === "smart_person"
                  ? "Create Smart Person Album"
                  : "Create Soft Album"}
              </span>
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Album title..."
              className="px-3.5 py-2.5 rounded-2xl text-sm outline-none"
              style={{
                backgroundColor: "var(--md-surface-high)",
                border: "1px solid var(--md-outline-variant)",
              }}
            />
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Optional note or description..."
              className="px-3.5 py-2.5 rounded-2xl text-sm outline-none"
              style={{
                backgroundColor: "var(--md-surface-high)",
                border: "1px solid var(--md-outline-variant)",
              }}
            />
          </div>

          {showCreate === "smart_person" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">Select People to Auto-Include:</span>
                <div className="inline-flex items-center gap-1 p-1 rounded-full text-xs" style={{ backgroundColor: "var(--md-surface-high)" }}>
                  <button
                    type="button"
                    onClick={() => setMatchMode("any")}
                    className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                    style={{
                      backgroundColor:
                        matchMode === "any" ? "var(--md-primary-container)" : "transparent",
                      color:
                        matchMode === "any"
                          ? "var(--md-on-primary-container)"
                          : "var(--md-on-surface-variant)",
                    }}
                  >
                    Inclusive (Any selected)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatchMode("all")}
                    className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                    style={{
                      backgroundColor:
                        matchMode === "all" ? "var(--md-primary-container)" : "transparent",
                      color:
                        matchMode === "all"
                          ? "var(--md-on-primary-container)"
                          : "var(--md-on-surface-variant)",
                    }}
                  >
                    Together (All in photo)
                  </button>
                </div>
              </div>

              {labels.length === 0 ? (
                <div className="text-xs opacity-70">
                  Name at least one person cluster in the People tab first.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {labels.map((l) => {
                    const active = selectedLabels.includes(l.label);
                    return (
                      <button
                        key={l.label}
                        type="button"
                        onClick={() => toggleLabel(l.label)}
                        className="inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active
                            ? "var(--md-primary)"
                            : "var(--md-surface-high)",
                          color: active ? "var(--md-on-primary)" : "var(--md-on-surface)",
                        }}
                      >
                        {l.cover_thumb ? (
                          <img
                            src={`/thumbs/${l.cover_thumb}`}
                            alt=""
                            className="w-5 h-5 rounded-full object-cover"
                          />
                        ) : (
                          <Icon name="person" size={16} />
                        )}
                        <span>{l.label}</span>
                        <span className="opacity-70">({l.photo_count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: "var(--md-surface-high)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!name.trim() || busy}
              onClick={handleCreate}
              className="px-5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: "var(--md-primary)",
                color: "var(--md-on-primary)",
              }}
            >
              {busy ? "Creating..." : "Create Album"}
            </button>
          </div>
        </motion.div>
      )}

      {albums.length === 0 && !showCreate ? (
        <div
          className="rounded-3xl p-10 text-center space-y-2"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="photo_album" size={40} className="opacity-60 mx-auto" />
          <div className="text-base font-semibold">No albums yet</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--md-on-surface-variant)" }}>
            Create a Soft Album for custom photo/video collections, or a Smart Person Album that
            automatically collects photos &amp; videos whenever someone is tagged.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {smartAlbums.length > 0 && (
            <section className="space-y-3">
              <h3
                className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                <Icon name="auto_awesome" size={15} />
                <span>Smart Person Albums ({smartAlbums.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {smartAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} onClick={() => onOpenAlbum(alb.id)} />
                ))}
              </div>
            </section>
          )}

          {softAlbums.length > 0 && (
            <section className="space-y-3">
              <h3
                className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: "var(--md-on-surface-variant)" }}
              >
                <Icon name="photo_album" size={15} />
                <span>Soft Albums ({softAlbums.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {softAlbums.map((alb) => (
                  <AlbumCard key={alb.id} album={alb} onClick={() => onOpenAlbum(alb.id)} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function AlbumCard({ album, onClick }: { album: AlbumSummary; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group rounded-3xl overflow-hidden text-left cursor-pointer transition-transform hover:-translate-y-0.5 flex flex-col"
      style={{ backgroundColor: "var(--md-surface-container)" }}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden" style={{ backgroundColor: "var(--md-surface-high)" }}>
        {album.cover_photo_id ? (
          <img
            src={`/api/photo/${album.cover_photo_id}?max_dim=480`}
            alt={album.name}
            loading="lazy"
            className="w-full h-full object-cover ft-tile-img ft-tile-ready"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center opacity-45">
            <Icon name={album.kind === "smart_person" ? "auto_awesome" : "photo_album"} size={36} />
          </div>
        )}
        {album.kind === "smart_person" && (
          <span
            className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-md"
            style={{
              backgroundColor: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
            }}
          >
            <Icon name="auto_awesome" size={13} />
            <span>{album.rule?.match === "all" ? "Together" : "Inclusive"}</span>
          </span>
        )}
      </div>
      <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
        <div>
          <div className="font-semibold text-sm truncate">{album.name}</div>
          {album.description && (
            <div className="text-xs truncate mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
              {album.description}
            </div>
          )}
        </div>
        <div className="text-xs font-medium pt-1" style={{ color: "var(--md-on-surface-variant)" }}>
          {album.item_count} item(s)
          {album.rule?.include_labels?.length
            ? ` · ${album.rule.include_labels.join(", ")}`
            : ""}
        </div>
      </div>
    </button>
  );
}
