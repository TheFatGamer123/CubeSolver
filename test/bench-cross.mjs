import { Cube, generateScramble, makeRng, formatAlg, EDGE_DEFS } from '../src/cube/engine.js';
import { solveCross } from '../src/solver/cross.js';
import { getCrossPdb, initTracked } from '../src/solver/tables.js';

const rng = makeRng(42);
let t0 = performance.now();
const pdb = getCrossPdb('U');
console.log('cross PDB U built in', (performance.now() - t0).toFixed(1), 'ms');
t0 = performance.now();
getCrossPdb('D');
console.log('cross PDB D built in', (performance.now() - t0).toFixed(1), 'ms');

const stats = [];
for (let trial = 0; trial < 30; trial++) {
  const scr = generateScramble(20, rng);
  const cube = new Cube().applyAlg(scr);
  const t = performance.now();
  const res = solveCross(cube, trial % 2 ? 'D' : 'U', { timeLimitMs: 500, extraDepth: 2 });
  const dt = performance.now() - t;
  stats.push(dt);
  // verify
  const test = cube.clone().applyAlg(res.best.moves);
  const p = getCrossPdb(res.targetFace);
  const tr = initTracked(test, res.targetFace);
  for (let i = 0; i < 4; i++) {
    if (tr.pos[i] !== p.goalPositions[i] || tr.ori[i] !== 0) throw new Error('invalid cross solution');
  }
  if (trial < 8) {
    console.log(scr);
    console.log(' ->', formatAlg(res.best.moves), 'cost', res.best.cost.toFixed(2), 'moves', res.best.moveCount,
      'opt', res.optimalDepth, 'nodes', res.nodes, 'ms', dt.toFixed(1), 'alts', res.solutions.length,
      'timedOut', res.timedOut, 'solCosts', res.solutions.slice(0, 5).map(s => s.cost.toFixed(2)).join(','));
  }
}
console.log('avg ms', (stats.reduce((a, b) => a + b, 0) / stats.length).toFixed(1), 'max', Math.max(...stats).toFixed(1));
