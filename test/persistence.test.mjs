// Durable storage, hydration guards and legacy localStorage migration.
// Run: node test/persistence.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorage, STORES } from './harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}
function makeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
const savedDescriptors = {
  window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
};
function restoreGlobals() {
  for (const [name, desc] of Object.entries(savedDescriptors)) {
    if (desc) Object.defineProperty(globalThis, name, desc);
    else delete globalThis[name];
  }
}
let caseId = 0;
function fresh(relPath, label) {
  caseId++;
  return import(`../${relPath}?case=${encodeURIComponent(label)}-${caseId}-${Date.now()}-${Math.random()}`);
}

// ------------------------------------------------------------ atomic JSON files
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cubesolver-storage-'));
  try {
    const store = createStorage(dir);
    eq(Object.keys(STORES).sort(), ['libraryProgress', 'preferences', 'settings', 'timer', 'trainerData', 'uiState', 'windowState'], 'known store keys');
    eq(STORES.timer.file, 'timer.json', 'timer store uses timer.json');
    eq(STORES.timer.maxBytes, 4 * 1024 * 1024, 'timer store allows a 4 MB solve history');
    eq(STORES.trainerData.file, 'trainerData.json', 'trainer store uses trainerData.json');
    eq(STORES.trainerData.maxBytes, 4 * 1024 * 1024, 'trainer store allows a 4 MB history');
    for (const key of Object.keys(STORES)) {
      ok(path.dirname(store.fileFor(key)) === path.resolve(dir), `${key} lives inside the userData directory`);
    }
    eq(store.load('libraryProgress'), { ok: true, exists: false, data: null }, 'missing file reads as absent');
    ok(!fs.existsSync(store.fileFor('libraryProgress')), 'load does not create files');

    eq(store.save('libraryProgress', { version: 2, learned: { f2l: ['F2L 1'] } }), { ok: true }, 'save succeeds');
    eq(store.load('libraryProgress'), {
      ok: true,
      exists: true,
      data: { version: 2, learned: { f2l: ['F2L 1'] } },
    }, 'saved value round-trips');
    const file = store.fileFor('libraryProgress');
    ok(fs.readFileSync(file, 'utf8').includes('\n  "version": 2'), 'file is formatted JSON');
    ok(!fs.existsSync(`${file}.tmp`), 'temp file is renamed away');

    store.save('libraryProgress', { version: 2, learned: { f2l: ['F2L 1', 'F2L 2'] } });
    eq(store.load('libraryProgress').data.learned.f2l, ['F2L 1', 'F2L 2'], 'second save replaces atomically');

    eq(store.save('libraryProgress', ['not', 'an', 'object']).ok, false, 'arrays are rejected');
    eq(store.save('libraryProgress', { data: 'x'.repeat(300 * 1024) }).ok, false, 'oversized payload is rejected');
    eq(store.load('libraryProgress').data.learned.f2l, ['F2L 1', 'F2L 2'], 'rejected save leaves previous file intact');
    eq(store.save('missing', {}).ok, false, 'unknown store key rejected on save');
    eq(store.load('missing').ok, false, 'unknown store key rejected on load');
    ok(Object.isFrozen(store), 'storage object is frozen');

    // Dedicated timer store round-trips separately from library progress.
    eq(store.save('timer', { version: 1, sessions: [] }), { ok: true }, 'timer store save succeeds');
    eq(store.load('timer'), { ok: true, exists: true, data: { version: 1, sessions: [] } }, 'timer store round-trips');
    ok(store.fileFor('timer').endsWith('timer.json'), 'timer store writes timer.json');
    eq(store.save('timer', { blob: 'x'.repeat(4 * 1024 * 1024) }).ok, false, 'timer store rejects >4 MB payload');
    eq(store.load('timer').data, { version: 1, sessions: [] }, 'rejected oversized timer save leaves previous file');
    eq(store.load('libraryProgress').data.learned.f2l, ['F2L 1', 'F2L 2'], 'timer saves never touch library progress');

    // Trainer data lives in its own file and cannot disturb timer/library stores.
    eq(store.save('trainerData', { version: 1, settings: {}, modes: {} }), { ok: true }, 'trainer store save succeeds');
    eq(store.load('trainerData'), { ok: true, exists: true, data: { version: 1, settings: {}, modes: {} } }, 'trainer store round-trips');
    ok(store.fileFor('trainerData').endsWith('trainerData.json'), 'trainer store writes trainerData.json');
    eq(store.load('timer').data, { version: 1, sessions: [] }, 'trainer saves never touch timer sessions');
    eq(store.load('libraryProgress').data.learned.f2l, ['F2L 1', 'F2L 2'], 'trainer saves never touch library progress');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // Malformed JSON is quarantined as .bak before falling back to defaults.
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'cubesolver-storage-corrupt-'));
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    const store = createStorage(dir2);
    const progressFile = store.fileFor('libraryProgress');
    fs.writeFileSync(progressFile, '{ this is not json', 'utf8');
    const res = store.load('libraryProgress');
    eq(res, { ok: true, exists: false, data: null, recovered: true, backup: 'library-progress.json.bak' }, 'malformed JSON falls back with backup');
    ok(!fs.existsSync(progressFile), 'malformed file is moved aside');
    eq(fs.readFileSync(`${progressFile}.bak`, 'utf8'), '{ this is not json', 'malformed contents preserved in .bak');

    // Non-object JSON takes the same recovery path.
    const settingsFile = store.fileFor('settings');
    fs.writeFileSync(settingsFile, '[1, 2, 3]', 'utf8');
    eq(store.load('settings').backup, 'settings.json.bak', 'non-object JSON is quarantined');
    eq(fs.readFileSync(`${settingsFile}.bak`, 'utf8'), '[1, 2, 3]', 'non-object contents preserved');

    store.save('libraryProgress', { version: 2, learned: { f2l: [], oll: [], pll: [] } });
    eq(store.load('libraryProgress').data.version, 2, 'save works after recovery');
    ok(fs.existsSync(`${progressFile}.bak`), 'backup stays for later inspection');
  } finally {
    console.warn = origWarn;
    fs.rmSync(dir2, { recursive: true, force: true });
  }
}

