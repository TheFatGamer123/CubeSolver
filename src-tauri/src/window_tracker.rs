// Window geometry tracking and persistence.
//
// Saved bounds are logical pixels (the same units Electron's BrowserWindow
// used). A maximized window keeps the last non-maximized bounds so restoring
// later lands where the user left it, and changes are debounced by 300 ms just
// like the Electron main process did. Native fullscreen (F11) applies the
// monitor-sized borderless geometry, so fullscreen events must never replace
// the remembered normal bounds or drop the prior maximized state.

use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use tauri::WebviewWindow;

use crate::storage::Storage;
use crate::window_state::{self, Rect};

const SAVE_DEBOUNCE_MS: u64 = 300;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct WindowFlags {
    minimized: bool,
    maximized: bool,
    fullscreen: bool,
}

/// Pure state machine behind the tracker, kept free of Tauri types so the
/// fullscreen / maximize / minimize transitions can be unit tested.
#[derive(Debug, Default)]
struct TrackerCore {
    last_normal: Option<Rect>,
    last_maximized: bool,
}

impl TrackerCore {
    /// Observe the window in a non-minimized state and remember its normal
    /// bounds without letting a transient state clobber them.
    fn observe(&mut self, flags: WindowFlags, rect: Option<Rect>) {
        if flags.minimized || flags.fullscreen {
            return;
        }
        if flags.maximized {
            self.last_maximized = true;
            return;
        }
        self.last_maximized = false;
        if let Some(rect) = rect {
            self.last_normal = Some(rect);
        }
    }

    /// Produce the (normal bounds, maximized) pair to persist. Fullscreen never
    /// reads or stores its own geometry.
    fn capture(&mut self, flags: WindowFlags, rect: Option<Rect>) -> Option<(Rect, bool)> {
        if flags.minimized {
            return None;
        }
        if flags.fullscreen {
            let rect = self.last_normal?;
            let maximized = self.last_maximized || flags.maximized;
            return Some((rect, maximized));
        }
        if flags.maximized {
            self.last_maximized = true;
            let rect = self.last_normal.or(rect)?;
            return Some((rect, true));
        }
        self.last_maximized = false;
        let rect = rect?;
        self.last_normal = Some(rect);
        Some((rect, false))
    }
}

pub struct WindowTracker {
    storage: Storage,
    core: Mutex<TrackerCore>,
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

fn window_flags(window: &WebviewWindow) -> WindowFlags {
    WindowFlags {
        minimized: window.is_minimized().unwrap_or(false),
        maximized: window.is_maximized().unwrap_or(false),
        fullscreen: window.is_fullscreen().unwrap_or(false),
    }
}

impl WindowTracker {
    pub fn new(user_data_dir: &Path) -> Self {
        Self {
            storage: Storage::new(user_data_dir),
            core: Mutex::new(TrackerCore::default()),
            generation: AtomicU64::new(0),
        }
    }

    /// Remember the current bounds if the window is in its normal state.
    fn remember_normal(&self, window: &WebviewWindow) {
        let flags = window_flags(window);
        if flags.minimized || flags.maximized || flags.fullscreen {
            let mut core = self.core.lock().unwrap();
            core.observe(flags, None);
            return;
        }
        let rect = logical_rect_from_window(window);
        let mut core = self.core.lock().unwrap();
        core.observe(flags, rect);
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
        let flags = window_flags(window);
        if flags.minimized {
            return None;
        }
        let rect = if flags.fullscreen || flags.maximized {
            None
        } else {
            logical_rect_from_window(window)
        };
        let mut core = self.core.lock().unwrap();
        if flags.fullscreen {
            // A window entering fullscreen may report maximized first; keep
            // whichever state was remembered before fullscreen took over.
            return core.capture(flags, None);
        }
        if !flags.maximized {
            let rect = rect?;
            return core.capture(flags, Some(rect));
        }
        let fallback = rect.or_else(|| logical_rect_from_window(window));
        core.capture(flags, fallback)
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

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect { x, y, width, height }
    }

    fn normal() -> WindowFlags {
        WindowFlags::default()
    }

    fn maximized() -> WindowFlags {
        WindowFlags { maximized: true, ..WindowFlags::default() }
    }

    fn fullscreen() -> WindowFlags {
        WindowFlags { fullscreen: true, ..WindowFlags::default() }
    }

    const NORMAL: Rect = Rect { x: 10.0, y: 20.0, width: 1280.0, height: 720.0 };
    const SCREEN: Rect = Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };

    #[test]
    fn tracks_normal_bounds() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        assert_eq!(core.capture(normal(), Some(NORMAL)), Some((NORMAL, false)));
        assert_eq!(core.last_normal, Some(NORMAL));
    }

    #[test]
    fn maximized_keeps_normal_bounds() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        core.observe(maximized(), Some(SCREEN));
        assert_eq!(core.capture(maximized(), Some(SCREEN)), Some((NORMAL, true)));
        assert_eq!(core.last_normal, Some(NORMAL));
        assert_eq!(core.capture(normal(), Some(NORMAL)), Some((NORMAL, false)));
    }

    #[test]
    fn fullscreen_from_normal_never_saves_fullscreen_geometry() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        core.observe(fullscreen(), Some(SCREEN));
        assert_eq!(core.last_normal, Some(NORMAL));
        assert_eq!(core.capture(fullscreen(), Some(SCREEN)), Some((NORMAL, false)));
        assert_eq!(core.last_normal, Some(NORMAL));
    }

    #[test]
    fn fullscreen_from_maximized_preserves_maximized() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        core.observe(maximized(), Some(SCREEN));
        core.observe(fullscreen(), Some(SCREEN));
        assert_eq!(core.capture(fullscreen(), Some(SCREEN)), Some((NORMAL, true)));
        // Exiting fullscreen restores the prior maximized state.
        assert_eq!(core.capture(maximized(), Some(SCREEN)), Some((NORMAL, true)));
        assert_eq!(core.last_normal, Some(NORMAL));
    }

    #[test]
    fn fullscreen_without_known_bounds_skips_save() {
        let mut core = TrackerCore::default();
        assert_eq!(core.capture(fullscreen(), Some(SCREEN)), None);
    }

    #[test]
    fn minimized_is_ignored_and_not_saved() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        let min = WindowFlags { minimized: true, ..WindowFlags::default() };
        core.observe(min, Some(Rect { x: -32000.0, y: -32000.0, width: 160.0, height: 28.0 }));
        assert_eq!(core.capture(min, None), None);
        assert_eq!(core.last_normal, Some(NORMAL));
        assert_eq!(core.capture(normal(), Some(NORMAL)), Some((NORMAL, false)));
    }

    #[test]
    fn normal_move_after_fullscreen_updates_bounds() {
        let mut core = TrackerCore::default();
        core.observe(normal(), Some(NORMAL));
        core.observe(fullscreen(), Some(SCREEN));
        let moved = rect(100.0, 80.0, 1400.0, 820.0);
        core.observe(normal(), Some(moved));
        assert_eq!(core.capture(normal(), Some(moved)), Some((moved, false)));
    }
}
