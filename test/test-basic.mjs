import { loadCore } from './harness.mjs';

const { ex, callSolve } = await loadCore();
console.log('ping(41) =', ex.ping(41));

const scrambles = [
  "R U R' U'",
  "F R U R' U' F'",
  "R U2 R' U' R U' R'",
  "D' R' D R U' R' D' R D",
];

for (const scramble of scrambles) {
  const { json, wallMs } = callSolve({ scramble, cross: 'auto', timeLimitMs: 4000 });
  if (!json.ok) {
    console.log('FAIL', scramble, json.error);
    continue;
  }
  const b = json.best;
  console.log(`\n=== ${scramble} ===`);
  console.log(`wall ${wallMs.toFixed(0)}ms, internal ${json.elapsedMs.toFixed(0)}ms, best: ${b.moveCount} moves, ${b.estimatedSec.toFixed(2)}s est (exec ${b.execSec.toFixed(2)} + recog ${b.recognitionSec.toFixed(2)}), cost ${b.moveCost.toFixed(2)}, cross=${b.crossColor}`);
  console.log('moves:', b.moves.join(' '));
  for (const st of b.stages) {
    console.log(`  [${st.type}] ${st.label} (${st.moveCount} moves, cost ${st.moveCost.toFixed(2)}, recog ${st.recognitionSec.toFixed(2)}): ${st.moves.join(' ')}`);
  }
  console.log(`plans: ${json.plans.length}; crossTabs: auto=${json.crossTabs.auto?.estimatedSec.toFixed(2)} white=${json.crossTabs.white?.estimatedSec.toFixed(2)} yellow=${json.crossTabs.yellow?.estimatedSec.toFixed(2)}`);
}
