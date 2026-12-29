// Solver settings: defaults mirror the Rust core (rust/src/config.rs + cost.rs).
// The app keeps one settings object, sends it with every solve, and persists
// it (plus last scramble / playback UI state) through the Tauri bridge into
// JSON files in the CubeSolver data folder. The old localStorage keys are only
// migrated once. All
// values are sanitised to the same ranges the core clamps to, so the form and
// the request echo always agree.
import { clone, esc, getPath, setPath } from './format.js';
import { sanitizePreferences, defaultPreferences } from '../core/preferences.js';
import {
  defaultCustomization, sanitizeCustomization, normalizeHex, accentColor, highlightColorFor,
  outlineNeedsSeparation,
  backgroundUrl, hexToRgb, THEME_PRESETS, ACCENT_PRESETS, MONO_FONTS, DENSITY_OPTIONS, BORDER_OPTIONS,
  GRADIENT_PRESETS, WCA_PALETTE, PALETTE_PRESETS, FACE_KEYS,
} from '../core/customization.js';

const SETTINGS_KEY = 'cubesolver.settings.v1';
const UI_KEY = 'cubesolver.ui.v1';
const STORE_VERSION = 1;

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

export const BASE_KEYS = [
  'U', 'D', 'R', 'L', 'F', 'B', 'u', 'd', 'r', 'l', 'f', 'b', 'M', 'E', 'S', 'x', 'y', 'z',
];

const DEFAULT_COST_BASE = {
  U: 1.0, D: 1.0, R: 1.0, L: 1.0, F: 1.65, B: 2.1,
  u: 1.5, d: 1.5, r: 1.5, l: 1.5, f: 2.1, b: 2.55,
  M: 2.15, E: 2.0, S: 2.3,
  x: 1.8, y: 1.4, z: 1.8,
};

export const DEFAULT_SETTINGS = {
  tps: 6,
  beamWidth: 10,
  crossCandidates: 10,
  pairCandidates: 3,
  crossExtraDepth: 2,
  pairExtraDepth: 5,
  timeLimitMs: 4000,
  crossTimeMs: 350,
  pairTimeMs: 50,
  twoLookOll: false,
  twoLookPll: false,
  recog: {
    enabled: true,
    scale: 1,
    lookaheadOverlap: 0.5,
    f2lBase: 0.14,
    ollBase: 0.32,
    pllBase: 0.42,
    twoLookStep: 0.16,
    aufPenalty: 0.07,
    hiddenPenalty: 0.1,
    unfamiliarPenalty: 0.06,
    skipBase: 0.05,
  },
  cost: {
    base: { ...DEFAULT_COST_BASE },
    triggerBonus: 0.12,
    sexyBonus: 0.15,
    backAfterNonNeutral: 0.15,
    longRunExtra: 0.08,
    longRunThreshold: 4,
    regripTransition: 0.3,
  },
};

export const PRESET_FIELDS = [
  'beamWidth', 'crossCandidates', 'pairCandidates', 'crossExtraDepth', 'pairExtraDepth',
  'timeLimitMs', 'crossTimeMs', 'pairTimeMs',
];

export const EFFORT_PRESETS = {
  fast: {
    label: 'Fast — quick answer',
    beamWidth: 8, crossCandidates: 8, pairCandidates: 2,
    crossExtraDepth: 2, pairExtraDepth: 4,
    timeLimitMs: 2500, crossTimeMs: 220, pairTimeMs: 35,
  },
  balanced: {
    label: 'Balanced — default',
    beamWidth: 10, crossCandidates: 10, pairCandidates: 3,
    crossExtraDepth: 2, pairExtraDepth: 5,
    timeLimitMs: 4000, crossTimeMs: 350, pairTimeMs: 50,
  },
  thorough: {
    label: 'Thorough — widest search',
    beamWidth: 16, crossCandidates: 14, pairCandidates: 4,
    crossExtraDepth: 3, pairExtraDepth: 6,
    timeLimitMs: 9000, crossTimeMs: 650, pairTimeMs: 80,
  },
};

function num(v, fallback, min, max, int = false) {
  let n = Number(v);
  if (!Number.isFinite(n)) n = fallback;
  if (int) n = Math.round(n);
  return Math.min(max, Math.max(min, n));
}

export function sanitizeSettings(raw) {
  const d = DEFAULT_SETTINGS;
  const src = raw && typeof raw === 'object' ? raw : {};
  const rec = src.recog && typeof src.recog === 'object' ? src.recog : {};
  const cost = src.cost && typeof src.cost === 'object' ? src.cost : {};
  const base = cost.base && typeof cost.base === 'object' ? cost.base : {};
  const baseOut = {};
  for (const key of BASE_KEYS) baseOut[key] = num(base[key], d.cost.base[key], 0, 10);

  return {
    tps: num(src.tps, d.tps, 1, 20),
    beamWidth: num(src.beamWidth, d.beamWidth, 1, 64, true),
    crossCandidates: num(src.crossCandidates, d.crossCandidates, 1, 40, true),
    pairCandidates: num(src.pairCandidates, d.pairCandidates, 1, 8, true),
    crossExtraDepth: num(src.crossExtraDepth, d.crossExtraDepth, 0, 5, true),
    pairExtraDepth: num(src.pairExtraDepth, d.pairExtraDepth, 0, 10, true),
    timeLimitMs: num(src.timeLimitMs, d.timeLimitMs, 50, 60000, true),
    crossTimeMs: num(src.crossTimeMs, d.crossTimeMs, 10, 5000, true),
    pairTimeMs: num(src.pairTimeMs, d.pairTimeMs, 5, 2000, true),
    twoLookOll: Boolean(src.twoLookOll),
    twoLookPll: Boolean(src.twoLookPll),
    recog: {
      enabled: rec.enabled === undefined ? d.recog.enabled : Boolean(rec.enabled),
      scale: num(rec.scale, d.recog.scale, 0, 5),
      lookaheadOverlap: num(rec.lookaheadOverlap, d.recog.lookaheadOverlap, 0, 1),
      f2lBase: num(rec.f2lBase, d.recog.f2lBase, 0, 20),
      ollBase: num(rec.ollBase, d.recog.ollBase, 0, 20),
      pllBase: num(rec.pllBase, d.recog.pllBase, 0, 20),
      twoLookStep: num(rec.twoLookStep, d.recog.twoLookStep, 0, 20),
      aufPenalty: num(rec.aufPenalty, d.recog.aufPenalty, 0, 20),
      hiddenPenalty: num(rec.hiddenPenalty, d.recog.hiddenPenalty, 0, 20),
      unfamiliarPenalty: num(rec.unfamiliarPenalty, d.recog.unfamiliarPenalty, 0, 20),
      skipBase: num(rec.skipBase, d.recog.skipBase, 0, 20),
    },
    cost: {
      base: baseOut,
      triggerBonus: num(cost.triggerBonus, d.cost.triggerBonus, 0, 1),
      sexyBonus: num(cost.sexyBonus, d.cost.sexyBonus, 0, 1),
      backAfterNonNeutral: num(cost.backAfterNonNeutral, d.cost.backAfterNonNeutral, 0, 10),
      longRunExtra: num(cost.longRunExtra, d.cost.longRunExtra, 0, 10),
      longRunThreshold: num(cost.longRunThreshold, d.cost.longRunThreshold, 1, 20, true),
      regripTransition: num(cost.regripTransition, d.cost.regripTransition, 0, 10),
    },
    // Appearance, background, cube, timer and audio customization live beside
    // the solver settings in settings.json in the CubeSolver data folder.
    // Missing fields fill in defaults without discarding any saved solver value.
    customization: sanitizeCustomization(src.customization),
  };
}

export function defaultSettings() {
  return sanitizeSettings(clone(DEFAULT_SETTINGS));
}

export function defaultUiState() {
  return { speed: 1, highlight: true, lastScramble: '' };
}

export function sanitizeUiState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultUiState();
  const speed = Number(raw.speed);
  return {
    speed: SPEEDS.includes(speed) ? speed : 1,
    highlight: raw.highlight !== false,
    lastScramble: typeof raw.lastScramble === 'string' ? raw.lastScramble : '',
  };
}

function bridge() {
  const b = globalThis.window && globalThis.window.cubesolver;
  return b && typeof b === 'object' ? b : null;
}

function readLegacyObject(key) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    console.warn(`Legacy ${key} localStorage read failed:`, err);
    return null;
  }
}

function clearLegacyObject(key) {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Ignore unavailable local storage.
  }
}

