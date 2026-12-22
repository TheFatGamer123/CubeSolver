// CubeSolver desktop shell (Tauri v2).
//
// The renderer is the same self-contained plain-JavaScript bundle as the
// browser build (dist/web: index.html + app.js + app.css, WASM embedded as
// base64). User data lives in %APPDATA%\CubeSolver via paths::user_data_dir.

use tauri::{
    webview::PageLoadEvent, window::Color, Manager, WebviewUrl, WebviewWindowBuilder,
};

pub const APP_NAME: &str = "CubeSolver";
const MIN_WIDTH: f64 = 900.0;
const MIN_HEIGHT: f64 = 640.0;
const DEFAULT_WIDTH: f64 = 1280.0;
const DEFAULT_HEIGHT: f64 = 820.0;
const TITLEBAR_COLOR: Color = Color(15, 17, 19, 255);

fn create_main_window(app: &tauri::App) -> tauri::Result<tauri::WebviewWindow> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title(APP_NAME)
        .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
        .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
        .center()
        .decorations(false)
        .resizable(true)
        .maximizable(true)
        .minimizable(true)
        .closable(true)
        .visible(false)
        .background_color(TITLEBAR_COLOR)
        .zoom_hotkeys_enabled(false)
        .browser_accelerator_keys(false)
        .devtools(false)
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                let _ = window.show();
            }
        })
        .build()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                if window.is_minimized().unwrap_or(false) {
                    let _ = window.unminimize();
                }
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            create_main_window(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running CubeSolver");
}
