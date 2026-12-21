// Node harness for the compiled Rust solver core (wasm32-unknown-unknown).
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