function writeLegacyObject(key, value) {
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Legacy ${key} localStorage save failed:`, err);
    return false;
  }
}

// ---------------------------------------------------------------- settings store
let settingsLoaded = false;
let settingsCached = null;
let settingsLoadPromise = null;
let settingsSaveChain = Promise.resolve();

export function settingsHydrated() {
  return settingsLoaded;
}

async function readSettings() {
  const b = bridge();
  if (b && typeof b.loadSettings === 'function') {
    let res;
    try {
      res = await b.loadSettings();
    } catch (err) {
      console.warn('Settings IPC load failed:', err);
      return { value: defaultSettings(), hydrated: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('Settings IPC load failed:', res && res.error);
      return { value: defaultSettings(), hydrated: false };
    }
    if (res.exists === false) {
      // First run of the stored settings file: move one legacy localStorage
      // settings object over and only delete that key once the save succeeds.
      const legacy = readLegacyObject(SETTINGS_KEY);
      if (legacy) {
        const clean = sanitizeSettings(legacy);
        try {
          const saved = await b.saveSettings({ version: STORE_VERSION, settings: clean });
          if (saved && saved.ok !== false) clearLegacyObject(SETTINGS_KEY);
          else console.warn('Settings migration save failed:', saved && saved.error);
        } catch (err) {
          console.warn('Settings migration save failed:', err);
        }
        return { value: clean, hydrated: true };
      }
      return { value: defaultSettings(), hydrated: true };
    }
    clearLegacyObject(SETTINGS_KEY);
    const raw = res.settings ?? res.data;
    const payload = raw && typeof raw === 'object' && raw.settings && typeof raw.settings === 'object'
      ? raw.settings
      : raw;
    return { value: sanitizeSettings(payload), hydrated: true };
  }

  // Plain browser fallback (no Tauri bridge).
  return { value: sanitizeSettings(readLegacyObject(SETTINGS_KEY)), hydrated: true };
}

export function loadSettings() {
  if (settingsLoaded && settingsCached) return Promise.resolve(settingsCached);
  if (settingsLoadPromise) return settingsLoadPromise;
  settingsLoadPromise = readSettings().then(({ value, hydrated }) => {
    settingsCached = value;
    if (hydrated) settingsLoaded = true;
    settingsLoadPromise = null;
    return settingsCached;
  }, (err) => {
    console.warn('Settings load failed, using defaults:', err);
    settingsCached = defaultSettings();
    settingsLoadPromise = null;
    return settingsCached;
  });
  return settingsLoadPromise;
}

/**
 * Persist solver settings. Saves are serialised, wait for the initial read and
 * refuse to write until hydration succeeded, so an empty default state can
 * never overwrite settings.json.
 */
export function saveSettings(settings) {
  const clean = sanitizeSettings(settings);
  const run = async () => {
    if (settingsLoadPromise) {
      try { await settingsLoadPromise; } catch { /* load handles its own errors */ }
    }
    if (!settingsLoaded) {
      try { await loadSettings(); } catch { /* stay unhydrated */ }
    }
    if (!settingsLoaded) {
      return { ok: false, error: 'Settings could not be loaded yet, so the change was not saved.' };
    }
    settingsCached = clean;
    const b = bridge();
    if (b && typeof b.saveSettings === 'function') {
      try {
        const res = await b.saveSettings({ version: STORE_VERSION, settings: clean });
        if (!res || res.ok !== false) return { ok: true };
        console.warn('Settings IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save settings.' };
      } catch (err) {
        console.warn('Settings IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return writeLegacyObject(SETTINGS_KEY, clean)
      ? { ok: true }
      : { ok: false, error: 'Local storage is unavailable.' };
  };
  settingsSaveChain = settingsSaveChain.then(run, run);
  return settingsSaveChain;
}

export function flushSettings() {
  return settingsSaveChain.then(() => true, () => false);
}

// -------------------------------------------------------------------- UI store
let uiLoaded = false;
let uiCached = null;
let uiLoadPromise = null;
let uiSaveChain = Promise.resolve();
let uiSpeedStored = false;

export function uiHydrated() {
  return uiLoaded;
}

/** True when the loaded UI store already contained a valid saved speed. */
export function uiSpeedWasStored() {
  return uiSpeedStored;
}

async function readUiState() {
  const b = bridge();
  if (b && typeof b.loadUiState === 'function') {
    let res;
    try {
      res = await b.loadUiState();
    } catch (err) {
      console.warn('UI state IPC load failed:', err);
      return { value: defaultUiState(), hydrated: false, speedStored: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('UI state IPC load failed:', res && res.error);
      return { value: defaultUiState(), hydrated: false, speedStored: false };
    }
    if (res.exists === false) {
      const legacy = readLegacyObject(UI_KEY);
      if (legacy) {
        const clean = sanitizeUiState(legacy);
        let migrated = false;
        try {
          const saved = await b.saveUiState({ version: STORE_VERSION, ui: clean });
          if (saved && saved.ok !== false) {
            migrated = true;
            clearLegacyObject(UI_KEY);
          } else console.warn('UI state migration save failed:', saved && saved.error);
        } catch (err) {
          console.warn('UI state migration save failed:', err);
        }
        return { value: clean, hydrated: true, speedStored: migrated };
      }
      return { value: defaultUiState(), hydrated: true, speedStored: false };
    }
    clearLegacyObject(UI_KEY);
    const raw = res.ui ?? res.data;
    const payload = raw && typeof raw === 'object' && raw.ui && typeof raw.ui === 'object' ? raw.ui : raw;
    const speedStored = Boolean(
      payload && typeof payload === 'object' && !Array.isArray(payload)
      && SPEEDS.includes(Number(payload.speed)),
    );
    return { value: sanitizeUiState(payload), hydrated: true, speedStored };
  }

  // Plain browser fallback (no Tauri bridge).
  const legacy = readLegacyObject(UI_KEY);
  const speedStored = Boolean(
    legacy && typeof legacy === 'object' && !Array.isArray(legacy)
    && SPEEDS.includes(Number(legacy.speed)),
  );
  return { value: sanitizeUiState(legacy), hydrated: true, speedStored };
}

export function loadUi() {
  if (uiLoaded && uiCached) return Promise.resolve(uiCached);
  if (uiLoadPromise) return uiLoadPromise;
  uiLoadPromise = readUiState().then(({ value, hydrated, speedStored }) => {
    uiCached = value;
    if (hydrated) uiLoaded = true;
    uiSpeedStored = Boolean(speedStored && hydrated);
    uiLoadPromise = null;
    return uiCached;
  }, (err) => {
    console.warn('UI state load failed, using defaults:', err);
    uiCached = defaultUiState();
    uiSpeedStored = false;
    uiLoadPromise = null;
    return uiCached;
  });
  return uiLoadPromise;
}

/** Merge a small UI patch (highlight, speed, last scramble) and persist it. */
export function saveUi(patch) {
  const safePatch = patch && typeof patch === 'object' ? { ...patch } : {};
  const run = async () => {
    if (uiLoadPromise) {
      try { await uiLoadPromise; } catch { /* load handles its own errors */ }
    }
    if (!uiLoaded) {
      try { await loadUi(); } catch { /* stay unhydrated */ }
    }
    if (!uiLoaded) {
      return { ok: false, error: 'UI state could not be loaded yet, so the change was not saved.' };
    }
    const next = sanitizeUiState({ ...(uiCached || defaultUiState()), ...safePatch });
    uiCached = next;
    const b = bridge();
    if (b && typeof b.saveUiState === 'function') {
      try {
        const res = await b.saveUiState({ version: STORE_VERSION, ui: next });
        if (!res || res.ok !== false) {
          uiSpeedStored = true;
          return { ok: true };
        }
        console.warn('UI state IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save UI state.' };
      } catch (err) {
        console.warn('UI state IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    if (writeLegacyObject(UI_KEY, next)) {
      uiSpeedStored = true;
      return { ok: true };
    }
    return { ok: false, error: 'Local storage is unavailable.' };
  };
  uiSaveChain = uiSaveChain.then(run, run);
  return uiSaveChain;
}

export function flushUi() {
  return uiSaveChain.then(() => true, () => false);
}

export function detectPreset(settings) {
  for (const [key, preset] of Object.entries(EFFORT_PRESETS)) {
    if (PRESET_FIELDS.every((field) => Number(settings[field]) === preset[field])) return key;
  }
  return 'custom';
}

export function buildRequest(settings, scramble) {
  const s = settings;
  return {
    scramble,
    cross: 'auto',
    computeAllCross: true,
    tps: s.tps,
    beamWidth: s.beamWidth,
    crossCandidates: s.crossCandidates,
    pairCandidates: s.pairCandidates,
    crossExtraDepth: s.crossExtraDepth,
    pairExtraDepth: s.pairExtraDepth,
    twoLookOll: s.twoLookOll,
    twoLookPll: s.twoLookPll,
    timeLimitMs: s.timeLimitMs,
    crossTimeMs: s.crossTimeMs,
    pairTimeMs: s.pairTimeMs,
    recog: { ...s.recog },
    cost: {
      base: { ...s.cost.base },
      triggerBonus: s.cost.triggerBonus,
      sexyBonus: s.cost.sexyBonus,
      backAfterNonNeutral: s.cost.backAfterNonNeutral,
      longRunExtra: s.cost.longRunExtra,
      longRunThreshold: s.cost.longRunThreshold,
      regripTransition: s.cost.regripTransition,
    },
  };
}

// ---------------------------------------------------------------------------
// Settings drawer form
// ---------------------------------------------------------------------------

const fmtVal = (v) => String(Number(Number(v).toFixed(4)));

function numField(path, label, value, { min, max, step, unit = '', hint = '', disabled = false, attrs = '' } = {}) {
  return `<label class="field${disabled ? ' is-disabled' : ''}">
    <span class="field-label">${esc(label)}</span>
    <span class="field-input-wrap">
      <input type="number" inputmode="decimal" data-path="${esc(path)}" value="${esc(fmtVal(value))}"${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''}${step !== undefined ? ` step="${step}"` : ''}${disabled ? ' disabled' : ''}${attrs ? ` ${attrs}` : ''} />
      ${unit ? `<span class="unit">${esc(unit)}</span>` : ''}
    </span>
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
  </label>`;
}

function switchField(path, title, hint, checked, attr = 'data-path') {
  return `<label class="switch-row">
    <span class="switch-text"><b>${esc(title)}</b><span>${esc(hint)}</span></span>
    <input class="switch" type="checkbox" ${attr}="${esc(path)}"${checked ? ' checked' : ''} />
  </label>`;
}

function switchCust(path, title, hint, checked, disabled = false, disabledReason = '') {
  const reasonAttr = disabled && disabledReason ? ` data-tooltip="${esc(disabledReason)}"` : '';
  return `<label class="switch-row${disabled ? ' is-disabled' : ''}"${reasonAttr}>
    <span class="switch-text"><b>${esc(title)}</b><span>${esc(hint)}</span></span>
    <input class="switch" type="checkbox" data-cust="${esc(path)}"${checked ? ' checked' : ''}${disabled ? ' disabled aria-disabled="true"' : ''} />
  </label>`;
}

function switchAttr(attr, title, hint, checked) {
  return `<label class="switch-row">
    <span class="switch-text"><b>${esc(title)}</b><span>${esc(hint)}</span></span>
    <input class="switch" type="checkbox" ${attr}${checked ? ' checked' : ''} />
  </label>`;
}

function hiddenCust(path, value) {
  return `<input type="hidden" data-cust="${esc(path)}" value="${esc(value)}" />`;
}

function colorField(path, label, value, hint = '', { disabled = false, disabledReason = '' } = {}) {
  const hex = normalizeHex(value);
  const reasonAttr = disabled && disabledReason ? ` data-tooltip="${esc(disabledReason)}"` : '';
  return `<label class="field field-color${disabled ? ' is-disabled' : ''}"${reasonAttr}>
    <span class="field-label">${esc(label)}</span>
    <span class="color-wrap">
      <input type="color" class="color-input" data-cust="${esc(path)}" value="${esc(hex)}"${disabled ? ' disabled aria-disabled="true"' : ''} />
      <code class="color-hex">${esc(hex)}</code>
    </span>
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
  </label>`;
}

function rangeField(path, label, value, { min, max, step = 1, unit = '', hint = '', disabled = false, disabledReason = '' } = {}) {
  const v = Number(value);
  const decimals = String(step).includes('.') ? Math.min(2, (String(step).split('.')[1] || '').length) : 0;
  const display = `${Number.isFinite(v) ? v.toFixed(decimals) : '0'}${unit}`;
  const reasonAttr = disabled && disabledReason ? ` data-tooltip="${esc(disabledReason)}"` : '';
  return `<label class="field field-range${disabled ? ' is-disabled' : ''}"${reasonAttr}>
    <span class="field-label-row"><span class="field-label">${esc(label)}</span><output class="range-out" data-out="${esc(path)}">${esc(display)}</output></span>
    <input type="range" class="range-input" data-cust="${esc(path)}" data-range-unit="${esc(unit)}" data-range-decimals="${decimals}" min="${min}" max="${max}" step="${step}" value="${esc(String(v))}" aria-label="${esc(label)}"${disabled ? ' disabled aria-disabled="true"' : ''} />
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
  </label>`;
}

function selectField(path, label, value, options, { hint = '', disabled = false, disabledReason = '' } = {}) {
  const opts = options.map(([val, text]) => `<option value="${esc(val)}"${String(val) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('');
  const reasonAttr = disabled && disabledReason ? ` data-tooltip="${esc(disabledReason)}"` : '';
  return `<label class="field${disabled ? ' is-disabled' : ''}"${reasonAttr}>
    <span class="field-label">${esc(label)}</span>
    <select class="select" data-cust="${esc(path)}"${disabled ? ' disabled aria-disabled="true"' : ''}>${opts}</select>
    ${hint ? `<span class="field-hint" data-field-hint>${esc(hint)}</span>` : ''}
  </label>`;
}

// ---------------------------------------------------------------------------
// Live Settings mini-previews (pure models so render + live sync agree)
// ---------------------------------------------------------------------------

const CUBE_PREVIEW_BODY = { r: 60, g: 67, b: 75 }; // CubeViewport3D BODY_BRIGHT (0x3c434b)
const CUBE_PREVIEW_FACES = [
  { key: 'U', matrix: [62 / 90, 32 / 90, -62 / 90, 32 / 90, 90, 14] },
  { key: 'F', matrix: [62 / 90, 32 / 90, 0, 74 / 90, 28, 46] },
  { key: 'R', matrix: [62 / 90, -32 / 90, 0, 74 / 90, 90, 78] },
];
const CUBE_PREVIEW_RIGHT_LAYER = new Set([
  'R-0', 'R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6', 'R-7', 'R-8',
  'U-2', 'U-5', 'U-8', 'F-2', 'F-5', 'F-8',
]);
const CUBE_PREVIEW_TOP_LAYER = new Set([
  'U-0', 'U-1', 'U-2', 'U-3', 'U-4', 'U-5', 'U-6', 'U-7', 'U-8',
  'F-0', 'F-1', 'F-2', 'R-0', 'R-1', 'R-2',
]);
const CUBE_HIGHLIGHT_LABELS = {
  remaining: 'Remaining alg moves',
  next: 'Next move only',
  off: 'Off',
};
const PREVIEW_CELL = 30;
const PREVIEW_STICKER_INSET = 2;
const PREVIEW_STICKER_SIZE = PREVIEW_CELL - PREVIEW_STICKER_INSET * 2;
const PREVIEW_STICKER_RADIUS = 4.2;
const TIMER_PREVIEW_BASE_FONT = 38;
const TIMER_PREVIEW_MIN_FONT = 26;
const TIMER_PREVIEW_MAX_FONT = 54;

const TIMER_PREVIEW_STATES = [
  ['idle', 'Idle'],
  ['holding', 'Holding'],
  ['ready', 'Ready'],
  ['running', 'Running'],
];

function rgbToHex({ r, g, b }) {
  const ch = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))).toString(16).padStart(2, '0');
  return `#${ch(r)}${ch(g)}${ch(b)}`.toUpperCase();
}

