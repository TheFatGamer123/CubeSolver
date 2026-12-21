// Persistent storage for the algorithm library (learned cases, custom algs and
// timer sessions).
//
// In Electron this goes through the preload bridge and the main process writes
// library-progress.json under app.getPath('userData'). The renderer never
// touches the filesystem and never treats localStorage as a second store: the
// old localStorage key is only read once to migrate data from older builds. In
// a plain browser (no Electron bridge) the same shape still falls back to
// localStorage so the library keeps working offline.

const FALLBACK_KEY = 'cubesolver.library.progress.v1';
const SCHEMA_VERSION = 2;
const STAGES = ['f2l', 'oll', 'pll'];
const MAX_CUSTOM_ALGS = 8;
const MAX_ALG_LENGTH = 400;
const MAX_LEGACY_TIMER_SESSIONS = 500;
const MAX_TIMER_SESSION_CHARS = 16 * 1024;

export function emptyLibraryProgress() {
  return {
    version: SCHEMA_VERSION,
    learned: { f2l: [], oll: [], pll: [] },
    customAlgs: {},
    timerSessions: [],
  };
}

function cleanAlgList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const text = String(item ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > MAX_ALG_LENGTH || out.includes(text)) continue;
    out.push(text);
    if (out.length >= MAX_CUSTOM_ALGS) break;
  }
  return out;
}

function cleanTimerSessions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const start = Math.max(0, list.length - MAX_LEGACY_TIMER_SESSIONS);
  for (let i = start; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    try {
      const text = JSON.stringify(item);
      if (!text || text.length > MAX_TIMER_SESSION_CHARS) continue;
      out.push(JSON.parse(text));
    } catch {
      // Skip values that cannot be stored as JSON.
    }
  }
  return out;
}

// Case IDs are the stable catalogue strings ('F2L 1', 'OLL 27', 'Aa', ...)
// rather than array positions, so catalog reordering or app updates never move
// a learned mark to a different case. Unknown fields in newer schema versions
// are ignored additively instead of resetting the known progress.
export function sanitizeLibraryProgress(raw) {
  const clean = emptyLibraryProgress();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  if (raw.learned && typeof raw.learned === 'object' && !Array.isArray(raw.learned)) {
    for (const stage of STAGES) {
      const list = raw.learned[stage];
      if (!Array.isArray(list)) continue;
      const seen = new Set();
      for (const id of list) {
        const text = String(id ?? '').trim();
        if (!text || text.length > 40 || seen.has(text)) continue;
        seen.add(text);
        clean.learned[stage].push(text);
      }
    }
  }
  if (raw.customAlgs && typeof raw.customAlgs === 'object' && !Array.isArray(raw.customAlgs)) {
    for (const [id, list] of Object.entries(raw.customAlgs)) {
      if (!id || id.length > 40) continue;
      const algs = cleanAlgList(list);
      if (algs.length) clean.customAlgs[id] = algs;
    }
  }
  clean.timerSessions = cleanTimerSessions(raw.timerSessions);
  return clean;
}

function bridge() {
  const b = globalThis.window && globalThis.window.cubesolver;
  return b && typeof b === 'object' ? b : null;
}

