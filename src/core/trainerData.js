// Persistent storage for the Cross & F2L Trainer (trainerData.json).
//
// Kept in its own CubeSolver data file and written through the same atomic Tauri
// bridge as the timer and library stores so trainer history can never touch
// timer sessions, averages or PBs. Unknown schema fields are ignored
// additively and every collection is sanitised so a damaged file can only
// drop bad records, never reset valid progress.

const FALLBACK_KEY = 'cubesolver.trainer.v1';
export const TRAINER_STORE_VERSION = 1;
export const MAX_TRAINER_REPS = 2000;
export const MAX_TRAINER_SCRAMBLE_LENGTH = 400;
export const F2L_CASE_IDS = Object.freeze(Array.from({ length: 41 }, (_, i) => `F2L ${i + 1}`));

const MODES = ['cross', 'crossPlus1', 'f2l'];
const PENALTIES = ['none', '+2', 'DNF'];
const BLIND_RATINGS = ['', 'clean', 'paused', 'missed'];
const DEPTH_MODES = ['any', 'exact', 'easy', 'medium', 'hard'];
const CROSS_COLORS = ['white', 'yellow', 'dual'];
const CROSS_COLORS_SINGLE = ['white', 'yellow'];
const PAIR_TARGETS = ['auto', 'random', 'UF', 'UR', 'UB', 'UL', 'FR', 'FL', 'BL', 'BR'];
const F2L_FILTERS = ['all', 'learned', 'toLearn', 'weakest'];
const F2L_GROUPS = ['all', 'Basic Inserts', 'Same Color Top', 'Opposite Color Top', 'Trapped Corner', 'Trapped Edge'];
const F2L_EOS = ['all', 'good', 'bad'];
const DRILL_ORDERS = ['random', 'weighted', 'recap', 'mirrorPairs', 'weakestSlot'];
const DISPLAY_MODES = ['3d', 'scramble', 'both'];
const F2L_SLOTS = ['FR', 'FL', 'BR', 'BL', 'random', 'front', 'back', 'all'];
export const F2L_SLOT_KEYS = Object.freeze(['FR', 'FL', 'BR', 'BL']);
const F2L_AUFS = ['none', 'random', 'U', "U'", 'U2'];
const F2L_ROTATIONS = ['none', 'random', 'y', "y'", 'y2'];

export const DEFAULT_TRAINER_SETTINGS = Object.freeze({
  activeMode: 'cross',
  cross: Object.freeze({
    depthMode: 'any',
    exactDepth: 5,
    color: 'white',
    blind: false,
    showCube: true,
    crossOnly: true,
  }),
  crossPlus1: Object.freeze({
    depthMode: 'any',
    exactDepth: 4,
    color: 'white',
    blind: false,
    showCube: true,
    targetPair: 'auto',
    highlightPair: false,
  }),
  f2l: Object.freeze({
    filter: 'all',
    group: 'all',
    eo: 'all',
    showEoHint: false,
    selectedCaseIds: F2L_CASE_IDS,
    drillOrder: 'random',
    displayMode: 'both',
    slot: 'FR',
    preAuf: 'none',
    rotateY: 'none',
    crossColor: 'white',
    hideCaseName: true,
    maskPieces: false,
  }),
  sections: Object.freeze({ reveal: true, history: false, breakdown: false }),
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanInt(value, lo, hi, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
}

function cleanBool(value, fallback) {
  return value === undefined ? fallback : Boolean(value);
}

function cleanEnum(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

export function defaultTrainerSettings() {
  return {
    activeMode: 'cross',
    cross: { ...DEFAULT_TRAINER_SETTINGS.cross },
    crossPlus1: { ...DEFAULT_TRAINER_SETTINGS.crossPlus1 },
    f2l: {
      ...DEFAULT_TRAINER_SETTINGS.f2l,
      selectedCaseIds: DEFAULT_TRAINER_SETTINGS.f2l.selectedCaseIds.slice(),
    },
    sections: { ...DEFAULT_TRAINER_SETTINGS.sections },
  };
}

function emptyModeData() {
  return { reps: [] };
}

export function emptyTrainerStore() {
  return {
    version: TRAINER_STORE_VERSION,
    settings: defaultTrainerSettings(),
    modes: {
      cross: emptyModeData(),
      crossPlus1: emptyModeData(),
      f2l: { reps: [], caseStats: {}, slotStats: {} },
    },
  };
}

function cleanCrossSettings(raw, fallback) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    depthMode: cleanEnum(src.depthMode, DEPTH_MODES, fallback.depthMode),
    exactDepth: cleanInt(src.exactDepth, 1, 8, fallback.exactDepth),
    color: cleanEnum(src.color, CROSS_COLORS, fallback.color),
    blind: cleanBool(src.blind, fallback.blind),
    showCube: cleanBool(src.showCube, fallback.showCube),
    crossOnly: cleanBool(src.crossOnly, fallback.crossOnly),
  };
}

function cleanCrossPlus1Settings(raw, fallback) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    depthMode: cleanEnum(src.depthMode, DEPTH_MODES, fallback.depthMode),
    exactDepth: cleanInt(src.exactDepth, 1, 8, fallback.exactDepth),
    color: cleanEnum(src.color, CROSS_COLORS, fallback.color),
    blind: cleanBool(src.blind, fallback.blind),
    showCube: cleanBool(src.showCube, fallback.showCube),
    targetPair: cleanEnum(src.targetPair, PAIR_TARGETS, fallback.targetPair),
    highlightPair: cleanBool(src.highlightPair, fallback.highlightPair),
  };
}

