// Tauri commands backing the plain-JS `window.cubesolver` bridge.
//
// Response shapes and error messages match the former Electron IPC handlers
// (electron/main.cjs) so the renderer keeps working unchanged.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{json, Map, Value};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::background;
use crate::paths;
use crate::storage::{LoadResult, SaveResult, Storage};
use crate::tnoodle::TnoodleScrambler;
use crate::updater::{BeginApply, Updater};
use crate::window_tracker::WindowTracker;

const MAX_PRESET_BYTES: usize = 512 * 1024;

fn store_field(key: &str) -> &'static str {
    match key {
        "library-progress" => "progress",
        "settings" => "settings",
        "preferences" => "preferences",
        "timer" => "timer",
        "trainerData" => "trainer",
        "ui-state" => "ui",
        _ => "data",
    }
}

fn load_response(result: LoadResult, field: &str) -> Value {
    let mut map = Map::new();
    map.insert("ok".to_string(), json!(result.ok));
    map.insert("exists".to_string(), json!(result.exists));
    map.insert(field.to_string(), result.data.unwrap_or(Value::Null));
    if let Some(recovered) = result.recovered {
        map.insert("recovered".to_string(), json!(recovered));
    }
    if let Some(backup) = result.backup {
        map.insert("backup".to_string(), json!(backup));
    }
    if let Some(error) = result.error {
        map.insert("error".to_string(), json!(error));
    }
    Value::Object(map)
}

// ---------------------------------------------------------------------------
// Scramble generator
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn next_scramble(scrambler: State<'_, Arc<TnoodleScrambler>>) -> Result<Value, String> {
    let scrambler = Arc::clone(scrambler.inner());
    Ok(match tauri::async_runtime::spawn_blocking(move || scrambler.next()).await {
        Ok(Ok(scramble)) => json!({ "ok": true, "scramble": scramble }),
        Ok(Err(error)) => json!({ "ok": false, "error": error }),
        Err(err) => json!({ "ok": false, "error": err.to_string() }),
    })
}

// ---------------------------------------------------------------------------
// Durable JSON stores (always under %APPDATA%\CubeSolver)
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn load_store(key: String, storage: State<'_, Storage>) -> Result<Value, String> {
    let storage = storage.inner().clone();
    let field = store_field(&key);
    Ok(
        match tauri::async_runtime::spawn_blocking(move || storage.load(&key)).await {
            Ok(result) => load_response(result, field),
            Err(err) => load_response(
                LoadResult {
                    ok: false,
                    exists: false,
                    data: None,
                    recovered: None,
                    backup: None,
                    error: Some(err.to_string()),
                },
                field,
            ),
        },
    )
}

#[tauri::command]
pub async fn save_store(
    key: String,
    data: Value,
    storage: State<'_, Storage>,
) -> Result<SaveResult, String> {
    let storage = storage.inner().clone();
    Ok(
        match tauri::async_runtime::spawn_blocking(move || storage.save(&key, &data)).await {
            Ok(result) => result,
            Err(err) => SaveResult { ok: false, error: Some(err.to_string()) },
        },
    )
}

#[tauri::command]
pub fn flush_storage() -> Value {
    // All saves are synchronous atomic writes; nothing is ever left in flight.
    json!({ "ok": true })
}

// ---------------------------------------------------------------------------
// Backgrounds: only basenames cross the bridge; Rust copies/deletes files.
// ---------------------------------------------------------------------------

fn remove_previous(backgrounds_dir: &std::path::Path, previous: Option<String>, next_name: &str) {
    if let Some(previous) = previous {
        if !previous.is_empty() && previous != next_name {
            background::remove_background_file(backgrounds_dir, &previous);
        }
    }
}

fn copy_error_response(result: background::CopyBackgroundResult) -> Value {
    json!({
        "ok": false,
        "error": result.error.unwrap_or_else(|| "Could not copy the background image.".to_string()),
    })
}