// ------------------------------------------------------- renderer bridge stores
try {
  // Settings: existing userData file wins and stale localStorage is cleared.
  {
    const legacy = makeLocalStorage({ 'cubesolver.settings.v1': JSON.stringify({ tps: 3, twoLookOll: true }) });
    const saves = [];
    let stored = { version: 1, settings: { tps: 8, twoLookOll: true, beamWidth: 16 } };
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadSettings: async () => ({ ok: true, exists: true, settings: stored }),
        saveSettings: async (payload) => { saves.push(payload); stored = payload; return { ok: true }; },
      },
    });
    const m = await fresh('src/app/settings.js', 'settings-existing');
    const loaded = await m.loadSettings();
    eq(loaded.tps, 8, 'userData settings loaded over legacy');
    eq(loaded.beamWidth, 16, 'userData beamWidth loaded');
    eq(m.settingsHydrated(), true, 'settings hydrated flag set');
    eq(legacy.map.has('cubesolver.settings.v1'), false, 'stale legacy settings key cleared');
    const res = await m.saveSettings({ ...loaded, tps: 7.5, beamWidth: 400 });
    eq(res, { ok: true }, 'settings save ok');
    eq(saves.length, 1, 'settings save sent to bridge');
    eq(saves[0].version, 1, 'settings stored with wrapper version');
    eq(saves[0].settings.tps, 7.5, 'settings value stored');
    eq(saves[0].settings.beamWidth, 64, 'settings clamped before save');
  }

  // Settings first run: migrate legacy localStorage once and only then clear it.
  {
    const legacy = makeLocalStorage({
      'cubesolver.settings.v1': JSON.stringify({ tps: 5, twoLookOll: true, cost: { base: { F: 2.2 } } }),
    });
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadSettings: async () => ({ ok: true, exists: false, settings: null }),
        saveSettings: async (p) => { saves.push(p); return { ok: true }; },
      },
    });
    const m = await fresh('src/app/settings.js', 'settings-migrate');
    const loaded = await m.loadSettings();
    eq(loaded.tps, 5, 'legacy settings migrated');
    eq(loaded.twoLookOll, true, 'legacy toggle migrated');
    eq(loaded.cost.base.F, 2.2, 'nested legacy settings migrated');
    eq(saves.length, 1, 'migration writes through bridge once');
    eq(saves[0].settings.tps, 5, 'migration payload has legacy values');
    eq(legacy.map.has('cubesolver.settings.v1'), false, 'legacy settings removed after save');
  }

  // Settings hydration guard: failed load must not be overwritten with defaults.
  {
    const legacy = makeLocalStorage({ 'cubesolver.settings.v1': JSON.stringify({ tps: 9 }) });
    let saveCalls = 0;
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadSettings: async () => { throw new Error('ipc down'); },
        saveSettings: async () => { saveCalls++; return { ok: true }; },
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('src/app/settings.js', 'settings-guard');
      const loaded = await m.loadSettings();
      eq(loaded.tps, 6, 'failed load falls back to default in memory');
      eq(m.settingsHydrated(), false, 'failed load leaves hydration false');
      const res = await m.saveSettings({ tps: 9 });
      eq(res.ok, false, 'save refused until settings hydrate');
      eq(saveCalls, 0, 'refused save never reaches bridge');
      eq(legacy.map.has('cubesolver.settings.v1'), true, 'legacy settings untouched on failure');
    } finally { console.warn = origWarn; }
  }

  // UI state: existing file loads, saveUi merges patches and persists.
  {
    const saves = [];
    let stored = { version: 1, ui: { speed: 2, highlight: false, lastScramble: "R U R' U'" } };
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadUiState: async () => ({ ok: true, exists: true, ui: stored }),
        saveUiState: async (p) => { saves.push(p); stored = p; return { ok: true }; },
      },
    });
    const m = await fresh('src/app/settings.js', 'ui-existing');
    const loaded = await m.loadUi();
    eq(loaded, { speed: 2, highlight: false, lastScramble: "R U R' U'" }, 'ui state loaded from userData');
    eq(m.uiHydrated(), true, 'ui hydrated flag set');
    const res = await m.saveUi({ speed: 0.5 });
    eq(res, { ok: true }, 'ui save ok');
    eq(saves[0], { version: 1, ui: { speed: 0.5, highlight: false, lastScramble: "R U R' U'" } }, 'ui save merges existing fields');
    eq(await m.loadUi(), saves[0].ui, 'ui cache reflects merged save');
  }

  // UI state first run migrates legacy localStorage; failed save keeps it.
  {
    const legacy = makeLocalStorage({
      'cubesolver.ui.v1': JSON.stringify({ speed: 2, highlight: false, lastScramble: 'R U' }),
    });
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadUiState: async () => ({ ok: true, exists: false, ui: null }),
        saveUiState: async (p) => { saves.push(p); return { ok: true }; },
      },
    });
    const m = await fresh('src/app/settings.js', 'ui-migrate');
    const loaded = await m.loadUi();
    eq(loaded, { speed: 2, highlight: false, lastScramble: 'R U' }, 'legacy ui migrated');
    eq(saves.length, 1, 'ui migration saved once');
    eq(legacy.map.has('cubesolver.ui.v1'), false, 'legacy ui key removed after migration');
  }
  {
    const legacy = makeLocalStorage({ 'cubesolver.ui.v1': JSON.stringify({ speed: 4, highlight: true }) });
    let saveCalls = 0;
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadUiState: async () => { throw new Error('ipc down'); },
        saveUiState: async () => { saveCalls++; return { ok: true }; },
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('src/app/settings.js', 'ui-guard');
      eq((await m.loadUi()).speed, 1, 'failed ui load defaults in memory');
      eq(m.uiHydrated(), false, 'failed ui load stays unhydrated');
      const res = await m.saveUi({ speed: 2 });
      eq(res.ok, false, 'ui save refused until hydrated');
      eq(saveCalls, 0, 'refused ui save never reaches bridge');
      eq(legacy.map.has('cubesolver.ui.v1'), true, 'legacy ui key preserved on failure');
    } finally { console.warn = origWarn; }
  }
} finally {
  restoreGlobals();
}

