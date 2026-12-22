// Small, atomic JSON stores for the desktop app.
//
// Every persisted file lives under %APPDATA%\CubeSolver, is written to a
// sibling temp file and renamed into place, and is quarantined as `<name>.bak`
// if it is ever found malformed. The limits and messages match the former
// Electron storage layer so existing files and save failures behave the same.

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub struct StoreSpec {
    pub key: &'static str,
    pub file: &'static str,
    pub max_bytes: usize,
}

pub const STORES: &[StoreSpec] = &[
    StoreSpec { key: "library-progress", file: "library-progress.json", max_bytes: 256 * 1024 },
    StoreSpec { key: "settings", file: "settings.json", max_bytes: 256 * 1024 },
    StoreSpec { key: "preferences", file: "preferences.json", max_bytes: 64 * 1024 },
    StoreSpec { key: "timer", file: "timer.json", max_bytes: 4 * 1024 * 1024 },
    StoreSpec { key: "trainerData", file: "trainerData.json", max_bytes: 4 * 1024 * 1024 },
    StoreSpec { key: "ui-state", file: "ui-state.json", max_bytes: 64 * 1024 },
    StoreSpec { key: "window-state", file: "window-state.json", max_bytes: 16 * 1024 },
];

pub fn store_spec(key: &str) -> Option<&'static StoreSpec> {
    STORES.iter().find(|spec| spec.key == key)
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LoadResult {
    pub ok: bool,
    pub exists: bool,
    pub data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovered: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backup: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl LoadResult {
    fn missing() -> Self {
        Self { ok: true, exists: false, data: None, recovered: None, backup: None, error: None }
    }

    fn error(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            exists: false,
            data: None,
            recovered: None,
            backup: None,
            error: Some(message.into()),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SaveResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl SaveResult {
    fn ok() -> Self {
        Self { ok: true, error: None }
    }

    fn error(message: impl Into<String>) -> Self {
        Self { ok: false, error: Some(message.into()) }
    }
}

#[derive(Clone)]
pub struct Storage {
    dir: PathBuf,
}

impl Storage {
    pub fn new(user_data_dir: impl AsRef<Path>) -> Self {
        Self { dir: user_data_dir.as_ref().to_path_buf() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    #[allow(dead_code)]
    pub fn file_for(&self, key: &str) -> Result<PathBuf, String> {
        match store_spec(key) {
            Some(spec) => Ok(self.dir.join(spec.file)),
            None => Err(format!("Unknown storage key: {key}")),
        }
    }

    // Keep the bad file around for debugging instead of silently replacing it.
    // A plain rename fails on Windows when a previous backup exists, so copy and
    // unlink instead. If even that fails, leave the original untouched.
    fn quarantine(file: &Path) -> Option<String> {
        let backup = PathBuf::from(format!("{}.bak", file.display()));
        match fs::copy(file, &backup).and_then(|_| fs::remove_file(file)) {
            Ok(()) => backup.file_name().and_then(|n| n.to_str()).map(str::to_owned),
            Err(err) => {
                let _ = err;
                None
            }
        }
    }

    pub fn load(&self, key: &str) -> LoadResult {
        let spec = match store_spec(key) {
            Some(spec) => spec,
            None => return LoadResult::error(format!("Unknown storage key: {key}")),
        };
        let file = self.dir.join(spec.file);
        let text = match fs::read_to_string(&file) {
            Ok(text) => text,
            Err(err) if err.kind() == ErrorKind::NotFound => return LoadResult::missing(),
            Err(err) => return LoadResult::error(err.to_string()),
        };

        match serde_json::from_str::<Value>(&text) {
            Ok(value) if value.is_object() => LoadResult {
                ok: true,
                exists: true,
                data: Some(value),
                recovered: None,
                backup: None,
                error: None,
            },
            Ok(_) | Err(_) => {
                let backup = Self::quarantine(&file);
                LoadResult {
                    ok: true,
                    exists: false,
                    data: None,
                    recovered: Some(true),
                    backup,
                    error: None,
                }
            }
        }
    }

    pub fn save(&self, key: &str, value: &Value) -> SaveResult {
        let spec = match store_spec(key) {
            Some(spec) => spec,
            None => return SaveResult::error(format!("Unknown storage key: {key}")),
        };
        if !value.is_object() {
            return SaveResult::error("Stored value must be a plain object.");
        }

        let json = match serde_json::to_string_pretty(value) {
            Ok(json) => json,
            Err(err) => return SaveResult::error(format!("Could not serialize data: {err}")),
        };
        if json.len() > spec.max_bytes {
            return SaveResult::error("Stored data is too large.");
        }

        let file = self.dir.join(spec.file);
        let tmp = PathBuf::from(format!("{}.tmp", file.display()));
        let result = fs::create_dir_all(&self.dir)
            .and_then(|_| fs::write(&tmp, json.as_bytes()))
            .and_then(|_| fs::rename(&tmp, &file));
        match result {
            Ok(()) => SaveResult::ok(),
            Err(err) => {
                // A stale temp file is harmless; the next save replaces it.
                let _ = fs::remove_file(&tmp);
                SaveResult::error(err.to_string())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT: AtomicU64 = AtomicU64::new(1);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let id = NEXT.fetch_add(1, Ordering::SeqCst);
            let path = std::env::temp_dir().join(format!(
                "cubesolver-storage-{label}-{}-{id}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn store_table_matches_legacy_contract() {
        let mut keys: Vec<&str> = STORES.iter().map(|s| s.key).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            vec![
                "library-progress",
                "preferences",
                "settings",
                "timer",
                "trainerData",
                "ui-state",
                "window-state"
            ]
        );
        assert_eq!(store_spec("timer").unwrap().file, "timer.json");
        assert_eq!(store_spec("timer").unwrap().max_bytes, 4 * 1024 * 1024);
        assert_eq!(store_spec("trainerData").unwrap().file, "trainerData.json");
        assert_eq!(store_spec("trainerData").unwrap().max_bytes, 4 * 1024 * 1024);
        assert_eq!(store_spec("library-progress").unwrap().max_bytes, 256 * 1024);
        assert_eq!(store_spec("settings").unwrap().max_bytes, 256 * 1024);
        assert_eq!(store_spec("preferences").unwrap().max_bytes, 64 * 1024);
        assert_eq!(store_spec("ui-state").unwrap().max_bytes, 64 * 1024);
        assert_eq!(store_spec("window-state").unwrap().max_bytes, 16 * 1024);
        assert!(store_spec("nope").is_none());
    }

    #[test]
    fn missing_load_and_round_trip_pretty_json() {
        let temp = TempDir::new("roundtrip");
        let store = Storage::new(&temp.path);
        let missing = store.load("settings");
        assert_eq!(
            serde_json::to_value(&missing).unwrap(),
            json!({ "ok": true, "exists": false, "data": null })
        );

        let value = json!({ "version": 2, "learned": { "f2l": ["F2L 1"], "oll": [], "pll": [] } });
        let saved = store.save("library-progress", &value);
        assert_eq!(saved, SaveResult { ok: true, error: None });
        let file = store.file_for("library-progress").unwrap();
        assert_eq!(file.parent(), Some(temp.path.as_path()));
        let text = fs::read_to_string(&file).unwrap();
        assert!(text.contains("\n  \"version\": 2"), "pretty JSON uses two spaces: {text}");
        let loaded = store.load("library-progress");
        assert!(loaded.ok && loaded.exists);
        assert_eq!(loaded.data, Some(value));
        assert!(loaded.recovered.is_none() && loaded.backup.is_none() && loaded.error.is_none());
        assert!(!file.with_extension("json.tmp").exists());
    }

    #[test]
    fn rejects_non_objects_unknown_keys_and_oversized_data() {
        let temp = TempDir::new("reject");
        let store = Storage::new(&temp.path);
        assert_eq!(
            store.save("settings", &json!([1, 2, 3])),
            SaveResult { ok: false, error: Some("Stored value must be a plain object.".into()) }
        );
        assert_eq!(
            store.save("bogus", &json!({})),
            SaveResult { ok: false, error: Some("Unknown storage key: bogus".into()) }
        );
        assert_eq!(
            store.load("bogus"),
            LoadResult {
                ok: false,
                exists: false,
                data: None,
                recovered: None,
                backup: None,
                error: Some("Unknown storage key: bogus".into())
            }
        );

        let small = json!({ "value": "keep me" });
        assert!(store.save("preferences", &small).ok);
        let huge = json!({ "value": "x".repeat(65 * 1024) });
        assert_eq!(
            store.save("preferences", &huge),
            SaveResult { ok: false, error: Some("Stored data is too large.".into()) }
        );
        assert_eq!(store.load("preferences").data, Some(small));
    }

    #[test]
    fn malformed_json_is_quarantined_as_bak() {
        let temp = TempDir::new("quarantine");
        let store = Storage::new(&temp.path);
        let file = store.file_for("settings").unwrap();
        fs::write(&file, "{ broken json").unwrap();

        let loaded = store.load("settings");
        assert_eq!(
            serde_json::to_value(&loaded).unwrap(),
            json!({
                "ok": true,
                "exists": false,
                "data": null,
                "recovered": true,
                "backup": "settings.json.bak"
            })
        );
        assert!(!file.exists());
        assert_eq!(fs::read_to_string(temp.path.join("settings.json.bak")).unwrap(), "{ broken json");

        // Non-object JSON is treated as malformed too, and a new backup replaces the old one.
        fs::write(&file, "[1, 2, 3]").unwrap();
        let again = store.load("settings");
        assert_eq!(again.recovered, Some(true));
        assert_eq!(fs::read_to_string(temp.path.join("settings.json.bak")).unwrap(), "[1, 2, 3]");
        assert!(!file.exists());
    }

    #[test]
    fn failed_rename_cleans_up_temp_file() {
        let temp = TempDir::new("rename-fail");
        let store = Storage::new(&temp.path);
        // A directory at the destination makes the atomic rename fail.
        fs::create_dir_all(temp.path.join("ui-state.json")).unwrap();
        let res = store.save("ui-state", &json!({ "speed": 1 }));
        assert!(!res.ok);
        assert!(res.error.is_some());
        assert!(!temp.path.join("ui-state.json.tmp").exists());
    }

    #[test]
    fn save_creates_missing_directory() {
        let temp = TempDir::new("mkdir");
        let nested = temp.path.join("CubeSolver");
        let store = Storage::new(&nested);
        assert!(store.save("ui-state", &json!({ "speed": 2 })).ok);
        assert!(nested.join("ui-state.json").is_file());
        assert_eq!(store.load("ui-state").data, Some(json!({ "speed": 2 })));
    }
}