#[tauri::command]
pub async fn choose_background(
    app: AppHandle,
    storage: State<'_, Storage>,
    previous: Option<String>,
) -> Result<Value, String> {
    let backgrounds_dir = paths::backgrounds_dir(storage.dir());
    let dialog_app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut builder = dialog_app
            .dialog()
            .file()
            .set_title("Choose background image or GIF")
            .add_filter("Images and GIFs", &["png", "jpg", "jpeg", "webp", "gif"]);
        if let Some(window) = dialog_app.get_webview_window("main") {
            builder = builder.set_parent(&window);
        }
        builder.blocking_pick_file()
    })
    .await;

    let picked = match picked {
        Ok(Some(file)) => file,
        Ok(None) => return Ok(json!({ "ok": true, "canceled": true })),
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let source_path = match picked.into_path() {
        Ok(path) => path,
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let source = source_path.to_string_lossy().to_string();
    let copied = tauri::async_runtime::spawn_blocking(move || {
        let copied = background::copy_background_file(&backgrounds_dir, Some(&source));
        if !copied.ok {
            return copy_error_response(copied);
        }
        let name = copied.name.unwrap_or_default();
        remove_previous(&backgrounds_dir, previous, &name);
        json!({ "ok": true, "name": name })
    })
    .await;
    Ok(copied.unwrap_or_else(|err| json!({ "ok": false, "error": err.to_string() })))
}

#[tauri::command]
pub async fn import_background_path(
    storage: State<'_, Storage>,
    path: String,
    previous: Option<String>,
) -> Result<Value, String> {
    let backgrounds_dir = paths::backgrounds_dir(storage.dir());
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let copied = background::copy_background_file(&backgrounds_dir, Some(&path));
        if !copied.ok {
            return copy_error_response(copied);
        }
        let name = copied.name.unwrap_or_default();
        remove_previous(&backgrounds_dir, previous, &name);
        json!({ "ok": true, "name": name })
    })
    .await
    .unwrap_or_else(|err| json!({ "ok": false, "error": err.to_string() })))
}

#[tauri::command]
pub async fn remove_background(
    name: String,
    storage: State<'_, Storage>,
) -> Result<Value, String> {
    let backgrounds_dir = paths::backgrounds_dir(storage.dir());
    Ok(
        match tauri::async_runtime::spawn_blocking(move || {
            background::remove_background_file(&backgrounds_dir, &name);
        })
        .await
        {
            Ok(()) => json!({ "ok": true }),
            Err(err) => json!({ "ok": false, "error": err.to_string() }),
        },
    )
}

#[tauri::command]
pub async fn background_luminance(
    storage: State<'_, Storage>,
    name: String,
) -> Result<Value, String> {
    let backgrounds_dir = paths::backgrounds_dir(storage.dir());
    Ok(tauri::async_runtime::spawn_blocking(move || {
        match background::background_luminance(&backgrounds_dir, &name) {
            Ok(info) => json!({
                "ok": true,
                "name": name,
                "width": info.width,
                "height": info.height,
                "r": info.r,
                "g": info.g,
                "b": info.b,
                "luminance": info.luminance,
                "minLuminance": info.min_luminance,
                "maxLuminance": info.max_luminance,
            }),
            Err(error) => json!({ "ok": false, "error": error }),
        }
    })
    .await
    .unwrap_or_else(|err| json!({ "ok": false, "error": err.to_string() })))
}

// ---------------------------------------------------------------------------
// Data folder + theme presets
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn open_data_folder(app: AppHandle, storage: State<'_, Storage>) -> Value {
    let dir = storage.dir().to_string_lossy().to_string();
    match app.opener().open_path(dir, None::<String>) {
        Ok(()) => json!({ "ok": true }),
        Err(err) => json!({ "ok": false, "error": err.to_string() }),
    }
}

