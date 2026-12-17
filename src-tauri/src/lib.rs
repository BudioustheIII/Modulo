//! Modulo backend: filesystem access, project persistence, recent projects,
//! crash recovery and static-site export. The frontend owns the document model
//! and code generation; this crate owns everything that touches the disk.

use tauri::Manager;

mod export;
mod fsutil;
mod project;
mod recent;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            project::project_read,
            project::project_write,
            project::recovery_write,
            project::recovery_read,
            project::recovery_clear,
            recent::recent_list,
            recent::recent_push,
            recent::recent_remove,
            export::export_site,
            export::write_preview,
            project::startup_file,
        ])
        // Once the main window is gone, end the whole process (and with it the
        // WebView2 children). Otherwise a stray background modulo.exe can linger
        // and block the installer/uninstaller from replacing or removing files.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Modulo");
}
