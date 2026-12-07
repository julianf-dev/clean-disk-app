mod cleanup;
mod commands;
mod models;
mod scanner;

use commands::ScannerState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ScannerState::default())
        .invoke_handler(tauri::generate_handler![
            commands::get_default_root,
            commands::get_drives,
            commands::start_scan,
            commands::cancel_scan,
            commands::list_folder_children,
            commands::get_cleanup_items,
            commands::get_installed_apps,
            commands::move_to_trash,
            commands::reveal_in_explorer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Jul-Disk");
}
