// CubeSolver desktop shell (Electron main process).
//
// The renderer is the same self-contained bundle as the browser build
// (index.html + dist/app.js + dist/app.css, WASM embedded as base64), loaded
// straight from app.asar over file://. No server, no network access needed.

'use strict';

const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('node:path');
const { createStorage } = require('./storage.cjs');
const { TnoodleScrambler } = require('./scramble-service.cjs');

const APP_NAME = 'CubeSolver';
const APP_ID = 'com.thefatgamer123.cubesolver';
const MIN_WIDTH = 900;
const MIN_HEIGHT = 640;
// Native window controls blend straight into the app's top bar.
const TITLEBAR_COLOR = '#0F1113';
const TITLEBAR_SYMBOL_COLOR = '#E5E7EB';
const TITLEBAR_HEIGHT = 48;

// Keep the userData folder (settings, window state) stable in dev and packaged runs.
app.setName(APP_NAME);

let mainWindow = null;
let scrambler = null;
let storage = null;
let autoUpdater = null;
let updaterState = { state: 'idle', version: '', percent: 0, message: '' };

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);
    Menu.setApplicationMenu(null);
    storage = createStorage(app.getPath('userData'));

    // Official WCA scrambler: bundled jar + trimmed Java runtime, kept outside
    // app.asar (resources/tnoodle when packaged, ./tnoodle in development).
    const tnoodleDir = app.isPackaged
      ? path.join(process.resourcesPath, 'tnoodle')
      : path.join(__dirname, '..', 'tnoodle');
    scrambler = new TnoodleScrambler(tnoodleDir);
    ipcMain.handle('tnoodle:next-scramble', async () => {
      try {
        return { ok: true, scramble: await scrambler.next() };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });

    // Every durable value goes through the same userData-only storage layer.
    // The renderer never sees a filesystem path and never writes app files.
    ipcMain.handle('library:load-progress', () => {
      const { ok, exists, data, ...meta } = storage.load('libraryProgress');
      return { ok, exists, progress: data, ...meta };
    });
    ipcMain.handle('library:save-progress', (_event, progress) => storage.save('libraryProgress', progress));
    ipcMain.handle('settings:load', () => {
      const { ok, exists, data, ...meta } = storage.load('settings');
      return { ok, exists, settings: data, ...meta };
    });
    ipcMain.handle('settings:save', (_event, settings) => storage.save('settings', settings));
    ipcMain.handle('preferences:load', () => {
      const { ok, exists, data, ...meta } = storage.load('preferences');
      return { ok, exists, preferences: data, ...meta };
    });
    ipcMain.handle('preferences:save', (_event, preferences) => storage.save('preferences', preferences));
    ipcMain.handle('timer:load', () => {
      const { ok, exists, data, ...meta } = storage.load('timer');
      return { ok, exists, timer: data, ...meta };
    });
    ipcMain.handle('timer:save', (_event, timer) => storage.save('timer', timer));
    ipcMain.handle('ui:load', () => {
      const { ok, exists, data, ...meta } = storage.load('uiState');
      return { ok, exists, ui: data, ...meta };
    });
    ipcMain.handle('ui:save', (_event, ui) => storage.save('uiState', ui));
    // All saves are synchronous atomic writes, so there is never a main-process
    // write left in flight when the renderer asks to restart for an update.
    ipcMain.handle('storage:flush', () => ({ ok: true }));
    registerUpdaterIpc();

    createMainWindow();
    initAutoUpdater();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  }).catch((err) => {
    require('electron').dialog.showErrorBox(APP_NAME, `CubeSolver could not start.\n\n${err && err.stack ? err.stack : err}`);
    app.quit();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    scrambler?.dispose();
    scrambler = null;
  });
}

function isOnSomeDisplay(x, y, width, height) {
  const { screen } = require('electron');
  return screen.getAllDisplays().some(({ workArea: a }) => {
    const overlapX = Math.min(x + width, a.x + a.width) - Math.max(x, a.x);
    const overlapY = Math.min(y + height, a.y + a.height) - Math.max(y, a.y);
    // Require the title bar and a useful chunk of the window to be reachable.
    return overlapX >= 320 && overlapY >= 120 && y >= a.y - 8 && y + 48 <= a.y + a.height;
  });
}

function defaultWindowState() {
  const { screen } = require('electron');
  const area = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.min(1480, Math.max(1000, area.width - 140)),
    height: Math.min(980, Math.max(700, area.height - 100)),
    maximized: false,
  };
}

function readWindowState() {
  const res = storage ? storage.load('windowState') : { ok: false };
  const raw = res && res.ok ? res.data : null;
  if (!raw || !Number.isFinite(raw.width) || !Number.isFinite(raw.height)) return null;
  const width = Math.round(Math.min(Math.max(raw.width, MIN_WIDTH), 8000));
  const height = Math.round(Math.min(Math.max(raw.height, MIN_HEIGHT), 8000));
  const state = { width, height, maximized: !!raw.maximized };
  if (Number.isFinite(raw.x) && Number.isFinite(raw.y) && isOnSomeDisplay(raw.x, raw.y, width, height)) {
    state.x = Math.round(raw.x);
    state.y = Math.round(raw.y);
  }
  return state;
}

