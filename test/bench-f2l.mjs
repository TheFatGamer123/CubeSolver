import { Cube, generateScramble, makeRng, formatAlg, CORNER_DEFS, EDGE_DEFS } from '../src/cube/engine.js';
import { solveCross } from '../src/solver/cross.js';
import { solvePair, solvePairFull, SLOT_NAMES, SLOT_MOVESETS } from '../src/solver/f2l.js';
import { initTracked, getPairPdb, getCrossPdb } from '../src/solver/tables.js';
import { scoreMoves } from '../src/solver/cost.js';

const rng = makeRng(777);
const N = Number(process.argv[2] ?? 15);
let solvedCount = 0;
let totalMs = 0;
const pairStats = [];

function f2lDone(cube, target) {
  const tr = initTracked(cube, target);
  const pdb = getCrossPdb(target);
  for (let i = 0; i < 4; i++) {
    if (tr.pos[i] !== pdb.goalPositions[i] || tr.ori[i] !== 0) return false;
    if (tr.pos[4 + i] !== 8 + i || tr.ori[4 + i] !== 0) return false;
    if (tr.pos[8 + i] !== 4 + i || tr.ori[8 + i] !== 0) return false;
  }
  return true;
}

for (let trial = 0; trial < N; trial++) {
  const target = trial % 2 ? 'D' : 'U';
  const scr = generateScramble(20, rng);
  let cube = new Cube().applyAlg(scr);
  const t0 = performance.now();
  const cross = solveCross(cube, target, { timeLimitMs: 150, extraDepth: 2 });
  cube.applyAlg(cross.best.moves);

  const solved = [];
  const order = [];
  let fail = null;
  let f2lMoves = 0;
  let f2lCost = 0;
  for (let step = 0; step < 4; step++) {
    const tracked = initTracked(cube, target);
    const candidates = [];
    for (let slot = 0; slot < 4; slot++) {
      if (solved.includes(slot)) continue;
      let res = solvePair(tracked, target, slot, solved, { timeLimitMs: 800, extraDepth: 6 });
      if (!res.ok) {
        const full = solvePairFull(tracked, target, slot, solved, { timeLimitMs: 1500, extraDepth: 6 });
        if (full.ok) res = full;
      }
      candidates.push(res);
    }
    const ok = candidates.filter((r) => r.ok).sort((a, b) => a.best.cost - b.best.cost);
    if (!ok.length) {
      fail = 'no pair solvable: ' + candidates.map((r) => `${SLOT_NAMES[r.slot]}:${r.reason}`).join(', ');
      break;
    }
    const chosen = ok[0];
    pairStats.push({ nodes: chosen.nodes, ms: 0, moves: chosen.best.moveCount, depth: chosen.firstDepth, h0: chosen.h0, timedOut: chosen.timedOut, full: chosen.fullMoveSet });
    cube.applyAlg(chosen.best.moves);
    f2lMoves += chosen.best.moveCount;
    f2lCost += chosen.best.cost;
    solved.push(chosen.slot);
    order.push(SLOT_NAMES[chosen.slot]);
  }
  const dt = performance.now() - t0;
  totalMs += dt;
  const ok = !fail && f2lDone(cube, target);
  if (ok) solvedCount++;
  console.log(
    `#${trial + 1} ${target} cross(${cross.best.moveCount}/${cross.best.cost.toFixed(1)})`,
    `F2L [${order.join(' ')}${order.length ? '' : ''}] moves=${f2lMoves} cost=${f2lCost.toFixed(1)}`,
    ok ? 'OK' : `FAIL ${fail ?? 'f2l not done'}`,
    `total ${dt.toFixed(0)}ms`,
    `pairNodes=[${pairStats.slice(-(order.length || 1)).map((s) => s.nodes).join(',')}]`,
    `full=${pairStats.slice(-(order.length || 1)).filter((s) => s.full).length}`,
  );
  if (!ok && trial < 3) {
    console.log('  scramble:', scr);
  }
}

console.log(`\nsolved ${solvedCount}/${N}, avg total ${(totalMs / N).toFixed(0)}ms`);
if (pairStats.length) {
  const nodes = pairStats.map((s) => s.nodes).sort((a, b) => a - b);
  console.log('pair searches', pairStats.length,
    'timedOut', pairStats.filter((s) => s.timedOut).length,
    'median nodes', nodes[Math.floor(nodes.length / 2)],
    'p90 nodes', nodes[Math.floor(nodes.length * 0.9)],
    'max nodes', nodes[nodes.length - 1],
    'avg moves', (pairStats.reduce((a, s) => a + s.moves, 0) / pairStats.length).toFixed(2));
}