// ---------------------------------------------------- library progress bridge
try {
  // Existing v1 progress file loads additively and clears stale legacy data.
  {
    const legacy = makeLocalStorage({
      'cubesolver.library.progress.v1': JSON.stringify({ learned: { f2l: ['F2L 9'] } }),
    });
    const saved = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadLibraryProgress: async () => ({
          ok: true,
          exists: true,
          progress: {
            version: 1,
            learned: { f2l: ['F2L 1'], oll: ['OLL 27'], pll: [] },
            customAlgs: { 'OLL 27': ["R U R' U R U2 R'"] },
            futureField: 'ignored',
          },
        }),
        saveLibraryProgress: async (p) => { saved.push(p); return { ok: true }; },
      },
    });
    const m = await fresh('src/core/storage.js', 'library-existing');
    const loaded = await m.loadLibraryProgress();
    eq(loaded.version, 2, 'v1 library file lifts to current schema');
    eq(loaded.learned, { f2l: ['F2L 1'], oll: ['OLL 27'], pll: [] }, 'learned cases preserved');
    eq(loaded.customAlgs, { 'OLL 27': ["R U R' U R U2 R'"] }, 'custom algs preserved');
    eq(loaded.timerSessions, [], 'missing timerSessions filled without resetting progress');
    eq(legacy.map.has('cubesolver.library.progress.v1'), false, 'stale legacy library key cleared');

    eq(await m.saveLibraryProgress({ ...loaded, learned: { ...loaded.learned, pll: ['Aa'] } }), true, 'library save ok');
    eq(saved.length, 1, 'library save sent to bridge');
    eq(saved[0].version, 2, 'saved library schema version 2');
    eq(saved[0].learned.pll, ['Aa'], 'saved learned toggle');
    ok(!('futureField' in saved[0]), 'unknown future field is not written back');
  }

  // First run (no file) migrates the legacy localStorage progress once.
  {
    const legacy = makeLocalStorage({
      'cubesolver.library.progress.v1': JSON.stringify({
        version: 1,
        learned: { f2l: ['F2L 1', 'F2L 2'], oll: ['OLL 2'], pll: ['Ua'] },
        customAlgs: { 'F2L 1': ['R U'] },
      }),
    });
    const saved = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadLibraryProgress: async () => ({ ok: true, exists: false, progress: null }),
        saveLibraryProgress: async (p) => { saved.push(p); return { ok: true }; },
      },
    });
    const m = await fresh('src/core/storage.js', 'library-migrate');
    const loaded = await m.loadLibraryProgress();
    eq(loaded.learned.f2l, ['F2L 1', 'F2L 2'], 'legacy learned cases migrated');
    eq(loaded.timerSessions, [], 'migrated progress includes timer sessions field');
    eq(saved.length, 1, 'migration saved through bridge once');
    eq(saved[0].learned.pll, ['Ua'], 'migration payload keeps legacy progress');
    eq(legacy.map.has('cubesolver.library.progress.v1'), false, 'legacy library key removed after save');
  }

  // Migration save failure must keep the legacy key.
  {
    const legacy = makeLocalStorage({
      'cubesolver.library.progress.v1': JSON.stringify({ learned: { f2l: ['F2L 1'], oll: [], pll: [] } }),
    });
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadLibraryProgress: async () => ({ ok: true, exists: false, progress: null }),
        saveLibraryProgress: async () => ({ ok: false, error: 'disk full' }),
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('src/core/storage.js', 'library-migrate-fail');
      const loaded = await m.loadLibraryProgress();
      eq(loaded.learned.f2l, ['F2L 1'], 'legacy progress still available in memory');
      eq(legacy.map.has('cubesolver.library.progress.v1'), true, 'legacy key kept when migration save fails');
    } finally { console.warn = origWarn; }
  }

  // Bridge save failure reports false and never forks a copy into localStorage.
  {
    const legacy = makeLocalStorage();
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadLibraryProgress: async () => ({ ok: true, exists: true, progress: { version: 2, learned: { f2l: [], oll: [], pll: [] } } }),
        saveLibraryProgress: async () => { throw new Error('ipc down'); },
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await fresh('src/core/storage.js', 'library-save-fail');
      eq(await m.saveLibraryProgress({ learned: { f2l: ['F2L 1'], oll: [], pll: [] } }), false, 'bridge save failure returns false');
      eq(legacy.map.size, 0, 'failed bridge save does not write localStorage');
      globalThis.window.cubesolver.loadLibraryProgress = async () => { throw new Error('ipc down'); };
      await assert.rejects(() => m.loadLibraryProgress(), /ipc down/, 'bridge load failure surfaces to caller');
    } finally { console.warn = origWarn; }
  }

  // Plain browser fallback still works without the desktop bridge.
  {
    delete globalThis.window;
    setGlobal('localStorage', makeLocalStorage());
    const m = await fresh('src/core/storage.js', 'library-browser');
    eq(await m.loadLibraryProgress(), m.emptyLibraryProgress(), 'browser starts with empty progress');
    eq(await m.saveLibraryProgress({ learned: { f2l: ['F2L 1'], oll: [], pll: [] }, timerSessions: [{ id: 't1', ms: 1234 }] }), true, 'browser save ok');
    const loaded = await m.loadLibraryProgress();
    eq(loaded.learned.f2l, ['F2L 1'], 'browser round-trips learned cases');
    eq(loaded.timerSessions, [{ id: 't1', ms: 1234 }], 'browser round-trips timer sessions');
  }
} finally {
  restoreGlobals();
}

