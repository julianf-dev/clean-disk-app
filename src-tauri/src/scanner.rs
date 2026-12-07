use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, UNIX_EPOCH};

use sysinfo::Disks;
use tauri::{AppHandle, Emitter};

use crate::models::{
    CategoryId, CategorySummary, DiskInfo, FolderEntry, LargeFileEntry, ProjectCleanable,
    ScanProgress, ScanResult,
};

#[cfg(target_os = "windows")]
use std::os::windows::fs::MetadataExt;

#[cfg(target_os = "windows")]
pub fn trim_working_set() {
    extern "system" {
        fn GetCurrentProcess() -> *mut core::ffi::c_void;
        fn SetProcessWorkingSetSize(
            hProcess: *mut core::ffi::c_void,
            dwMinimumWorkingSetSize: usize,
            dwMaximumWorkingSetSize: usize,
        ) -> i32;
    }
    unsafe {
        let proc_handle = GetCurrentProcess();
        let _ = SetProcessWorkingSetSize(proc_handle, usize::MAX, usize::MAX);
    }
}

#[cfg(not(target_os = "windows"))]
pub fn trim_working_set() {}

#[derive(Eq, PartialEq)]
struct HeapFile {
    size: u64,
    path: String,
    name: String,
    parent_dir: String,
    category: CategoryId,
    modified_secs: u64,
}

impl Ord for HeapFile {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.size
            .cmp(&other.size)
            .then_with(|| self.path.cmp(&other.path))
    }
}

impl PartialOrd for HeapFile {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

#[inline]
pub fn is_reparse_or_symlink(meta: &std::fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(target_os = "windows")]
    {
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    false
}

pub fn get_disk_info_for(path: &Path) -> DiskInfo {
    let disks = Disks::new_with_refreshed_list();
    let canonical = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());

    let mut best_match: Option<&sysinfo::Disk> = None;
    let mut best_len = 0usize;

    for disk in disks.list() {
        let mount = disk.mount_point();
        if canonical.starts_with(mount) {
            let len = mount.as_os_str().len();
            if len >= best_len {
                best_len = len;
                best_match = Some(disk);
            }
        }
    }

    if let Some(disk) = best_match.or_else(|| disks.list().first()) {
        let total = disk.total_space();
        let available = disk.available_space();
        DiskInfo {
            total_bytes: total,
            available_bytes: available,
            used_bytes: total.saturating_sub(available),
            mount_point: disk.mount_point().to_string_lossy().to_string(),
        }
    } else {
        DiskInfo {
            total_bytes: 0,
            available_bytes: 0,
            used_bytes: 0,
            mount_point: String::new(),
        }
    }
}

fn classify_file(path: &Path) -> CategoryId {
    if let Some(ext_os) = path.extension().and_then(|e| e.to_str()) {
        let ext = ext_os.to_ascii_lowercase();
        match ext.as_str() {
            "safetensors" | "gguf" | "ggml" | "onnx" | "ckpt" | "pt" | "pth" => {
                return CategoryId::AiModels
            }
            "mp4" | "mkv" | "mov" | "avi" | "webm" | "flv" | "wmv" | "m4v" | "mp3" | "wav"
            | "flac" | "aac" | "ogg" | "m4a" | "opus" | "screenflow" => {
                return CategoryId::VideoAudio
            }
            "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" | "bmp" | "tiff" | "tif" | "raw"
            | "cr2" | "nef" | "heic" | "psd" | "ai" | "fig" | "ico" => {
                return CategoryId::Images
            }
            "exe" | "msi" | "msix" | "appx" | "dmg" | "pkg" | "appimage" => {
                return CategoryId::Apps
            }
            "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv"
            | "epub" | "odt" | "rtf" => return CategoryId::Documents,
            "rs" | "ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "py" | "go" | "java" | "c"
            | "cpp" | "cc" | "h" | "hpp" | "cs" | "json" | "toml" | "yaml" | "yml" | "lock"
            | "wasm" | "rlib" | "pdb" | "lib" | "d" | "class" | "pyc" | "whl" => {
                return CategoryId::Dev
            }
            "bin" => {
                let path_lower = path.to_string_lossy().to_ascii_lowercase();
                if path_lower.contains("models")
                    || path_lower.contains("ollama")
                    || path_lower.contains("huggingface")
                    || path_lower.contains("lmstudio")
                    || path_lower.contains("omlx")
                {
                    return CategoryId::AiModels;
                }
            }
            _ => {}
        }
    }

    // Only allocate lowercase path string if extension didn't classify the file
    let path_lower = path.to_string_lossy().to_ascii_lowercase();

    if path_lower.contains("\\node_modules\\")
        || path_lower.contains("/node_modules/")
        || path_lower.contains("\\target\\")
        || path_lower.contains("/target/")
        || path_lower.contains("\\.venv\\")
        || path_lower.contains("\\.git\\")
    {
        return CategoryId::Dev;
    }

    if path_lower.contains("\\downloads\\") || path_lower.contains("/downloads/") {
        return CategoryId::Downloads;
    }

    if path_lower.contains("\\appdata\\") || path_lower.contains("/.cache/") {
        return CategoryId::AppData;
    }

    CategoryId::Other
}