function scaledHex(hex, factor) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex({ r: r * factor, g: g * factor, b: b * factor });
}

/** Pure data model for the Settings -> Cube SVG preview. */
export function cubePreviewModel(customization) {
  const c = sanitizeCustomization(customization);
  const cube = c.cube;
  const mode = cube.highlight.mode === 'off' || cube.highlight.mode === 'next' ? cube.highlight.mode : 'remaining';
  const darkness = Math.round(Math.max(0, Math.min(100, Number(cube.finish.darkness))));
  const dimLevel = Math.round(Math.max(5, Math.min(80, Number(cube.highlight.dimLevel))));
  // Matches CubeViewport3D: dimmed stickers are the bright color scaled by dimLevel%.
  const dimFactor = dimLevel / 100;
  const shade = 1 - darkness / 100;
  const body = { r: CUBE_PREVIEW_BODY.r * shade, g: CUBE_PREVIEW_BODY.g * shade, b: CUBE_PREVIEW_BODY.b * shade };
  // A static sample turn shows the three highlight modes clearly: remaining
  // moves keep the top layer lit, next move keeps the right layer lit, and the
  // other 12 visible stickers dim by the Non-moving piece dim percentage.
  const outlinedLayer = mode === 'remaining'
    ? CUBE_PREVIEW_TOP_LAYER
    : mode === 'next' ? CUBE_PREVIEW_RIGHT_LAYER : null;
  const highlightHex = normalizeHex(highlightColorFor(c));
  const cells = [];
  for (const { key: face } of CUBE_PREVIEW_FACES) {
    const stickerHex = normalizeHex(cube.palette[face]);
    const needsHalo = outlineNeedsSeparation(highlightHex, stickerHex);
    for (let index = 0; index < 9; index++) {
      const key = `${face}-${index}`;
      const outlined = Boolean(outlinedLayer && outlinedLayer.has(key));
      const dimmed = mode !== 'off' && !outlined;
      cells.push({
        key,
        face,
        index,
        outlined,
        needsHalo: outlined && needsHalo,
        dimmed,
        fill: dimmed ? scaledHex(cube.palette[face], dimFactor) : stickerHex,
      });
    }
  }
  const thickness = Math.max(0.5, Math.min(2.5, Number(cube.highlight.thickness) || 1));
  const ringWidth = Math.round((0.6 + thickness * 1.1) * 100) / 100;
  return {
    mode,
    highlightLabel: CUBE_HIGHLIGHT_LABELS[mode],
    gloss: Boolean(cube.finish.gloss),
    darkness,
    dimLevel,
    body: rgbToHex(body),
    bodyTop: rgbToHex({ r: body.r * 1.28, g: body.g * 1.28, b: body.b * 1.28 }),
    bodyFront: rgbToHex(body),
    bodyRight: rgbToHex({ r: body.r * 0.8, g: body.g * 0.8, b: body.b * 0.8 }),
    highlightColor: highlightHex,
    ringWidth,
    // Matches CubeViewport3D's RING_HALO_COLOR / RING_HALO_OFFSET_BELOW.
    haloColor: '#090B0D',
    haloWidth: Math.round((ringWidth + 2.2) * 100) / 100,
    cells,
  };
}

