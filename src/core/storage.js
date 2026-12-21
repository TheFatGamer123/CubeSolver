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
const MAX_TIMER_SESSIONS = 500;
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
  const start = Math.max(0, list.length - MAX_TIMER_SESSIONS);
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