function readLegacyProgress() {
  try {
    const raw = globalThis.localStorage?.getItem(FALLBACK_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Legacy library progress localStorage read failed:', err);
    return null;
  }
}

function clearLegacyProgress() {
  try {
    globalThis.localStorage?.removeItem(FALLBACK_KEY);
  } catch {
    // A locked-down localStorage is allowed to refuse cleanup.
  }
}

export async function loadLibraryProgress() {
  const b = bridge();
  if (b && typeof b.loadLibraryProgress === 'function') {
    let res;
    try {
      res = await b.loadLibraryProgress();
    } catch (err) {
      throw new Error(`Could not read library progress: ${err && err.message ? err.message : err}`);
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      throw new Error((res && res.error) || 'Could not read library progress.');
    }
    if (res.exists === false) {
      // First run of the userData file: adopt an older localStorage value
      // once, save it atomically, and only then remove the legacy key.
      const legacy = readLegacyProgress();
      if (legacy) {
        const clean = sanitizeLibraryProgress(legacy);
        try {
          const saved = await b.saveLibraryProgress(clean);
          if (saved && saved.ok !== false) clearLegacyProgress();
        } catch (err) {
          console.warn('Could not migrate legacy library progress:', err);
        }
        return clean;
      }
      return emptyLibraryProgress();
    }
    // The userData file is authoritative; drop any stale legacy copy so a
    // later missing-file state cannot resurrect old progress.
    clearLegacyProgress();
    return sanitizeLibraryProgress(res.progress ?? res.data ?? null);
  }

  // Plain browser fallback (no Electron preload bridge).
  return sanitizeLibraryProgress(readLegacyProgress());
}

export async function saveLibraryProgress(progress) {
  const clean = sanitizeLibraryProgress(progress);
  const b = bridge();
  if (b && typeof b.saveLibraryProgress === 'function') {
    try {
      const res = await b.saveLibraryProgress(clean);
      if (!res || res.ok !== false) return true;
      console.warn('Library progress IPC save failed:', res && res.error);
    } catch (err) {
      console.warn('Library progress IPC save failed:', err);
    }
    // Never silently write a second copy to localStorage in Electron: a
    // failed userData save must surface as a failure, not fork the data.
    return false;
  }
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(FALLBACK_KEY, JSON.stringify(clean));
    return true;
  } catch (err) {
    console.warn('Library progress localStorage save failed:', err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Speedcubing timer store (sessions, solves and timer settings)
//
// Stored separately from algorithm-library progress in timer.json under
// app.getPath('userData') so a large solve history can never affect (or be
// overwritten by) learned cases and custom algorithms.
// ---------------------------------------------------------------------------
const TIMER_FALLBACK_KEY = 'cubesolver.timer.v1';
export const TIMER_STORE_VERSION = 1;
export const MAX_TIMER_SESSIONS = 20;
export const MAX_SOLVES_PER_SESSION = 2000;
export const MAX_TIMER_SCRAMBLE_LENGTH = 400;
export const MAX_TIMER_COMMENT_LENGTH = 1000;
const TIMER_PENALTIES = ['none', '+2', 'DNF'];

export const DEFAULT_TIMER_SETTINGS = Object.freeze({
  inspection: false,
  holdDelayMs: 300,
  hideTime: false,
  audioAlerts: true,
});

export function defaultTimerSettings() {
  return { ...DEFAULT_TIMER_SETTINGS };
}

export function emptyTimerStore() {
  return {
    version: TIMER_STORE_VERSION,
    settings: defaultTimerSettings(),
    activeSessionId: 'session-1',
    sessions: [{ id: 'session-1', name: 'Session 1', createdAt: 0, solves: [] }],
  };
}

function cleanTimerText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanTimerComment(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_TIMER_COMMENT_LENGTH);
}

function cleanTimerSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const delay = Number(src.holdDelayMs);
  const holdDelayMs = Number.isFinite(delay) ? Math.min(2000, Math.max(50, Math.round(delay))) : DEFAULT_TIMER_SETTINGS.holdDelayMs;
  return {
    inspection: src.inspection === undefined ? DEFAULT_TIMER_SETTINGS.inspection : Boolean(src.inspection),
    holdDelayMs,
    hideTime: src.hideTime === undefined ? DEFAULT_TIMER_SETTINGS.hideTime : Boolean(src.hideTime),
    audioAlerts: src.audioAlerts === undefined ? DEFAULT_TIMER_SETTINGS.audioAlerts : Boolean(src.audioAlerts),
  };
}

function cleanTimerSolves(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const timeMs = Number(item.timeMs);
    if (!Number.isFinite(timeMs) || timeMs < 0) continue;
    const rawStamp = Number(item.timestamp);
    const timestamp = Number.isFinite(rawStamp) && rawStamp > 0 ? Math.round(rawStamp) : 0;
    let id = cleanTimerText(item.id, 64);
    if (!id) id = `solve-${timestamp || i}-${Math.round(timeMs)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      timeMs: Math.min(24 * 60 * 60 * 1000, Math.round(timeMs)),
      penalty: TIMER_PENALTIES.includes(item.penalty) ? item.penalty : 'none',
      scramble: cleanTimerText(item.scramble, MAX_TIMER_SCRAMBLE_LENGTH),
      timestamp,
      comment: cleanTimerComment(item.comment),
    });
  }
  return out.length > MAX_SOLVES_PER_SESSION ? out.slice(-MAX_SOLVES_PER_SESSION) : out;
}

/**
 * Normalise a persisted timer store. Unknown fields are ignored additively;
 * junk solves/sessions are dropped rather than resetting valid data; the store
 * always contains at least one session so the timer UI has somewhere to record.
 */
export function sanitizeTimerStore(raw) {
  const clean = emptyTimerStore();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  clean.settings = cleanTimerSettings(raw.settings);
  const sessions = [];
  const seenSessionIds = new Set();
  if (Array.isArray(raw.sessions)) {
    for (const item of raw.sessions) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      let id = cleanTimerText(item.id, 64);
      if (!id || seenSessionIds.has(id)) {
        let n = sessions.length + 1;
        do { id = `session-${n++}`; } while (seenSessionIds.has(id));
      }
      seenSessionIds.add(id);
      const createdAt = Number(item.createdAt);
      sessions.push({
        id,
        name: cleanTimerText(item.name, 60) || `Session ${sessions.length + 1}`,
        createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : 0,
        solves: cleanTimerSolves(item.solves),
      });
    }
  }
  const trimmed = sessions.length > MAX_TIMER_SESSIONS ? sessions.slice(-MAX_TIMER_SESSIONS) : sessions;
  if (!trimmed.length) return clean;
  clean.sessions = trimmed;
  const active = cleanTimerText(raw.activeSessionId, 64);
  clean.activeSessionId = trimmed.some((s) => s.id === active) ? active : trimmed[0].id;
  return clean;
}

let timerLoaded = false;
let timerCached = null;
let timerLoadPromise = null;
let timerSaveChain = Promise.resolve();

export function timerStoreHydrated() {
  return timerLoaded;
}

function readLegacyTimer() {
  try {
    const raw = globalThis.localStorage?.getItem(TIMER_FALLBACK_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Legacy timer localStorage read failed:', err);
    return null;
  }
}

function clearLegacyTimer() {
  try {
    globalThis.localStorage?.removeItem(TIMER_FALLBACK_KEY);
  } catch {
    // Ignore unavailable local storage.
  }
}

async function readTimerStore() {
  const b = bridge();
  if (b && typeof b.loadTimerData === 'function') {
    let res;
    try {
      res = await b.loadTimerData();
    } catch (err) {
      console.warn('Timer IPC load failed:', err);
      return { store: emptyTimerStore(), hydrated: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('Timer IPC load failed:', res && res.error);
      return { store: emptyTimerStore(), hydrated: false };
    }
    if (res.exists === false) {
      // First run of timer.json: adopt an earlier localStorage value once.
      const legacy = readLegacyTimer();
      if (legacy) {
        const clean = sanitizeTimerStore(legacy);
        try {
          const saved = await b.saveTimerData(clean);
          if (saved && saved.ok !== false) clearLegacyTimer();
          else console.warn('Timer migration save failed:', saved && saved.error);
        } catch (err) {
          console.warn('Timer migration save failed:', err);
        }
        return { store: clean, hydrated: true };
      }
      return { store: emptyTimerStore(), hydrated: true };
    }
    clearLegacyTimer();
    return { store: sanitizeTimerStore(res.timer ?? res.data), hydrated: true };
  }
  return { store: sanitizeTimerStore(readLegacyTimer()), hydrated: true };
}

export function loadTimerStore() {
  if (timerLoaded && timerCached) return Promise.resolve(timerCached);
  if (timerLoadPromise) return timerLoadPromise;
  timerLoadPromise = readTimerStore().then(({ store, hydrated }) => {
    timerCached = store;
    if (hydrated) timerLoaded = true;
    timerLoadPromise = null;
    return timerCached;
  }, (err) => {
    console.warn('Timer load failed, using defaults:', err);
    timerCached = emptyTimerStore();
    timerLoadPromise = null;
    return timerCached;
  });
  return timerLoadPromise;
}

/**
 * Persist the timer store. Saves are serialised, wait for the initial read and
 * refuse to write until hydration succeeded, so an empty default store can
 * never overwrite timer.json. Resolves to `{ ok, error? }` and never throws.
 */
export function saveTimerStore(store) {
  const clean = sanitizeTimerStore(store);
  const run = async () => {
    if (timerLoadPromise) {
      try { await timerLoadPromise; } catch { /* load handles its own errors */ }
    }
    if (!timerLoaded && !(bridge() && typeof bridge().loadTimerData === 'function')) {
      try { await loadTimerStore(); } catch { /* fall back to browser storage */ }
    }
    if (!timerLoaded) {
      try { await loadTimerStore(); } catch { /* stay unhydrated */ }
    }
    if (!timerLoaded) {
      return { ok: false, error: 'Timer data could not be loaded yet, so the change was not saved.' };
    }
    timerCached = clean;
    const b = bridge();
    if (b && typeof b.saveTimerData === 'function') {
      try {
        const res = await b.saveTimerData(clean);
        if (!res || res.ok !== false) return { ok: true };
        console.warn('Timer IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save timer data.' };
      } catch (err) {
        console.warn('Timer IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    try {
      if (!globalThis.localStorage) return { ok: false, error: 'Local storage is unavailable.' };
      globalThis.localStorage.setItem(TIMER_FALLBACK_KEY, JSON.stringify(clean));
      return { ok: true };
    } catch (err) {
      console.warn('Timer localStorage save failed:', err);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };
  timerSaveChain = timerSaveChain.then(run, run);
  return timerSaveChain;
}

export function flushTimerStore() {
  return timerSaveChain.then(() => true, () => false);
}