fn build_categories(bytes: &[u64; 9], counts: &[u64; 9]) -> Vec<CategorySummary> {
    CategoryId::ALL
        .iter()
        .map(|&cat| {
            let idx = cat.index();
            CategorySummary {
                id: cat,
                name: cat.label().to_string(),
                color: cat.color().to_string(),
                bytes: bytes[idx],
                file_count: counts[idx],
            }
        })
        .collect()
}

fn detect_project_kind(dir_name: &str, parent: &Path) -> Option<&'static str> {
    match dir_name {
        "node_modules" => {
            if parent.join("package.json").exists() {
                Some("node_modules")
            } else {
                None
            }
        }
        "target" => {
            if parent.join("Cargo.toml").exists() || parent.join("pom.xml").exists() {
                Some("target (Rust/Java)")
            } else {
                None
            }
        }
        ".venv" | "venv" => {
            if parent.join("pyproject.toml").exists()
                || parent.join("requirements.txt").exists()
                || parent.join(dir_name).join("pyvenv.cfg").exists()
            {
                Some("Python venv")
            } else {
                None
            }
        }
        ".next" => Some("Next.js build"),
        ".nuxt" => Some("Nuxt build"),
        "__pycache__" => Some("Python cache"),
        "dist" => {
            if parent.join("package.json").exists() || parent.join("pyproject.toml").exists() {
                Some("dist build")
            } else {
                None
            }
        }
        _ => None,
    }
}

pub fn dir_size_iterative(root: &Path, cancel_flag: Option<&AtomicBool>) -> (u64, u64) {
    let mut stack = vec![root.to_path_buf()];
    let mut total_bytes = 0u64;
    let mut file_count = 0u64;

    while let Some(dir) = stack.pop() {
        if let Some(flag) = cancel_flag {
            if flag.load(Ordering::Relaxed) {
                break;
            }
        }
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if is_reparse_or_symlink(&meta) {
                continue;
            }
            if ft.is_dir() {
                stack.push(entry.path());
            } else if ft.is_file() {
                total_bytes = total_bytes.saturating_add(meta.len());
                file_count += 1;
            }
        }
    }
    (total_bytes, file_count)
}

struct ProjectAccum {
    path: PathBuf,
    kind: &'static str,
    size: u64,
    modified_secs: u64,
}

