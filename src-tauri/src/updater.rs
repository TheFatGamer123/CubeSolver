// Velopack auto-updates + the packaged-only updater log.
//
// Port of the former Electron main-process updater: the same state machine,
// GitHub feed, status events consumed by Settings, and updater.log lines.
// Updates are only available from an installed (Velopack-managed) build; an
// unpacked folder opens normally with the updater left unavailable.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use velopack::sources::GithubSource;
use velopack::{UpdateCheck, UpdateInfo, UpdateManager, VelopackAsset};

pub const UPDATE_REPO_URL: &str = "https://github.com/TheFatGamer123/CubeSolver";
pub const UPDATER_STATUS_EVENT: &str = "updater:status";
const MAX_LOG_BYTES: u64 = 512 * 1024;

static LOG_PREPARED: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct UpdateStatus {
    pub state: String,
    pub version: String,
    pub percent: u32,
    pub message: String,
}

impl Default for UpdateStatus {
    fn default() -> Self {
        Self {
            state: "idle".to_string(),
            version: String::new(),
            percent: 0,
            message: String::new(),
        }
    }
}

/// Civil UTC date from a Unix timestamp, formatted like JS toISOString().
fn iso_timestamp(now: SystemTime) -> String {
    let duration = now.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = duration.as_secs();
    let millis = duration.subsec_millis();
    let days = (secs / 86_400) as i64;
    let secs_of_day = secs % 86_400;
    // Howard Hinnant's days-from-civil inverse; exact for all dates we can see.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    let hour = secs_of_day / 3_600;
    let minute = (secs_of_day % 3_600) / 60;
    let second = secs_of_day % 60;
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z")
}

/// Create the log folder and rotate updater.log to updater.log.old once per run.
fn prepare_updater_log(user_data_dir: &Path) {
    if LOG_PREPARED.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = fs::create_dir_all(user_data_dir);
    let log_path = crate::paths::updater_log_path(user_data_dir);
    if let Ok(meta) = fs::metadata(&log_path) {
        if meta.len() > MAX_LOG_BYTES {
            let backup = PathBuf::from(format!("{}.old", log_path.display()));
            let _ = fs::remove_file(&backup);
            let _ = fs::rename(&log_path, &backup);
        }
    }
}

fn append_log_line(user_data_dir: &Path, message: &str) {
    let _ = fs::create_dir_all(user_data_dir);
    let log_path = crate::paths::updater_log_path(user_data_dir);
    let line = format!("[{}] {message}\n", iso_timestamp(SystemTime::now()));
    if let Ok(mut file) = OpenOptions::new().append(true).create(true).open(&log_path) {
        let _ = file.write_all(line.as_bytes());
    }
}

/// Route Velopack's own `log` records into updater.log (packaged builds only).
pub fn init_process_logging(user_data_dir: PathBuf) {
    if !crate::is_packaged() {
        return;
    }
    prepare_updater_log(&user_data_dir);

    struct UpdaterLogger {
        user_data_dir: PathBuf,
    }
    impl log::Log for UpdaterLogger {
        fn enabled(&self, metadata: &log::Metadata<'_>) -> bool {
            metadata.level() <= log::Level::Info
        }
        fn log(&self, record: &log::Record<'_>) {
            if !self.enabled(record.metadata()) {
                return;
            }
            let level = record.level().as_str().to_ascii_lowercase();
            append_log_line(&self.user_data_dir, &format!("[velopack:{level}] {}", record.args()));
        }
        fn flush(&self) {}
    }

    let logger: &'static UpdaterLogger = Box::leak(Box::new(UpdaterLogger { user_data_dir }));
    if log::set_logger(logger).is_ok() {
        log::set_max_level(log::LevelFilter::Info);
    }
}

struct UpdaterInner {
    status: UpdateStatus,
    pending: Option<VelopackAsset>,
    applying: bool,
    download_in_flight: bool,
    checking: bool,
    check_epoch: u64,
    check_result: Option<Value>,
}

pub enum BeginApply {
    Unavailable,
    NoPending,
    AlreadyApplying,
    Ready { asset: VelopackAsset, version: String },
}

pub struct Updater {
    app: AppHandle,
    packaged: bool,
    user_data_dir: PathBuf,
    manager: Option<UpdateManager>,
    inner: Mutex<UpdaterInner>,
    condvar: Condvar,
}