function saveWindowState(win) {
  try {
    if (!storage || win.isDestroyed() || win.isMinimized()) return;
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    storage.save('windowState', {
      x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized,
    });
  } catch {
    // Window state is a convenience; never let it interfere with the app.
  }
}

function isExternalUrl(url) {
  return /^https?:\/\//i.test(url) || /^mailto:/i.test(url);
}

function createMainWindow() {
  const saved = readWindowState();
  const state = saved || defaultWindowState();

  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    ...(state.x !== undefined ? { x: state.x, y: state.y } : {}),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    backgroundColor: TITLEBAR_COLOR,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: TITLEBAR_COLOR,
      symbolColor: TITLEBAR_SYMBOL_COLOR,
      height: TITLEBAR_HEIGHT,
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow = win;

  if (state.x === undefined) win.center();

  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize();
    win.show();
  });

  // Remember size/position. Saving on every move/resize (debounced) also covers
  // renderer-initiated window.close(), which can skip the BrowserWindow 'close'
  // event, so the last state is never lost.
  let saveTimer = null;
  const persist = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    saveWindowState(win);
  };
  const persistSoon = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 300);
  };
  win.on('resize', persistSoon);
  win.on('move', persistSoon);
  win.on('maximize', persistSoon);
  win.on('unmaximize', persistSoon);
  win.on('close', persist);
  win.on('closed', () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (mainWindow === win) mainWindow = null;
  });

  // The app is a single local page: anything that is not the app itself opens
  // in the user's normal browser instead of replacing the app UI.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    if (isExternalUrl(url)) shell.openExternal(url);
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  // Right-click editing menu for the scramble box (Electron has none by default).
  win.webContents.on('context-menu', (_event, params) => {
    const template = [];
    if (params.isEditable) {
      template.push(
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll' },
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy' });
    } else {
      return;
    }
    Menu.buildFromTemplate(template).popup({ window: win });
  });

  // Web page zoom is not useful here and Ctrl+wheel is easy to trigger by accident.
  win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});

  // Packaged builds should behave like a program: no reload / devtools shortcuts.
  if (app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      const key = String(input.key || '').toLowerCase();
      const mod = input.control || input.meta;
      const block = key === 'f5' || key === 'f12' || (mod && key === 'r') || (mod && input.shift && key === 'i');
      if (block) event.preventDefault();
    });
  }

  win.loadFile(path.join(__dirname, '..', 'index.html'));
}

// ---------------------------------------------------------------------------
// Auto-updates (packaged builds only)
// ---------------------------------------------------------------------------
function updaterSnapshot() {
  return { ...updaterState };
}

function broadcastUpdaterStatus(patch) {
  updaterState = { ...updaterState, ...patch };
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    win.webContents.send('updater:status', updaterSnapshot());
  }
}

function registerUpdaterIpc() {
  ipcMain.handle('updater:get-state', () => ({ ok: true, state: updaterSnapshot(), packaged: app.isPackaged }));
  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged || !autoUpdater) return { ok: false, unavailable: true };
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
  ipcMain.handle('updater:restart-and-install', () => {
    if (!app.isPackaged || !autoUpdater) return { ok: false, unavailable: true };
    // Run the already-downloaded installer silently and relaunch once it
    // finishes, so the update is a single close-and-reopen instead of a second
    // visible installer step after the app exits.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return { ok: true };
  });
}

function initAutoUpdater() {
  if (!app.isPackaged) return;
  let updater;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch (err) {
    console.warn('Auto-updater unavailable:', err && err.message ? err.message : err);
    return;
  }
  autoUpdater = updater;
  // Keep electron-updater quiet; the app only logs short, human-readable lines.
  updater.logger = null;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;

  updater.on('checking-for-update', () => broadcastUpdaterStatus({ state: 'checking', message: '' }));
  updater.on('update-available', (info) => broadcastUpdaterStatus({
    state: 'available', version: info && info.version ? info.version : '', percent: 0, message: '',
  }));
  updater.on('update-not-available', (info) => broadcastUpdaterStatus({
    state: 'not-available', version: info && info.version ? info.version : app.getVersion(), percent: 0, message: '',
  }));
  updater.on('download-progress', (progress) => {
    const percent = Number(progress && progress.percent);
    broadcastUpdaterStatus({
      state: 'downloading',
      percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
      transferred: Number(progress && progress.transferred) || 0,
      total: Number(progress && progress.total) || 0,
      message: '',
    });
  });
  updater.on('update-downloaded', (info) => broadcastUpdaterStatus({
    state: 'downloaded', version: info && info.version ? info.version : '', percent: 100, message: '',
  }));
  updater.on('error', (err) => {
    // Offline/network failures are expected; keep the log short and never
    // interrupt the user with an update error dialog.
    console.warn('Update check failed:', err && err.message ? err.message : err);
    broadcastUpdaterStatus({ state: 'error', message: err && err.message ? err.message : String(err) });
  });

  // Automatic check on launch. Errors are emitted through the listener above.
  updater.checkForUpdates().catch(() => {});
}
