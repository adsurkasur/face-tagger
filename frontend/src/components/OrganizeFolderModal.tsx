import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import type {
  AppSettings,
  BrowseResult,
  OrganizeMode,
  OrganizePreview,
  ToastTone,
} from "../types";
import { Icon } from "./Icon";

interface OrganizeFolderModalProps {
  photoIds: number[];
  onClose: () => void;
  onSuccess: (batchId: string, msg: string) => void;
  onOpenSettings: () => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function OrganizeFolderModal({
  photoIds,
  onClose,
  onSuccess,
  onOpenSettings,
  onNotify,
}: OrganizeFolderModalProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [browse, setBrowse] = useState<BrowseResult | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [mode, setMode] = useState<OrganizeMode>("copy");
  const [preview, setPreview] = useState<OrganizePreview | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingDir, setCreatingDir] = useState(false);
  const [executing, setExecuting] = useState(false);

  async function loadDir(path?: string) {
    try {
      const res = await api.browseDirs(path);
      setBrowse(res);
      if (res.current) {
        setSelectedFolder(res.current);
      } else if (res.roots.length > 0 && !selectedFolder) {
        // Jump into first root automatically so user immediately sees subfolders
        const sub = await api.browseDirs(res.roots[0]);
        setBrowse(sub);
        setSelectedFolder(sub.current || res.roots[0]);
      }
    } catch {
      onNotify("Could not browse folder inside allowed roots", "error");
    }
  }

  useEffect(() => {
    api
      .settings()
      .then((s) => {
        setSettings(s);
        return loadDir();
      })
      .catch(() => onNotify("Failed to load file settings", "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedFolder || photoIds.length === 0) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    api
      .previewOrganize(photoIds, selectedFolder, mode)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [photoIds, selectedFolder, mode]);

  async function handleMkdir() {
    const clean = newFolderName.trim();
    if (!clean || !selectedFolder || creatingDir) return;
    setCreatingDir(true);
    try {
      const created = await api.mkdir(selectedFolder, clean);
      setNewFolderName("");
      await loadDir(created.path);
      onNotify(`Created folder "${created.name}"`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create folder";
      onNotify(msg.replace(/^HTTP \d+:\s*/, ""), "error");
    } finally {
      setCreatingDir(false);
    }
  }

  async function handleExecute() {
    if (!selectedFolder || !preview?.can_execute || executing) return;
    setExecuting(true);
    try {
      const res = await api.executeOrganize(photoIds, selectedFolder, mode);
      const verb =
        res.mode === "move" ? "Moved" : res.mode === "copy" ? "Copied" : "Hardlinked";
      onSuccess(
        res.batch_id,
        `${verb} ${res.processed} file(s) to ${selectedFolder}${
          res.skipped ? ` (${res.skipped} already there)` : ""
        }`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Operation failed";
      onNotify(msg.replace(/^HTTP \d+:\s*/, ""), "error");
      setExecuting(false);
    }
  }

  const modeOptions: {
    id: OrganizeMode;
    label: string;
    icon: string;
    desc: string;
  }[] = [
    {
      id: "move",
      label: "Move",
      icon: "drive_file_move",
      desc: "Relocate file & Live Photo sidecar; DB path updates; undoable",
    },
    {
      id: "copy",
      label: "Copy",
      icon: "file_copy",
      desc: "Keep original untouched and copy to destination; undoable",
    },
    {
      id: "hardlink",
      label: "Hardlink",
      icon: "link",
      desc: "Appear in destination folder using 0 extra bytes (same drive only)",
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 shadow-2xl space-y-4"
        style={{
          backgroundColor: "var(--md-surface-high)",
          color: "var(--md-on-surface)",
          border: "1px solid var(--md-outline-variant)",
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <Icon name="drive_file_move" size={20} />
              <span>Organize into Disk Folder</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
              {photoIds.length} selected item(s). Choose destination folder and disk mode.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Write Mode Guard */}
        {settings && !settings.write_mode_enabled && (
          <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-1">
              <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                <Icon name="lock" size={16} />
                <span>Write Mode is Disabled (Read-Only Safe Mode)</span>
              </div>
              <p className="opacity-90">
                Disk moves, copies, hardlinks, and folder creation are locked until you opt in via
                Settings &rarr; File Management &amp; Safety.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-amber-400 text-black cursor-pointer shrink-0"
            >
              Enable in Tools
            </button>
          </div>
        )}

        {/* Operation Mode Picker */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {modeOptions.map((opt) => {
            const active = mode === opt.id;
            const disabledOpt =
              opt.id === "hardlink" && preview !== null && !preview.hardlink_supported;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabledOpt}
                onClick={() => setMode(opt.id)}
                className="p-3 rounded-2xl text-left cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: active
                    ? "var(--md-primary-container)"
                    : "var(--md-surface-container)",
                  color: active ? "var(--md-on-primary-container)" : "var(--md-on-surface)",
                  border: active
                    ? "1px solid var(--md-primary)"
                    : "1px solid transparent",
                }}
              >
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <Icon name={opt.icon} size={17} />
                  <span>{opt.label}</span>
                </div>
                <p className="text-[11px] opacity-80 mt-1 leading-snug">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Folder Browser */}
        <div
          className="p-3.5 rounded-2xl space-y-3"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs font-semibold">Destination Folder (Allowed Roots)</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {browse?.roots.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => loadDir(r)}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: "var(--md-surface-high)",
                    color: "var(--md-primary)",
                  }}
                >
                  {r.split(/[/\\]/).filter(Boolean).pop() || r}
                </button>
              ))}
            </div>
          </div>

          <div
            className="mono text-xs px-3 py-2 rounded-xl break-all flex items-center justify-between gap-2"
            style={{ backgroundColor: "var(--md-surface-high)" }}
          >
            <span>{selectedFolder || "Select an allowed folder..."}</span>
            {browse?.parent && (
              <button
                type="button"
                onClick={() => loadDir(browse.parent!)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-sans font-semibold cursor-pointer shrink-0"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon name="arrow_upward" size={13} />
                Up
              </button>
            )}
          </div>

          {/* Subdirectories */}
          <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {browse && browse.entries.length === 0 && (
              <div className="col-span-full text-xs opacity-65 py-2 px-1">
                No subfolders here. You can place files directly here or create a new folder below.
              </div>
            )}
            {browse?.entries.map((entry) => (
              <button
                key={entry.path}
                type="button"
                onClick={() => loadDir(entry.path)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-left cursor-pointer hover:opacity-90"
                style={{ backgroundColor: "var(--md-surface-high)" }}
              >
                <Icon name="folder" size={16} />
                <span className="truncate">{entry.name}</span>
              </button>
            ))}
          </div>

          {/* Create Subfolder */}
          {settings?.write_mode_enabled && selectedFolder && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleMkdir();
                }}
                placeholder="Create new subfolder..."
                className="flex-1 min-w-0 px-3 py-1.5 rounded-full text-xs outline-none"
                style={{
                  backgroundColor: "var(--md-surface-high)",
                  border: "1px solid var(--md-outline-variant)",
                }}
              />
              <button
                type="button"
                disabled={!newFolderName.trim() || creatingDir}
                onClick={handleMkdir}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: "var(--md-secondary-container)",
                  color: "var(--md-on-secondary-container)",
                }}
              >
                <Icon name="create_new_folder" size={15} />
                <span>New Folder</span>
              </button>
            </div>
          )}
        </div>

