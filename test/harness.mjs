// Node test harness for the compiled Rust solver core (wasm32-unknown-unknown)
// and the atomic JSON storage contract mirrored from src-tauri/src/storage.rs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WASM_PATH = path.join(__dirname, '..', 'rust', 'target', 'wasm32-unknown-unknown', 'release', 'cubesolver_core.wasm');

export async function loadCore(wasmPath = WASM_PATH, opts = {}) {
  const bytes = fs.readFileSync(wasmPath);
  const module = await WebAssembly.compile(bytes);
  let fakeNow = 0;
  const now = () => {
    if (opts.deterministicTime) {
      fakeNow += 0.05;
      return fakeNow;
    }
    return performance.now();
  };
  const instance = await WebAssembly.instantiate(module, { env: { now_ms: now } });
  const ex = instance.exports;
  ex.alloc; // ensure present
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function callSolve(req) {
    const input = typeof req === 'string' ? req : JSON.stringify(req);
    const inBytes = enc.encode(input);
    const inPtr = ex.alloc(inBytes.length);
    if (!inPtr) throw new Error('alloc failed');
    new Uint8Array(ex.memory.buffer, inPtr, inBytes.length).set(inBytes);
    const t0 = performance.now();
    const packed = ex.solve(inPtr, inBytes.length);
    const t1 = performance.now();
    ex.free(inPtr, inBytes.length);
    const outPtr = Number(BigInt(packed) & 0xffffffffn);
    const outLen = Number(BigInt(packed) >> 32n);
    const outBytes = new Uint8Array(ex.memory.buffer, outPtr, outLen).slice();
    ex.free_result(outPtr, outLen);
    const wallMs = t1 - t0;
    return { json: JSON.parse(dec.decode(outBytes)), wallMs };
  }

  return { ex, callSolve, instance };
}

// ---------------------------------------------------------------------------
// Atomic JSON stores mirroring the Rust storage model.
//
// Used by persistence.test.mjs: exercises the same store keys, size limits,
// atomic temp-file rename and `<name>.bak` quarantine contract that
// src-tauri/src/storage.rs implements for the desktop app.
// ---------------------------------------------------------------------------

export const STORES = Object.freeze({
  libraryProgress: Object.freeze({ file: 'library-progress.json', maxBytes: 256 * 1024 }),
  settings: Object.freeze({ file: 'settings.json', maxBytes: 256 * 1024 }),
  preferences: Object.freeze({ file: 'preferences.json', maxBytes: 64 * 1024 }),
  timer: Object.freeze({ file: 'timer.json', maxBytes: 4 * 1024 * 1024 }),
  trainerData: Object.freeze({ file: 'trainerData.json', maxBytes: 4 * 1024 * 1024 }),
  uiState: Object.freeze({ file: 'ui-state.json', maxBytes: 64 * 1024 }),
  windowState: Object.freeze({ file: 'window-state.json', maxBytes: 16 * 1024 }),
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function errorText(err) {
  return err && err.message ? err.message : String(err);
}

export function createStorage(userDataDir) {
  if (typeof userDataDir !== 'string' || !userDataDir) {
    throw new TypeError('A userData directory is required.');
  }
  const dir = path.resolve(userDataDir);

  function fileFor(key) {
    const spec = STORES[key];
    if (!spec) throw new Error(`Unknown storage key: ${key}`);
    return path.join(dir, spec.file);
  }

  // Keep the bad file around for debugging instead of silently replacing it.
  // A plain rename fails on Windows when a previous backup exists, so copy and
  // unlink instead. If even that fails, leave the original untouched.
  function quarantine(file) {
    const backup = `${file}.bak`;
    try {
      fs.copyFileSync(file, backup);
      fs.unlinkSync(file);
      console.warn(`Preserved malformed ${path.basename(file)} as ${path.basename(backup)}.`);
      return backup;
    } catch (err) {
      console.warn(`Could not preserve malformed ${path.basename(file)}: ${errorText(err)}`);
      return null;
    }
  }

  function load(key) {
    const spec = STORES[key];
    if (!spec) return { ok: false, exists: false, data: null, error: `Unknown storage key: ${key}` };
    const file = fileFor(key);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return { ok: true, exists: false, data: null };
      }
      console.warn(`Could not read ${spec.file}: ${errorText(err)}`);
      return { ok: false, exists: false, data: null, error: errorText(err) };
    }

    try {
      const data = JSON.parse(text);
      if (!isPlainObject(data)) throw new Error('Stored JSON is not an object.');
      return { ok: true, exists: true, data };
    } catch (err) {
      const backup = quarantine(file);
      return {
        ok: true,
        exists: false,
        data: null,
        recovered: true,
        ...(backup ? { backup: path.basename(backup) } : {}),
      };
    }
  }

  function save(key, value) {
    const spec = STORES[key];
    if (!spec) return { ok: false, error: `Unknown storage key: ${key}` };
    if (!isPlainObject(value)) return { ok: false, error: 'Stored value must be a plain object.' };

    let json;
    try {
      json = JSON.stringify(value, null, 2);
    } catch (err) {
      return { ok: false, error: `Could not serialise data: ${errorText(err)}` };
    }
    if (Buffer.byteLength(json, 'utf8') > spec.maxBytes) {
      return { ok: false, error: 'Stored data is too large.' };
    }

    const file = fileFor(key);
    const tmp = `${file}.tmp`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tmp, json, 'utf8');
      fs.renameSync(tmp, file);
      return { ok: true };
    } catch (err) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // A stale temp file is harmless; the next save replaces it.
      }
      console.warn(`Could not save ${spec.file}: ${errorText(err)}`);
      return { ok: false, error: errorText(err) };
    }
  }

  return Object.freeze({
    dir,
    fileFor,
    load,
    save,
  });
}