pub fn scan_directory(
    app: &AppHandle,
    root_path: PathBuf,
    cancel_flag: Arc<AtomicBool>,
) -> Result<ScanResult, String> {
    if !root_path.exists() {
        return Err(format!("La ruta no existe: {}", root_path.display()));
    }

    let disk_info = get_disk_info_for(&root_path);
    let mut cat_bytes = [0u64; 9];
    let mut cat_counts = [0u64; 9];
    let mut total_bytes = 0u64;
    let mut total_files = 0u64;

    const MAX_LARGE_FILES: usize = 200;
    let mut large_heap: BinaryHeap<Reverse<HeapFile>> =
        BinaryHeap::with_capacity(MAX_LARGE_FILES + 1);

    let mut root_folder_stats: HashMap<String, (u64, u64, u64)> = HashMap::new();
    let mut projects_accum: Vec<ProjectAccum> = Vec::new();
    let mut stack: Vec<(PathBuf, Option<usize>)> = vec![(root_path.clone(), None)];
    let mut last_emit = Instant::now();

    while let Some((dir, active_proj_idx)) = stack.pop() {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err("Escaneo cancelado".to_string());
        }

        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };

        for entry in entries.flatten() {
            if cancel_flag.load(Ordering::Relaxed) {
                return Err("Escaneo cancelado".to_string());
            }

            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }

            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if is_reparse_or_symlink(&meta) {
                continue;
            }

            let path = entry.path();

            if ft.is_dir() {
                let mut next_proj_idx = active_proj_idx;
                if next_proj_idx.is_none() {
                    if let Some(dir_name) = path.file_name().and_then(|n| n.to_str()) {
                        let path_str = path.to_string_lossy();
                        let skip_sys = path_str.contains("\\AppData\\")
                            || path_str.contains("\\Windows\\")
                            || path_str.contains("\\$Recycle.Bin");
                        if !skip_sys {
                            if let Some(parent) = path.parent() {
                                if let Some(kind) = detect_project_kind(dir_name, parent) {
                                    let m_secs = meta
                                        .modified()
                                        .ok()
                                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                                        .map(|d| d.as_secs())
                                        .unwrap_or(0);
                                    let idx = projects_accum.len();
                                    projects_accum.push(ProjectAccum {
                                        path: path.clone(),
                                        kind,
                                        size: 0,
                                        modified_secs: m_secs,
                                    });
                                    next_proj_idx = Some(idx);
                                }
                            }
                        }
                    }
                }
                stack.push((path, next_proj_idx));
                continue;
            }

            if !ft.is_file() {
                continue;
            }

            let size = meta.len();
            let modified_secs = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);

            if let Some(proj_idx) = active_proj_idx {
                if let Some(acc) = projects_accum.get_mut(proj_idx) {
                    acc.size = acc.size.saturating_add(size);
                }
            }

            let cat = classify_file(&path);
            let idx = cat.index();
            cat_bytes[idx] = cat_bytes[idx].saturating_add(size);
            cat_counts[idx] += 1;
            total_bytes = total_bytes.saturating_add(size);
            total_files += 1;

            if let Ok(rel) = path.strip_prefix(&root_path) {
                let mut comps = rel.components();
                if let (Some(first), Some(_second)) = (comps.next(), comps.next()) {
                    let folder_name = first.as_os_str().to_string_lossy().to_string();
                    let entry_stat = root_folder_stats.entry(folder_name).or_insert((0, 0, 0));
                    entry_stat.0 = entry_stat.0.saturating_add(size);
                    entry_stat.1 += 1;
                    if modified_secs > entry_stat.2 {
                        entry_stat.2 = modified_secs;
                    }
                }
            }

            if size >= 1024 * 1024 {
                let name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_string();
                let parent_dir = path
                    .parent()
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_default();

                let item = Reverse(HeapFile {
                    size,
                    path: path.to_string_lossy().to_string(),
                    name,
                    parent_dir,
                    category: cat,
                    modified_secs,
                });

                if large_heap.len() < MAX_LARGE_FILES {
                    large_heap.push(item);
                } else if let Some(min_item) = large_heap.peek() {
                    if size > min_item.0.size {
                        large_heap.pop();
                        large_heap.push(item);
                    }
                }
            }

            if total_files % 4000 == 0 && last_emit.elapsed().as_millis() >= 200 {
                last_emit = Instant::now();
                let _ = app.emit(
                    "scan-progress",
                    ScanProgress {
                        scanned_files: total_files,
                        scanned_bytes: total_bytes,
                        categories: build_categories(&cat_bytes, &cat_counts),
                        done: false,
                    },
                );
            }
        }
    }

    drop(stack);

    let mut large_files: Vec<LargeFileEntry> = large_heap
        .into_iter()
        .map(|Reverse(f)| LargeFileEntry {
            path: f.path,
            name: f.name,
            parent_dir: f.parent_dir,
            category: f.category,
            category_label: f.category.short_badge().to_string(),
            size: f.size,
            modified_secs: f.modified_secs,
        })
        .collect();
    large_files.sort_by(|a, b| b.size.cmp(&a.size));

    let mut root_folders: Vec<FolderEntry> = root_folder_stats
        .into_iter()
        .map(|(name, (size, file_count, modified_secs))| FolderEntry {
            path: root_path.join(&name).to_string_lossy().to_string(),
            name,
            size,
            file_count,
            modified_secs,
        })
        .collect();
    root_folders.sort_by(|a, b| b.size.cmp(&a.size));

    let mut projects: Vec<ProjectCleanable> = projects_accum
        .into_iter()
        .filter_map(|acc| {
            if acc.size < 512 * 1024 {
                return None;
            }
            let parent = acc.path.parent()?;
            let project_name = parent
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Proyecto")
                .to_string();

            Some(ProjectCleanable {
                path: acc.path.to_string_lossy().to_string(),
                project_name,
                project_path: parent.to_string_lossy().to_string(),
                kind: acc.kind.to_string(),
                size: acc.size,
                modified_secs: acc.modified_secs,
            })
        })
        .collect();
    projects.sort_by(|a, b| b.size.cmp(&a.size));

    let categories = build_categories(&cat_bytes, &cat_counts);
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            scanned_files: total_files,
            scanned_bytes: total_bytes,
            categories: categories.clone(),
            done: true,
        },
    );

    trim_working_set();

    Ok(ScanResult {
        root_path: root_path.to_string_lossy().to_string(),
        disk_info,
        total_scanned_bytes: total_bytes,
        total_files,
        categories,
        large_files,
        root_folders,
        projects,
    })
}

pub fn list_folder_children(folder_path: &Path) -> Result<Vec<FolderEntry>, String> {
    let entries = std::fs::read_dir(folder_path)
        .map_err(|e| format!("No se pudo leer la carpeta: {e}"))?;

    let mut folders: Vec<FolderEntry> = Vec::new();
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if is_reparse_or_symlink(&meta) {
            continue;
        }
        let p = entry.path();
        let Some(name) = p.file_name().map(|n| n.to_string_lossy().to_string()) else {
            continue;
        };
        let modified_secs = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        if ft.is_dir() {
            let (size, file_count) = dir_size_iterative(&p, None);
            folders.push(FolderEntry {
                path: p.to_string_lossy().to_string(),
                name,
                size,
                file_count,
                modified_secs,
            });
        } else {
            folders.push(FolderEntry {
                path: p.to_string_lossy().to_string(),
                name,
                size: meta.len(),
                file_count: 1,
                modified_secs,
            });
        }
    }

    folders.sort_by(|a, b| b.size.cmp(&a.size));
    trim_working_set();
    Ok(folders)
}
