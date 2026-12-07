use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::models::{AppEntry, CleanupItem};
use crate::scanner::dir_size_iterative;

fn dir_size_fast(path: &Path) -> (u64, u64) {
    if !path.exists() {
        return (0, 0);
    }
    dir_size_iterative(path, None)
}

pub fn scan_cleanup_items() -> Vec<CleanupItem> {
    let mut candidates: Vec<(&str, &str, &str, &str, PathBuf, bool)> = Vec::new();

    if let Ok(temp) = std::env::var("TEMP") {
        candidates.push((
            "win_temp",
            "Archivos temporales de Windows",
            "Archivos temporales creados por instaladores y aplicaciones",
            "Sistema",
            PathBuf::from(temp),
            true,
        ));
    }

    if let Some(local) = dirs::cache_dir() {
        candidates.push((
            "npm_cache",
            "Caché de npm",
            "Paquetes descargados en caché por Node/npm",
            "Desarrollo",
            local.join("npm-cache"),
            true,
        ));
        candidates.push((
            "pip_cache",
            "Caché de pip (Python)",
            "Wheels y paquetes descargados por pip",
            "Desarrollo",
            local.join("pip").join("cache"),
            true,
        ));
        candidates.push((
            "pnpm_store",
            "Store de pnpm",
            "Caché global de paquetes pnpm",
            "Desarrollo",
            local.join("pnpm").join("store"),
            true,
        ));
        candidates.push((
            "yarn_cache",
            "Caché de Yarn",
            "Caché de paquetes Yarn",
            "Desarrollo",
            local.join("Yarn").join("Cache"),
            true,
        ));
        candidates.push((
            "chrome_cache",
            "Caché de Google Chrome",
            "Caché web temporal del navegador Chrome",
            "Navegadores",
            local.join("Google").join("Chrome").join("User Data").join("Default").join("Cache"),
            true,
        ));
        candidates.push((
            "edge_cache",
            "Caché de Microsoft Edge",
            "Caché web temporal del navegador Edge",
            "Navegadores",
            local.join("Microsoft").join("Edge").join("User Data").join("Default").join("Cache"),
            true,
        ));
    }

    if let Some(roaming) = dirs::config_dir() {
        candidates.push((
            "vscode_cache",
            "Caché de VS Code",
            "Caché de editor y extensiones de Visual Studio Code",
            "Desarrollo",
            roaming.join("Code").join("Cache"),
            true,
        ));
        candidates.push((
            "vscode_cached_data",
            "Datos en caché de VS Code",
            "Artefactos compilados V8 de VS Code",
            "Desarrollo",
            roaming.join("Code").join("CachedData"),
            true,
        ));
        candidates.push((
            "npm_roaming",
            "Caché npm (Roaming)",
            "Caché heredada de npm en AppData Roaming",
            "Desarrollo",
            roaming.join("npm-cache"),
            true,
        ));
    }

    if let Some(home) = dirs::home_dir() {
        candidates.push((
            "cargo_cache",
            "Caché de Cargo (Rust)",
            "Crates comprimidos descargados en .cargo/registry/cache",
            "Desarrollo",
            home.join(".cargo").join("registry").join("cache"),
            true,
        ));
        candidates.push((
            "gradle_cache",
            "Caché de Gradle",
            "Dependencias y cachés de compilación Gradle",
            "Desarrollo",
            home.join(".gradle").join("caches"),
            true,
        ));
        candidates.push((
            "uv_cache",
            "Caché de uv (Python)",
            "Paquetes en caché de uv",
            "Desarrollo",
            home.join(".cache").join("uv"),
            true,
        ));
    }

    let mut items: Vec<CleanupItem> = candidates
        .into_iter()
        .filter_map(|(id, name, desc, cat, path, safe)| {
            if !path.exists() {
                return None;
            }
            let (size, file_count) = dir_size_fast(&path);
            if size == 0 {
                return None;
            }
            Some(CleanupItem {
                id: id.to_string(),
                name: name.to_string(),
                description: desc.to_string(),
                path: path.to_string_lossy().to_string(),
                category: cat.to_string(),
                size,
                file_count,
                safe,
            })
        })
        .collect();

    items.sort_by(|a, b| b.size.cmp(&a.size));
    items
}

#[cfg(target_os = "windows")]
pub fn scan_installed_apps() -> Vec<AppEntry> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut apps = Vec::new();
    let mut seen = HashSet::new();

    let roots = [
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
    ];

    for (hkey, subkey_path) in roots {
        let root = RegKey::predef(hkey);
        if let Ok(uninstall) = root.open_subkey(subkey_path) {
            for key_name in uninstall.enum_keys().flatten() {
                if let Ok(sub) = uninstall.open_subkey(&key_name) {
                    let name: String = sub.get_value("DisplayName").unwrap_or_default();
                    let name = name.trim().to_string();
                    if name.is_empty() || !seen.insert(name.clone()) {
                        continue;
                    }
                    let system_comp: u32 = sub.get_value("SystemComponent").unwrap_or(0);
                    if system_comp == 1 {
                        continue;
                    }

                    let publisher: String = sub.get_value("Publisher").unwrap_or_default();
                    let version: String = sub.get_value("DisplayVersion").unwrap_or_default();
                    let install_location: String = sub.get_value("InstallLocation").unwrap_or_default();
                    let estimated_kb: u32 = sub.get_value("EstimatedSize").unwrap_or(0);
                    let size = (estimated_kb as u64) * 1024;

                    apps.push(AppEntry {
                        name,
                        publisher,
                        version,
                        install_location,
                        size,
                    });
                }
            }
        }
    }

    apps.sort_by(|a, b| b.size.cmp(&a.size).then_with(|| a.name.cmp(&b.name)));
    apps
}

#[cfg(not(target_os = "windows"))]
pub fn scan_installed_apps() -> Vec<AppEntry> {
    Vec::new()
}