function cleanF2LSettings(raw, fallback) {
  const src = isPlainObject(raw) ? raw : {};
  let selected = fallback.selectedCaseIds.slice();
  if (Array.isArray(src.selectedCaseIds)) {
    const seen = new Set();
    selected = [];
    for (const rawId of src.selectedCaseIds) {
      const id = String(rawId ?? '').trim();
      if (!F2L_CASE_IDS.includes(id) || seen.has(id)) continue;
      seen.add(id);
      selected.push(id);
    }
  }
  return {
    filter: cleanEnum(src.filter, F2L_FILTERS, fallback.filter),
    group: cleanEnum(src.group, F2L_GROUPS, fallback.group),
    eo: cleanEnum(src.eo, F2L_EOS, fallback.eo),
    showEoHint: cleanBool(src.showEoHint, fallback.showEoHint),
    selectedCaseIds: selected,
    drillOrder: cleanEnum(src.drillOrder, DRILL_ORDERS, fallback.drillOrder),
    displayMode: cleanEnum(src.displayMode, DISPLAY_MODES, fallback.displayMode),
    slot: cleanEnum(src.slot, F2L_SLOTS, fallback.slot),
    preAuf: cleanEnum(src.preAuf, F2L_AUFS, fallback.preAuf),
    rotateY: cleanEnum(src.rotateY, F2L_ROTATIONS, fallback.rotateY),
    crossColor: cleanEnum(src.crossColor, CROSS_COLORS_SINGLE, fallback.crossColor),
    hideCaseName: cleanBool(src.hideCaseName, fallback.hideCaseName),
    maskPieces: cleanBool(src.maskPieces, fallback.maskPieces),
  };
}

export function sanitizeTrainerSettings(raw) {
  const base = defaultTrainerSettings();
  if (!isPlainObject(raw)) return base;
  return {
    activeMode: cleanEnum(raw.activeMode, MODES, base.activeMode),
    cross: cleanCrossSettings(raw.cross, base.cross),
    crossPlus1: cleanCrossPlus1Settings(raw.crossPlus1, base.crossPlus1),
    f2l: cleanF2LSettings(raw.f2l, base.f2l),
    sections: {
      reveal: cleanBool(isPlainObject(raw.sections) ? raw.sections.reveal : undefined, base.sections.reveal),
      history: cleanBool(isPlainObject(raw.sections) ? raw.sections.history : undefined, base.sections.history),
      breakdown: cleanBool(isPlainObject(raw.sections) ? raw.sections.breakdown : undefined, base.sections.breakdown),
    },
  };
}

