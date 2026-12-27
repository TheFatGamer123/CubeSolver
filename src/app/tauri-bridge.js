// Plain-JavaScript Tauri bridge for the renderer.
//
// The UI bundle is identical in the browser and desktop builds. When the page
// runs inside Tauri, this module exposes the same window.cubesolver API that
// the Electron preload used to provide (backed by Rust commands and events),
// marks <html> with .is-tauri for the custom caption buttons, and installs the
// desktop-only guards and native drag-and-drop handling. In a plain browser
// none of that happens and the existing localStorage fallback keeps working.

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

export const isTauriRuntime = typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);

let fullscreenController = null;

/** Toggle native window fullscreen (wired to F11 in main.js). No-op in a browser. */
export function toggleTauriFullscreen() {
  if (!fullscreenController) return Promise.resolve(null);
  return fullscreenController.toggle();
}

const STORE_KEYS = {
  libraryProgress: 'library-progress',
  settings: 'settings',
  preferences: 'preferences',
  timer: 'timer',
  trainerData: 'trainerData',
  uiState: 'ui-state',
};

function previousArg(previous) {
  return typeof previous === 'string' ? previous : '';
}

if (isTauriRuntime) {
  document.documentElement.classList.add('is-tauri');

  // window.cubesolver API. Keep these methods in sync with the store keys and
  // Tauri commands in src-tauri/src/commands.rs.
  window.cubesolver = {
    nextScramble: () => invoke('next_scramble'),

    loadLibraryProgress: () => invoke('load_store', { key: STORE_KEYS.libraryProgress }),
    saveLibraryProgress: (progress) => invoke('save_store', { key: STORE_KEYS.libraryProgress, data: progress }),
    loadSettings: () => invoke('load_store', { key: STORE_KEYS.settings }),
    saveSettings: (settings) => invoke('save_store', { key: STORE_KEYS.settings, data: settings }),
    loadPreferences: () => invoke('load_store', { key: STORE_KEYS.preferences }),
    savePreferences: (preferences) => invoke('save_store', { key: STORE_KEYS.preferences, data: preferences }),
    loadTimerData: () => invoke('load_store', { key: STORE_KEYS.timer }),
    saveTimerData: (timer) => invoke('save_store', { key: STORE_KEYS.timer, data: timer }),
    loadTrainerData: () => invoke('load_store', { key: STORE_KEYS.trainerData }),
    saveTrainerData: (trainer) => invoke('save_store', { key: STORE_KEYS.trainerData, data: trainer }),
    loadUiState: () => invoke('load_store', { key: STORE_KEYS.uiState }),
    saveUiState: (ui) => invoke('save_store', { key: STORE_KEYS.uiState, data: ui }),
    flushStorage: () => invoke('flush_storage'),

    // Backgrounds: only basenames cross the bridge; Rust copies/deletes files.
    chooseBackground: (previous) => invoke('choose_background', { previous: previousArg(previous) }),
    // WebView2 does not expose a filesystem path for an HTML5 File, so dropped
    // images arrive through Tauri's native drag-drop event and
    // importBackgroundPath instead. importBackgroundFile stays as a safe
    // failure for any caller still passing a File.
    importBackgroundFile: (file, previous) => {
      let sourcePath = '';
      try {
        if (file && typeof file.path === 'string') sourcePath = file.path;
      } catch (err) {
        sourcePath = '';
      }
      if (!sourcePath) return Promise.resolve({ ok: false, error: 'Drop an image file from Explorer, or use Choose image.' });
      return invoke('import_background_path', { path: sourcePath, previous: previousArg(previous) });
    },
    importBackgroundPath: (path, previous) => invoke('import_background_path', { path: String(path || ''), previous: previousArg(previous) }),
    removeBackground: (name) => invoke('remove_background', { name: String(name || '') }),
    backgroundLuminance: (name) => invoke('background_luminance', { name: String(name || '') }),
    openDataFolder: () => invoke('open_data_folder'),
    exportThemePreset: (payload) => invoke('export_theme_preset', { payload: payload ?? null }),
    importThemePreset: () => invoke('import_theme_preset'),

    getUpdateState: () => invoke('get_update_state'),
    checkForUpdates: () => invoke('check_for_updates'),
    restartAndInstall: () => invoke('restart_and_install'),
    onUpdateStatus: (callback) => {
      if (typeof callback !== 'function') return () => {};
      let unlisten = null;
      let disposed = false;
      listen('updater:status', (event) => {
        try {
          callback(event.payload);
        } catch (err) {
          console.warn('Update status listener failed:', err);
        }
      })
        .then((stop) => {
          if (disposed) stop();
          else unlisten = stop;
        })
        .catch((err) => console.warn('Could not listen for update status:', err));
      return () => {
        disposed = true;
        if (unlisten) {
          try {
            unlisten();
          } catch (err) {
            /* ignore */
          }
          unlisten = null;
        }
      };
    },

    openExternalUrl: (url) => invoke('open_external_url', { url: String(url || '') }),
  };
}

