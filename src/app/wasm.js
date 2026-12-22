// Loads the embedded Rust solver core (WebAssembly) and wraps its tiny C ABI.
// The wasm bytes are inlined into the bundle as base64 (see build.mjs), so the
// app works from file:// with no network requests.
let corePromise = null;

export function loadCore() {
  if (corePromise) return corePromise;
  corePromise = (async () => {
    const b64 = __WASM_BASE64__; // injected by esbuild
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const { instance } = await WebAssembly.instantiate(bytes, {
      env: { now_ms: () => performance.now() },
    });
    return makeCore(instance.exports);
  })();
  return corePromise;
}

function readPanic(ex, dec) {
  const pk = ex.last_panic();
  const p = Number(BigInt.asUintN(32, pk));
  const l = Number(BigInt.asUintN(64, pk) >> 32n);
  if (!p || !l) return '';
  return dec.decode(new Uint8Array(ex.memory.buffer, p, l));
}

function makeCore(ex) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  return {
    solve(req) {
      const inBytes = enc.encode(JSON.stringify(req));
      const inPtr = ex.alloc(inBytes.length);
      if (!inPtr) throw new Error('Solver core could not allocate memory for the request.');
      new Uint8Array(ex.memory.buffer, inPtr, inBytes.length).set(inBytes);
      let packed;
      try {
        packed = ex.solve(inPtr, inBytes.length);
      } catch (e) {
        let msg = '';
        try {
          msg = readPanic(ex, dec);
        } catch {
          /* ignore */
        }
        throw new Error('Solver core failed' + (msg ? `: ${msg}` : ` (${e && e.message ? e.message : e})`));
      } finally {
        ex.free(inPtr, inBytes.length);
      }
      const outPtr = Number(BigInt.asUintN(32, packed));
      const outLen = Number(BigInt.asUintN(64, packed) >> 32n);
      const outBytes = new Uint8Array(ex.memory.buffer, outPtr, outLen).slice();
      ex.free_result(outPtr, outLen);
      return JSON.parse(dec.decode(outBytes));
    },
    warm() {
      ex.warmup();
    },
  };
}
