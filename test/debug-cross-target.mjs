import { Cube, parseAlg, formatAlg, EDGE_DEFS, FACE_START } from '../src/cube/engine.js';
import { solveCross } from '../src/solver/cross.js';
import { solvePair } from '../src/solver/f2l.js';
import { initTracked } from '../src/solver/tables.js';

function show(c, label) {
  const f = c.toFacelets();
  console.log(label);
  for (const face of ['U', 'R', 'F', 'D', 'L', 'B']) {
    console.log(' ', face, f.slice(FACE_START[face], FACE_START[face] + 9).join(''));
  }
}
const scr = parseAlg("R U F' L2 D R' B U2 F");
for (const t of ['U', 'D']) {
  console.log('\n==== target', t);
  const c = new Cube().applyAlg(scr);
  const res = solveCross(c, t, { timeLimitMs: 200, extraDepth: 1 });
  c.applyAlg(res.best.moves);
  console.log('cross', formatAlg(res.best.moves));
  show(c, 'after cross');
  const solved = [];
  for (let step = 0; step < 4; step++) {
    const tr = initTracked(c, t);
    let best = null;
    for (let slot = 0; slot < 4; slot++) {
      if (solved.includes(slot)) continue;
      const r = solvePair(tr, t, slot, solved, { timeLimitMs: 400, extraDepth: 4 });
      if (r.ok && (!best || r.best.cost < best.best.cost)) best = r;
    }
    if (!best) { console.log('stuck'); break; }
    c.applyAlg(best.best.moves);
    solved.push(best.slot);
    console.log('pair', best.slot, formatAlg(best.best.moves));
  }
  show(c, 'after F2L');
  console.log('LL pieces cp', [...c.cp], 'co', [...c.co], 'ep', [...c.ep], 'eo', [...c.eo]);
}
