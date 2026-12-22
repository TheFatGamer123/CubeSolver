// CubeSolver desktop shell (Electron main process).
//
// The renderer is the same self-contained bundle as the browser build
// (index.html + dist/app.js + dist/app.css, WASM embedded as base64), loaded
// straight from app.asar over file://. No server, no network access needed.

'use strict';

const { app, BrowserWindow, Menu, shell, ipcMain, protocol, net, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { VelopackApp, UpdateManager, GithubSource } = require('velopack');
const { createStorage } = require('./storage.cjs');
const { TnoodleScrambler } = require('./scramble-service.cjs');
const { registerBackgroundProtocol, copyBackgroundFile, removeBackgroundFile, BACKGROUND_SCHEME } = require('./background.cjs');

const APP_NAME = 'CubeSolver';
const APP_ID = 'com.thefatgamer123.cubesolver';
const MIN_WIDTH = 900;
const MIN_HEIGHT = 640;
// Native window controls blend straight into the app's top bar.
const TITLEBAR_COLOR = '#0F1113';
const TITLEBAR_SYMBOL_COLOR = '#E5E7EB';
const TITLEBAR_HEIGHT = 48;
const UPDATE_REPO_URL = 'https://github.com/TheFatGamer123/CubeSolver';

// Keep the userData folder (settings, window state) stable in dev and packaged runs.
app.setName(APP_NAME);

// Custom background images are served from a dedicated, file-backed scheme
// instead of relaxing webSecurity. Must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([{
  scheme: BACKGROUND_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

// ---------------------------------------------------------------------------
// Velopack startup hook (install/update/uninstall handling)
// ---------------------------------------------------------------------------
// Keep a short updater log next to the app's userData so update problems can
// be diagnosed without console access. Never touch it in development.
const UPDATER_LOG_FILE = path.join(app.getPath('userData'), 'updater.log');
let updaterLogReady = false;

function initUpdaterLog() {
  if (updaterLogReady || !app.isPackaged) return;
  updaterLogReady = true;
  try {
    fs.mkdirSync(path.dirname(UPDATER_LOG_FILE), { recursive: true });
    try {
      if (fs.statSync(UPDATER_LOG_FILE).size > 512 * 1024) {
        const backup = `${UPDATER_LOG_FILE}.old`;
        fs.rmSync(backup, { force: true });
        fs.renameSync(UPDATER_LOG_FILE, backup);
      }
    } catch {
      // No existing log yet, or rotation failed; appending still works.
    }
  } catch (err) {
    console.warn('Could not prepare updater log:', err && err.message ? err.message : err);
  }
}

function logUpdater(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(`[updater] ${message}`);
  if (!app.isPackaged) return;
  initUpdaterLog();
  if (!updaterLogReady) return;
  try {
    fs.appendFileSync(UPDATER_LOG_FILE, `${line}\n`, 'utf8');
  } catch {
    // Logging must never interfere with the app.
  }
}

// This must run before any other startup work. Velopack handles its command
// line hooks (install, update, uninstall) here and may exit the process.
try {
  VelopackApp.build()
    .setLogger((level, message) => logUpdater(`[velopack:${level}] ${message}`))
    .run();
} catch (err) {
  // A dev checkout or unusual environment should still open normally.
  console.warn('Velopack startup hook failed:', err && err.message ? err.message : err);
}

let mainWindow = null;
let scrambler = null;
let storage = null;
let updateManager = null;
let pendingUpdate = null;
let updateCheckPromise = null;
let updateDownloadPromise = null;
let applyingUpdate = false;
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
    const userDataDir = app.getPath('userData');
    const backgroundsDir = path.join(userDataDir, 'backgrounds');
    registerBackgroundProtocol(protocol, net, backgroundsDir, pathToFileURL);
    app.setAppUserModelId(APP_ID);
    Menu.setApplicationMenu(null);
    storage = createStorage(userDataDir);
    logUpdater(`Starting CubeSolver ${app.getVersion()} (packaged=${app.isPackaged}).`);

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
    ipcMain.handle('trainer:load', () => {
      const { ok, exists, data, ...meta } = storage.load('trainerData');
      return { ok, exists, trainer: data, ...meta };
    });
    ipcMain.handle('trainer:save', (_event, trainer) => storage.save('trainerData', trainer));
    ipcMain.handle('ui:load', () => {
      const { ok, exists, data, ...meta } = storage.load('uiState');
      return { ok, exists, ui: data, ...meta };
    });
    ipcMain.handle('ui:save', (_event, ui) => storage.save('uiState', ui));
    // All saves are synchronous atomic writes, so there is never a main-process
    // write left in flight when the renderer asks to restart for an update.
    ipcMain.handle('storage:flush', () => ({ ok: true }));

    // --------------------------------------------------------- backgrounds
    // The renderer only ever names a basename; main picks, copies and deletes
    // files inside userData/backgrounds.
    const removePrevious = (previous, nextName) => {
      if (typeof previous === 'string' && previous && previous !== nextName) {
        removeBackgroundFile(backgroundsDir, previous);
      }
    };
    ipcMain.handle('backgrounds:choose', async (_event, payload = {}) => {
      try {
        const picked = await dialog.showOpenDialog(mainWindow, {
          title: 'Choose background image or GIF',
          properties: ['openFile'],
          filters: [{ name: 'Images and GIFs', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
        });
        if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) {
          return { ok: true, canceled: true };
        }
        const copied = copyBackgroundFile(backgroundsDir, picked.filePaths[0]);
        if (!copied.ok) return copied;
        removePrevious(payload && payload.previous, copied.name);
        return { ok: true, name: copied.name };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });
    ipcMain.handle('backgrounds:import', (_event, payload = {}) => {
      try {
        const sourcePath = typeof payload.path === 'string' ? payload.path : '';
        const copied = copyBackgroundFile(backgroundsDir, sourcePath);
        if (!copied.ok) return copied;
        removePrevious(payload.previous, copied.name);
        return { ok: true, name: copied.name };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });
    ipcMain.handle('backgrounds:remove', (_event, name) => {
      try {
        removeBackgroundFile(backgroundsDir, name);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });

    // --------------------------------------------------------- data helpers
    ipcMain.handle('data:open-folder', async () => {
      try {
        const result = await shell.openPath(userDataDir);
        return result ? { ok: false, error: String(result) } : { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });
    ipcMain.handle('preset:export', async (_event, payload) => {
      try {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return { ok: false, error: 'Nothing to export.' };
        }
        const json = JSON.stringify(payload, null, 2);
        if (Buffer.byteLength(json, 'utf8') > 512 * 1024) {
          return { ok: false, error: 'Theme preset is too large to export.' };
        }
        const picked = await dialog.showSaveDialog(mainWindow, {
          title: 'Export theme preset',
          defaultPath: path.join(app.getPath('documents'), 'cubesolver-theme.json'),
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (picked.canceled || !picked.filePath) return { ok: true, canceled: true };
        let target = picked.filePath;
        if (!/\.json$/i.test(target)) target = `${target}.json`;
        const tmp = `${target}.tmp`;
        fs.writeFileSync(tmp, json, 'utf8');
        fs.renameSync(tmp, target);
        return { ok: true, fileName: path.basename(target) };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });
    ipcMain.handle('preset:import', async () => {
      try {
        const picked = await dialog.showOpenDialog(mainWindow, {
          title: 'Import theme preset',
          properties: ['openFile'],
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) {
          return { ok: true, canceled: true };
        }
        const stat = fs.statSync(picked.filePaths[0]);
        if (!stat.isFile() || stat.size > 512 * 1024) {
          return { ok: false, error: 'That theme preset file is too large.' };
        }
        const text = fs.readFileSync(picked.filePaths[0], 'utf8');
        return { ok: true, text };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    });
    registerUpdaterIpc();

    createMainWindow();
    initAutoUpdater();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  }).catch((err) => {
    dialog.showErrorBox(APP_NAME, `CubeSolver could not start.\n\n${err && err.stack ? err.stack : err}`);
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
// Auto-updates (packaged Velopack installs only)
// ---------------------------------------------------------------------------
function errorText(err) {
  return err && err.message ? err.message : String(err);
}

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

function updaterCurrentVersion() {
  if (updateManager) {
    try {
      const version = updateManager.getCurrentVersion();
      if (version) return version;
    } catch {
      // Fall back to Electron's packaged version.
    }
  }
  return app.getVersion();
}

function updaterTargetVersion(update) {
  if (!update) return '';
  if (update.TargetFullRelease && update.TargetFullRelease.Version) return update.TargetFullRelease.Version;
  return update.Version || '';
}

function registerUpdaterIpc() {
  ipcMain.handle('updater:get-state', () => ({
    ok: true,
    state: updaterSnapshot(),
    packaged: app.isPackaged,
    version: updaterCurrentVersion(),
  }));

  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged || !updateManager) return { ok: false, unavailable: true };
    return checkForUpdates({ silent: false });
  });

  ipcMain.handle('updater:restart-and-install', () => {
    if (!app.isPackaged || !updateManager) return { ok: false, unavailable: true };
    if (!pendingUpdate) return { ok: false, error: 'No update is ready to install.' };
    if (applyingUpdate) return { ok: true };
    applyingUpdate = true;
    const version = updaterTargetVersion(pendingUpdate);
    logUpdater(`Applying update${version ? ` ${version}` : ''} and restarting…`);
    broadcastUpdaterStatus({
      state: 'applying', version, percent: 100, message: 'Applying update and restarting…',
    });

    // The renderer flushes and awaits every userData store before invoking
    // this handler. Save window geometry and stop the bundled Java worker so
    // nothing holds files open inside the folder Velopack is about to swap.
    try {
      if (mainWindow && !mainWindow.isDestroyed()) saveWindowState(mainWindow);
    } catch {
      // Window geometry is best-effort.
    }
    try {
      if (scrambler && typeof scrambler.terminate === 'function') scrambler.terminate();
      else if (scrambler) scrambler.dispose();
    } catch {
      // The worker may already have exited.
    }
    scrambler = null;

    try {
      // silent = no updater window, restart = relaunch automatically.
      updateManager.waitExitThenApplyUpdate(pendingUpdate, true, true);
    } catch (err) {
      const message = errorText(err);
      applyingUpdate = false;
      logUpdater(`Could not launch the updater: ${message}`);
      broadcastUpdaterStatus({ state: 'error', version, percent: 100, message });
      return { ok: false, error: message };
    }

    logUpdater('Velopack updater started; exiting so the update can be applied.');
    // Exit directly instead of app.quit(): this bypasses window-all-closed,
    // before-quit and will-quit work that could delay the folder swap.
    setTimeout(() => app.exit(0), 300);
    return { ok: true };
  });
}

async function checkForUpdates({ silent = false } = {}) {
  if (!updateManager) return { ok: false, unavailable: true };
  if (updateDownloadPromise) return { ok: true };
  if (pendingUpdate) {
    broadcastUpdaterStatus({
      state: 'downloaded', version: updaterTargetVersion(pendingUpdate), percent: 100, message: '',
    });
    return { ok: true };
  }
  if (updateCheckPromise) return updateCheckPromise;

  const run = (async () => {
    logUpdater('Checking for updates…');
    if (!silent) broadcastUpdaterStatus({ state: 'checking', version: '', percent: 0, message: '' });
    try {
      const info = await updateManager.checkForUpdatesAsync();
      if (!info || !info.TargetFullRelease) {
        const version = updaterCurrentVersion();
        logUpdater(`No updates available (current ${version}).`);
        broadcastUpdaterStatus({ state: 'not-available', version, percent: 0, message: '' });
        return { ok: true };
      }
      const version = updaterTargetVersion(info);
      logUpdater(`Update ${version} available.`);
      pendingUpdate = info;
      broadcastUpdaterStatus({ state: 'available', version, percent: 0, message: '' });
      startUpdateDownload(info);
      return { ok: true };
    } catch (err) {
      // Offline or GitHub unreachable: stay quiet on launch and keep the app
      // usable. Manual checks still report the failure in Settings.
      const message = errorText(err);
      logUpdater(`Update check failed: ${message}`);
      if (!silent) broadcastUpdaterStatus({ state: 'error', version: '', percent: 0, message });
      return { ok: false, error: message };
    }
  })();
  updateCheckPromise = run;
  try {
    return await run;
  } finally {
    if (updateCheckPromise === run) updateCheckPromise = null;
  }
}

function startUpdateDownload(info) {
  if (!updateManager || !info) return Promise.resolve({ ok: false });
  if (updateDownloadPromise) return updateDownloadPromise;
  const version = updaterTargetVersion(info);
  let lastPercent = -1;
  const onProgress = (percent) => {
    const raw = Number(percent);
    const value = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
    if (value === lastPercent) return;
    lastPercent = value;
    broadcastUpdaterStatus({ state: 'downloading', version, percent: value, message: '' });
  };
  const run = (async () => {
    try {
      logUpdater(`Downloading update ${version}…`);
      broadcastUpdaterStatus({ state: 'downloading', version, percent: 0, message: '' });
      await updateManager.downloadUpdateAsync(info, onProgress);
      pendingUpdate = info;
      logUpdater(`Update ${version} downloaded and ready to install.`);
      broadcastUpdaterStatus({ state: 'downloaded', version, percent: 100, message: '' });
      return { ok: true };
    } catch (err) {
      const message = errorText(err);
      pendingUpdate = null;
      logUpdater(`Update download failed: ${message}`);
      broadcastUpdaterStatus({ state: 'error', version, percent: 0, message });
      return { ok: false, error: message };
    } finally {
      if (updateDownloadPromise === run) updateDownloadPromise = null;
    }
  })();
  updateDownloadPromise = run;
  return run;
}

function initAutoUpdater() {
  if (!app.isPackaged) return;
  try {
    // Velopack's GitHub source reads the feed assets published by
    // `vpk upload github` and prefers delta packages when available.
    updateManager = new UpdateManager(new GithubSource(UPDATE_REPO_URL, undefined, false));
  } catch (err) {
    // Running the unpacked folder outside a Velopack install has no update
    // location; stay quiet and leave the app fully functional.
    logUpdater(`Updater unavailable: ${errorText(err)}`);
    return;
  }

  // An update downloaded earlier (for example before an interrupted restart)
  // is offered immediately instead of being downloaded again.
  try {
    const pending = updateManager.getUpdatePendingRestart();
    if (pending) {
      pendingUpdate = pending;
      broadcastUpdaterStatus({
        state: 'downloaded', version: updaterTargetVersion(pending), percent: 100, message: '',
      });
      return;
    }
  } catch (err) {
    logUpdater(`Could not read pending update: ${errorText(err)}`);
  }

  // Automatic check on launch. Offline/network failures are logged quietly
  // and never change the visible update state.
  checkForUpdates({ silent: true }).catch(() => {});
}