function cleanRepBase(item, i) {
  if (!isPlainObject(item)) return null;
  const timeMs = Number(item.timeMs);
  if (!Number.isFinite(timeMs) || timeMs < 0) return null;
  const stamp = Number(item.timestamp);
  const timestamp = Number.isFinite(stamp) && stamp > 0 ? Math.round(stamp) : 0;
  let id = cleanText(item.id, 80);
  if (!id) id = `rep-${timestamp || i}-${Math.round(timeMs)}`;
  return {
    id,
    timestamp,
    timeMs: Math.min(24 * 60 * 60 * 1000, Math.round(timeMs)),
    penalty: cleanEnum(item.penalty, PENALTIES, 'none'),
    scramble: cleanText(item.scramble, MAX_TRAINER_SCRAMBLE_LENGTH),
  };
}

function cleanCrossRep(item, i, plusOne) {
  const base = cleanRepBase(item, i);
  if (!base) return null;
  const depth = Number(item.optimalDepth);
  const rep = {
    ...base,
    crossColor: cleanEnum(item.crossColor, CROSS_COLORS_SINGLE, 'white'),
    optimalDepth: Number.isFinite(depth) ? cleanInt(depth, 0, 20, 0) : 0,
    blind: Boolean(item.blind),
    blindRating: cleanEnum(item.blindRating, BLIND_RATINGS, ''),
  };
  if (plusOne) {
    rep.targetPair = cleanText(item.targetPair, 16) || 'auto';
    rep.pairName = cleanText(item.pairName, 40);
    rep.pairLanding = cleanText(item.pairLanding, 40);
    rep.crossMoves = cleanText(item.crossMoves, 120);
    rep.insertMoves = cleanText(item.insertMoves, 120);
  } else {
    rep.crossMoves = cleanText(item.crossMoves, 120);
  }
  return rep;
}

function cleanF2LRep(item, i) {
  const base = cleanRepBase(item, i);
  if (!base) return null;
  const caseId = cleanText(item.caseId, 16);
  if (!F2L_CASE_IDS.includes(caseId)) return null;
  const rep = {
    ...base,
    caseId,
    caseName: cleanText(item.caseName, 120),
    slot: cleanEnum(item.slot, ['FR', 'FL', 'BR', 'BL'], 'FR'),
    preAuf: cleanEnum(item.preAuf, F2L_AUFS.slice(0, 1).concat(F2L_AUFS.slice(2)), 'none'),
    rotateY: cleanEnum(item.rotateY, F2L_ROTATIONS.slice(0, 1).concat(F2L_ROTATIONS.slice(2)), 'none'),
    crossColor: cleanEnum(item.crossColor, CROSS_COLORS_SINGLE, 'white'),
    alg: cleanText(item.alg, 240),
    displayMode: cleanEnum(item.displayMode, DISPLAY_MODES, 'both'),
  };
  return rep;
}

function cleanReps(list, mode) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const rep = mode === 'f2l'
      ? cleanF2LRep(list[i], i)
      : cleanCrossRep(list[i], i, mode === 'crossPlus1');
    if (!rep || seen.has(rep.id)) continue;
    seen.add(rep.id);
    out.push(rep);
  }
  return out.length > MAX_TRAINER_REPS ? out.slice(-MAX_TRAINER_REPS) : out;
}

function effectiveTime(rep) {
  if (rep.penalty === 'DNF') return null;
  return rep.timeMs + (rep.penalty === '+2' ? 2000 : 0);
}

