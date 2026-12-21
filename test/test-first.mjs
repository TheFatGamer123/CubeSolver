import { loadCore } from './harness.mjs';

const { ex, callSolve } = await loadCore();
try {
  const r = callSolve({ scramble: "R U R' U'", cross: 'auto', timeLimitMs: 4000 });
  console.log('ok', r.json.ok, r.json.error || '', r.wallMs.toFixed(0) + 'ms');
  if (r.json.ok) console.log(JSON.stringify(r.json.best.stages.map(s => s.label + ': ' + s.moves.join(' '))));
} catch (e) {
  const packed = ex.last_panic();
  const p = Number(BigInt(packed) & 0xffffffffn);
  const l = Number(BigInt(packed) >> 32n);
  const msg = l ? new TextDecoder().decode(new Uint8Array(ex.memory.buffer, p, l).slice()) : '(no panic message)';
  console.log('PANIC:', msg);
}
