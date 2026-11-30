mod ffmpeg;
mod storage;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::Emitter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            // Ensure local desktop directories exist on startup
            let _ = storage::resolve_app_dirs(app.handle());

            // Native Windows application menu
            let new_project = MenuItem::with_id(app, "new_project", "New AI Project", true, Some("CmdOrCtrl+N"))?;
            let open_settings = MenuItem::with_id(app, "open_settings", "Desktop Settings", true, Some("CmdOrCtrl+,"))?;
            let quit_item = PredefinedMenuItem::quit(app, Some("Exit GEN CUT AI"))?;
            let file_menu = Submenu::with_items(
                app,
                "File",
                true,
                &[&new_project, &open_settings, &PredefinedMenuItem::separator(app)?, &quit_item],
            )?;

            let undo_item = PredefinedMenuItem::undo(app, None)?;
            let redo_item = PredefinedMenuItem::redo(app, None)?;
            let cut_item = PredefinedMenuItem::cut(app, None)?;
            let copy_item = PredefinedMenuItem::copy(app, None)?;
            let paste_item = PredefinedMenuItem::paste(app, None)?;
            let edit_menu = Submenu::with_items(
                app,
                "Edit",
                true,
                &[&undo_item, &redo_item, &PredefinedMenuItem::separator(app)?, &cut_item, &copy_item, &paste_item],
            )?;

            let fullscreen_item = PredefinedMenuItem::fullscreen(app, None)?;
            let view_menu = Submenu::with_items(app, "View", true, &[&fullscreen_item])?;

            let menu = Menu::with_items(app, &[&file_menu, &edit_menu, &view_menu])?;
            app.set_menu(menu)?;

            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "new_project" => {
                let _ = app.emit("desktop://navigate", "/app/projects/new");
            }
            "open_settings" => {
                let _ = app.emit("desktop://navigate", "/app/settings");
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            storage::create_local_project,
            storage::open_local_project,
            storage::save_local_project,
            storage::list_local_projects,
            storage::get_desktop_settings,
            storage::save_desktop_settings,
            storage::get_desktop_system_info,
            ffmpeg::verify_ffmpeg,
            ffmpeg::probe_local_media,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GEN CUT AI desktop application");
}
