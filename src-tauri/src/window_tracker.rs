// Window geometry tracking and persistence.
//
// Saved bounds are logical pixels (the same units Electron's BrowserWindow
// used). A maximized window keeps the last non-maximized bounds so restoring
// later lands where the user left it, and changes are debounced by 300 ms just
// like the Electron main process did.

use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use tauri::WebviewWindow;

use crate::storage::Storage;
use crate::window_state::{self, Rect};

const SAVE_DEBOUNCE_MS: u64 = 300;

pub struct WindowTracker {
    storage: Storage,
    last_normal: Mutex<Option<Rect>>,
    generation: AtomicU64,
}

fn logical_rect_from_window(window: &WebviewWindow) -> Option<Rect> {
    let scale = window.scale_factor().ok()?;
    if !(scale.is_finite() && scale > 0.0) {
        return None;
    }
    let position = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    Some(Rect {
        x: position.x as f64 / scale,
        y: position.y as f64 / scale,
        width: size.width as f64 / scale,
        height: size.height as f64 / scale,
    })
}

impl WindowTracker {
    pub fn new(user_data_dir: &Path) -> Self {
        Self {
            storage: Storage::new(user_data_dir),
            last_normal: Mutex::new(None),
            generation: AtomicU64::new(0),
        }
    }

    /// Remember the current bounds if the window is in its normal state.
    fn remember_normal(&self, window: &WebviewWindow) {
        if window.is_minimized().unwrap_or(false) || window.is_maximized().unwrap_or(false) {
            return;
        }
        if let Some(rect) = logical_rect_from_window(window) {
            *self.last_normal.lock().unwrap() = Some(rect);
        }
    }

    /// Called right after the window is built, before anything can maximize it.
    pub fn prime(&self, window: &WebviewWindow) {
        self.remember_normal(window);
    }

    /// Called on resize/move events to keep the normal bounds up to date even
    /// if the window is maximized moments later.
    pub fn note_bounds(&self, window: &WebviewWindow) {
        self.remember_normal(window);
    }

    pub fn cancel_pending(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
    }

    fn capture(&self, window: &WebviewWindow) -> Option<(Rect, bool)> {
        if window.is_minimized().ok()? {
            return None;
        }
        let maximized = window.is_maximized().unwrap_or(false);
        if !maximized {
            if let Some(rect) = logical_rect_from_window(window) {
                *self.last_normal.lock().unwrap() = Some(rect);
            }
        }
        let rect = if maximized {
            let saved = *self.last_normal.lock().unwrap();
            saved.or_else(|| logical_rect_from_window(window))?
        } else {
            logical_rect_from_window(window)?
        };
        Some((rect, maximized))
    }

    fn save_now(&self, window: &WebviewWindow) {
        let Some((rect, maximized)) = self.capture(window) else {
            return;
        };
        let value = window_state::window_state_to_json(
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            maximized,
        );
        let _ = self.storage.save("window-state", &value);
    }

    /// Save immediately and cancel any pending debounced save.
    pub fn persist_now(&self, window: &WebviewWindow) {
        self.cancel_pending();
        self.save_now(window);
    }

    /// Debounced save on resize/move/maximize/unmaximize.
    pub fn schedule_save(self: &Arc<Self>, window: &WebviewWindow) {
        let generation = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        let tracker = Arc::clone(self);
        let window = window.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(SAVE_DEBOUNCE_MS));
            if tracker.generation.load(Ordering::SeqCst) == generation {
                tracker.save_now(&window);
            }
        });
    }
}
