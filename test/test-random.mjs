import { loadCore } from './harness.mjs';
import { validateResponse } from './validate.mjs';
import { generateScramble, makeRng, invertAlg, formatAlg, parseAlg } from '../src/cube/engine.js';

const args = process.argv.slice(2);
const mode = args[0] ?? 'random';
const { ex, callSolve } = await loadCore();

function randomScramble(seed, len = 22) {
  return generateScramble(len, makeRng(seed));
}

const count = Number(args[1] ?? 6);
const reqExtra = {};
const KEYMAP = {
  beam: 'beamWidth', time: 'timeLimitMs', pc: 'pairCandidates', ped: 'pairExtraDepth', ced: 'crossExtraDepth',
  ctime: 'crossTimeMs', ptime: 'pairTimeMs', cc: 'crossCandidates',
};
for (const a of args.slice(2)) {
  if (a === '2oll') reqExtra.twoLookOll = true;
  else if (a === '2pll') reqExtra.twoLookPll = true;
  else if (a === '2both') { reqExtra.twoLookOll = true; reqExtra.twoLookPll = true; }
  else if (a.startsWith('beam=')) reqExtra.beamWidth = Number(a.slice(5));
  else if (a.startsWith('time=')) reqExtra.timeLimitMs = Number(a.slice(5));
  else if (a.includes('=')) {
    const [k, v] = a.split('=');
    if (KEYMAP[k]) reqExtra[KEYMAP[k]] = Number(v);
  }
}
let totalWall = 0, totalInt = 0, fail = 0, allErrors = 0;
for (let i = 0; i < count; i++) {
  const scramble = randomScramble(1000 + i * 17, 22);
  const { json, wallMs } = callSolve({ scramble, cross: 'auto', ...reqExtra });
  totalWall += wallMs; totalInt += json.elapsedMs || 0;
  const errors = validateResponse(scramble, json);
  allErrors += errors.length; if (errors.length) fail++;
  const b = json.best;
  if (b) {
    const pairs = b.stages.filter((s) => s.type === 'f2l');
    console.log(`#${i} wall ${wallMs.toFixed(0)}ms int ${(json.elapsedMs || 0).toFixed(0)}ms | best ${b.moveCount}mv ${b.estimatedSec.toFixed(2)}s cross=${b.crossColor} ${b.crossColor[0]} | cross ${b.stages[0].moveCount}mv | f2l ${pairs.map((p) => p.caseId.replace('F2L ', '') + ':' + p.moveCount).join(' ')} | ${b.stages.filter((s) => s.type === 'oll' || s.type === 'pll').map((s) => s.label + ':' + s.moveCount).join(' + ')} | tabs a/w/y=${['auto', 'white', 'yellow'].map((k) => json.crossTabs[k]?.estimatedSec.toFixed(2) ?? 'x').join('/')} | plans ${json.plans.length}`);
  } else console.log(`#${i} FAIL no best: ${json.error} (wall ${wallMs.toFixed(0)}ms)`);
  if (errors.length) console.log('   ERRORS:', errors.slice(0, 6));
}
console.log(`\nSummary: ${count} scrambles, ${fail} with errors (${allErrors} errors), avg wall ${(totalWall / count).toFixed(0)}ms, avg internal ${(totalInt / count).toFixed(0)}ms`);
