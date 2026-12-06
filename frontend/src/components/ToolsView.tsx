import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import { downloadFileWithProgress, formatDownloadBytes } from "../lib/download";
import type {
  AppSettings,
  FileOpBatch,
  Stats,
  SystemInfo,
  ThemeMode,
  ThemeSeed,
  ToastTone,
} from "../types";
import { Icon } from "./Icon";

interface ToolsViewProps {
  stats: Stats | null;
  systemInfo: SystemInfo | null;
  themeSeed: ThemeSeed;
  onChangeSeed: (seed: ThemeSeed) => void;
  themeMode: ThemeMode;
  onChangeMode: (mode: ThemeMode) => void;
  onRecluster: () => Promise<void>;
  onUndoBatch: (batchId: string) => Promise<void>;
  onDataChanged: () => void;
  onNotify: (msg: string, tone?: ToastTone, durationMs?: number) => number;
  onResolveToast?: (
    id: number,
    msg: string,
    tone: Exclude<ToastTone, "loading">,
    durationMs?: number
  ) => void;
}

const SEEDS: { id: ThemeSeed; name: string; desc: string; swatch: string; container: string }[] = [
  { id: "sage", name: "Sage Botanical", desc: "Calm organic green", swatch: "#A8D5A2", container: "#2A4F2B" },
  { id: "clay", name: "Warm Clay", desc: "Soft terracotta warmth", swatch: "#FFB59D", container: "#733520" },
  { id: "ocean", name: "Ocean Slate", desc: "Cool crisp blue", swatch: "#9ECAFF", container: "#00497D" },
  { id: "amethyst", name: "Amethyst Dusk", desc: "Expressive violet tint", swatch: "#DFB8FF", container: "#613285" },
];

