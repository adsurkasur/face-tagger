export type ThemeSeed = "sage" | "clay" | "ocean" | "amethyst";
export type ThemeMode = "dark" | "light";
export type NavTab = "photos" | "people" | "folders" | "tools";
export type MediaFilter = "all" | "faces" | "videos" | "motion";

export interface Stats {
  photos: number;
  photos_with_faces: number;
  videos: number;
  motion_photos: number;
  faces: number;
  clusters: number;
  labeled_clusters: number;
  hidden_clusters: number;
}

export interface ClusterThumb {
  face_id: number;
  thumb: string;
  photo_id: number;
  path: string;
}

export interface ClusterItem {
  cluster_id: number;
  label: string | null;
  face_count: number;
  ignored: boolean;
  cover_thumb: string | null;
  thumbs: ClusterThumb[];
}

export interface PhotoItem {
  photo_id: number;
  path: string;
  folder: string;
  filename: string;
  width: number;
  height: number;
  mtime: number;
  date_group: string;
  face_count: number;
  media_type: "image" | "video";
  has_motion: boolean;
  duration: number;
  labels: string[];
  preview_url: string;
}

export interface TimelineResponse {
  total: number;
  page: number;
  pages: number;
  items: PhotoItem[];
}

export interface ClusterFace {
  face_id: number;
  photo_id: number;
  thumb: string;
  det_score: number;
  path: string;
}

export interface CooccurrenceItem {
  cluster_id: number;
  label: string | null;
  cover_thumb: string | null;
  shared_photos: number;
}

export interface ClusterDetail {
  cluster_id: number;
  label: string | null;
  face_count: number;
  ignored: boolean;
  cover_thumb: string | null;
  faces: ClusterFace[];
  photos: PhotoItem[];
  cooccurrences: CooccurrenceItem[];
}

export interface PhotoFaceOverlay {
  face_id: number;
  cluster_id: number;
  label: string | null;
  ignored: boolean;
  det_score: number;
  thumb: string | null;
  bbox: [number, number, number, number];
  norm_bbox: [number, number, number, number];
}

export interface PhotoFacesResponse {
  photo_id: number;
  path: string;
  filename: string;
  folder: string;
  size_bytes: number;
  width: number;
  height: number;
  mtime: number;
  media_type: "image" | "video";
  has_motion: boolean;
  duration: number;
  faces: PhotoFaceOverlay[];
}

export interface FolderItem {
  folder: string;
  name: string;
  count: number;
  with_faces: number;
  sample_photo_id: number;
}

export interface LabelSummary {
  label: string;
  face_count: number;
  photo_count: number;
  cover_thumb: string | null;
}

export interface SystemInfo {
  version: string;
  platform: string;
  os_name: string;
  file_manager_label: string;
  file_manager_name: string;
}

export type ToastTone = "success" | "info" | "loading" | "error";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  durationMs?: number;
}
