// CubeSolver desktop shell (Tauri v2).
//
// The renderer is the same self-contained plain-JavaScript bundle as the
// browser build (dist/web: index.html + app.js + app.css, WASM embedded as
// base64). User data lives in %APPDATA%\CubeSolver via paths::user_data_dir,
// the local cubesolver-bg protocol serves background images/GIFs, and the
// bundled TNoodle worker generates official WCA scrambles offline.

mod background;
mod commands;
mod paths;
mod storage;
mod tnoodle;
mod updater;
mod window_state;
mod window_tracker;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{
    webview::PageLoadEvent, window::Color, Manager, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

use storage::Storage;
use window_tracker::WindowTracker;

pub const APP_NAME: &str = "CubeSolver";
pub const APP_ID: &str = "com.thefatgamer123.cubesolver";
const TITLEBAR_COLOR: Color = Color(15, 17, 19, 255);

/// The Electron build used `app.isPackaged`; debug builds are development runs.
pub(crate) fn is_packaged() -> bool {
    !cfg!(debug_assertions)
}

pub(crate) fn is_external_url(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "mailto")
}

pub(crate) fn is_external_url_str(raw: &str) -> bool {
    Url::parse(raw).map(|url| is_external_url(&url)).unwrap_or(false)
}

/// The app is served from Tauri's local asset protocol; only those URLs may
/// navigate the main webview. Everything else opens in the system browser.
fn is_app_url(url: &Url) -> bool {
    matches!(
        (url.scheme(), url.host_str()),
        ("http", Some("tauri.localhost"))
            | ("https", Some("tauri.localhost"))
            | ("tauri", Some("localhost"))
    )
}

fn resolve_tnoodle_dir(app: &tauri::App) -> PathBuf {
    let dev_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("tnoodle");
    if !is_packaged() {
        return dev_dir;
    }
    match app.path().resource_dir() {
        Ok(dir) => {
            let packaged = dir.join("tnoodle");
            if packaged.exists() {
                packaged
            } else {
                // Unpacked release build run straight from target/release.
                dev_dir
            }
        }
        Err(_) => dev_dir,
    }
}

fn monitor_rect(monitor: &tauri::Monitor) -> window_state::Rect {
    let scale = monitor.scale_factor();
    let scale = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    let area = monitor.work_area();
    window_state::Rect {
        x: area.position.x as f64 / scale,
        y: area.position.y as f64 / scale,
        width: area.size.width as f64 / scale,
        height: area.size.height as f64 / scale,
    }
}

fn monitor_work_areas(app: &tauri::App) -> (Vec<window_state::Rect>, window_state::Rect) {
    let monitors = app.available_monitors().unwrap_or_default();
    let areas: Vec<window_state::Rect> = monitors.iter().map(monitor_rect).collect();
    let primary_area = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor_rect(&monitor))
        .or_else(|| areas.first().copied())
        .unwrap_or(window_state::Rect {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        });
    (areas, primary_area)
}

fn create_main_window(
    app: &tauri::App,
    storage: &Storage,
    tracker: &Arc<WindowTracker>,
) -> tauri::Result<WebviewWindow> {
    let (work_areas, primary_area) = monitor_work_areas(app);
    let saved = storage.load("window-state");
    let state = saved
        .data
        .as_ref()
        .and_then(|raw| window_state::parse_window_state(raw, &work_areas))
        .unwrap_or_else(|| window_state::default_window_state(primary_area));
    let should_maximize = state.maximized;
    let shown = Arc::new(AtomicBool::new(false));

    let nav_handle = app.handle().clone();
    let new_window_handle = app.handle().clone();

    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title(APP_NAME)
        .inner_size(state.width, state.height)
        .min_inner_size(window_state::MIN_WIDTH, window_state::MIN_HEIGHT)
        .decorations(false)
        .shadow(true)
        .resizable(true)
        .maximizable(true)
        .minimizable(true)
        .closable(true)
        .visible(false)
        .background_color(TITLEBAR_COLOR)
        .zoom_hotkeys_enabled(false)
        .browser_accelerator_keys(false)
        .devtools(false)
        // The app is a single local page: external links open in the user's
        // browser instead of replacing the app UI or opening another webview.
        .on_navigation(move |url| {
            if is_app_url(url) {
                return true;
            }
            if is_external_url(url) {
                let _ = nav_handle
                    .opener()
                    .open_url(url.as_str().to_string(), None::<String>);
            }
            false
        })
        .on_new_window(move |url, _features| {
            if is_external_url(&url) {
                let _ = new_window_handle
                    .opener()
                    .open_url(url.as_str().to_string(), None::<String>);
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .on_page_load(move |window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished)
                && !shown.swap(true, Ordering::SeqCst)
            {
                if should_maximize {
                    let _ = window.maximize();
                }
                let _ = window.show();
            }
        });
    let builder = if let (Some(x), Some(y)) = (state.x, state.y) {
        builder.position(x, y)
    } else {
        builder.center()
    };
    let window = builder.build()?;

    // Capture the starting normal bounds before the page-load hook maximizes.
    tracker.prime(&window);

    let event_tracker = Arc::clone(tracker);
    let event_window = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Resized(_) | WindowEvent::Moved(_) => {
            event_tracker.note_bounds(&event_window);
            event_tracker.schedule_save(&event_window);
        }
        WindowEvent::CloseRequested { .. } => {
            event_tracker.persist_now(&event_window);
        }
        WindowEvent::Destroyed => {
            event_tracker.cancel_pending();
        }
        _ => {}
    });

    Ok(window)
}

