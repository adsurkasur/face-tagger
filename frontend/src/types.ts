export type ThemeSeed = "sage" | "clay" | "ocean" | "amethyst";
export type ThemeMode = "dark" | "light";
export type NavTab = "photos" | "people" | "albums" | "folders" | "trash" | "tools";
export type MediaFilter = "all" | "faces" | "videos" | "motion" | "favorites";
export type TimelineZoom = "day" | "month" | "year";
export type OrganizeMode = "move" | "copy" | "hardlink";

export interface Stats {
  photos: number;
  photos_with_faces: number;
  videos: number;
  motion_photos: number;
  favorites: number;
  trashed: number;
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
  day_group?: string;
  year_group?: string;
  face_count: number;
  media_type: "image" | "video";
  has_motion: boolean;
  duration: number;
  is_favorite?: boolean;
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
  data_dir?: string;
  db_path?: string;
  thumbs_dir?: string;
  exports_dir?: string;
  models_dir?: string;
  webview_dir?: string;
  logs_dir?: string;
  portable_mode?: boolean;
  app_mode?: "desktop" | "browser" | "server";
}

export interface AppSettings {
  write_mode_enabled: boolean;
  allowed_roots: string[];
  detected_roots: string[];
  os_trash_name: string;
}

export interface BrowseEntry {
  name: string;
  path: string;
}

export interface BrowseResult {
  current: string;
  parent: string | null;
  roots: string[];
  entries: BrowseEntry[];
}

export type SmartMatchMode = "any" | "only" | "all";

export interface SmartAlbumRule {
  include_labels: string[];
  match: SmartMatchMode;
}

export interface AlbumSummary {
  id: number;
  name: string;
  description: string;
  kind: "soft" | "smart_person";
  target_folder: string | null;
  rule: SmartAlbumRule | null;
  cover_photo_id: number | null;
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface AlbumDetail {
  id: number;
  name: string;
  description: string;
  kind: "soft" | "smart_person";
  target_folder: string | null;
  rule: SmartAlbumRule | null;
  cover_photo_id: number | null;
  item_count: number;
  items: PhotoItem[];
}

export interface OrganizePreview {
  can_execute: boolean;
  reason: string;
  write_mode_enabled: boolean;
  target_within_roots: boolean;
  target_folder: string;
  mode: OrganizeMode;
  count: number;
  actionable_count: number;
  total_bytes: number;
  sidecar_count: number;
  collisions: number;
  multi_person_count: number;
  same_dir_skipped: number;
  hardlink_supported: boolean;
  hardlink_reason: string;
}

export interface OrganizeExecuteResult {
  batch_id: string;
  mode: OrganizeMode;
  target_folder: string;
  processed: number;
  skipped: number;
  errors: string[];
}

export interface FileOpBatch {
  batch_id: string;
  op_type: "move" | "copy" | "hardlink" | "trash" | "soft_trash" | "restore";
  count: number;
  reverted: boolean;
  sample_src: string | null;
  sample_dst: string | null;
  created_at: string;
}

export interface TrashItem extends PhotoItem {
  deleted_at: string;
  original_path: string;
  staged_on_disk: boolean;
  size_bytes: number;
}

export interface TrashResponse {
  total: number;
  staged_count: number;
  soft_count: number;
  staged_bytes: number;
  os_trash_name: string;
  items: TrashItem[];
}

export type ToastTone = "success" | "info" | "loading" | "error";

export interface ToastItem {
  id: number;
  message: string;
  detail?: string;
  progress?: number | null;
  tone: ToastTone;
  durationMs?: number;
}

export interface ZipExportJob {
  job_id: string;
  album_id: number;
  status: "building" | "ready" | "error";
  filename: string;
  total_files: number;
  done_files: number;
  total_bytes: number;
  done_bytes: number;
  percent: number;
  current_file: string;
  zip_size_bytes: number;
  error: string | null;
}
