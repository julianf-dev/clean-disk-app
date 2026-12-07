export type CategoryId =
  | 'video_audio'
  | 'dev'
  | 'images'
  | 'apps'
  | 'downloads'
  | 'app_data'
  | 'documents'
  | 'ai_models'
  | 'other';

export interface CategorySummary {
  id: CategoryId;
  name: string;
  color: string;
  bytes: number;
  file_count: number;
}

export interface LargeFileEntry {
  path: string;
  name: string;
  parent_dir: string;
  category: CategoryId;
  category_label: string;
  size: number;
  modified_secs: number;
}

export interface FolderEntry {
  path: string;
  name: string;
  size: number;
  file_count: number;
  modified_secs: number;
}

export interface ProjectCleanable {
  path: string;
  project_name: string;
  project_path: string;
  kind: string;
  size: number;
  modified_secs: number;
}

export interface CleanupItem {
  id: string;
  name: string;
  description: string;
  path: string;
  category: string;
  size: number;
  file_count: number;
  safe: boolean;
}

export interface AppEntry {
  name: string;
  publisher: string;
  version: string;
  install_location: string;
  size: number;
}

export interface DiskInfo {
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  mount_point: string;
}

export interface ScanProgress {
  scanned_files: number;
  scanned_bytes: number;
  categories: CategorySummary[];
  done: boolean;
}

export interface ScanResult {
  root_path: string;
  disk_info: DiskInfo;
  total_scanned_bytes: number;
  total_files: number;
  categories: CategorySummary[];
  large_files: LargeFileEntry[];
  root_folders: FolderEntry[];
  projects: ProjectCleanable[];
}

export interface TrashProgress {
  current: number;
  total: number;
  current_name: string;
  deleted_count: number;
  skipped_count: number;
  done: boolean;
}

export type TabId = 'grandes' | 'carpetas' | 'proyectos' | 'limpieza' | 'apps';
export type SortMode = 'size' | 'name' | 'date';