        {/* Dry-Run Preview */}
        {preview && (
          <div
            className="p-3.5 rounded-2xl text-xs space-y-1.5"
            style={{
              backgroundColor: "var(--md-surface-container)",
              border: "1px solid var(--md-outline-variant)",
            }}
          >
            <div className="font-semibold flex items-center justify-between">
              <span>Dry-Run Preview</span>
              <span>
                {preview.actionable_count} file(s) &middot; {formatBytes(preview.total_bytes)}
              </span>
            </div>
            {preview.sidecar_count > 0 && (
              <div style={{ color: "var(--md-on-surface-variant)" }}>
                &bull; Includes {preview.sidecar_count} paired Live Photo video sidecar(s).
              </div>
            )}
            {preview.same_dir_skipped > 0 && (
              <div style={{ color: "var(--md-on-surface-variant)" }}>
                &bull; {preview.same_dir_skipped} item(s) already in this folder will be skipped.
              </div>
            )}
            {preview.collisions > 0 && (
              <div className="text-amber-300">
                &bull; {preview.collisions} filename collision(s) will be auto-renamed safely.
              </div>
            )}
            {preview.multi_person_count > 0 && mode === "move" && (
              <div className="text-sky-300">
                &bull; Tip: {preview.multi_person_count} photo(s) contain multiple labeled people.
                Use Copy/Hardlink or Soft Albums if you do not want to relocate group photos.
              </div>
            )}
            {preview.reason && !preview.can_execute && (
              <div className="text-red-400 font-medium">{preview.reason}</div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview?.can_execute || executing}
            onClick={handleExecute}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--md-primary)",
              color: "var(--md-on-primary)",
            }}
          >
            {executing && <Icon name="progress_activity" size={15} className="animate-spin" />}
            <span>
              {executing
                ? "Working..."
                : `${mode === "move" ? "Move" : mode === "copy" ? "Copy" : "Hardlink"} ${
                    preview?.actionable_count ?? 0
                  } File(s)`}
            </span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