export function ToolsView({
  stats,
  systemInfo,
  themeSeed,
  onChangeSeed,
  themeMode,
  onChangeMode,
  onRecluster,
  onUndoBatch,
  onDataChanged,
  onNotify,
  onResolveToast,
}: ToolsViewProps) {
  const [running, setRunning] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [history, setHistory] = useState<FileOpBatch[]>([]);
  const [newRootInput, setNewRootInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [openingDataDir, setOpeningDataDir] = useState(false);

  const refreshSafety = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([api.settings(), api.opsHistory()]);
      setSettings(s);
      setHistory(h);
    } catch {
      // Ignore silent failure on background refresh
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  useEffect(() => {
    refreshSafety();
  }, [refreshSafety]);

  async function updateSafetySettings(writeEnabled: boolean, roots: string[]) {
    if (savingSettings) return;
    setSavingSettings(true);
    const tid = onNotify("Saving safety settings...", "loading");
    try {
      const updated = await api.saveSettings(writeEnabled, roots);
      setSettings(updated);
      const msg = updated.write_mode_enabled
        ? "Write Mode enabled inside Allowed Library Roots"
        : "Read-Only Safe Mode enabled";
      if (onResolveToast) {
        onResolveToast(tid, msg, updated.write_mode_enabled ? "info" : "success");
      } else {
        onNotify(msg, updated.write_mode_enabled ? "info" : "success");
      }
      onDataChanged();
    } catch {
      if (onResolveToast) {
        onResolveToast(tid, "Failed to update safety settings", "error");
      } else {
        onNotify("Failed to update safety settings", "error");
      }
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleUndo(batchId: string) {
    if (undoingId) return;
    setUndoingId(batchId);
    try {
      await onUndoBatch(batchId);
      await refreshSafety();
    } finally {
      setUndoingId(null);
    }
  }

  async function handleRecluster() {
    setRunning(true);
    try {
      await onRecluster();
    } finally {
      setRunning(false);
    }
  }

  async function handleDownloadJson() {
    if (exportingJson) return;
    setExportingJson(true);
    const tid = onNotify("Exporting JSON tag mapping...", "loading");
    try {
      const res = await downloadFileWithProgress("/api/export", "face-tags-export.json");
      const msg = `Exported "${res.filename}" (${formatDownloadBytes(res.sizeBytes)})`;
      if (onResolveToast) onResolveToast(tid, msg, "success", 3200);
      else onNotify(msg, "success", 3200);
    } catch {
      if (onResolveToast) onResolveToast(tid, "Failed to export JSON mapping", "error");
      else onNotify("Failed to export JSON mapping", "error");
    } finally {
      setExportingJson(false);
    }
  }

  async function handleOpenDataDir() {
    if (openingDataDir) return;
    setOpeningDataDir(true);
    const tid = onNotify(
      `Opening ${systemInfo?.file_manager_name ?? "File Manager"}...`,
      "loading"
    );
    try {
      const res = await api.openDataDir();
      const msg = `Opened data folder in ${res.file_manager_name || "File Manager"}`;
      if (onResolveToast) onResolveToast(tid, msg, "success", 2600);
      else onNotify(msg, "success", 2600);
    } catch {
      if (onResolveToast) onResolveToast(tid, "Failed to open data folder", "error");
      else onNotify("Failed to open data folder", "error");
    } finally {
      setOpeningDataDir(false);
    }
  }

  async function handleCopyDataDir() {
    const pathText = systemInfo?.data_dir;
    if (!pathText) return;
    try {
      await navigator.clipboard.writeText(pathText);
      onNotify("Data folder path copied", "success", 2000);
    } catch {
      onNotify("Could not copy path", "error");
    }
  }

  return (
    <div className="px-4 md:px-8 pb-28 md:pb-16 max-w-4xl space-y-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
          Appearance, Material You palette, and local media library management
        </p>
      </div>

      {/* Section 1: Appearance */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold" style={{ color: "var(--md-primary)" }}>
            Appearance
          </h2>

          <div
            className="inline-flex p-1 rounded-full"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            {(["dark", "light"] as ThemeMode[]).map((mode) => {
              const active = themeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeMode(mode)}
                  className="relative inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                >
                  {active && (
                    <motion.div
                      layoutId="mode-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full"
                      style={{ backgroundColor: "var(--md-secondary-container)" }}
                    />
                  )}
                  <span
                    className="relative z-10 inline-flex items-center gap-1.5 capitalize"
                    style={{
                      color: active
                        ? "var(--md-on-secondary-container)"
                        : "var(--md-on-surface-variant)",
                    }}
                  >
                    <Icon name={mode === "dark" ? "dark_mode" : "light_mode"} filled={active} size={16} />
                    <span>{mode}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {SEEDS.map((s) => {
            const selected = themeSeed === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeSeed(s.id)}
                className="text-left rounded-3xl p-4 flex items-center gap-3.5 cursor-pointer transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: selected
                    ? "var(--md-primary-container)"
                    : "var(--md-surface-container)",
                  color: selected
                    ? "var(--md-on-primary-container)"
                    : "var(--md-on-surface)",
                  outline: selected ? "2px solid var(--md-primary)" : "none",
                }}
              >
                <div
                  className="w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center relative"
                  style={{ backgroundColor: s.container }}
                >
                  <div className="w-5 h-5 rounded-full" style={{ backgroundColor: s.swatch }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{s.name}</div>
                  <div className="text-xs opacity-75 truncate">{s.desc}</div>
                </div>
                {selected && <Icon name="check_circle" filled size={20} />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Library & Data */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--md-primary)" }}>
          Library &amp; Data
        </h2>

        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Items", value: stats.photos, icon: "photo_library" },
              { label: "With Faces", value: stats.photos_with_faces, icon: "portrait" },
              { label: "Motion Photos", value: stats.motion_photos, icon: "motion_photos_on" },
              { label: "Videos", value: stats.videos, icon: "movie" },
              { label: "Favorites", value: stats.favorites ?? 0, icon: "star" },
              { label: "Detected Faces", value: stats.faces, icon: "face" },
              { label: "Labeled People", value: stats.labeled_clusters, icon: "label" },
              { label: "In Trash", value: stats.trashed ?? 0, icon: "delete" },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-3xl p-4 flex flex-col gap-1.5"
                style={{ backgroundColor: "var(--md-surface-container)" }}
              >
                <div style={{ color: "var(--md-primary)" }}>
                  <Icon name={m.icon} filled size={20} />
                </div>
                <div className="text-2xl font-bold tracking-tight">{m.value.toLocaleString()}</div>
                <div className="text-xs" style={{ color: "var(--md-on-surface-variant)" }}>
                  {m.label}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div
            className="rounded-3xl p-5 flex flex-col justify-between gap-4"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div>
              <div className="flex items-center gap-2 font-semibold text-base">
                <Icon name="hub" size={20} />
                <span>Re-Cluster Faces</span>
              </div>
              <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
                Runs prototype-guided clustering: uses your named &amp; merged people as training anchors to match newly scanned faces automatically, then groups remaining unknown faces with DBSCAN.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRecluster}
              disabled={running}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-75 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              <Icon
                name={running ? "progress_activity" : "play_arrow"}
                size={18}
                className={running ? "animate-spin" : ""}
              />
              <span>{running ? "Clustering..." : "Run Re-Cluster"}</span>
            </button>
          </div>

          <div
            className="rounded-3xl p-5 flex flex-col justify-between gap-4"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div>
              <div className="flex items-center gap-2 font-semibold text-base">
                <Icon name="data_object" size={20} />
                <span>Export Tag Mapping</span>
              </div>
              <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
                Download a JSON mapping of every labeled photo path to the people detected inside it.
              </p>
            </div>
            <button
              type="button"
              disabled={exportingJson}
              onClick={handleDownloadJson}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-75 disabled:cursor-wait"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon
                name={exportingJson ? "progress_activity" : "download"}
                size={18}
                className={exportingJson ? "animate-spin" : ""}
              />
              <span>{exportingJson ? "Exporting..." : "Download JSON"}</span>
            </button>
          </div>
        </div>

        {systemInfo?.data_dir && (
          <div
            className="rounded-3xl p-5 space-y-3"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon name="inventory_2" size={20} />
                  <span className="font-semibold text-base">App Data Storage</span>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      backgroundColor: systemInfo.portable_mode
                        ? "var(--md-primary-container)"
                        : "var(--md-secondary-container)",
                      color: systemInfo.portable_mode
                        ? "var(--md-on-primary-container)"
                        : "var(--md-on-secondary-container)",
                    }}
                  >
                    {systemInfo.portable_mode ? "Portable Mode" : "Custom / User Data Dir"}
                  </span>
                  {systemInfo.app_mode === "desktop" && (
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                      style={{
                        backgroundColor: "var(--md-surface-high)",
                        color: "var(--md-on-surface-variant)",
                      }}
                    >
                      Desktop Window
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
                  All index databases, cached crops, temporary ZIP exports, AI weights, WebView state, and logs stay inside this folder while original media remains untouched.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleCopyDataDir}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: "var(--md-surface-high)",
                    color: "var(--md-on-surface)",
                  }}
                >
                  <Icon name="content_copy" size={15} />
                  <span>Copy Path</span>
                </button>
                <button
                  type="button"
                  disabled={openingDataDir}
                  onClick={handleOpenDataDir}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-65 disabled:cursor-wait"
                  style={{
                    backgroundColor: "var(--md-secondary-container)",
                    color: "var(--md-on-secondary-container)",
                  }}
                >
                  <Icon
                    name={openingDataDir ? "progress_activity" : "folder_open"}
                    size={16}
                    className={openingDataDir ? "animate-spin" : ""}
                  />
                  <span>{openingDataDir ? "Opening..." : "Open Data Folder"}</span>
                </button>
              </div>
            </div>

            <div
              className="mono text-xs px-3.5 py-2 rounded-xl break-all"
              style={{ backgroundColor: "var(--md-surface-high)" }}
            >
              {systemInfo.data_dir}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[
                { dir: "faces.db", note: "SQLite WAL index" },
                { dir: "thumbs/", note: "Face & video crops" },
                { dir: "models/", note: "InsightFace buffalo_l" },
                { dir: "exports/", note: "ZIP staging" },
                { dir: "webview/", note: "Theme & session state" },
                { dir: "logs/", note: "Desktop app log" },
              ].map((entry) => (
                <span
                  key={entry.dir}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px]"
                  style={{
                    backgroundColor: "var(--md-surface-high)",
                    color: "var(--md-on-surface-variant)",
                  }}
                >
                  <code className="mono font-semibold" style={{ color: "var(--md-on-surface)" }}>
                    {entry.dir}
                  </code>
                  <span>&middot; {entry.note}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2.5: File Management & Safety */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--md-primary)" }}>
          File Management &amp; Safety
        </h2>

        {loadingSettings && !settings ? (
          <div
            className="rounded-3xl p-5 space-y-4"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--md-on-surface-variant)" }}>
              <Icon name="progress_activity" size={16} className="animate-spin" />
              <span>Loading file safety settings...</span>
            </div>
            <div className="h-10 rounded-2xl ft-skeleton" />
            <div className="h-24 rounded-2xl ft-skeleton" />
          </div>
        ) : settings && (
          <div
            className="rounded-3xl p-5 space-y-5"
            style={{ backgroundColor: "var(--md-surface-container)" }}
          >
            {/* Read-only / Write Mode toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 font-semibold text-base">
                  <Icon
                    name={settings.write_mode_enabled ? "lock_open" : "lock"}
                    size={20}
                    className={settings.write_mode_enabled ? "text-amber-300" : "text-emerald-400"}
                  />
                  <span>
                    {settings.write_mode_enabled
                      ? "Write Mode Enabled (Guarded)"
                      : "Read-Only Safe Mode (Default)"}
                  </span>
                </div>
                <p
                  className="text-xs mt-1 leading-relaxed max-w-xl"
                  style={{ color: "var(--md-on-surface-variant)" }}
                >
                  When disabled, Soft Albums &amp; Soft Trash only update the SQLite index and
                  never move or modify disk files. Enable Write Mode to allow folder Move / Copy /
                  Hardlink and staged disk Trash (sent to {settings.os_trash_name} on Empty).
                </p>
              </div>

              <button
                type="button"
                disabled={savingSettings}
                onClick={() =>
                  updateSafetySettings(!settings.write_mode_enabled, settings.allowed_roots)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0 transition-colors disabled:opacity-65 disabled:cursor-wait"
                style={{
                  backgroundColor: settings.write_mode_enabled
                    ? "var(--md-primary)"
                    : "var(--md-secondary-container)",
                  color: settings.write_mode_enabled
                    ? "var(--md-on-primary)"
                    : "var(--md-on-secondary-container)",
                }}
              >
                {savingSettings && (
                  <Icon name="progress_activity" size={14} className="animate-spin" />
                )}
                <span>
                  {savingSettings
                    ? "Saving..."
                    : settings.write_mode_enabled
                    ? "Disable Write Mode"
                    : "Enable Write Mode"}
                </span>
              </button>
            </div>

            {/* Allowed Library Roots */}
            <div
              className="p-4 rounded-2xl space-y-3"
              style={{ backgroundColor: "var(--md-surface-high)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold">Allowed Library Root Boundaries</div>
                {settings.detected_roots.length > 0 && (
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={() =>
                      updateSafetySettings(settings.write_mode_enabled, settings.detected_roots)
                    }
                    className="text-[11px] font-semibold cursor-pointer"
                    style={{ color: "var(--md-primary)" }}
                  >
                    Use Detected Roots
                  </button>
                )}
              </div>

              {settings.allowed_roots.length === 0 ? (
                <div className="text-xs opacity-70">No allowed roots configured yet.</div>
              ) : (
                <div className="space-y-1.5">
                  {settings.allowed_roots.map((root) => (
                    <div
                      key={root}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs"
                      style={{ backgroundColor: "var(--md-surface-container)" }}
                    >
                      <span className="mono truncate">{root}</span>
                      <button
                        type="button"
                        disabled={savingSettings}
                        onClick={() =>
                          updateSafetySettings(
                            settings.write_mode_enabled,
                            settings.allowed_roots.filter((r) => r !== root)
                          )
                        }
                        className="text-red-400 hover:text-red-300 cursor-pointer shrink-0"
                        data-tooltip="Remove root"
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newRootInput}
                  onChange={(e) => setNewRootInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newRootInput.trim()) {
                      updateSafetySettings(settings.write_mode_enabled, [
                        ...settings.allowed_roots,
                        newRootInput.trim(),
                      ]);
                      setNewRootInput("");
                    }
                  }}
                  placeholder="Add folder root path (e.g. D:\Pictures or /Users/me/Pictures)..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-full text-xs outline-none"
                  style={{
                    backgroundColor: "var(--md-surface-container)",
                    border: "1px solid var(--md-outline-variant)",
                  }}
                />
                <button
                  type="button"
                  disabled={!newRootInput.trim() || savingSettings}
                  onClick={() => {
                    if (!newRootInput.trim()) return;
                    updateSafetySettings(settings.write_mode_enabled, [
                      ...settings.allowed_roots,
                      newRootInput.trim(),
                    ]);
                    setNewRootInput("");
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--md-primary)",
                    color: "var(--md-on-primary)",
                  }}
                >
                  Add Root
                </button>
              </div>
            </div>

            {/* Undo Operations Journal */}
            <div
              className="p-4 rounded-2xl space-y-2.5"
              style={{ backgroundColor: "var(--md-surface-high)" }}
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold">Recent File Operations Journal (Undo)</div>
                <span className="text-[11px]" style={{ color: "var(--md-on-surface-variant)" }}>
                  Last {history.length} batch(es)
                </span>
              </div>

              {history.length === 0 ? (
                <div className="text-xs opacity-70">No file move/copy/hardlink/trash batches yet.</div>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {history.map((b) => (
                    <div
                      key={b.batch_id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
                      style={{ backgroundColor: "var(--md-surface-container)" }}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold capitalize">
                          {b.op_type.replace("_", " ")} &middot; {b.count} item(s)
                          {b.reverted && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full opacity-75">
                              Reverted
                            </span>
                          )}
                        </div>
                        {(b.sample_dst || b.sample_src) && (
                          <div
                            className="mono text-[11px] truncate opacity-75"
                            data-tooltip={b.sample_dst || b.sample_src || undefined}
                          >
                            {b.sample_dst || b.sample_src}
                          </div>
                        )}
                      </div>

                      {!b.reverted && b.op_type !== "restore" && (
                        <button
                          type="button"
                          disabled={undoingId === b.batch_id}
                          onClick={() => handleUndo(b.batch_id)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-65"
                          style={{
                            backgroundColor: "var(--md-secondary-container)",
                            color: "var(--md-on-secondary-container)",
                          }}
                        >
                          <Icon
                            name={undoingId === b.batch_id ? "progress_activity" : "undo"}
                            size={14}
                            className={undoingId === b.batch_id ? "animate-spin" : ""}
                          />
                          <span>{undoingId === b.batch_id ? "Undoing..." : "Undo"}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 3: About */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold" style={{ color: "var(--md-primary)" }}>
          About
        </h2>

        <div
          className="rounded-3xl p-5 md:p-6 space-y-5"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          {/* App Identity Row */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-semibold tracking-tight">Face Tagger Gallery</h3>
                <span
                  className="mono px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                  style={{
                    backgroundColor: "var(--md-primary-container)",
                    color: "var(--md-on-primary-container)",
                  }}
                >
                  v{systemInfo?.version ?? "1.0.0"}
                </span>
                {systemInfo?.os_name && (
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                    style={{
                      backgroundColor: "var(--md-surface-high)",
                      color: "var(--md-on-surface-variant)",
                    }}
                  >
                    {systemInfo.os_name}
                  </span>
                )}
              </div>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
                Cross-platform, privacy-first gallery &amp; prototype-guided face clustering for photos, Motion Photos, and videos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--md-tertiary-container)",
                  color: "var(--md-on-tertiary-container)",
                }}
              >
                <Icon name="verified_user" size={15} filled />
                <span>Read-Only · MIT License</span>
              </span>
            </div>
          </div>

          {/* Generative AI Usage & Ethics Card */}
          <div
            className="rounded-2xl p-4 space-y-2.5"
            style={{ backgroundColor: "var(--md-surface-high)" }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span style={{ color: "var(--md-primary)" }}>
                <Icon name="auto_awesome" size={18} filled />
              </span>
              <span>Generative AI Transparency &amp; Privacy Ethics</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--md-on-surface-variant)" }}>
              Face Tagger Gallery was crafted in collaboration with{" "}
              <strong style={{ color: "var(--md-on-surface)" }}>Google Gemini (Antigravity)</strong>{" "}
              for architecture design, backend engineering, and Material You UI polish, following strict local-first principles:
            </p>
            <ul className="text-xs space-y-1.5 pt-1" style={{ color: "var(--md-on-surface-variant)" }}>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0" style={{ color: "var(--md-primary)" }}>
                  <Icon name="memory" size={15} />
                </span>
                <span>
                  <strong style={{ color: "var(--md-on-surface)" }}>100% On-Device Inference</strong> — face detection (InsightFace{" "}
                  <code className="mono text-[11px]">buffalo_l</code> via CUDA / CoreML / ROCm / CPU), embeddings, and prototype clustering execute completely offline; zero images or biometrics ever leave your machine.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0" style={{ color: "var(--md-primary)" }}>
                  <Icon name="lock" size={15} />
                </span>
                <span>
                  <strong style={{ color: "var(--md-on-surface)" }}>Read-Only Media Integrity</strong> — original libraries are never modified, moved, or overwritten; only SQLite indexes and lightweight face crops are stored locally.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0" style={{ color: "var(--md-primary)" }}>
                  <Icon name="person_check" size={15} />
                </span>
                <span>
                  <strong style={{ color: "var(--md-on-surface)" }}>Human-in-the-Loop Control</strong> — automated clusters serve only as suggestions; naming, merging, and training anchors stay under explicit owner approval.
                </span>
              </li>
            </ul>
          </div>

          {/* Public Repository & Author Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="https://github.com/adsurkasur/face-tagger"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--md-primary-container)",
                color: "var(--md-on-primary-container)",
              }}
            >
              <Icon name="folder_code" size={16} />
              <span className="mono text-[11px]">adsurkasur/face-tagger</span>
              <Icon name="open_in_new" size={14} />
            </a>

            <a
              href="https://github.com/adsurkasur"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon name="person" size={16} />
              <span>GitHub @adsurkasur</span>
              <Icon name="open_in_new" size={14} />
            </a>
          </div>

          {/* Built With Stack Chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t" style={{ borderColor: "var(--md-outline-variant)" }}>
            <span className="text-[11px] font-medium mr-1" style={{ color: "var(--md-on-surface-variant)" }}>
              Stack:
            </span>
            {[
              "Python 3.10+",
              "FastAPI",
              "SQLite WAL",
              "InsightFace · ONNX",
              "React 19",
              "Framer Motion",
              "Tailwind CSS v4",
              "Material You",
            ].map((tech) => (
              <span
                key={tech}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--md-surface-high)",
                  color: "var(--md-on-surface-variant)",
                }}
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
