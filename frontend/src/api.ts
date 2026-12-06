import type {
  AlbumDetail,
  AlbumSummary,
  AppSettings,
  BrowseResult,
  ClusterDetail,
  ClusterItem,
  FileOpBatch,
  FolderItem,
  LabelSummary,
  MediaFilter,
  OrganizeExecuteResult,
  OrganizeMode,
  OrganizePreview,
  PhotoFacesResponse,
  Stats,
  SystemInfo,
  TimelineResponse,
  TrashResponse,
  ZipExportJob,
} from "./types";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  system: () => jsonFetch<SystemInfo>("/api/system"),
  openDataDir: () =>
    jsonFetch<{ status: string; path: string; file_manager_name?: string }>(
      "/api/system/open-data-dir",
      { method: "POST" }
    ),
  stats: () => jsonFetch<Stats>("/api/stats"),
  clusters: (includeIgnored = false) =>
    jsonFetch<ClusterItem[]>(`/api/clusters?include_ignored=${includeIgnored}`),
  clusterDetail: (clusterId: number) =>
    jsonFetch<ClusterDetail>(`/api/clusters/${clusterId}/detail`),
  setClusterLabel: (clusterId: number, label: string, mergeSameName = true) =>
    jsonFetch<{
      cluster_id: number;
      label: string | null;
      merged?: boolean;
      merged_from?: number;
      face_count?: number;
    }>(`/api/clusters/${clusterId}/label`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, merge_same_name: mergeSameName }),
    }),
  mergeByName: () =>
    jsonFetch<{ merged_groups: number; merged_clusters: number }>(
      "/api/clusters/merge-by-name",
      { method: "POST" }
    ),
  toggleClusterIgnore: (clusterId: number) =>
    jsonFetch<{ cluster_id: number; ignored: boolean }>(
      `/api/clusters/${clusterId}/ignore`,
      { method: "POST" }
    ),
  setClusterCover: (clusterId: number, faceId: number) =>
    jsonFetch<{ cluster_id: number; cover_face_id: number; cover_thumb: string }>(
      `/api/clusters/${clusterId}/cover`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ face_id: faceId }),
      }
    ),
  mergeClusters: (sourceIds: number[], targetId: number, label?: string) =>
    jsonFetch<{ target_id: number; merged_sources: number[]; face_count: number }>(
      "/api/clusters/merge",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_ids: sourceIds,
          target_id: targetId,
          label: label ?? null,
        }),
      }
    ),
  reassignFace: (faceId: number, targetClusterId: number) =>
    jsonFetch<{ face_id: number; old_cluster_id: number; new_cluster_id: number }>(
      `/api/faces/${faceId}/reassign`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_cluster_id: targetClusterId }),
      }
    ),
  timeline: (params: {
    page?: number;
    limit?: number;
    mediaFilter?: MediaFilter;
    folder?: string;
    q?: string;
    labels?: string[];
  }) => {
    const sp = new URLSearchParams();
    sp.set("page", String(params.page ?? 1));
    sp.set("limit", String(params.limit ?? 60));
    sp.set("media_filter", params.mediaFilter ?? "all");
    if (params.folder) sp.set("folder", params.folder);
    if (params.q) sp.set("q", params.q);
    if (params.labels && params.labels.length > 0) {
      sp.set("labels", params.labels.join(","));
    }
    return jsonFetch<TimelineResponse>(`/api/timeline?${sp.toString()}`);
  },
  photoFaces: (photoId: number) =>
    jsonFetch<PhotoFacesResponse>(`/api/photos/${photoId}/faces`),
  revealPhoto: (photoId: number) =>
    jsonFetch<{
      status: string;
      path: string;
      file_manager?: string;
      file_manager_name?: string;
    }>(`/api/photo/${photoId}/reveal`, {
      method: "POST",
    }),
  folders: () => jsonFetch<FolderItem[]>("/api/folders"),
  labels: () => jsonFetch<LabelSummary[]>("/api/labels"),
  recluster: () => jsonFetch<Stats>("/api/recluster", { method: "POST" }),

  // v1.1.0 Settings, Favorites, Albums, Physical Folder Ops, & Trash
  settings: () => jsonFetch<AppSettings>("/api/settings"),
  saveSettings: (writeModeEnabled: boolean, allowedRoots: string[]) =>
    jsonFetch<AppSettings>("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        write_mode_enabled: writeModeEnabled,
        allowed_roots: allowedRoots,
      }),
    }),
  browseDirs: (path?: string) => {
    const q = path ? `?path=${encodeURIComponent(path)}` : "";
    return jsonFetch<BrowseResult>(`/api/fs/browse${q}`);
  },
  mkdir: (parent: string, name: string) =>
    jsonFetch<{ name: string; path: string }>("/api/fs/mkdir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parent, name }),
    }),
  setFavorite: (photoIds: number[], favorite: boolean) =>
    jsonFetch<{ updated: number; favorite: boolean }>("/api/photos/favorite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photo_ids: photoIds, favorite }),
    }),
  albums: () => jsonFetch<AlbumSummary[]>("/api/albums"),
  createAlbum: (params: {
    name: string;
    description?: string;
    kind: "soft" | "smart_person";
    include_labels?: string[];
    match?: "any" | "only" | "all";
    photo_ids?: number[];
  }) =>
    jsonFetch<{
      id: number;
      name: string;
      kind: string;
      item_count: number;
      synced_added: number;
    }>("/api/albums", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: params.name,
        description: params.description ?? "",
        kind: params.kind,
        include_labels: params.include_labels ?? [],
        match: params.match ?? "any",
        photo_ids: params.photo_ids ?? [],
      }),
    }),
  albumDetail: (albumId: number) => jsonFetch<AlbumDetail>(`/api/albums/${albumId}`),
  updateAlbum: (
    albumId: number,
    patch: {
      name?: string;
      description?: string;
      cover_photo_id?: number;
      include_labels?: string[];
      match?: "any" | "only" | "all";
    }
  ) =>
    jsonFetch<{ id: number; status: string }>(`/api/albums/${albumId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
  deleteAlbum: (albumId: number) =>
    jsonFetch<{ id: number; deleted: boolean }>(`/api/albums/${albumId}`, {
      method: "DELETE",
    }),
  updateAlbumItems: (
    albumId: number,
    photoIds: number[],
    action: "add" | "remove" = "add"
  ) =>
    jsonFetch<{ album_id: number; changed: number; item_count: number }>(
      `/api/albums/${albumId}/items`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo_ids: photoIds, action }),
      }
    ),
  syncAlbum: (albumId: number) =>
    jsonFetch<{ album_id: number; added: number; item_count: number }>(
      `/api/albums/${albumId}/sync`,
      { method: "POST" }
    ),
  startAlbumZip: (albumId: number) =>
    jsonFetch<ZipExportJob>(`/api/albums/${albumId}/export-zip/start`, {
      method: "POST",
    }),
  exportStatus: (jobId: string) =>
    jsonFetch<ZipExportJob>(`/api/exports/${jobId}/status`),
  previewOrganize: (photoIds: number[], targetFolder: string, mode: OrganizeMode) =>
    jsonFetch<OrganizePreview>("/api/ops/organize/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        photo_ids: photoIds,
        target_folder: targetFolder,
        mode,
      }),
    }),
  executeOrganize: (photoIds: number[], targetFolder: string, mode: OrganizeMode) =>
    jsonFetch<OrganizeExecuteResult>("/api/ops/organize/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        photo_ids: photoIds,
        target_folder: targetFolder,
        mode,
      }),
    }),
  opsHistory: () => jsonFetch<FileOpBatch[]>("/api/ops/history"),
  undoBatch: (batchId: string) =>
    jsonFetch<{ batch_id: string; reverted_count: number; errors: string[] }>(
      `/api/ops/undo/${batchId}`,
      { method: "POST" }
    ),
  trash: () => jsonFetch<TrashResponse>("/api/trash"),
  moveToTrash: (photoIds: number[]) =>
    jsonFetch<{
      batch_id: string;
      moved: number;
      staged_physical: number;
      soft_hidden: number;
      errors: string[];
    }>("/api/trash/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photo_ids: photoIds }),
    }),
  restoreFromTrash: (photoIds: number[]) =>
    jsonFetch<{ restored: number; errors: string[] }>("/api/trash/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photo_ids: photoIds }),
    }),
  emptyTrash: (photoIds?: number[], permanentBypass = false) =>
    jsonFetch<{
      emptied_count: number;
      recycle_bin_count: number;
      permanent_count: number;
      index_only_count: number;
      freed_bytes: number;
      os_trash_name: string;
      errors: string[];
    }>("/api/trash/empty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        photo_ids: photoIds ?? null,
        permanent_bypass: permanentBypass,
      }),
    }),
};