/** Pure data model for the Settings -> Timer live clock preview. */
export function timerPreviewModel(customization) {
  const c = sanitizeCustomization(customization);
  const precision = c.timer.precision === 3 ? 3 : 2;
  const sample = (9.876).toFixed(precision);
  const scale = Math.max(0.7, Math.min(1.4, (Number(c.timer.digitSize) || 100) / 100));
  // Keep the full 70-140% slider range proportional inside the preview card.
  const fontSize = Math.round(Math.max(TIMER_PREVIEW_MIN_FONT, Math.min(TIMER_PREVIEW_MAX_FONT, TIMER_PREVIEW_BASE_FONT * scale)) * 10) / 10;
  // Resolve the effective clock colors against the theme instead of reading
  // the root backdrop-adaptive tokens: the preview card always uses the
  // drawer's card surface, even when a custom wallpaper changes page ink.
  const theme = (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars;
  const accent = accentColor(c);
  const themeText = theme['--text'] || '#F3F4F6';
  const colors = {
    idle: normalizeHex(themeText),
    hold: normalizeHex(c.timer.colors.hold),
    ready: normalizeHex(c.timer.colors.readyFollow ? accent : c.timer.colors.ready),
    running: normalizeHex(c.timer.colors.runningDefault ? themeText : c.timer.colors.running),
  };
  return { precision, sample, scale, fontSize, colors };
}

function timerPreviewStyle(model) {
  return `--timer-preview-idle:${model.colors.idle};--timer-preview-hold:${model.colors.hold};--timer-preview-ready:${model.colors.ready};--timer-preview-running:${model.colors.running}`;
}

function renderCubePreview(c) {
  const model = cubePreviewModel(c);
  const facePlates = { U: model.bodyTop, F: model.bodyFront, R: model.bodyRight };
  const cellsMarkup = CUBE_PREVIEW_FACES.map(({ key: face, matrix }) => {
    const m = matrix.map((n) => Number(n.toFixed(5))).join(' ');
    const cells = model.cells.filter((cell) => cell.face === face).map((cell) => {
      const row = Math.floor(cell.index / 3);
      const col = cell.index % 3;
      const x = col * PREVIEW_CELL + PREVIEW_STICKER_INSET;
      const y = row * PREVIEW_CELL + PREVIEW_STICKER_INSET;
      return `<rect data-cube-cell="${cell.key}" x="${x}" y="${y}" width="${PREVIEW_STICKER_SIZE}" height="${PREVIEW_STICKER_SIZE}" rx="${PREVIEW_STICKER_RADIUS}" fill="${cell.fill}"/><rect data-cube-halo="${cell.key}" x="${x}" y="${y}" width="${PREVIEW_STICKER_SIZE}" height="${PREVIEW_STICKER_SIZE}" rx="${PREVIEW_STICKER_RADIUS}" fill="none" stroke="${model.haloColor}" stroke-width="${model.haloWidth}"${cell.needsHalo ? '' : ' display="none"'}/><rect data-cube-ring="${cell.key}" x="${x}" y="${y}" width="${PREVIEW_STICKER_SIZE}" height="${PREVIEW_STICKER_SIZE}" rx="${PREVIEW_STICKER_RADIUS}" fill="none" stroke="${model.highlightColor}" stroke-width="${model.ringWidth}"${cell.outlined ? '' : ' display="none"'}/>`;
    }).join('');
    return `<g transform="matrix(${m})"><rect data-cube-plate="${face}" x="0" y="0" width="90" height="90" fill="${facePlates[face]}"/>${cells}</g>`;
  }).join('');
  return `<div class="cube-preview-card" data-cube-preview data-gloss="${model.gloss ? 'true' : 'false'}" role="group" aria-label="Live cube preview">
    <div class="cube-preview-stage" aria-hidden="true">
      <svg class="cube-preview-svg" viewBox="0 0 180 166" focusable="false" aria-hidden="true">
        <polygon data-cube-body points="90,9 156,43 156,123 90,157 24,123 24,43" fill="${model.body}" stroke="${model.body}" stroke-width="5" stroke-linejoin="round"/>
        ${cellsMarkup}
        <g class="cube-preview-gloss" aria-hidden="true">
          <polygon points="90,14 152,46 90,78 28,46" fill="#FFFFFF" opacity="0.10"/>
          <polygon points="34,49 50,57 50,111 34,103" fill="#FFFFFF" opacity="0.14"/>
          <polygon points="96,81 106,76 106,128 96,133" fill="#FFFFFF" opacity="0.10"/>
        </g>
      </svg>
    </div>
    <div class="cube-preview-meta">
      <div class="preview-kicker">Live preview</div>
      <dl class="preview-facts">
        <div><dt>Finish</dt><dd data-cube-preview-finish>${esc(`${model.gloss ? 'Glossy' : 'Matte'} · ${model.darkness}% dark`)}</dd></div>
        <div><dt>Highlight</dt><dd data-cube-preview-highlight>${esc(model.highlightLabel)}</dd></div>
        <div><dt>Non-moving dim</dt><dd data-cube-preview-dim>${esc(`${model.dimLevel}%`)}</dd></div>
      </dl>
      <p class="preview-note">Palette, plastic, gloss, outline and dim update live.</p>
    </div>
  </div>`;
}

function renderTimerPreview(c) {
  const model = timerPreviewModel(c);
  const activeState = 'ready';
  const pills = TIMER_PREVIEW_STATES.map(([key, label]) => `<button type="button" class="timer-preview-pill${key === activeState ? ' is-active' : ''}" data-timer-preview-state="${key}" data-state="${key}" aria-pressed="${key === activeState ? 'true' : 'false'}"><span class="timer-preview-dot" aria-hidden="true"></span>${esc(label)}</button>`).join('');
  return `<div class="timer-preview-card" data-timer-preview data-state="${activeState}" role="group" aria-label="Live timer preview" style="${timerPreviewStyle(model)}">
    <div class="timer-preview-head">
      <span class="preview-kicker">Live preview</span>
      <span class="timer-preview-hint">Sample time · click a state to see its color</span>
    </div>
    <div class="timer-preview-stage">
      <span class="timer-preview-clock" data-timer-preview-clock style="font-size:${model.fontSize}px">${esc(model.sample)}</span>
    </div>
    <div class="timer-preview-states" role="group" aria-label="Preview timer state">${pills}</div>
  </div>`;
}

/** Short explanation shown above the Background adjustments grid. */
export function backgroundAdjustHint(background) {
  const mode = background && background.mode;
  if (mode === 'image') return 'Dim, Blur and Brightness apply to your image; Image fit and Image position frame it.';
  if (mode === 'solid') return 'Dim and Brightness apply to the solid color; Blur softens gradients and images; Image fit and position frame custom images.';
  if (mode === 'gradient') return 'Dim, Blur and Brightness apply to the gradient; Image fit and position frame custom images only.';
  return 'Default uses the theme base color; background adjustments activate with Solid, Gradient, or a custom image.';
}

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

// ---------------------------------------------------------------------------
// Settings tab panels
// ---------------------------------------------------------------------------

export const SETTINGS_TABS = ['solver', 'appearance', 'background', 'cube', 'timer', 'audio', 'data'];

export const SETTINGS_TAB_LABELS = {
  solver: 'Solver',
  appearance: 'Appearance',
  background: 'Background',
  cube: 'Cube',
  timer: 'Timer',
  audio: 'Audio',
  data: 'Updates & Data',
};

function renderSolverPanel(s) {
  const preset = detectPreset(s);
  const presetOptions = Object.entries(EFFORT_PRESETS)
    .map(([key, p]) => `<option value="${key}"${key === preset ? ' selected' : ''}>${esc(p.label)}</option>`)
    .join('') + `<option value="custom"${preset === 'custom' ? ' selected' : ''}>Custom</option>`;

  const searchFields = [
    ['beamWidth', 'Beam width', 'Partial solutions kept per step', 1, 64, 1, ''],
    ['crossCandidates', 'Cross candidates', 'Cross builds explored per layer', 1, 40, 1, ''],
    ['pairCandidates', 'Pair branches', 'Ways per F2L pair kept in the beam', 1, 8, 1, ''],
    ['crossExtraDepth', 'Cross extra depth', 'Search past the cheapest cross cost', 0, 5, 1, ''],
    ['pairExtraDepth', 'Pair extra depth', 'Search past the cheapest pair cost', 0, 10, 1, ''],
    ['timeLimitMs', 'Total time budget', '', 50, 60000, 50, 'ms'],
    ['crossTimeMs', 'Cross search budget', '', 10, 5000, 10, 'ms'],
    ['pairTimeMs', 'Pair search budget', '', 5, 2000, 5, 'ms'],
  ].map(([path, label, hint, min, max, step, unit]) =>
    numField(path, label, s[path], { min, max, step, unit, hint })).join('');

  const recogOff = !s.recog.enabled;

  return `
  <section class="form-section">
    <h3>Speed &amp; search effort</h3>
    <p class="section-sub">Estimated time = move cost ÷ TPS + recognition. Effort only changes how hard the planner looks for a faster sequence.</p>
    <div class="fields">
      ${numField('tps', 'Turns per second', s.tps, { min: 1, max: 20, step: 0.5, unit: 'TPS', hint: 'Your realistic execution speed' })}
      <label class="field">
        <span class="field-label">Effort preset</span>
        <select id="settings-preset" class="select">${presetOptions}</select>
        <span class="field-hint">Sets the search fields below</span>
      </label>
    </div>
    <details class="advanced">
      <summary>Search depth &amp; budgets</summary>
      <div class="fields">${searchFields}</div>
    </details>
  </section>

  <section class="form-section">
    <h3>Last layer</h3>
    <p class="section-sub">Standard CFOP uses one OLL and one PLL algorithm. 2-look splits each into two easier steps, trading more moves for easier recognition.</p>
    ${switchField('twoLookOll', 'Allow 2-look OLL', 'Orient edges first, then corners (OCLL cases such as Sune).', s.twoLookOll)}
    ${switchField('twoLookPll', 'Allow 2-look PLL', 'Permute corners first, then permute edges.', s.twoLookPll)}
  </section>

  <section class="form-section">
    <h3>Recognition &amp; lookahead</h3>
    <p class="section-sub">A human model: time to spot a case, minus how much can be seen while the previous step is still executing.</p>
    ${switchField('recog.enabled', 'Count recognition time', 'Off = execution time only.', s.recog.enabled)}
    <div class="fields${recogOff ? ' is-disabled' : ''}" style="margin-top:11px" data-recog-fields>
      ${numField('recog.scale', 'Recognition scale', s.recog.scale, { min: 0, max: 5, step: 0.05, unit: '×', hint: '1 = default human model', disabled: recogOff, attrs: 'data-recog-dependent' })}
      ${numField('recog.lookaheadOverlap', 'Lookahead overlap', s.recog.lookaheadOverlap, { min: 0, max: 1, step: 0.05, unit: '0–1', hint: 'Max share of recognition hidden by execution', disabled: recogOff, attrs: 'data-recog-dependent' })}
    </div>
    <details class="advanced">
      <summary>Advanced recognition constants</summary>
      <div class="fields">
        ${numField('recog.f2lBase', 'F2L base', s.recog.f2lBase, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.ollBase', 'OLL base', s.recog.ollBase, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.pllBase', 'PLL base', s.recog.pllBase, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.twoLookStep', '2-look step base', s.recog.twoLookStep, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.aufPenalty', 'AUF penalty', s.recog.aufPenalty, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.hiddenPenalty', 'Hidden piece penalty', s.recog.hiddenPenalty, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.unfamiliarPenalty', 'Unfamiliar case penalty', s.recog.unfamiliarPenalty, { min: 0, step: 0.01, unit: 's' })}
        ${numField('recog.skipBase', 'Skip case base', s.recog.skipBase, { min: 0, step: 0.01, unit: 's' })}
      </div>
    </details>
  </section>

  <section class="form-section">
    <h3>Execution cost model</h3>
    <p class="section-sub">Moves are priced in move-equivalents: higher means slower or more awkward for a real hand. Triggers and common flows get small discounts.</p>
    <div class="fields">
      ${numField('cost.triggerBonus', 'Trigger bonus', s.cost.triggerBonus, { min: 0, max: 1, step: 0.01, hint: 'e.g. R U R\'' })}
      ${numField('cost.sexyBonus', 'Sexy-move bonus', s.cost.sexyBonus, { min: 0, max: 1, step: 0.01, hint: 'R U R\' U\' flow' })}
      ${numField('cost.regripTransition', 'Regrip threshold', s.cost.regripTransition, { min: 0, max: 10, step: 0.05, hint: 'Grip-switch cost counted as a regrip' })}
      ${numField('cost.backAfterNonNeutral', 'B/b after non-neutral', s.cost.backAfterNonNeutral, { min: 0, max: 10, step: 0.05, hint: 'Extra cost when B or b follows a non-neutral move (R, L, F, B, wide or slice).' })}
      ${numField('cost.longRunExtra', 'Long-run extra', s.cost.longRunExtra, { min: 0, max: 10, step: 0.01, hint: 'Extra cost per move once a non-neutral run reaches the threshold.' })}
      ${numField('cost.longRunThreshold', 'Long-run threshold', s.cost.longRunThreshold, { min: 1, max: 20, step: 1, unit: 'moves', hint: 'Consecutive non-neutral moves before the extra applies.' })}
    </div>
    <details class="advanced">
      <summary>Move base weights</summary>
      <div class="fields">
        ${numField('cost.base.F', 'F turn', s.cost.base.F, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.B', 'B turn', s.cost.base.B, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.M', 'M slice', s.cost.base.M, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.S', 'S slice', s.cost.base.S, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.x', 'x rotation', s.cost.base.x, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.y', 'y rotation', s.cost.base.y, { min: 0, max: 10, step: 0.05, unit: '×' })}
        ${numField('cost.base.z', 'z rotation', s.cost.base.z, { min: 0, max: 10, step: 0.05, unit: '×' })}
      </div>
    </details>
  </section>`;
}

function renderAppearancePanel(c, previewPrefs) {
  const lp = previewPrefs.libraryPreview;
  const themeButtons = Object.entries(THEME_PRESETS).map(([key, theme]) => {
    const v = theme.vars;
    const active = c.theme === key;
    return `<button type="button" class="theme-card${active ? ' is-active' : ''}" data-action="pick-theme" data-theme="${key}" aria-pressed="${active ? 'true' : 'false'}">
      <span class="theme-swatch" style="--sw-bg:${v['--bg']};--sw-card:${v['--card']};--sw-text:${v['--text']};--sw-line:${v['--border']}"><i></i><i></i><i></i></span>
      <span class="theme-name">${esc(theme.label)}</span>
    </button>`;
  }).join('');
  const accentButtons = Object.entries(ACCENT_PRESETS).map(([key, a]) => {
    const active = c.accent === key;
    return `<button type="button" class="accent-swatch${active ? ' is-active' : ''}" data-action="pick-accent" data-accent="${key}" style="--swatch:${a.color}" title="${esc(a.label)}" aria-label="${esc(a.label)}" aria-pressed="${active ? 'true' : 'false'}"></button>`;
  }).join('');

  return `
  <section class="form-section">
    <h3>Appearance</h3>
    <p class="section-sub">Theme, accent and layout apply across Solver, Algorithms, Timer, and Trainer. Changes preview live and save automatically.</p>
    <h4 class="subhead">Theme</h4>
    ${hiddenCust('theme', c.theme)}
    <div class="theme-grid" role="group" aria-label="Theme presets">${themeButtons}</div>
  </section>

  <section class="form-section">
    <h4 class="subhead">Accent color</h4>
    ${hiddenCust('accent', c.accent)}
    <div class="accent-row" role="group" aria-label="Accent presets">
      ${accentButtons}
      <label class="accent-custom" title="Custom accent color">
        <input type="color" class="color-input" data-cust="customAccent" value="${esc(normalizeHex(c.customAccent))}" aria-label="Custom accent color" />
        <span>Custom</span>
        <code class="color-hex">${esc(normalizeHex(c.customAccent))}</code>
      </label>
    </div>
    <p class="field-hint">Used for active tab underlines, ready-state timer text, learned indicators, active move chips and progress counters.</p>
  </section>

  <section class="form-section">
    <h4 class="subhead">Typography &amp; layout</h4>
    <div class="fields fields-typography">
      ${selectField('monoFont', 'Monospace font', c.monoFont, Object.entries(MONO_FONTS).map(([k, f]) => [k, f.label]), { hint: 'Scramble text, moves, times and stats. The clock keeps tabular figures.' })}
      ${selectField('density', 'Interface density', c.density, DENSITY_OPTIONS.map((d) => [d, capitalize(d)]), { hint: 'Controls spacing across panels and lists.' })}
      ${selectField('borders', 'Panel borders', c.borders, BORDER_OPTIONS.map((b) => [b, b === 'hairline' ? 'Subtle hairline' : 'Borderless']), { hint: 'Borderless removes panel outlines for a flatter look.' })}
    </div>
    <div style="margin-top:8px">
      ${switchField('reduceMotion', 'Reduce motion', 'Turn off popout transitions, cursor tilt and other UI animations. The system reduced-motion setting is always respected too.', previewPrefs.reduceMotion, 'data-pref')}
    </div>
  </section>

  <section class="form-section">
    <h4 class="subhead">Cube previews</h4>
    <p class="section-sub">Algorithm Library hover previews use the same 3D cube, stickers and WCA color scheme as follow-along.</p>
    ${switchField('libraryPreview.enabled', '3D hover preview on OLL / PLL', 'Hover an OLL or PLL card to pop out its setup cube; moving over the card tilts it toward the cursor.', lp.enabled, 'data-pref')}
    <div class="fields" style="margin-top:11px; grid-template-columns:minmax(0, 1fr)">
      <label class="field">
        <span class="field-label">Preview motion</span>
        <select class="select" data-pref="libraryPreview.motion">
          <option value="tilt"${lp.motion === 'tilt' ? ' selected' : ''}>Cursor tilt (look at cursor)</option>
          <option value="static"${lp.motion === 'static' ? ' selected' : ''}>Static 3/4 angle</option>
        </select>
        <span class="field-hint">Cursor tilt leans the popout toward the pointer; static keeps a 3/4 view. Reduced motion keeps it still.</span>
      </label>
      <label class="field">
        <span class="field-label">Cube style</span>
        <select class="select" data-pref="cubeStyle">
          <option value="stickered"${previewPrefs.cubeStyle === 'stickered' ? ' selected' : ''}>Stickered (black body)</option>
          <option value="stickerless"${previewPrefs.cubeStyle === 'stickerless' ? ' selected' : ''}>Stickerless (colored plastic)</option>
        </select>
        <span class="field-hint">Applied to the Solver, Algorithms, Timer, and Trainer cube previews.</span>
      </label>
    </div>
  </section>`;
}

function renderBackgroundPanel(c) {
  const bg = c.background;
  const modeOptions = [
    ['theme', 'Default (theme base color)'],
    ['solid', 'Solid color'],
    ['gradient', 'Gradient'],
    ['image', 'Custom image or GIF'],
  ];
  const gradientButtons = Object.entries(GRADIENT_PRESETS).map(([key, g]) => {
    const active = bg.gradient === key;
    return `<button type="button" class="gradient-card${active ? ' is-active' : ''}" data-action="pick-gradient" data-gradient="${key}" style="background:${g.css}" title="${esc(g.label)}" aria-label="${esc(g.label)}" aria-pressed="${active ? 'true' : 'false'}"></button>`;
  }).join('');
  const imageName = bg.image || '';
  const imageUrl = imageName ? backgroundUrl(imageName) : '';
  const isTheme = bg.mode === 'theme';
  const isImage = bg.mode === 'image';
  const bgAdjustReason = 'Only applies to Solid, Gradient, or custom image backgrounds.';
  const blurReason = 'Only applies to Gradient or custom image backgrounds.';
  const imageOnlyReason = 'Only applies to a custom image or GIF background.';
  const blurDisabled = isTheme || bg.mode === 'solid';
  const scopeDisabled = isTheme && !bg.panelTranslucent;
  const scopeHint = scopeDisabled
    ? 'Available with a custom background or frosted translucent panels.'
    : 'Timer only keeps Solver, Algorithms, and Trainer in the theme color.';

  return `
  <section class="form-section">
    <h3>Background</h3>
    <p class="section-sub">Set the backdrop behind Solver, Algorithms, Timer, and Trainer. Images and GIFs are copied into your CubeSolver data folder; the settings file stores only the file name.</p>
    <div class="fields">
      ${selectField('background.mode', 'Background type', bg.mode, modeOptions, { hint: 'Default uses the active theme’s base color.' })}
      ${selectField('background.scope', 'Apply background to', bg.scope, [['all', 'All views'], ['timer', 'Timer only']], { hint: scopeHint, disabled: scopeDisabled, disabledReason: 'Available with a custom background or frosted translucent panels.' })}
    </div>
    ${switchCust('background.autoTextContrast', 'Readability tint', 'Text and icons over a custom background always switch between crisp dark and light ink. Turn this on to add one subtle full-window tint on busy or low-contrast images.', bg.autoTextContrast, isTheme, bgAdjustReason)}
  </section>

  <section class="form-section" data-bg-section="solid"${bg.mode === 'solid' ? '' : ' hidden'}>
    <h4 class="subhead">Solid color</h4>
    ${colorField('background.solidColor', 'Background color', bg.solidColor, 'Used while the background type is Solid color.')}
  </section>

  <section class="form-section" data-bg-section="gradient"${bg.mode === 'gradient' ? '' : ' hidden'}>
    <h4 class="subhead">Gradient</h4>
    <div class="gradient-grid" role="group" aria-label="Gradient presets">${gradientButtons}</div>
    <div class="fields" style="margin-top:10px">
      ${selectField('background.gradient', 'Gradient preset', bg.gradient, Object.entries(GRADIENT_PRESETS).map(([k, g]) => [k, g.label]))}
    </div>
  </section>

  <section class="form-section" data-bg-section="image"${bg.mode === 'image' ? '' : ' hidden'}>
    <h4 class="subhead">Custom image or GIF</h4>
    <div class="bg-dropzone${imageName ? ' has-image' : ''}" data-bg-dropzone tabindex="0" role="button" aria-label="Choose or drop a background image or GIF">
      <div class="bg-thumb" data-bg-thumb${imageName ? '' : ' hidden'}${imageUrl ? ` style="background-image:url('${esc(imageUrl)}')"` : ''}></div>
      <div class="bg-drop-text">
        <b data-bg-file-name>${imageName ? esc(imageName) : 'Drop an image or GIF here'}</b>
        <span>PNG, JPG, WebP or GIF · copied into your data folder</span>
      </div>
    </div>
    <div class="row-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-action="choose-background">Choose image…</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="remove-background"${imageName ? '' : ' disabled'}>Remove image</button>
    </div>
    <p class="field-hint field-error" data-bg-error role="alert"></p>
  </section>

  <section class="form-section">
    <h4 class="subhead">Background adjustments</h4>
    <p class="field-hint bg-adjust-hint" data-bg-adjust-hint>${esc(backgroundAdjustHint(bg))}</p>
    <div class="fields">
      ${rangeField('background.dim', 'Dim', bg.dim, { min: 0, max: 90, step: 1, unit: '%', hint: 'Darkens the background so panels stay readable.', disabled: isTheme, disabledReason: bgAdjustReason })}
      ${rangeField('background.blur', 'Blur', bg.blur, { min: 0, max: 24, step: 1, unit: 'px', disabled: blurDisabled, disabledReason: blurReason })}
      ${rangeField('background.brightness', 'Brightness', bg.brightness, { min: 50, max: 125, step: 1, unit: '%', disabled: isTheme, disabledReason: bgAdjustReason })}
      ${selectField('background.fit', 'Image fit', bg.fit, [['cover', 'Cover'], ['contain', 'Contain'], ['tile', 'Tile']], { disabled: !isImage, disabledReason: imageOnlyReason })}
      ${selectField('background.position', 'Image position', bg.position, [['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom']], { disabled: !isImage, disabledReason: imageOnlyReason })}
    </div>
  </section>

  <section class="form-section">
    <h4 class="subhead">Panels</h4>
    ${switchCust('background.panelTranslucent', 'Frosted translucent panels', 'Let the backdrop show through cards and panels with a soft blur. In the Default theme, this adds a subtle accent-tinted ambient backdrop.', bg.panelTranslucent)}
    <div class="fields${bg.panelTranslucent ? '' : ' is-disabled'}" style="margin-top:10px" data-panel-opts${bg.panelTranslucent ? '' : ' hidden'}>
      ${rangeField('background.panelOpacity', 'Panel opacity', bg.panelOpacity, { min: 35, max: 100, step: 1, unit: '%' })}
      ${rangeField('background.panelBlur', 'Panel blur', bg.panelBlur, { min: 0, max: 30, step: 1, unit: 'px' })}
    </div>
  </section>`;
}

function renderCubePanel(c) {
  const cube = c.cube;
  const followAccent = cube.highlight.color === 'accent';
  const hlColor = highlightColorFor(c);
  const faceLabels = {
    U: 'Up (U)', D: 'Down (D)', F: 'Front (F)', B: 'Back (B)', L: 'Left (L)', R: 'Right (R)',
  };
  const faceInputs = FACE_KEYS.map((f) => colorField(`cube.palette.${f}`, faceLabels[f], cube.palette[f])).join('');
  const paletteButtons = Object.entries(PALETTE_PRESETS).map(([key, p]) =>
    `<button type="button" class="preset-chip" data-action="pick-palette" data-palette="${key}">${esc(p.label)}</button>`).join('');

  return `
  <section class="form-section">
    <h3>Cube</h3>
    <p class="section-sub">Control how the 3D cube looks in the Solver, Algorithms, Timer, and Trainer previews. Changes apply live.</p>
    ${renderCubePreview(c)}
    <h4 class="subhead">Sticker palette</h4>
    <div class="fields fields-3">${faceInputs}</div>
    <div class="chip-row" role="group" aria-label="Sticker palette presets">
      ${paletteButtons}
    </div>
    <div class="palette-reset-row">
      <button type="button" class="preset-chip palette-reset-btn" data-action="reset-palette">Reset to WCA</button>
    </div>
  </section>

  <section class="form-section">
    <h4 class="subhead">Finish</h4>
    <div class="fields">
      ${rangeField('cube.finish.darkness', 'Plastic and gap darkness', cube.finish.darkness, { min: 0, max: 100, step: 1, unit: '%', hint: 'Darker values deepen the body plastic and sticker gaps.' })}
    </div>
    ${switchCust('cube.finish.gloss', 'Glossy finish', 'On adds specular highlights to plastic and stickers. Off gives a matte look.', cube.finish.gloss)}
  </section>

  <section class="form-section">
    <h4 class="subhead">Piece highlighting</h4>
    <label class="switch-row">
      <span class="switch-text"><b>Follow accent color</b><span>Use the Appearance accent color for moving-piece outlines.</span></span>
      <input class="switch" type="checkbox" data-highlight-follow-accent${followAccent ? ' checked' : ''} />
    </label>
    <div class="fields" style="margin-top:10px">
      ${colorField('cube.highlight.color', 'Outline color', hlColor, 'Follows the Appearance accent while Follow accent color is on.', { disabled: followAccent, disabledReason: 'Turn off Follow accent color to choose a custom outline color.' })}
      ${selectField('cube.highlight.mode', 'Highlight mode', cube.highlight.mode, [['remaining', 'Remaining alg moves'], ['next', 'Next move only'], ['off', 'Off']], { hint: 'What stays outlined while stepping through a solve or algorithm.' })}
      ${rangeField('cube.highlight.thickness', 'Outline thickness', cube.highlight.thickness, { min: 0.5, max: 2.5, step: 0.1, unit: '×' })}
      ${rangeField('cube.highlight.dimLevel', 'Non-moving piece dim', cube.highlight.dimLevel, { min: 5, max: 80, step: 1, unit: '%' })}
    </div>
  </section>

  <section class="form-section">
    <h4 class="subhead">Orientation</h4>
    ${switchCust('cube.crossFaceDown', 'Cross face down', 'Keep the cross you are solving on the bottom of the cube. Turn off to flip the cube so the cross faces up.', cube.crossFaceDown)}
  </section>

  <section class="form-section">
    <h4 class="subhead">Playback</h4>
    <div class="fields">
      ${selectField('cube.playbackSpeed', 'Default playback speed', cube.playbackSpeed, [[0.25, '0.25×'], [0.5, '0.5×'], [0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×']], { hint: 'Starting speed for Solver playback, Follow-Along animations and Trainer 3D replays.' })}
    </div>
  </section>`;
}

function renderTimerPanel(c, previewPrefs) {
  const t = c.timer;
  const readyFollow = t.colors.readyFollow;
  const runningDefault = t.colors.runningDefault;
  return `
  <section class="form-section">
    <h3>Timer</h3>
    <p class="section-sub">Tune the clock, hold timing and colors. Changes apply live while the timer is idle.</p>
    ${renderTimerPreview(c)}
    <div class="fields">
      ${selectField('timer.precision', 'Time precision', t.precision, [[2, '2 decimals (12.34)'], [3, '3 decimals (12.345)']], { hint: 'Timer clock, solves, history, stats and Trainer reps.' })}
      ${rangeField('timer.digitSize', 'Digit size', t.digitSize, { min: 70, max: 140, step: 5, unit: '%', hint: 'Scales the main timer clock.' })}
    </div>
    <div class="fields" style="margin-top:11px">
      ${rangeField('timer.holdDelayMs', 'Hold delay', t.holdDelayMs, { min: 0, max: 550, step: 10, unit: ' ms', hint: 'How long Space or the pointer must be held before the timer is ready.' })}
    </div>
    ${switchCust('timer.zenMode', 'Zen mode', 'Hide the top bar, scramble and panels while the timer is running.', t.zenMode)}
  </section>

  <section class="form-section">
    <h4 class="subhead">Scrambles</h4>
    ${switchField('autoNewScramble', 'Auto-new scramble', 'Load the next scramble as soon as a solve is saved so it is ready for your next Space press. Never advances when you cancel with Esc.', previewPrefs.autoNewScramble, 'data-pref')}
    ${switchField('dejaVuScrambles', 'Déjà vu / throwback scrambles', 'Occasionally bring back an old Timer scramble (at least two weeks old). Off = always fresh.', previewPrefs.dejaVuScrambles, 'data-pref')}
  </section>

  <section class="form-section">
    <h4 class="subhead">Clock colors</h4>
    <div class="fields">
      ${colorField('timer.colors.hold', 'Holding', t.colors.hold, 'Shown while holding before ready.')}
      ${colorField('timer.colors.ready', 'Ready', t.colors.ready, 'Shown when ready; follows the Appearance accent while Ready color follows accent is on.', { disabled: readyFollow, disabledReason: 'Turn off Ready color follows accent to choose a custom ready color.' })}
    </div>
    ${switchCust('timer.colors.readyFollow', 'Ready color follows accent', 'Keep the ready state in sync with the Appearance accent color.', readyFollow)}
    <div class="fields" style="margin-top:8px">
      ${colorField('timer.colors.running', 'Running', t.colors.running, 'Shown while running; uses the theme text color while Running color uses theme text is on.', { disabled: runningDefault, disabledReason: 'Turn off Running color uses theme text to choose a custom running color.' })}
    </div>
    ${switchCust('timer.colors.runningDefault', 'Running color uses theme text', 'Use the theme text color while solving instead of a custom color.', runningDefault)}
  </section>`;
}

function renderAudioPanel(c) {
  return `
  <section class="form-section">
    <h3>Audio</h3>
    <p class="section-sub">Timer and Trainer sounds use short Web Audio beeps and chimes. They play during timed runs and when you use the test buttons below.</p>
    <div class="fields">
      ${rangeField('audio.volume', 'Master volume', c.audio.volume, { min: 0, max: 100, step: 1, unit: '%', hint: 'Controls the loudness of every timer and Trainer sound.' })}
    </div>
    ${switchAttr('data-audio-alerts', 'Inspection warning beeps (8 s / 12 s)', 'Play beeps during WCA inspection in Timer and Trainer.', true)}
    ${switchCust('audio.click', 'Subtle timer click', 'A quiet click the moment a Timer or Trainer run starts.', c.audio.click)}
    ${switchCust('audio.pbChime', 'New personal best chime', 'Play a short rising chime when a Timer solve beats your session best or a Trainer rep beats your best for that mode.', c.audio.pbChime)}
  </section>

  <section class="form-section">
    <h4 class="subhead">Test sounds</h4>
    <div class="row-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-action="test-audio" data-sound="warn8">8 s warning</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="test-audio" data-sound="warn12">12 s warning</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="test-audio" data-sound="click">Timer click</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="test-audio" data-sound="pb">PB chime</button>
    </div>
    <p class="field-hint">Test buttons play at the current master volume.</p>
  </section>`;
}

function renderDataPanel() {
  return `
  <section class="form-section">
    <h3>Updates</h3>
    <p class="section-sub">Installed builds download updates from GitHub Releases in the background.</p>
    <div class="update-check-row">
      <button class="btn btn-ghost btn-sm" type="button" data-action="check-updates">Check for updates</button>
      <span class="update-check-status" data-update-status aria-live="polite">Updates are checked automatically on launch.</span>
    </div>
    <p class="field-hint" data-app-version>Installed version: —</p>
  </section>

  <section class="form-section">
    <h4 class="subhead">Theme presets</h4>
    <p class="section-sub">Share your theme, fonts, layout, background, cube look, timer and audio styles as a JSON file. Local background image files stay on this PC and are left out of exports.</p>
    <div class="row-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-action="export-preset">Export theme preset (.json)</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="import-preset">Import theme preset (.json)</button>
    </div>
    <p class="field-hint" data-preset-message role="status"></p>
  </section>

  <section class="form-section">
    <h4 class="subhead">Data folder</h4>
    <p class="section-sub">Settings, learned cases and custom algorithms, timer sessions, Trainer progress, backgrounds and updater logs live in your CubeSolver data folder.</p>
    <button class="btn btn-ghost btn-sm" type="button" data-action="open-data-folder">Open data folder</button>
    <p class="field-hint field-error" data-data-message role="status"></p>
  </section>

  <section class="form-section">
    <h4 class="subhead">Reset appearance &amp; audio</h4>
    <p class="section-sub">Restore the default theme, accent, fonts, layout, background, cube look, timer styling, audio, and preview settings (including Reduce motion). Solver settings, learned algorithms, timer solves, and Trainer history are never touched.</p>
    <button class="btn btn-ghost btn-sm btn-danger" type="button" data-action="reset-appearance">Reset appearance &amp; audio</button>
    <div class="confirm-row" data-reset-confirm hidden>
      <span>Reset appearance &amp; audio settings?</span>
      <button class="btn btn-danger btn-sm" type="button" data-action="confirm-reset-appearance">Reset appearance &amp; audio</button>
      <button class="btn btn-ghost btn-sm" type="button" data-action="cancel-reset-appearance">Keep settings</button>
    </div>
  </section>`;
}

export function renderSettingsPanel(tab, s, preferences = null, customization = null) {
  const previewPrefs = preferences ? sanitizePreferences(preferences) : defaultPreferences();
  const c = sanitizeCustomization(customization || s?.customization || defaultCustomization());
  const settings = s || defaultSettings();
  switch (tab) {
    case 'solver': return renderSolverPanel(settings);
    case 'appearance': return renderAppearancePanel(c, previewPrefs);
    case 'background': return renderBackgroundPanel(c);
    case 'cube': return renderCubePanel(c);
    case 'timer': return renderTimerPanel(c, previewPrefs);
    case 'audio': return renderAudioPanel(c);
    case 'data': return renderDataPanel();
    default: return '';
  }
}

export function renderSettingsForm(s, preferences = null, customization = null) {
  const c = sanitizeCustomization(customization || s?.customization || defaultCustomization());
  return SETTINGS_TABS.map((tab) => `<section class="settings-panel" id="settings-panel-${tab}" data-settings-panel="${tab}" data-settings-label="${esc(SETTINGS_TAB_LABELS[tab] || tab)}" role="tabpanel" aria-labelledby="settings-tab-${tab}"${tab === 'solver' ? '' : ' hidden'}>${renderSettingsPanel(tab, s, preferences, c)}</section>`).join('\n');
}

// ---------------------------------------------------------------------------
// Settings search
// ---------------------------------------------------------------------------

const SEARCH_ITEM_SELECTOR = '.field, .switch-row, .theme-card, .accent-swatch, .accent-custom, .gradient-card, .preset-chip, .bg-dropzone, .update-check-row, .row-actions, .confirm-row, .form-section > .field-hint, .form-section > .btn, .form-section > p:not(.section-sub)';

/** Lowercase, accent-folded text so "deja" finds "Déjà vu". */
export function normalizeSettingsSearch(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function settingsSearchTokens(query) {
  return normalizeSettingsSearch(query).split(/\s+/).filter(Boolean);
}

/** Every whitespace-separated search token must appear in the text. */
export function matchesSettingsSearch(text, tokens) {
  if (!Array.isArray(tokens) || !tokens.length) return true;
  const hay = normalizeSettingsSearch(text);
  return tokens.every((token) => hay.includes(token));
}

function settingSearchText(el) {
  const parts = [el.textContent || ''];
  const addAttrs = (node) => {
    if (!node || typeof node.getAttribute !== 'function') return;
    for (const name of ['aria-label', 'title', 'data-tooltip', 'placeholder']) {
      const value = node.getAttribute(name);
      if (value) parts.push(value);
    }
  };
  addAttrs(el);
  for (const node of el.querySelectorAll('[aria-label], [title], [data-tooltip], [placeholder]')) addAttrs(node);
  return parts.join(' ');
}

function hasHiddenAncestorWithin(el, stop) {
  for (let node = el.parentElement; node && node !== stop; node = node.parentElement) {
    if (node.hidden) return true;
  }
  return false;
}

/**
 * Filter the rendered settings form for a search query. Matching controls stay
 * visible across every tab; non-matching controls/sections/panels get
 * `.is-search-hidden`. An empty query clears all marks (the normal tab view
 * takes over again through the panels' own `hidden` attributes).
 */
export function applySettingsSearch(form, query) {
  if (!form) return { active: false, tokens: [], matches: 0, panels: 0 };
  const tokens = settingsSearchTokens(query);
  const active = tokens.length > 0;
  form.classList.toggle('is-searching', active);
  for (const el of form.querySelectorAll('.is-search-hidden')) el.classList.remove('is-search-hidden');
  // Collapsed "Advanced" groups reopen when they hold a match; remember their
  // previous state so clearing the search puts them back.
  const detailsList = [...form.querySelectorAll('details')];
  if (!active) {
    for (const details of detailsList) {
      if (details.dataset.searchWasOpen !== undefined) {
        details.open = details.dataset.searchWasOpen === '1';
        delete details.dataset.searchWasOpen;
      }
    }
    return { active: false, tokens, matches: 0, panels: 0 };
  }
  for (const details of detailsList) {
    if (details.dataset.searchWasOpen === undefined) {
      details.dataset.searchWasOpen = details.open ? '1' : '0';
    }
  }

  const visibleInSection = (section) => [...section.querySelectorAll(SEARCH_ITEM_SELECTOR)]
    .filter((el) => !el.hidden && !hasHiddenAncestorWithin(el, section));

  let matches = 0;
  let panels = 0;
  for (const panel of form.querySelectorAll('[data-settings-panel]')) {
    const panelLabel = panel.dataset.settingsLabel || '';
    const panelSectionItems = () => {
      const out = [];
      for (const section of panel.querySelectorAll('.form-section')) {
        if (section.hidden) continue;
        out.push(...visibleInSection(section));
      }
      return out;
    };
    if (matchesSettingsSearch(panelLabel, tokens)) {
      // Tab name matched (e.g. "timer") - treat the whole tab as a hit.
      matches += Math.max(1, panelSectionItems().length);
      panels++;
      continue;
    }
    let panelMatches = 0;
    for (const section of panel.querySelectorAll('.form-section')) {
      if (section.hidden) continue;
      const heading = [...section.querySelectorAll('h3, h4')]
        .filter((el) => !el.closest('.field, .switch-row'))
        .map((el) => el.textContent || '')
        .join(' ');
      const sub = section.querySelector(':scope > .section-sub')?.textContent || '';
      const candidates = visibleInSection(section);
      if (matchesSettingsSearch(`${heading} ${sub}`, tokens)) {
        panelMatches += Math.max(1, candidates.length);
        continue;
      }
      let sectionMatches = 0;
      for (const item of candidates) {
        if (matchesSettingsSearch(settingSearchText(item), tokens)) {
          sectionMatches++;
        } else {
          item.classList.add('is-search-hidden');
        }
      }
      if (sectionMatches > 0) panelMatches += sectionMatches;
      else section.classList.add('is-search-hidden');
    }
    if (panelMatches > 0) {
      matches += panelMatches;
      panels++;
    } else {
      panel.classList.add('is-search-hidden');
    }
  }
  for (const details of detailsList) {
    const hasMatch = [...details.querySelectorAll(SEARCH_ITEM_SELECTOR)].some((el) => (
      !el.hidden && !el.classList.contains('is-search-hidden')
      && !el.closest('.is-search-hidden')
    ));
    if (hasMatch) details.open = true;
  }
  return { active: true, tokens, matches, panels };
}

/** Read customization inputs from the drawer form (data-cust controls). */
export function readCustomizationForm(form, baseCustomization) {
  const out = sanitizeCustomization(baseCustomization);
  if (!form || typeof form.querySelectorAll !== 'function') return out;
  for (const el of form.querySelectorAll('[data-cust]')) {
    const path = el.dataset.cust;
    if (!path) continue;
    if (el.type === 'checkbox') {
      setPath(out, path, Boolean(el.checked));
      continue;
    }
    if (el.type === 'range' || el.type === 'number') {
      const n = Number(el.value);
      if (Number.isFinite(n)) setPath(out, path, n);
      continue;
    }
    setPath(out, path, el.value);
  }
  const follow = form.querySelector('[data-highlight-follow-accent]');
  if (follow && follow.checked) out.cube.highlight.color = 'accent';
  if (out.accent === 'custom') {
    const custom = form.querySelector('[data-cust="customAccent"]');
    if (custom && /^#[0-9a-fA-F]{6}$/.test(custom.value)) out.customAccent = custom.value;
  }
  return sanitizeCustomization(out);
}

export function readPreferencesForm(form, basePreferences) {
  const out = sanitizePreferences(basePreferences);
  for (const el of form.querySelectorAll('[data-pref]')) {
    const path = el.dataset.pref;
    if (path === 'libraryPreview.enabled') {
      out.libraryPreview.enabled = Boolean(el.checked);
    } else if (path === 'libraryPreview.motion') {
      out.libraryPreview.motion = el.value === 'static' ? 'static' : 'tilt';
    } else if (path === 'cubeStyle') {
      out.cubeStyle = el.value === 'stickerless' ? 'stickerless' : 'stickered';
    } else if (path === 'reduceMotion') {
      out.reduceMotion = Boolean(el.checked);
    } else if (path === 'dejaVuScrambles') {
      out.dejaVuScrambles = Boolean(el.checked);
    } else if (path === 'autoNewScramble') {
      out.autoNewScramble = Boolean(el.checked);
    }
  }
  return sanitizePreferences(out);
}

export function readSettingsForm(form, baseSettings) {
  const out = clone(baseSettings);
  for (const el of form.querySelectorAll('[data-path]')) {
    const path = el.dataset.path;
    if (el.type === 'checkbox') {
      setPath(out, path, el.checked);
      continue;
    }
    if (el.value === '' || !Number.isFinite(Number(el.value))) continue;
    setPath(out, path, Number(el.value));
  }
  return sanitizeSettings(out);
}

export function applyPresetToForm(form, presetKey) {
  const preset = EFFORT_PRESETS[presetKey];
  if (!preset) return;
  for (const field of PRESET_FIELDS) {
    const el = form.querySelector(`[data-path="${field}"]`);
    if (el) el.value = String(preset[field]);
  }
  const sel = form.querySelector('#settings-preset');
  if (sel) sel.value = presetKey;
}

export function draftFromFormValues(form, baseSettings) {
  // Used when search fields change so the preset select can show Custom.
  return readSettingsForm(form, baseSettings);
}

export { getPath };