/** Rebuild per-case F2L aggregates (attempts, best, avg, lastTime, lastPracticed). */
export function computeF2LCaseStats(reps) {
  const acc = {};
  for (const rep of Array.isArray(reps) ? reps : []) {
    if (!rep || !F2L_CASE_IDS.includes(rep.caseId)) continue;
    const entry = acc[rep.caseId] || { attempts: 0, ok: 0, sum: 0, best: null, lastTime: 0, lastPracticed: 0 };
    entry.attempts++;
    const ms = rep.penalty === 'DNF' ? null : rep.timeMs + (rep.penalty === '+2' ? 2000 : 0);
    if (ms !== null) {
      entry.ok++;
      entry.sum += ms;
      if (entry.best === null || ms < entry.best) entry.best = ms;
      if (rep.timestamp >= entry.lastPracticed) {
        entry.lastPracticed = rep.timestamp;
        entry.lastTime = ms;
      }
    }
    acc[rep.caseId] = entry;
  }
  const out = {};
  for (const id of Object.keys(acc).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))) {
    const e = acc[id];
    out[id] = {
      attempts: e.attempts,
      best: e.best === null ? 0 : Math.round(e.best),
      avg: e.ok ? Math.round(e.sum / e.ok) : 0,
      lastTime: e.lastTime ? Math.round(e.lastTime) : 0,
      lastPracticed: e.lastPracticed || 0,
    };
  }
  return out;
}

/**
 * Lightweight per-case, per-slot mastery rebuilt from F2L reps.
 * Each slot entry tracks reps, clean (no penalty) / OK (non-DNF) counts,
 * best effective time and the average of the last up to five OK solves.
 */
export function computeF2LSlotStats(reps) {
  const acc = new Map();
  for (const rep of Array.isArray(reps) ? reps : []) {
    if (!rep || !F2L_CASE_IDS.includes(rep.caseId)) continue;
    const slot = F2L_SLOT_KEYS.includes(rep.slot) ? rep.slot : 'FR';
    let slots = acc.get(rep.caseId);
    if (!slots) {
      slots = new Map();
      acc.set(rep.caseId, slots);
    }
    const entry = slots.get(slot) || {
      reps: 0, clean: 0, ok: 0, best: null, recent: [],
    };
    entry.reps++;
    if (rep.penalty === 'none') entry.clean++;
    const ms = rep.penalty === 'DNF' ? null : rep.timeMs + (rep.penalty === '+2' ? 2000 : 0);
    if (ms !== null && Number.isFinite(ms)) {
      entry.ok++;
      if (entry.best === null || ms < entry.best) entry.best = ms;
      entry.recent.push(ms);
      if (entry.recent.length > 5) entry.recent.shift();
    }
    slots.set(slot, entry);
  }
  const out = {};
  const caseIds = [...acc.keys()].sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
  for (const id of caseIds) {
    const slots = acc.get(id);
    const row = {};
    for (const slot of F2L_SLOT_KEYS) {
      const entry = slots.get(slot);
      if (!entry) continue;
      const recentSum = entry.recent.reduce((sum, ms) => sum + ms, 0);
      row[slot] = {
        reps: entry.reps,
        clean: entry.clean,
        ok: entry.ok,
        best: entry.best === null ? 0 : Math.round(entry.best),
        recentAvg: entry.recent.length ? Math.round(recentSum / entry.recent.length) : 0,
      };
    }
    out[id] = row;
  }
  return out;
}

/**
 * Normalise a persisted trainer store. Missing settings are filled additively;
 * valid reps/case stats survive damaged neighbours and unknown fields.
 */
export function sanitizeTrainerStore(raw) {
  const clean = emptyTrainerStore();
  if (!isPlainObject(raw)) return clean;
  clean.settings = sanitizeTrainerSettings(raw.settings);
  const modes = isPlainObject(raw.modes) ? raw.modes : {};
  clean.modes.cross.reps = cleanReps(modes.cross && modes.cross.reps, 'cross');
  clean.modes.crossPlus1.reps = cleanReps(modes.crossPlus1 && modes.crossPlus1.reps, 'crossPlus1');
  clean.modes.f2l.reps = cleanReps(modes.f2l && modes.f2l.reps, 'f2l');
  clean.modes.f2l.caseStats = computeF2LCaseStats(clean.modes.f2l.reps);
  clean.modes.f2l.slotStats = computeF2LSlotStats(clean.modes.f2l.reps);
  return clean;
}

