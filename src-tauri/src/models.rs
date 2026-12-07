use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CategoryId {
    VideoAudio,
    Dev,
    Images,
    Apps,
    Downloads,
    AppData,
    Documents,
    AiModels,
    Other,
}

impl CategoryId {
    pub const ALL: [CategoryId; 9] = [
        CategoryId::VideoAudio,
        CategoryId::Dev,
        CategoryId::Images,
        CategoryId::Apps,
        CategoryId::Downloads,
        CategoryId::AppData,
        CategoryId::Documents,
        CategoryId::AiModels,
        CategoryId::Other,
    ];

    pub fn index(self) -> usize {
        match self {
            CategoryId::VideoAudio => 0,
            CategoryId::Dev => 1,
            CategoryId::Images => 2,
            CategoryId::Apps => 3,
            CategoryId::Downloads => 4,
            CategoryId::AppData => 5,
            CategoryId::Documents => 6,
            CategoryId::AiModels => 7,
            CategoryId::Other => 8,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            CategoryId::VideoAudio => "Vídeo y audio",
            CategoryId::Dev => "Desarrollo",
            CategoryId::Images => "Imágenes",
            CategoryId::Apps => "Apps",
            CategoryId::Downloads => "Descargas",
            CategoryId::AppData => "Datos de apps",
            CategoryId::Documents => "Documentos",
            CategoryId::AiModels => "Modelos IA",
            CategoryId::Other => "Otros",
        }
    }

    pub fn short_badge(self) -> &'static str {
        match self {
            CategoryId::VideoAudio => "Multimedia",
            CategoryId::Dev => "Desarrollo",
            CategoryId::Images => "Imagen",
            CategoryId::Apps => "App",
            CategoryId::Downloads => "Descarga",
            CategoryId::AppData => "Datos",
            CategoryId::Documents => "Documento",
            CategoryId::AiModels => "Modelo",
            CategoryId::Other => "Archivo",
        }
    }

    pub fn color(self) -> &'static str {
        match self {
            CategoryId::VideoAudio => "#a855f7",
            CategoryId::Dev => "#22c55e",
            CategoryId::Images => "#ec4899",
            CategoryId::Apps => "#3b82f6",
            CategoryId::Downloads => "#14b8a6",
            CategoryId::AppData => "#6366f1",
            CategoryId::Documents => "#eab308",
            CategoryId::AiModels => "#f97316",
            CategoryId::Other => "#71717a",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CategorySummary {
    pub id: CategoryId,
    pub name: String,
    pub color: String,
    pub bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct LargeFileEntry {
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub category: CategoryId,
    pub category_label: String,
    pub size: u64,
    pub modified_secs: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FolderEntry {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub file_count: u64,
    pub modified_secs: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProjectCleanable {
    pub path: String,
    pub project_name: String,
    pub project_path: String,
    pub kind: String,
    pub size: u64,
    pub modified_secs: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CleanupItem {
    pub id: String,
    pub name: String,
    pub description: String,
    pub path: String,
    pub category: String,
    pub size: u64,
    pub file_count: u64,
    pub safe: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppEntry {
    pub name: String,
    pub publisher: String,
    pub version: String,
    pub install_location: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiskInfo {
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub mount_point: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScanProgress {
    pub scanned_files: u64,
    pub scanned_bytes: u64,
    pub categories: Vec<CategorySummary>,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScanResult {
    pub root_path: String,
    pub disk_info: DiskInfo,
    pub total_scanned_bytes: u64,
    pub total_files: u64,
    pub categories: Vec<CategorySummary>,
    pub large_files: Vec<LargeFileEntry>,
    pub root_folders: Vec<FolderEntry>,
    pub projects: Vec<ProjectCleanable>,
}
