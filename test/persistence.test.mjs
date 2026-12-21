// Durable storage, hydration guards and legacy localStorage migration.
// Run: node test/persistence.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createStorage, STORES } = require('../electron/storage.cjs');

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
    eq(Object.keys(STORES).sort(), ['libraryProgress', 'preferences', 'settings', 'timer', 'uiState', 'windowState'], 'known store keys');
    eq(STORES.timer.file, 'timer.json', 'timer store uses timer.json');
    eq(STORES.timer.maxBytes, 4 * 1024 * 1024, 'timer store allows a 4 MB solve history');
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

// ----------------------------------------------------------- packaging config
{
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  eq(pkg.build.appId, 'com.thefatgamer123.cubesolver', 'builder appId');
  eq(pkg.build.productName, 'CubeSolver', 'builder productName');
  eq(pkg.build.directories.output, 'release', 'builder output does not collide with dist/');
  eq(pkg.build.win.signExecutable, false, 'builder skips executable signing on v26');
  eq(pkg.build.win.verifyUpdateCodeSignature, false, 'builder skips update signature verification on v26');
  ok(pkg.build.win.target.some((t) => t.target === 'nsis'), 'NSIS target configured');
  ok(pkg.build.win.target.some((t) => t.target === 'portable'), 'portable target configured');
  eq(pkg.build.nsis.oneClick, true, 'NSIS oneClick');
  eq(pkg.build.nsis.perMachine, false, 'NSIS per-user install');
  eq(pkg.build.nsis.deleteAppDataOnUninstall, false, 'NSIS keeps learned progress on uninstall');
  eq(pkg.build.publish, [{ provider: 'github', owner: 'TheFatGamer123', repo: 'CubeSolver', releaseType: 'release' }], 'GitHub publish config');
  eq(pkg.scripts.dist, 'electron-builder --win --publish never', 'dist script');
  eq(pkg.scripts.release, 'electron-builder --win --publish always', 'release script');
  ok(pkg.dependencies['electron-updater'], 'electron-updater is a runtime dependency');
  ok(pkg.devDependencies['electron-builder'], 'electron-builder is a dev dependency');
  ok(pkg.build.extraResources.some((r) => r.from === 'tnoodle' && r.to === 'tnoodle'), 'TNoodle runtime bundled outside asar');

  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  ok(main.includes("app.getPath('userData')"), 'storage rooted at app.getPath(userData)');
  ok(/if \(!app\.isPackaged\) return;/.test(main), 'auto updater only initialises when packaged');
  ok(main.includes('autoUpdater.quitAndInstall(true, true)'), 'restart-and-install runs the downloaded installer silently and relaunches once');
  ok(!main.includes("require('./preferences"), 'main has no legacy preference file store');
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  for (const api of ['loadLibraryProgress', 'saveLibraryProgress', 'loadSettings', 'saveSettings', 'loadPreferences', 'savePreferences', 'loadTimerData', 'saveTimerData', 'loadUiState', 'saveUiState', 'flushStorage', 'checkForUpdates', 'restartAndInstall', 'onUpdateStatus']) {
    ok(preload.includes(api), `preload exposes ${api}`);
  }
  ok(main.includes("ipcMain.handle('timer:load'"), 'main handles timer:load');
  ok(main.includes("ipcMain.handle('timer:save'"), 'main handles timer:save');
  ok(fs.existsSync(path.join(root, '.github', 'workflows', 'release.yml')), 'release workflow exists');
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
  ok(/tags:\s*\n\s*- 'v\*'/.test(workflow), 'workflow triggers on v* tags');
  ok(workflow.includes('contents: write'), 'workflow has contents write permission');
  ok(workflow.includes('actions/checkout@v7'), 'workflow checkout v7');
  ok(workflow.includes('actions/setup-node@v7'), 'workflow setup-node v7');
  ok(workflow.includes('node-version: 24'), 'workflow Node 24');
  ok(workflow.includes('npm ci'), 'workflow npm ci');
  ok(workflow.includes('npx electron-builder --win --publish always'), 'workflow publishes via electron-builder');
  ok(workflow.includes('GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}'), 'workflow passes GitHub token');
  const draftAt = workflow.indexOf('gh release create "$tag" --draft');
  const uploadAt = workflow.indexOf('npx electron-builder --win --publish always');
  const publishAt = workflow.indexOf('gh release edit "$tag" --draft=false');
  ok(draftAt > 0 && uploadAt > draftAt && publishAt > uploadAt, 'workflow pre-creates one draft release, uploads to it, then publishes it');
}

console.log(`persistence tests passed (${checks} checks)`);