function isEditableField(target) {
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA') return !target.disabled && !target.readOnly;
  if (tag === 'INPUT') {
    if (target.disabled || target.readOnly) return false;
    const type = String(target.getAttribute('type') || 'text').toLowerCase();
    return ['text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(type);
  }
  return false;
}

function isExternalHref(href) {
  return /^(https?:|mailto:)/i.test(String(href || ''));
}

// Desktop shell wiring: caption buttons, maximize icon state, native file-drop
// onto the Background dropzone, external-link handling and keyboard guards.
// Returns false when running in a plain browser.
export function initTauriShell({ onDropBackgroundPath, isDrawerOpen } = {}) {
  if (!isTauriRuntime) return false;
  const appWindow = getCurrentWindow();
  const report = (what, err) => console.warn(`Tauri ${what} failed:`, err);

  // ---------------------------------------------------------- caption buttons
  const btnMinimize = document.getElementById('win-minimize');
  const btnMaximize = document.getElementById('win-maximize');
  const btnClose = document.getElementById('win-close');
  const topbar = document.querySelector('.topbar');
  const savedDragRegion = topbar ? topbar.getAttribute('data-tauri-drag-region') : null;
  let windowMaximized = false;
  let windowFullscreen = false;
  let syncTicket = 0;
  let fullscreenBusy = false;

  const syncDragRegion = (fullscreen) => {
    if (!topbar) return;
    if (fullscreen) topbar.removeAttribute('data-tauri-drag-region');
    else if (savedDragRegion !== null) topbar.setAttribute('data-tauri-drag-region', savedDragRegion);
  };

  const syncCaption = () => {
    if (!btnMaximize) return;
    btnMaximize.classList.toggle('is-maximized', windowFullscreen || windowMaximized);
    const label = windowFullscreen ? 'Exit full screen' : windowMaximized ? 'Restore' : 'Maximize';
    btnMaximize.setAttribute('aria-label', label);
    btnMaximize.title = label;
  };

  const applyWindowState = (maximized, fullscreen) => {
    windowMaximized = Boolean(maximized);
    windowFullscreen = Boolean(fullscreen);
    document.documentElement.classList.toggle('is-fullscreen', windowFullscreen);
    syncDragRegion(windowFullscreen);
    syncCaption();
  };

  const syncWindowState = async () => {
    const ticket = ++syncTicket;
    try {
      const [maximized, fullscreen] = await Promise.all([
        appWindow.isMaximized(),
        appWindow.isFullscreen(),
      ]);
      if (ticket !== syncTicket) return;
      applyWindowState(maximized, fullscreen);
    } catch (err) {
      /* Best effort: caption buttons still act even if state sync fails. */
    }
  };

  const toggleFullscreen = async () => {
    if (fullscreenBusy) return null;
    fullscreenBusy = true;
    try {
      const current = await appWindow.isFullscreen().catch(() => windowFullscreen);
      const next = !current;
      await appWindow.setFullscreen(next);
      await syncWindowState();
      return next;
    } catch (err) {
      report('toggle full screen', err);
      return null;
    } finally {
      fullscreenBusy = false;
    }
  };

  btnMinimize?.addEventListener('click', () => {
    appWindow.minimize().catch((err) => report('minimize', err));
  });
  btnMaximize?.addEventListener('click', async () => {
    try {
      const fullscreen = await appWindow.isFullscreen().catch(() => windowFullscreen);
      if (fullscreen) await appWindow.setFullscreen(false);
      else await appWindow.toggleMaximize();
      await syncWindowState();
    } catch (err) {
      report(windowFullscreen ? 'exit full screen' : 'toggle maximize', err);
    }
  });
  btnClose?.addEventListener('click', () => {
    appWindow.close().catch((err) => report('close', err));
  });

  fullscreenController = { toggle: toggleFullscreen };
  syncWindowState();
  appWindow.onResized(() => syncWindowState()).catch((err) => report('resize listener', err));
  appWindow.onFocusChanged(() => syncWindowState()).catch((err) => report('focus listener', err));

  // ----------------------------------------------------- native drag-and-drop
  const clearDropHighlight = () => {
    for (const zone of document.querySelectorAll('[data-bg-dropzone].is-dragover')) {
      zone.classList.remove('is-dragover');
    }
  };
  const activeDropzone = () => {
    if (typeof isDrawerOpen === 'function' && !isDrawerOpen()) return null;
    const zone = document.querySelector('[data-bg-dropzone]');
    if (!zone || zone.getClientRects().length === 0) return null;
    return zone;
  };
  appWindow
    .onDragDropEvent((event) => {
      const payload = event?.payload || {};
      if (payload.type === 'enter' || payload.type === 'over') {
        const zone = activeDropzone();
        if (zone) zone.classList.add('is-dragover');
        else clearDropHighlight();
        return;
      }
      clearDropHighlight();
      if (payload.type === 'drop') {
        const zone = activeDropzone();
        const paths = Array.isArray(payload.paths) ? payload.paths : [];
        if (zone && paths.length && typeof onDropBackgroundPath === 'function') {
          onDropBackgroundPath(paths[0]);
        }
      }
    })
    .catch((err) => report('drag-drop listener', err));

  // ------------------------------------------------------------ external links
  // The Rust layer also blocks navigation and opens external URLs in the system
  // browser; this keeps the main webview from ever trying to navigate away.
  document.addEventListener(
    'click',
    (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (!isExternalHref(href)) return;
      event.preventDefault();
      invoke('open_external_url', { url: link.href || href }).catch((err) => report('open external link', err));
    },
    true,
  );

  // ------------------------------------------------------------- desktop guards
  // Packaged desktop app: block reload and devtools shortcuts.
  document.addEventListener(
    'keydown',
    (event) => {
      const key = String(event.key || '').toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const blocked = key === 'f5' || key === 'f12' || (mod && key === 'r') || (mod && event.shiftKey && key === 'i');
      if (!blocked) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  // Suppress the WebView2 context menu except inside editable text fields,
  // where the native cut/copy/paste menu is useful.
  document.addEventListener(
    'contextmenu',
    (event) => {
      if (isEditableField(event.target)) return;
      event.preventDefault();
    },
    true,
  );

  return true;
}