fn run_velopack_startup() {
    let mut builder = velopack::VelopackApp::build();
    #[cfg(target_os = "windows")]
    {
        builder = builder.set_app_user_model_id(APP_ID);
    }
    builder.run();
}

pub fn run() {
    // Packaged builds log Velopack's own messages into %APPDATA%\CubeSolver\updater.log.
    if is_packaged() {
        if let Some(roaming) = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .filter(|path| !path.as_os_str().is_empty())
        {
            updater::init_process_logging(paths::user_data_dir_from(&roaming));
        }
    }

    // This must run before any other startup work. Velopack handles its command
    // line hooks (install, update, uninstall) here and may exit the process.
    run_velopack_startup();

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
        .register_uri_scheme_protocol(background::BACKGROUND_SCHEME, |ctx, request| {
            let backgrounds_dir = ctx
                .app_handle()
                .path()
                .data_dir()
                .map(|dir| paths::backgrounds_dir(&paths::user_data_dir_from(&dir)))
                .unwrap_or_default();
            let raw_url = request.uri().to_string();
            let served = background::serve_background_request(&backgrounds_dir, &raw_url);
            let mut builder = tauri::http::Response::builder()
                .status(served.status)
                .header("Content-Type", served.content_type);
            if let Some(cache_control) = served.cache_control {
                builder = builder.header("Cache-Control", cache_control);
            }
            if let Some(etag) = served.etag.as_deref() {
                builder = builder.header("ETag", etag);
            }
            if let Some(last_modified) = served.last_modified.as_deref() {
                builder = builder.header("Last-Modified", last_modified);
            }
            builder
                .body(served.body)
                .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
        })
        .invoke_handler(tauri::generate_handler![
            commands::next_scramble,
            commands::load_store,
            commands::save_store,
            commands::flush_storage,
            commands::choose_background,
            commands::import_background_path,
            commands::remove_background,
            commands::background_luminance,
            commands::open_data_folder,
            commands::export_theme_preset,
            commands::import_theme_preset,
            commands::get_update_state,
            commands::check_for_updates,
            commands::restart_and_install,
            commands::open_external_url,
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            // Keep the exact Electron userData folder: %APPDATA%\CubeSolver.
            let data_dir = app.path().data_dir()?;
            let user_data_dir = paths::user_data_dir_from(&data_dir);
            let _ = std::fs::create_dir_all(&user_data_dir);

            let storage = Storage::new(&user_data_dir);
            let scrambler = Arc::new(tnoodle::TnoodleScrambler::new(resolve_tnoodle_dir(app)));
            let tracker = Arc::new(WindowTracker::new(&user_data_dir));
            let updater = Arc::new(updater::Updater::new(
                handle,
                is_packaged(),
                user_data_dir.clone(),
            ));

            app.manage(storage.clone());
            app.manage(Arc::clone(&scrambler));
            app.manage(Arc::clone(&tracker));
            app.manage(Arc::clone(&updater));

            create_main_window(app, &storage, &tracker)?;
            updater.start_auto_check();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running CubeSolver");
}