impl Updater {
    pub fn new(app: AppHandle, packaged: bool, user_data_dir: PathBuf) -> Self {
        if packaged {
            prepare_updater_log(&user_data_dir);
        }
        let start_line = format!(
            "Starting CubeSolver {} (packaged={packaged}).",
            env!("CARGO_PKG_VERSION")
        );
        println!("[updater] {start_line}");
        if packaged {
            append_log_line(&user_data_dir, &start_line);
        }

        // Velopack's GitHub source reads the feed assets published by
        // `vpk upload github` and prefers delta packages when available.
        let manager = if packaged {
            match UpdateManager::new(GithubSource::new(UPDATE_REPO_URL, None, false), None, None) {
                Ok(manager) => Some(manager),
                Err(err) => {
                    // Unpacked release folders have no Velopack install location;
                    // stay quiet and leave the app fully functional.
                    let message = format!("Updater unavailable: {err}");
                    println!("[updater] {message}");
                    append_log_line(&user_data_dir, &message);
                    None
                }
            }
        } else {
            None
        };

        let updater = Self {
            app,
            packaged,
            user_data_dir,
            manager,
            inner: Mutex::new(UpdaterInner {
                status: UpdateStatus::default(),
                pending: None,
                applying: false,
                download_in_flight: false,
                checking: false,
                check_epoch: 0,
                check_result: None,
            }),
            condvar: Condvar::new(),
        };

        // An update downloaded earlier (for example before an interrupted
        // restart) is offered immediately instead of being downloaded again.
        if let Some(manager) = &updater.manager {
            if let Some(pending) = manager.get_update_pending_restart() {
                updater.inner.lock().unwrap().pending = Some(pending.clone());
                updater.broadcast("downloaded", &pending.Version, 100, "");
            }
        }

        updater
    }

    /// Kick off the quiet update check on launch (installed builds without a
    /// pending update only).
    pub fn start_auto_check(self: &Arc<Self>) {
        if self.manager.is_none() {
            return;
        }
        if self.inner.lock().unwrap().pending.is_some() {
            return;
        }
        let updater = Arc::clone(self);
        thread::spawn(move || {
            let _ = updater.check_for_updates(true);
        });
    }

    pub fn packaged(&self) -> bool {
        self.packaged
    }

    pub fn current_version(&self) -> String {
        if let Some(manager) = &self.manager {
            let version = manager.get_current_version_as_string();
            if !version.is_empty() {
                return version;
            }
        }
        env!("CARGO_PKG_VERSION").to_string()
    }

    pub fn status_snapshot(&self) -> UpdateStatus {
        self.inner.lock().unwrap().status.clone()
    }

    fn log(&self, message: &str) {
        println!("[updater] {message}");
        if !self.packaged {
            return;
        }
        append_log_line(&self.user_data_dir, message);
    }

    fn broadcast(&self, state: &str, version: &str, percent: u32, message: &str) -> UpdateStatus {
        let snapshot = {
            let mut inner = self.inner.lock().unwrap();
            inner.status = UpdateStatus {
                state: state.to_string(),
                version: version.to_string(),
                percent,
                message: message.to_string(),
            };
            inner.status.clone()
        };
        let _ = self.app.emit(UPDATER_STATUS_EVENT, snapshot.clone());
        snapshot
    }

    /// Check for updates. When silent, failures and checks are not broadcast
    /// (the launch check stays quiet when offline).
    pub fn check_for_updates(self: &Arc<Self>, silent: bool) -> Value {
        if !self.packaged || self.manager.is_none() {
            return json!({ "ok": false, "unavailable": true });
        }

        {
            let mut inner = self.inner.lock().unwrap();
            if inner.download_in_flight {
                // Re-emit the current snapshot so a manual check made while a
                // download is running settles on "Downloading ..." instead of
                // staying stuck on "Checking.".
                let snapshot = inner.status.clone();
                drop(inner);
                let _ = self.app.emit(UPDATER_STATUS_EVENT, snapshot);
                return json!({ "ok": true });
            }
            if let Some(pending) = inner.pending.clone() {
                drop(inner);
                self.broadcast("downloaded", &pending.Version, 100, "");
                return json!({ "ok": true });
            }
            if inner.checking {
                let observed_epoch = inner.check_epoch;
                while inner.checking || inner.check_epoch == observed_epoch {
                    inner = self.condvar.wait(inner).unwrap();
                }
                return inner.check_result.clone().unwrap_or_else(|| json!({ "ok": true }));
            }
            inner.checking = true;
            inner.check_result = None;
        }

        self.log("Checking for updates…");
        if !silent {
            self.broadcast("checking", "", 0, "");
        }

        let result = {
            let manager = self.manager.clone().expect("manager checked above");
            match manager.check_for_updates() {
                Ok(UpdateCheck::UpdateAvailable(info))
                    if !info.TargetFullRelease.Version.is_empty() =>
                {
                    let version = info.TargetFullRelease.Version.clone();
                    self.log(&format!("Update {version} available."));
                    {
                        let mut inner = self.inner.lock().unwrap();
                        inner.pending = Some(info.TargetFullRelease.clone());
                    }
                    self.broadcast("available", &version, 0, "");
                    self.start_update_download(*info);
                    json!({ "ok": true })
                }
                Ok(_) => {
                    let version = self.current_version();
                    self.log(&format!("No updates available (current {version})."));
                    self.broadcast("not-available", &version, 0, "");
                    json!({ "ok": true })
                }
                Err(err) => {
                    // Offline or GitHub unreachable: stay quiet on launch and
                    // keep the app usable; manual checks still report failure.
                    let message = err.to_string();
                    self.log(&format!("Update check failed: {message}"));
                    if !silent {
                        self.broadcast("error", "", 0, &message);
                    }
                    json!({ "ok": false, "error": message })
                }
            }
        };

        {
            let mut inner = self.inner.lock().unwrap();
            inner.checking = false;
            inner.check_result = Some(result.clone());
            inner.check_epoch += 1;
        }
        self.condvar.notify_all();
        result
    }

