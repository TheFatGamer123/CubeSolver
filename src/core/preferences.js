// Small app-level preferences (library hover preview, cube style, reduced
// motion, PLL diagram mode, Timer Déjà vu rematches and auto-new scramble).
//
// In the desktop app the renderer goes through the Tauri bridge and the Rust
// side writes preferences.json under the CubeSolver data folder with a
// write-to-temp + rename so a crash cannot leave a half-written file. The old
// localStorage key is only read once for migration; it is never used as a
// second store. In a plain browser (no bridge) localStorage remains the
// fallback. `preferencesLoaded()` reports whether the userData read (or
// migration) actually succeeded, so an empty default state can never overwrite
// the stored file.

const FALLBACK_KEY = 'cubesolver.preferences.v1';

export const DEFAULT_PREFERENCES = {
  version: 1,
  libraryPreview: {
    enabled: true,
    // 'tilt' = cursor-reactive 3D popout (look-at / cursor tilt);
    // 'static' = fixed three-quarter view. Reduced motion keeps it static.
    motion: 'tilt',
  },
  // 'stickered' = black plastic body with inset rounded stickers;
  // 'stickerless' = flush coloured plastic tiles with narrow dark seams.
  cubeStyle: 'stickered',
  reduceMotion: false,
  // PLL diagram style: 'blocks' = block/bar/headlight outlines only,
  // 'both' = outlines + soft arrows, 'arrows' = classic arrows.
  pllIconMode: 'blocks',
  // Timer-only throwback: occasionally bring back an old Timer scramble as a
  // Déjà vu rematch. Off keeps every scramble a fresh random WCA scramble.
  dejaVuScrambles: true,
  // Load the next scramble as soon as a solve is saved so it is ready for the
  // next Space press. Never advances on Escape/cancel.
  autoNewScramble: true,
};

export function defaultPreferences() {
  return sanitizePreferences(DEFAULT_PREFERENCES);
}

export function sanitizePreferences(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const preview = src.libraryPreview && typeof src.libraryPreview === 'object' && !Array.isArray(src.libraryPreview)
    ? src.libraryPreview
    : {};
  return {
    version: 1,
    libraryPreview: {
      enabled: preview.enabled === undefined ? DEFAULT_PREFERENCES.libraryPreview.enabled : Boolean(preview.enabled),
      // Legacy 'rotate' (the old autonomous sway) maps to cursor tilt so an
      // existing saved preference gets the intended interactive motion.
      motion: preview.motion === 'static' ? 'static' : 'tilt',
    },
    cubeStyle: src.cubeStyle === 'stickerless' ? 'stickerless' : 'stickered',
    reduceMotion: src.reduceMotion === true,
    pllIconMode: ['blocks', 'both', 'arrows'].includes(src.pllIconMode) ? src.pllIconMode : DEFAULT_PREFERENCES.pllIconMode,
    dejaVuScrambles: src.dejaVuScrambles === undefined
      ? DEFAULT_PREFERENCES.dejaVuScrambles
      : Boolean(src.dejaVuScrambles),
    autoNewScramble: src.autoNewScramble === undefined
      ? DEFAULT_PREFERENCES.autoNewScramble
      : Boolean(src.autoNewScramble),
  };
}

let loaded = false;
let cached = null;
let loadPromise = null;
let saveChain = Promise.resolve();

export function preferencesLoaded() {
  return loaded;
}

/** Alias used by callers that guard writes until the stored file is read. */
export function isLoaded() {
  return loaded;
}

function bridge() {
  const b = globalThis.window && globalThis.window.cubesolver;
  return b && typeof b === 'object' ? b : null;
}

function readLegacyPreferences() {
  try {
    const raw = globalThis.localStorage?.getItem(FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    console.warn('Legacy preferences localStorage read failed:', err);
    return null;
  }
}

function clearLegacyPreferences() {
  try {
    globalThis.localStorage?.removeItem(FALLBACK_KEY);
  } catch {
    // Ignore unavailable local storage.
  }
}

function writeLegacyPreferences(preferences) {
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(FALLBACK_KEY, JSON.stringify(preferences));
    return true;
  } catch (err) {
    console.warn('Preferences localStorage save failed:', err);
    return false;
  }
}

