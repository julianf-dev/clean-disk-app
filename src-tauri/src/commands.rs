use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use sysinfo::Disks;
use tauri::{AppHandle, Emitter, State};

use crate::cleanup;
use crate::models::{AppEntry, CleanupItem, DiskInfo, FolderEntry, ScanResult};
use crate::scanner;

pub struct ScannerState {
    pub cancel_flag: Mutex<Option<Arc<AtomicBool>>>,
}

impl Default for ScannerState {
    fn default() -> Self {
        Self {
            cancel_flag: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub fn get_default_root() -> String {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("C:\\"))
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
pub fn get_drives() -> Vec<DiskInfo> {
    let disks = Disks::new_with_refreshed_list();
    disks
        .list()
        .iter()
        .map(|d| {
            let total = d.total_space();
            let available = d.available_space();
            DiskInfo {
                total_bytes: total,
                available_bytes: available,
                used_bytes: total.saturating_sub(available),
                mount_point: d.mount_point().to_string_lossy().to_string(),
            }
        })
        .collect()
}

#[tauri::command]
pub async fn start_scan(
    app: AppHandle,
    state: State<'_, ScannerState>,
    root_path: Option<String>,
) -> Result<ScanResult, String> {
    let target = root_path
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from("C:\\")));

    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = state
            .cancel_flag
            .lock()
            .map_err(|_| "Error de estado interno".to_string())?;
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
        *guard = Some(flag.clone());
    }

    tauri::async_runtime::spawn_blocking(move || scanner::scan_directory(&app, target, flag))
        .await
        .map_err(|e| format!("Error en tarea de escaneo: {e}"))?
}

#[tauri::command]
pub fn cancel_scan(state: State<'_, ScannerState>) -> Result<(), String> {
    if let Ok(guard) = state.cancel_flag.lock() {
        if let Some(flag) = guard.as_ref() {
            flag.store(true, Ordering::Relaxed);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn list_folder_children(path: String) -> Result<Vec<FolderEntry>, String> {
    let target = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking(move || scanner::list_folder_children(&target))
        .await
        .map_err(|e| format!("Error al listar carpeta: {e}"))?
}

#[tauri::command]
pub async fn get_cleanup_items() -> Result<Vec<CleanupItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let items = cleanup::scan_cleanup_items();
        scanner::trim_working_set();
        items
    })
    .await
    .map_err(|e| format!("Error al analizar cachés: {e}"))
}

#[tauri::command]
pub async fn get_installed_apps() -> Result<Vec<AppEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let apps = cleanup::scan_installed_apps();
        scanner::trim_working_set();
        apps
    })
    .await
    .map_err(|e| format!("Error al listar aplicaciones: {e}"))
}

#[derive(serde::Serialize, Clone)]
pub struct TrashProgress {
    pub current: usize,
    pub total: usize,
    pub current_name: String,
    pub deleted_count: u64,
    pub skipped_count: u64,
    pub done: bool,
}

#[derive(serde::Serialize)]
pub struct TrashResult {
    pub deleted_count: u64,
    pub skipped_count: u64,
    pub errors: Vec<String>,
}

#[tauri::command]
pub async fn move_to_trash(app: AppHandle, paths: Vec<String>) -> Result<TrashResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let total = paths.len();
        let mut deleted_count = 0u64;
        let mut skipped_count = 0u64;
        let mut errors = Vec::new();

        for (idx, p) in paths.into_iter().enumerate() {
            let path = PathBuf::from(&p);
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&p)
                .to_string();

            let _ = app.emit(
                "trash-progress",
                TrashProgress {
                    current: idx + 1,
                    total,
                    current_name: name,
                    deleted_count,
                    skipped_count,
                    done: false,
                },
            );

            if !path.exists() {
                continue;
            }

            match trash::delete(&path) {
                Ok(_) => deleted_count += 1,
                Err(e) => {
                    if path.is_dir() {
                        if let Ok(entries) = std::fs::read_dir(&path) {
                            let mut any_ok = false;
                            for entry in entries.flatten() {
                                match trash::delete(entry.path()) {
                                    Ok(_) => {
                                        deleted_count += 1;
                                        any_ok = true;
                                    }
                                    Err(_) => skipped_count += 1,
                                }
                            }
                            if !any_ok {
                                errors.push(format!("{p}: {e}"));
                            }
                        } else {
                            errors.push(format!("{p}: {e}"));
                        }
                    } else {
                        skipped_count += 1;
                        errors.push(format!("{p}: {e}"));
                    }
                }
            }
        }

        let _ = app.emit(
            "trash-progress",
            TrashProgress {
                current: total,
                total,
                current_name: String::new(),
                deleted_count,
                skipped_count,
                done: true,
            },
        );

        scanner::trim_working_set();

        Ok(TrashResult {
            deleted_count,
            skipped_count,
            errors,
        })
    })
    .await
    .map_err(|e| format!("Error al mover a la papelera: {e}"))?
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .args(["/select,", &path])
            .spawn()
            .map_err(|e| format!("No se pudo abrir el Explorador: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path])
            .spawn()
            .map_err(|e| format!("No se pudo abrir Finder: {e}"))?;
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(parent) = PathBuf::from(&path).parent() {
            Command::new("xdg-open")
                .arg(parent)
                .spawn()
                .map_err(|e| format!("No se pudo abrir el gestor de archivos: {e}"))?;
        }
    }
    Ok(())
}