    fn start_update_download(self: &Arc<Self>, info: UpdateInfo) {
        {
            let mut inner = self.inner.lock().unwrap();
            if inner.download_in_flight {
                return;
            }
            inner.download_in_flight = true;
        }
        let Some(manager) = self.manager.clone() else {
            self.inner.lock().unwrap().download_in_flight = false;
            return;
        };
        let updater = Arc::clone(self);
        thread::spawn(move || {
            let version = info.TargetFullRelease.Version.clone();
            updater.log(&format!("Downloading update {version}…"));
            updater.broadcast("downloading", &version, 0, "");

            let (tx, rx) = mpsc::channel::<i16>();
            let progress_updater = Arc::clone(&updater);
            let progress_version = version.clone();
            let progress_thread = thread::spawn(move || {
                let mut last_percent: i32 = -1;
                while let Ok(raw) = rx.recv() {
                    let value = (raw as i32).clamp(0, 100);
                    if value == last_percent {
                        continue;
                    }
                    last_percent = value;
                    progress_updater.broadcast("downloading", &progress_version, value as u32, "");
                }
            });

            let result = manager.download_updates(&info, Some(tx));
            // download_updates owns the sender and drops it on return, so the
            // progress thread drains every percentage before we report done.
            let _ = progress_thread.join();

            match result {
                Ok(()) => {
                    {
                        let mut inner = updater.inner.lock().unwrap();
                        inner.pending = Some(info.TargetFullRelease.clone());
                        inner.download_in_flight = false;
                    }
                    updater.log(&format!("Update {version} downloaded and ready to install."));
                    updater.broadcast("downloaded", &version, 100, "");
                }
                Err(err) => {
                    let message = err.to_string();
                    {
                        let mut inner = updater.inner.lock().unwrap();
                        inner.pending = None;
                        inner.download_in_flight = false;
                    }
                    updater.log(&format!("Update download failed: {message}"));
                    updater.broadcast("error", &version, 0, &message);
                }
            }
        });
    }

    /// Claim the pending update and move into the `applying` state. The caller
    /// then saves state, stops the scramble worker, and calls `apply_pending`.
    pub fn begin_apply(&self) -> BeginApply {
        if !self.packaged || self.manager.is_none() {
            return BeginApply::Unavailable;
        }
        let (asset, version) = {
            let mut inner = self.inner.lock().unwrap();
            let Some(asset) = inner.pending.clone() else {
                return BeginApply::NoPending;
            };
            if inner.applying {
                return BeginApply::AlreadyApplying;
            }
            inner.applying = true;
            let version = asset.Version.clone();
            (asset, version)
        };
        let log_message = if version.is_empty() {
            "Applying update and restarting…".to_string()
        } else {
            format!("Applying update {version} and restarting…")
        };
        self.log(&log_message);
        self.broadcast("applying", &version, 100, "Applying update and restarting…");
        BeginApply::Ready { asset, version }
    }

    /// Launch the Velopack updater and schedule a clean exit so the folder can
    /// be swapped. On failure the updater returns to the error state.
    pub fn apply_pending(&self, asset: &VelopackAsset, version: &str) -> Result<(), String> {
        let Some(manager) = self.manager.as_ref() else {
            return Err("Updater unavailable.".to_string());
        };
        // silent = no updater window, restart = relaunch automatically.
        if let Err(err) =
            manager.wait_exit_then_apply_updates(asset, true, true, Vec::<String>::new())
        {
            let message = err.to_string();
            self.inner.lock().unwrap().applying = false;
            self.log(&format!("Could not launch the updater: {message}"));
            self.broadcast("error", version, 100, &message);
            return Err(message);
        }
        self.log("Velopack updater started; exiting so the update can be applied.");
        // Exit directly instead of closing windows: the updater waits for this
        // process to exit and then swaps the app folder.
        thread::spawn(|| {
            thread::sleep(Duration::from_millis(300));
            std::process::exit(0);
        });
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_timestamp_matches_javascript_to_iso_string() {
        assert_eq!(iso_timestamp(UNIX_EPOCH), "1970-01-01T00:00:00.000Z");
        let sample = UNIX_EPOCH + Duration::from_millis(1_700_000_000_789);
        assert_eq!(iso_timestamp(sample), "2023-11-14T22:13:20.789Z");
        let leap = UNIX_EPOCH + Duration::from_secs(1_709_164_800); // 2024-02-29T00:00:00Z
        assert_eq!(iso_timestamp(leap), "2024-02-29T00:00:00.000Z");
    }

    #[test]
    fn default_status_shape() {
        let status = UpdateStatus::default();
        assert_eq!(
            serde_json::to_value(&status).unwrap(),
            json!({ "state": "idle", "version": "", "percent": 0, "message": "" })
        );
    }
}
