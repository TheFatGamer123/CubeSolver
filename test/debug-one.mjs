import { loadCore } from './harness.mjs';

const scramble = process.argv[2] ?? "F R U R' U' F'";
const req = { scramble, cross: process.argv[3] ?? 'auto', timeLimitMs: 4000 };
if (process.argv[4] === '2oll') req.twoLookOll = true;
if (process.argv[4] === '2pll') req.twoLookPll = true;
if (process.argv[4] === '2both') { req.twoLookOll = true; req.twoLookPll = true; }
const { ex, callSolve } = await loadCore();
try {
  const { json, wallMs } = callSolve(req);
  console.log('wall', wallMs.toFixed(0), 'ok', json.ok, 'error', json.error, 'elapsed', json.elapsedMs, 'plans', json.plans.length);
  if (json.layerInfo) console.log('layerInfo', JSON.stringify(json.layerInfo));
  if (json.crossTabs) for (const k of ['auto', 'white', 'yellow']) {
    const p = json.crossTabs[k];
    console.log(' tab', k, p ? `${p.moveCount} mv, ${p.estimatedSec.toFixed(2)}s, cross: ${p.stages[0].moves.join(' ')}` : 'null');
  }
  for (const p of json.plans.slice(0, 3)) {
    console.log(` plan ${p.crossColor}: ${p.moveCount} mv, est ${p.estimatedSec.toFixed(2)}s (exec ${p.execSec.toFixed(2)} + recog ${p.recognitionSec.toFixed(2)})`);
    for (const st of p.stages) console.log(`   [${st.type}] ${st.label} (${st.moveCount}) ${st.moves.join(' ')}`);
  }
} catch (e) {
  const packed = ex.last_panic();
  const p = Number(BigInt(packed) & 0xffffffffn);
  const l = Number(BigInt(packed) >> 32n);
  const msg = l ? new TextDecoder().decode(new Uint8Array(ex.memory.buffer, p, l).slice()) : '(no panic message)';
  console.log('PANIC:', msg);
}
