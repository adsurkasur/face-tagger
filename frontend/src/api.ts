import type {
  ClusterDetail,
  ClusterItem,
  FolderItem,
  LabelSummary,
  MediaFilter,
  PhotoFacesResponse,
  Stats,
  SystemInfo,
  TimelineResponse,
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
};