function bridge() {
  const b = globalThis.window && globalThis.window.cubesolver;
  return b && typeof b === 'object' ? b : null;
}

let trainerLoaded = false;
let trainerCached = null;
let trainerLoadPromise = null;
let trainerSaveChain = Promise.resolve();

export function trainerStoreHydrated() {
  return trainerLoaded;
}

function readFallback() {
  try {
    const raw = globalThis.localStorage?.getItem(FALLBACK_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Trainer localStorage read failed:', err);
    return null;
  }
}

function clearFallback() {
  try {
    globalThis.localStorage?.removeItem(FALLBACK_KEY);
  } catch {
    // Ignore unavailable local storage.
  }
}

async function readTrainerStore() {
  const b = bridge();
  if (b && typeof b.loadTrainerData === 'function') {
    let res;
    try {
      res = await b.loadTrainerData();
    } catch (err) {
      console.warn('Trainer IPC load failed:', err);
      return { store: emptyTrainerStore(), hydrated: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('Trainer IPC load failed:', res && res.error);
      return { store: emptyTrainerStore(), hydrated: false };
    }
    if (res.exists === false) {
      const legacy = readFallback();
      if (legacy) {
        const clean = sanitizeTrainerStore(legacy);
        try {
          const saved = await b.saveTrainerData(clean);
          if (saved && saved.ok !== false) clearFallback();
        } catch (err) {
          console.warn('Trainer migration save failed:', err);
        }
        return { store: clean, hydrated: true };
      }
      return { store: emptyTrainerStore(), hydrated: true };
    }
    clearFallback();
    return { store: sanitizeTrainerStore(res.trainer ?? res.data), hydrated: true };
  }
  return { store: sanitizeTrainerStore(readFallback()), hydrated: true };
}

export function loadTrainerStore() {
  if (trainerLoaded && trainerCached) return Promise.resolve(trainerCached);
  if (trainerLoadPromise) return trainerLoadPromise;
  trainerLoadPromise = readTrainerStore().then(({ store, hydrated }) => {
    trainerCached = store;
    if (hydrated) trainerLoaded = true;
    trainerLoadPromise = null;
    return trainerCached;
  }, (err) => {
    console.warn('Trainer load failed, using defaults:', err);
    trainerCached = emptyTrainerStore();
    trainerLoadPromise = null;
    return trainerCached;
  });
  return trainerLoadPromise;
}

/**
 * Persist the trainer store. Serialised, waits for initial hydration and
 * refuses to overwrite the real file with defaults before it has loaded.
 */
export function saveTrainerStore(store) {
  const clean = sanitizeTrainerStore(store);
  const run = async () => {
    if (trainerLoadPromise) {
      try { await trainerLoadPromise; } catch { /* load handles its own errors */ }
    }
    if (!trainerLoaded) {
      try { await loadTrainerStore(); } catch { /* stay unhydrated */ }
    }
    if (!trainerLoaded) {
      return { ok: false, error: 'Trainer data could not be loaded yet, so the change was not saved.' };
    }
    trainerCached = clean;
    const b = bridge();
    if (b && typeof b.saveTrainerData === 'function') {
      try {
        const res = await b.saveTrainerData(clean);
        if (!res || res.ok !== false) return { ok: true };
        console.warn('Trainer IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save trainer data.' };
      } catch (err) {
        console.warn('Trainer IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    try {
      if (!globalThis.localStorage) return { ok: false, error: 'Local storage is unavailable.' };
      globalThis.localStorage.setItem(FALLBACK_KEY, JSON.stringify(clean));
      return { ok: true };
    } catch (err) {
      console.warn('Trainer localStorage save failed:', err);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };
  trainerSaveChain = trainerSaveChain.then(run, run);
  return trainerSaveChain;
}

export function flushTrainerStore() {
  return trainerSaveChain.then(() => true, () => false);
}
