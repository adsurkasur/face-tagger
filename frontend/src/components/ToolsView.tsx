import { useState } from "react";
import { motion } from "framer-motion";
import type { Stats, SystemInfo, ThemeMode, ThemeSeed } from "../types";
import { Icon } from "./Icon";

interface ToolsViewProps {
  stats: Stats | null;
  systemInfo: SystemInfo | null;
  themeSeed: ThemeSeed;
  onChangeSeed: (seed: ThemeSeed) => void;
  themeMode: ThemeMode;
  onChangeMode: (mode: ThemeMode) => void;
  onRecluster: () => Promise<void>;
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
}: ToolsViewProps) {
  const [running, setRunning] = useState(false);

  async function handleRecluster() {
    setRunning(true);
    try {
      await onRecluster();
    } finally {
      setRunning(false);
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
              { label: "Detected Faces", value: stats.faces, icon: "face" },
              { label: "Active Clusters", value: stats.clusters, icon: "groups" },
              { label: "Labeled People", value: stats.labeled_clusters, icon: "label" },
              { label: "Hidden Clusters", value: stats.hidden_clusters, icon: "visibility_off" },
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
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold cursor-pointer transition-transform active:scale-95 disabled:opacity-75"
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
            <a
              href="/api/export"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--md-secondary-container)",
                color: "var(--md-on-secondary-container)",
              }}
            >
              <Icon name="download" size={18} />
              <span>Download JSON</span>
            </a>
          </div>
        </div>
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