async function readPreferences() {
  const b = bridge();
  if (b && typeof b.loadPreferences === 'function') {
    let res;
    try {
      res = await b.loadPreferences();
    } catch (err) {
      console.warn('Preferences IPC load failed:', err);
      return { preferences: defaultPreferences(), hydrated: false };
    }
    if (!res || typeof res !== 'object' || res.ok === false) {
      console.warn('Preferences IPC load failed:', res && res.error);
      return { preferences: defaultPreferences(), hydrated: false };
    }
    if (res.exists === false) {
      // First run of the stored file: adopt any earlier localStorage value
      // once, persist it, and only then drop the legacy key.
      const legacy = readLegacyPreferences();
      if (legacy) {
        const clean = sanitizePreferences(legacy);
        try {
          const saved = await b.savePreferences(clean);
          if (saved && saved.ok !== false) clearLegacyPreferences();
          else console.warn('Preferences migration save failed:', saved && saved.error);
        } catch (err) {
          console.warn('Preferences migration save failed:', err);
        }
        return { preferences: clean, hydrated: true };
      }
      return { preferences: defaultPreferences(), hydrated: true };
    }
    // The stored file is authoritative; remove any stale legacy copy.
    clearLegacyPreferences();
    return { preferences: sanitizePreferences(res.preferences ?? res.data), hydrated: true };
  }

  // Plain browser fallback (no Tauri bridge).
  return { preferences: sanitizePreferences(readLegacyPreferences()), hydrated: true };
}

export function loadPreferences() {
  if (loaded && cached) return Promise.resolve(cached);
  if (loadPromise) return loadPromise;
  loadPromise = readPreferences().then(({ preferences, hydrated }) => {
    cached = preferences;
    if (hydrated) loaded = true;
    loadPromise = null;
    return cached;
  }, (err) => {
    // readPreferences normally handles its own errors; keep the module usable
    // and unhydrated if anything unexpected rejects.
    console.warn('Preferences load failed, using defaults:', err);
    cached = defaultPreferences();
    loadPromise = null;
    return cached;
  });
  return loadPromise;
}

/**
 * Persist preferences. Saves are serialised so two rapid changes cannot land
 * out of order, and an in-flight initial read finishes first. Writes are
 * refused until hydration succeeded, so defaults can never overwrite the file.
 * The resolved value is `{ ok, error? }` and never throws.
 */
export function savePreferences(preferences) {
  const clean = sanitizePreferences(preferences);
  const run = async () => {
    if (loadPromise) {
      try { await loadPromise; } catch { /* load handles its own errors */ }
    }
    if (!loaded && !(bridge() && typeof bridge().loadPreferences === 'function')) {
      try { await loadPreferences(); } catch { /* fall back to browser storage */ }
    }
    if (!loaded) {
      // Retry the read once; if it still fails, never write a default-shaped
      // value over a file we could not read.
      try { await loadPreferences(); } catch { /* stay unhydrated */ }
    }
    if (!loaded) {
      return { ok: false, error: 'Preferences could not be loaded yet, so the change was not saved.' };
    }
    cached = clean;
    const b = bridge();
    if (b && typeof b.savePreferences === 'function') {
      try {
        const res = await b.savePreferences(clean);
        if (!res || res.ok !== false) return { ok: true };
        console.warn('Preferences IPC save failed:', res.error);
        return { ok: false, error: res.error || 'Could not save preferences.' };
      } catch (err) {
        console.warn('Preferences IPC save failed:', err);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return writeLegacyPreferences(clean)
      ? { ok: true }
      : { ok: false, error: 'Local storage is unavailable.' };
  };
  saveChain = saveChain.then(run, run);
  return saveChain;
}

/** Wait for queued preference writes before quitting for an update. */
export function flushPreferences() {
  return saveChain.then(() => true, () => false);
}
