// Solver settings: defaults mirror the Rust core (rust/src/config.rs + cost.rs).
// The app keeps one settings object, sends it with every solve, and persists
// it (plus last scramble / playback UI state) through the preload bridge into
// userData JSON files. The old localStorage keys are only migrated once. All
// values are sanitised to the same ranges the core clamps to, so the form and
// the request echo always agree.
import { clone, esc, getPath, setPath } from './format.js';
import { sanitizePreferences, defaultPreferences } from '../core/preferences.js';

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
      // First userData run: move one legacy localStorage settings object over
      // and only delete that key once the userData write succeeded.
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

  // Plain browser fallback (no Electron preload bridge).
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

export function uiHydrated() {
  return uiLoaded;
}

async function readUiState() {
  const b = bridge();
  if (b && typeof b.loadUiState === 'function') {
    let res;
    try {
      res = await b.loadUiState();
    } catch (err) {
      console.warn('UI state IPC load failed:', err);
      return { value: defaultUiState(), hydrated: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('UI state IPC load failed:', res && res.error);
      return { value: defaultUiState(), hydrated: false };
    }
    if (res.exists === false) {
      const legacy = readLegacyObject(UI_KEY);
      if (legacy) {
        const clean = sanitizeUiState(legacy);
        try {
          const saved = await b.saveUiState({ version: STORE_VERSION, ui: clean });
          if (saved && saved.ok !== false) clearLegacyObject(UI_KEY);
          else console.warn('UI state migration save failed:', saved && saved.error);
        } catch (err) {
          console.warn('UI state migration save failed:', err);
        }
        return { value: clean, hydrated: true };
      }
      return { value: defaultUiState(), hydrated: true };
    }
    clearLegacyObject(UI_KEY);
    const raw = res.ui ?? res.data;
    const payload = raw && typeof raw === 'object' && raw.ui && typeof raw.ui === 'object' ? raw.ui : raw;
    return { value: sanitizeUiState(payload), hydrated: true };
  }

  // Plain browser fallback (no Electron preload bridge).
  return { value: sanitizeUiState(readLegacyObject(UI_KEY)), hydrated: true };
}

export function loadUi() {
  if (uiLoaded && uiCached) return Promise.resolve(uiCached);
  if (uiLoadPromise) return uiLoadPromise;
  uiLoadPromise = readUiState().then(({ value, hydrated }) => {
    uiCached = value;
    if (hydrated) uiLoaded = true;
    uiLoadPromise = null;
    return uiCached;
  }, (err) => {
    console.warn('UI state load failed, using defaults:', err);
    uiCached = defaultUiState();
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
        if (!res || res.ok !== false) return { ok: true };
        console.warn('UI state IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save UI state.' };
      } catch (err) {
        console.warn('UI state IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return writeLegacyObject(UI_KEY, next)
      ? { ok: true }
      : { ok: false, error: 'Local storage is unavailable.' };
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

function numField(path, label, value, { min, max, step, unit = '', hint = '' } = {}) {
  return `<label class="field">
    <span class="field-label">${esc(label)}</span>
    <span class="field-input-wrap">
      <input type="number" inputmode="decimal" data-path="${esc(path)}" value="${esc(fmtVal(value))}"${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''}${step !== undefined ? ` step="${step}"` : ''} />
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

export function renderSettingsForm(s, preferences = null) {
  const previewPrefs = preferences ? sanitizePreferences(preferences) : defaultPreferences();
  const lp = previewPrefs.libraryPreview;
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
    <div class="fields" style="margin-top:11px">
      ${numField('recog.scale', 'Recognition scale', s.recog.scale, { min: 0, max: 5, step: 0.05, unit: '×', hint: '1 = default human model' })}
      ${numField('recog.lookaheadOverlap', 'Lookahead overlap', s.recog.lookaheadOverlap, { min: 0, max: 1, step: 0.05, unit: '0–1', hint: 'Max share of recognition hidden by execution' })}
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
      ${numField('cost.backAfterNonNeutral', 'B/b after non-neutral', s.cost.backAfterNonNeutral, { min: 0, max: 10, step: 0.05, hint: 'Extra penalty for F/B then B' })}
      ${numField('cost.longRunExtra', 'Long-run extra', s.cost.longRunExtra, { min: 0, max: 10, step: 0.01, hint: 'Added after many same-hand turns' })}
      ${numField('cost.longRunThreshold', 'Long-run threshold', s.cost.longRunThreshold, { min: 1, max: 20, step: 1, unit: 'moves' })}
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
  </section>

  <section class="form-section">
    <h3>Appearance</h3>
    <p class="section-sub">Algorithm Library hover previews use the same 3D cube, stickers and WCA colour scheme as follow-along. These preferences live separately from the solver settings, so changing them does not alter a solve.</p>
    ${switchField('libraryPreview.enabled', '3D hover preview on OLL / PLL', 'Hover an OLL or PLL card to pop out its setup cube; moving over the card tilts it toward the cursor.', lp.enabled, 'data-pref')}
    <div class="fields" style="margin-top:11px; grid-template-columns:minmax(0, 1fr)">
      <label class="field">
        <span class="field-label">Preview motion</span>
        <select class="select" data-pref="libraryPreview.motion">
          <option value="tilt"${lp.motion === 'tilt' ? ' selected' : ''}>Cursor tilt (look at cursor)</option>
          <option value="static"${lp.motion === 'static' ? ' selected' : ''}>Static 3/4 angle</option>
        </select>
        <span class="field-hint">Cursor tilt turns the cube and leans the popout toward the pointer as you move across a card. Static holds the 3/4 angle. Reduced motion keeps it still.</span>
      </label>
      <label class="field">
        <span class="field-label">Cube style</span>
        <select class="select" data-pref="cubeStyle">
          <option value="stickered"${previewPrefs.cubeStyle === 'stickered' ? ' selected' : ''}>Stickered (black body)</option>
          <option value="stickerless"${previewPrefs.cubeStyle === 'stickerless' ? ' selected' : ''}>Stickerless (coloured plastic)</option>
        </select>
        <span class="field-hint">Applied to the Solver, follow-along and Timer cube previews.</span>
      </label>
    </div>
    ${switchField('reduceMotion', 'Reduce motion', 'Turn off popout transition, cursor tilt and other UI animation.', previewPrefs.reduceMotion, 'data-pref')}
  </section>

  <section class="form-section">
    <h3>Updates</h3>
    <p class="section-sub">Installed builds check GitHub Releases automatically on launch and download updates in the background.</p>
    <div class="update-check-row">
      <button class="btn btn-ghost btn-sm" type="button" data-action="check-updates">Check for updates</button>
      <span class="update-check-status" data-update-status aria-live="polite">Updates are checked automatically on launch.</span>
    </div>
  </section>`;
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