// ----------------------------------------------------- Tauri desktop packaging
{
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  eq(tauriConf.productName, 'CubeSolver', 'Tauri productName');
  eq(tauriConf.mainBinaryName, 'CubeSolver', 'Tauri main binary name');
  eq(tauriConf.identifier, 'com.thefatgamer123.cubesolver', 'Tauri identifier');
  eq(tauriConf.build.frontendDist, '../dist/web', 'Tauri embeds dist/web');
  eq(tauriConf.bundle.active, false, 'Tauri bundler off; Velopack packages the app');
  eq(tauriConf.bundle.windows.webviewInstallMode.type, 'skip', 'Velopack installs the WebView2 framework itself');
  ok(Array.isArray(tauriConf.bundle.icon) && tauriConf.bundle.icon.some((p) => p.endsWith('icon.ico')), 'Windows icon configured');
  const csp = tauriConf.app.security.csp;
  ok(csp.includes("default-src 'self'"), 'CSP default-src is self only');
  ok(csp.includes("script-src 'self' 'wasm-unsafe-eval'"), 'CSP allows the embedded WASM core without eval');
  ok(csp.includes('http://cubesolver-bg.localhost'), 'CSP allows background images from the custom scheme');
  ok(csp.includes("style-src 'self' 'unsafe-inline'"), 'CSP allows runtime theme style variables');
  ok(csp.includes("connect-src 'self' ipc: http://ipc.localhost"), 'CSP allows Tauri IPC');

  const cargo = fs.readFileSync(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
  ok(/^name = "cubesolver"$/m.test(cargo), 'crate name');
  ok(/^name = "cubesolver_lib"$/m.test(cargo), 'library crate name');
  ok(/^name = "CubeSolver"$/m.test(cargo), 'binary name is CubeSolver');
  ok(cargo.includes('tauri = { version = "2.13.1"'), 'Tauri 2 dependency');
  ok(cargo.includes('tauri-plugin-single-instance'), 'single-instance plugin');
  ok(cargo.includes('velopack = "1.3.39-g8d2844f"'), 'Velopack crate version');
  ok(/default = \["tauri\/custom-protocol"\]/.test(cargo), 'custom-protocol feature enabled by default');
  ok(cargo.includes('panic = "abort"') && cargo.includes('lto = true'), 'release profile tuned');

  const pathsRs = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'paths.rs'), 'utf8');
  ok(pathsRs.includes('pub const APP_DIR_NAME: &str = "CubeSolver";'), 'user data folder is %APPDATA%\\CubeSolver');
  ok(pathsRs.includes('data_dir.join(APP_DIR_NAME)'), 'paths append CubeSolver to Tauri data_dir');
  ok(pathsRs.includes('pub const BACKGROUNDS_DIR_NAME: &str = "backgrounds";'), 'backgrounds folder name');
  ok(pathsRs.includes('pub const UPDATER_LOG_NAME: &str = "updater.log";'), 'updater log name');
  const userDirFn = (pathsRs.match(/pub fn user_data_dir_from[\s\S]*?\n\}/) || [''])[0];
  ok(userDirFn.length > 0 && !userDirFn.includes('com.thefatgamer123'), 'never uses the identifier data folder');

  const libRs = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  ok(libRs.includes('velopack::VelopackApp::build()'), 'Velopack startup hook');
  ok(libRs.includes('set_app_user_model_id(APP_ID)'), 'Velopack AppUserModelID');
  const veloAt = libRs.indexOf('run_velopack_startup();');
  const singleAt = libRs.indexOf('tauri_plugin_single_instance::init');
  ok(veloAt > 0 && singleAt > veloAt, 'Velopack startup hook runs before the single-instance plugin and window startup');
  ok(libRs.includes('app.path().data_dir()'), 'storage rooted at Tauri data_dir');
  ok(libRs.includes('paths::user_data_dir_from(&data_dir)'), 'storage uses the CubeSolver folder helper');
  ok(!libRs.includes('.app_data_dir('), 'Tauri identifier app_data_dir is never used for storage');
  ok(libRs.includes('.decorations(false)'), 'frameless window for the custom titlebar');
  ok(libRs.includes('.zoom_hotkeys_enabled(false)'), 'Ctrl+wheel zoom hotkeys disabled');
  ok(libRs.includes('.browser_accelerator_keys(false)'), 'browser accelerator keys disabled');
  ok(libRs.includes('.devtools(false)'), 'devtools disabled');
  ok(libRs.includes('.on_navigation(') && libRs.includes('.on_new_window('), 'external navigation stays out of the app window');

  const updaterRs = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'updater.rs'), 'utf8');
  ok(updaterRs.includes('https://github.com/TheFatGamer123/CubeSolver'), 'updates read the GitHub Releases feed');
  ok(updaterRs.includes('GithubSource::new(UPDATE_REPO_URL'), 'Velopack GitHub source');
  ok(updaterRs.includes('wait_exit_then_apply_updates(asset, true, true'), 'restart-and-install hands the update to Velopack');
  ok(updaterRs.includes('start_auto_check'), 'automatic update check on startup');
  ok(updaterRs.includes('pub const UPDATER_STATUS_EVENT: &str = "updater:status"'), 'update status event name');
  ok(updaterRs.includes('"updater.log"') || updaterRs.includes('updater_log_path'), 'updater writes updater.log in user data');
  ok(updaterRs.includes('Starting CubeSolver {} (packaged={packaged}).'), 'updater log includes startup line');
  ok(updaterRs.includes('"Updater unavailable: {err}"'), 'unpacked builds keep the updater quiet');
  ok(/if packaged \{/.test(updaterRs), 'updater manager only initialises when packaged');

  const bridge = fs.readFileSync(path.join(root, 'src', 'app', 'tauri-bridge.js'), 'utf8');
  const apiMethods = [
    'nextScramble', 'loadLibraryProgress', 'saveLibraryProgress', 'loadSettings', 'saveSettings',
    'loadPreferences', 'savePreferences', 'loadTimerData', 'saveTimerData', 'loadTrainerData',
    'saveTrainerData', 'loadUiState', 'saveUiState', 'flushStorage', 'chooseBackground',
    'importBackgroundFile', 'importBackgroundPath', 'removeBackground', 'openDataFolder',
    'exportThemePreset', 'importThemePreset', 'getUpdateState', 'checkForUpdates',
    'restartAndInstall', 'onUpdateStatus', 'openExternalUrl',
  ];
  for (const api of apiMethods) ok(bridge.includes(`${api}:`), `bridge exposes ${api}`);
  for (const key of ['library-progress', 'settings', 'preferences', 'timer', 'trainerData', 'ui-state']) {
    ok(bridge.includes(`'${key}'`), `bridge store key ${key}`);
  }
  ok(bridge.includes("listen('updater:status'"), 'bridge listens for updater:status');
  ok(bridge.includes("document.documentElement.classList.add('is-tauri')"), 'bridge marks Tauri runtime for caption CSS');
  ok(!/from ['"](electron|node:)/.test(bridge) && !bridge.includes('require('), 'renderer bridge has no Node/Electron imports');

  ok(pkg.productName === 'CubeSolver', 'package productName');
  ok(pkg.main === undefined, 'package.json has no Electron main entry');
  ok(pkg.build === undefined, 'package.json has no electron-builder config');
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const dep of ['electron', '@electron/packager', 'electron-builder', 'velopack']) {
    ok(!(dep in allDeps), `package.json no longer depends on ${dep}`);
  }
  ok(allDeps['@tauri-apps/api'] !== undefined, 'package.json keeps @tauri-apps/api');
  ok(allDeps.esbuild !== undefined && allDeps.three !== undefined, 'package.json keeps the frontend build tools');
  ok(pkg.scripts['build:dir'].includes('node build.mjs --minify'), 'build:dir builds the minified frontend');
  ok(pkg.scripts['build:dir'].includes('cargo build --release --manifest-path src-tauri/Cargo.toml'), 'build:dir builds the Tauri release exe');
  ok(pkg.scripts['build:dir'].includes('node scripts/stage-tauri.mjs'), 'build:dir stages the unpacked app');
  ok(pkg.scripts['pack:win'].includes('npm run build:dir') && pkg.scripts['pack:win'].includes('node scripts/pack-velopack.mjs'), 'pack:win builds then packs with vpk');
  ok(!pkg.scripts.start.includes('electron'), 'start no longer launches Electron');
  ok(!('package' in pkg.scripts), 'legacy Electron package script removed');
  const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  ok(/^releases\/$/m.test(gitignore), 'releases/ ignored by git');
  ok(/^src-tauri\/target\/$/m.test(gitignore), 'Rust target/ ignored by git');
  ok(fs.existsSync(path.join(root, '.github', 'workflows', 'release.yml')), 'release workflow exists');
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  ok(/tags:\s*\n\s*- 'v\*'/.test(workflow), 'workflow triggers on v* tags');
  ok(workflow.includes('contents: write'), 'workflow has contents write permission');
  ok(workflow.includes('actions/checkout@v7'), 'workflow checkout v7');
  ok(workflow.includes('actions/setup-node@v7'), 'workflow setup-node v7');
  ok(workflow.includes('node-version: 24'), 'workflow Node 24');
  ok(workflow.includes('npm ci'), 'workflow npm ci');
  ok(workflow.includes('cargo build --release --target wasm32-unknown-unknown --manifest-path rust/Cargo.toml'), 'workflow builds the Rust WASM core');
  ok(workflow.includes('cargo test --release --manifest-path src-tauri/Cargo.toml'), 'workflow runs the Rust test suite in release profile');
  ok(workflow.includes('npm run build:dir'), 'workflow builds the unpacked Tauri app');
  ok(!workflow.includes('electron-builder'), 'workflow no longer uses electron-builder');
  const releaseNotes = fs.readFileSync(path.join(root, '.github', 'release-notes.md'), 'utf8');
  ok(releaseNotes.trim().length > 0, 'hand-written release notes file is present');
  ok(workflow.includes('.github/release-notes.md'), 'workflow reads the hand-written release notes file');
  ok(!workflow.includes('polishes the Tauri desktop Timer'), 'workflow no longer hard-codes release notes');
  ok(workflow.includes('dotnet tool install -g vpk'), 'workflow installs Velopack CLI');
  ok(workflow.includes('vpk download github'), 'workflow downloads previous Velopack release');
  ok(workflow.includes('scripts/pack-velopack.mjs'), 'workflow packs with vpk');
  ok(workflow.includes('vpk upload github'), 'workflow uploads with vpk');
  ok(workflow.includes('--publish'), 'workflow publishes release');
  ok(workflow.includes('GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}'), 'workflow passes GitHub token');
  const notesBlock = workflow.slice(workflow.indexOf('Write release notes'), workflow.indexOf('Build unpacked app'));
  ok(!notesBlock.includes('v0.2.x') && !notesBlock.includes('%APPDATA%') && !notesBlock.includes('Automatic updates continue through Velopack'), 'workflow release notes omit obsolete migration notices');
  ok(!workflow.includes('npx electron-builder --win --publish always'), 'workflow no longer publishes through electron-builder');
  const downloadAt = workflow.indexOf('vpk download github');
  const packAt = workflow.indexOf('scripts/pack-velopack.mjs');
  const uploadAt = workflow.indexOf('vpk upload github');
  ok(downloadAt > 0 && packAt > downloadAt && uploadAt > packAt, 'workflow downloads previous feed, packs, then uploads');

  const packScript = fs.readFileSync(path.join(root, 'scripts', 'pack-velopack.mjs'), 'utf8');
  ok(packScript.includes("'--packId', 'CubeSolver'"), 'pack script sets Pack ID');
  ok(packScript.includes("'--packVersion', pkg.version"), 'pack script uses package.json version');
  ok(packScript.includes("path.join(root, 'dist', 'tauri-unpacked')"), 'pack script packs dist/tauri-unpacked');
  ok(packScript.includes("'--mainExe', 'CubeSolver.exe'"), 'pack script sets Main Exe');
  ok(packScript.includes("'--channel', 'win'"), 'pack script keeps the win channel');
  ok(packScript.includes("'--framework', 'webview2,vcredist143-x64'"), 'pack script bootstraps WebView2 and the VC++ runtime');
  ok(packScript.includes("'icon.ico'"), 'pack script sets icon');
  ok(packScript.includes("'releases'"), 'pack script outputs to releases/');

  const stageScriptPath = path.join(root, 'scripts', 'stage-tauri.mjs');
  ok(fs.existsSync(stageScriptPath), 'Tauri staging script exists');
  const stageScript = fs.readFileSync(stageScriptPath, 'utf8');
  ok(stageScript.includes("'src-tauri', 'target', 'release', 'CubeSolver.exe'"), 'stage script reads the Tauri release exe');
  ok(stageScript.includes("'dist', 'tauri-unpacked'"), 'stage script writes dist/tauri-unpacked');
  ok(stageScript.includes("path.join(outDir, 'CubeSolver.exe')") && stageScript.includes("path.join(outDir, 'tnoodle')"), 'stage script puts tnoodle beside CubeSolver.exe');
  ok(!fs.existsSync(path.join(root, 'electron')), 'legacy Electron shell removed');
  ok(!fs.existsSync(path.join(root, 'scripts', 'package.mjs')), 'legacy Electron packager script removed');
}

console.log(`persistence tests passed (${checks} checks)`);