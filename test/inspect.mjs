import { loadCore } from './harness.mjs';
import { generateScramble, makeRng } from '../src/cube/engine.js';

const scramble = generateScramble(22, makeRng(1234));
const { callSolve } = await loadCore();
const { json } = callSolve({ scramble, cross: process.argv[2] ?? 'auto' });
const j = json;
const size = (o) => JSON.stringify(o).length;
console.log('scramble', scramble, '| top-level size', size(j), 'keys', Object.keys(j));
console.log('ok', j.ok, 'elapsedMs', j.elapsedMs, 'options', JSON.stringify(j.options));
console.log('scrambleFacelets', j.scrambleFacelets);
console.log('plans', j.plans.length, 'size plans', size(j.plans), 'best size', size(j.best));
console.log('crossTabs keys/sizes', Object.fromEntries(Object.entries(j.crossTabs).map(([k, v]) => [k, v ? size(v) : null])));
console.log('layerInfo', JSON.stringify(j.layerInfo, null, 1).slice(0, 1500));
const p = j.best;
console.log('best keys', Object.keys(p));
for (const k of Object.keys(p)) {
  if (k === 'states') { console.log('states', p.states.length, 'first', JSON.stringify(p.states[0]), 'sample', JSON.stringify(p.states[3])); continue; }
  if (k === 'stages') { console.log('stages:'); for (const st of p.stages) { const { moves, ...rest } = st; console.log('  ', JSON.stringify(rest).slice(0, 700), '\n     moves:', moves.join(' ')); } continue; }
  console.log(k, '=', JSON.stringify(p[k]).slice(0, 400));
}
console.log('attribution', JSON.stringify(j.attribution));
