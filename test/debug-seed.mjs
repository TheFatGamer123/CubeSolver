import { loadCore } from './harness.mjs';
import { generateScramble, makeRng } from '../src/cube/engine.js';

const seed = Number(process.argv[2] ?? 1000);
const extra = {};
for (const a of process.argv.slice(3)) {
  const [k, v] = a.split('=');
  if (k === '2oll') extra.twoLookOll = true;
  else if (k === '2pll') extra.twoLookPll = true;
  else extra[k] = isNaN(Number(v)) ? v : Number(v);
}
const scramble = generateScramble(22, makeRng(seed));
console.log('scramble:', scramble);
const { callSolve } = await loadCore();
const { json, wallMs } = callSolve({ scramble, cross: 'auto', ...extra });
console.log('wall', wallMs.toFixed(0), 'ms; elapsed', json.elapsedMs, 'plans', json.plans.length, 'error', json.error);
for (const k of ['white', 'yellow']) console.log(k, 'debug:', json.layerInfo[k].debug);
for (const k of ['auto', 'white', 'yellow']) {
  const p = json.crossTabs[k];
  if (!p) { console.log(' tab', k, 'null'); continue; }
  console.log(` tab ${k}: ${p.moveCount}mv est ${p.estimatedSec.toFixed(2)}s (exec ${p.execSec.toFixed(2)} + recog ${p.recognitionSec.toFixed(2)}) cost ${p.moveCost.toFixed(2)} cross=${p.crossColor}`);
  if (k === 'auto') {
    for (const st of p.stages) console.log(`   [${st.type}] ${st.label} (${st.moveCount}mv, cost ${st.moveCost.toFixed(2)}, recog ${st.recognitionSec.toFixed(2)}) ${st.moves.join(' ')}`);
  }
}