#[tauri::command]
pub async fn export_theme_preset(app: AppHandle, payload: Option<Value>) -> Result<Value, String> {
    let payload = match payload {
        Some(value) if value.is_object() => value,
        _ => return Ok(json!({ "ok": false, "error": "Nothing to export." })),
    };
    let json_text = match serde_json::to_string_pretty(&payload) {
        Ok(text) => text,
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    if json_text.len() > MAX_PRESET_BYTES {
        return Ok(json!({ "ok": false, "error": "Theme preset is too large to export." }));
    }
    let documents = match app.path().document_dir() {
        Ok(dir) => dir,
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };

    let dialog_app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut builder = dialog_app
            .dialog()
            .file()
            .set_title("Export theme preset")
            .set_directory(&documents)
            .set_file_name("cubesolver-theme.json")
            .add_filter("JSON", &["json"]);
        if let Some(window) = dialog_app.get_webview_window("main") {
            builder = builder.set_parent(&window);
        }
        builder.blocking_save_file()
    })
    .await;

    let picked = match picked {
        Ok(Some(file)) => file,
        Ok(None) => return Ok(json!({ "ok": true, "canceled": true })),
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let picked_path = match picked.into_path() {
        Ok(path) => path,
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let picked_text = picked_path.to_string_lossy().to_string();
    let target: PathBuf = if picked_text.to_ascii_lowercase().ends_with(".json") {
        picked_path
    } else {
        PathBuf::from(format!("{picked_text}.json"))
    };
    let mut tmp_os = target.clone().into_os_string();
    tmp_os.push(".tmp");
    let tmp = PathBuf::from(tmp_os);
    let file_name = target
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_string();

    let write_result = tauri::async_runtime::spawn_blocking(move || {
        let result = fs::write(&tmp, json_text.as_bytes()).and_then(|_| fs::rename(&tmp, &target));
        if result.is_err() {
            let _ = fs::remove_file(&tmp);
        }
        result
    })
    .await;
    match write_result {
        Ok(Ok(())) => Ok(json!({ "ok": true, "fileName": file_name })),
        Ok(Err(err)) => Ok(json!({ "ok": false, "error": err.to_string() })),
        Err(err) => Ok(json!({ "ok": false, "error": err.to_string() })),
    }
}

#[tauri::command]
pub async fn import_theme_preset(app: AppHandle) -> Result<Value, String> {
    let dialog_app = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut builder = dialog_app
            .dialog()
            .file()
            .set_title("Import theme preset")
            .add_filter("JSON", &["json"]);
        if let Some(window) = dialog_app.get_webview_window("main") {
            builder = builder.set_parent(&window);
        }
        builder.blocking_pick_file()
    })
    .await;

    let picked = match picked {
        Ok(Some(file)) => file,
        Ok(None) => return Ok(json!({ "ok": true, "canceled": true })),
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let path = match picked.into_path() {
        Ok(path) => path,
        Err(err) => return Ok(json!({ "ok": false, "error": err.to_string() })),
    };
    let result = tauri::async_runtime::spawn_blocking(move || -> Value {
        let meta = match fs::metadata(&path) {
            Ok(meta) => meta,
            Err(err) => return json!({ "ok": false, "error": err.to_string() }),
        };
        if !meta.is_file() || meta.len() > MAX_PRESET_BYTES as u64 {
            return json!({ "ok": false, "error": "That theme preset file is too large." });
        }
        match fs::read(&path) {
            Ok(bytes) => json!({ "ok": true, "text": String::from_utf8_lossy(&bytes).into_owned() }),
            Err(err) => json!({ "ok": false, "error": err.to_string() }),
        }
    })
    .await;
    Ok(result.unwrap_or_else(|err| json!({ "ok": false, "error": err.to_string() })))
}

// ---------------------------------------------------------------------------
// Updater
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_update_state(updater: State<'_, Arc<Updater>>) -> Value {
    json!({
        "ok": true,
        "state": updater.status_snapshot(),
        "packaged": updater.packaged(),
        "version": updater.current_version(),
    })
}

#[tauri::command]
pub async fn check_for_updates(updater: State<'_, Arc<Updater>>) -> Result<Value, String> {
    let updater = Arc::clone(updater.inner());
    Ok(match tauri::async_runtime::spawn_blocking(move || updater.check_for_updates(false)).await {
        Ok(result) => result,
        Err(err) => json!({ "ok": false, "error": err.to_string() }),
    })
}

#[tauri::command]
pub async fn restart_and_install(
    app: AppHandle,
    updater: State<'_, Arc<Updater>>,
    scrambler: State<'_, Arc<TnoodleScrambler>>,
    tracker: State<'_, Arc<WindowTracker>>,
) -> Result<Value, String> {
    let updater = Arc::clone(updater.inner());
    let scrambler = Arc::clone(scrambler.inner());
    let tracker = Arc::clone(tracker.inner());
    let result = tauri::async_runtime::spawn_blocking(move || match updater.begin_apply() {
        BeginApply::Unavailable => json!({ "ok": false, "unavailable": true }),
        BeginApply::NoPending => json!({ "ok": false, "error": "No update is ready to install." }),
        BeginApply::AlreadyApplying => json!({ "ok": true }),
        BeginApply::Ready { asset, version } => {
            // The renderer has already flushed every store before invoking this.
            // Save window geometry and stop the bundled Java worker so nothing
            // holds files open inside the folder Velopack is about to swap.
            if let Some(window) = app.get_webview_window("main") {
                tracker.persist_now(&window);
            }
            scrambler.terminate();
            match updater.apply_pending(&asset, &version) {
                Ok(()) => json!({ "ok": true }),
                Err(error) => json!({ "ok": false, "error": error }),
            }
        }
    })
    .await;
    Ok(result.unwrap_or_else(|err| json!({ "ok": false, "error": err.to_string() })))
}

// ---------------------------------------------------------------------------
// External links
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Value {
    if !crate::is_external_url_str(&url) {
        return json!({ "ok": false, "error": "Only http, https and mailto links can be opened." });
    }
    match app.opener().open_url(url, None::<String>) {
        Ok(()) => json!({ "ok": true }),
        Err(err) => json!({ "ok": false, "error": err.to_string() }),
    }
}
