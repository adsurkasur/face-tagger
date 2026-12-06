import type { FolderItem } from "../types";
import { Icon } from "./Icon";

interface FoldersViewProps {
  folders: FolderItem[];
  loading?: boolean;
  onOpenFolder: (folderPath: string) => void;
}

export function FoldersView({
  folders,
  loading = false,
  onOpenFolder,
}: FoldersViewProps) {
  return (
    <div className="px-4 md:px-8 pb-28 md:pb-16">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Folders</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--md-on-surface-variant)" }}>
            Original folder structure on disk (read-only)
          </p>
        </div>
        {loading && folders.length === 0 && (
          <div
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium"
            style={{
              backgroundColor: "var(--md-surface-container)",
              color: "var(--md-on-surface-variant)",
            }}
          >
            <Icon name="progress_activity" size={15} className="animate-spin" />
            <span>Loading folders...</span>
          </div>
        )}
      </div>

      {loading && folders.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-3xl p-4 flex items-center gap-4"
              style={{ backgroundColor: "var(--md-surface-container)" }}
            >
              <div className="w-20 h-20 rounded-2xl shrink-0 ft-skeleton" />
              <div className="flex-1 space-y-2.5">
                <div className="h-4 w-2/3 rounded-full ft-skeleton" />
                <div className="h-3 w-5/6 rounded-full ft-skeleton" />
                <div className="h-3 w-1/2 rounded-full ft-skeleton" />
              </div>
            </div>
          ))}
        </div>
      ) : folders.length === 0 ? (
        <div
          className="rounded-3xl p-10 text-center space-y-2"
          style={{ backgroundColor: "var(--md-surface-container)" }}
        >
          <Icon name="folder_off" size={40} className="opacity-55 mx-auto" />
          <div className="text-base font-semibold">No folders indexed yet</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--md-on-surface-variant)" }}>
            Run <code className="mono">src.scan_faces</code> on your photo directory to index
            folders.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {folders.map((f) => (
            <button
              key={f.folder}
              type="button"
              onClick={() => onOpenFolder(f.folder)}
              className="group text-left rounded-3xl p-4 flex items-center gap-4 cursor-pointer transition-transform hover:-translate-y-0.5"
              style={{ backgroundColor: "var(--md-surface-container)" }}
            >
              <div
                className="w-20 h-20 rounded-2xl overflow-hidden shrink-0"
                style={{ backgroundColor: "var(--md-surface-high)" }}
              >
                <img
                  src={`/api/photo/${f.sample_photo_id}?max_dim=240`}
                  alt={f.name}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Icon name="folder" filled size={18} />
                  <span className="font-semibold text-base truncate">{f.name}</span>
                </div>
                <div
                  className="text-xs mt-1 truncate mono"
                  style={{ color: "var(--md-on-surface-variant)" }}
                >
                  {f.folder}
                </div>
                <div
                  className="flex items-center gap-3 mt-2 text-xs font-medium"
                  style={{ color: "var(--md-primary)" }}
                >
                  <span>{f.count.toLocaleString()} items</span>
                  <span>·</span>
                  <span>{f.with_faces.toLocaleString()} with faces</span>
                </div>
              </div>
              <Icon name="chevron_right" size={20} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
