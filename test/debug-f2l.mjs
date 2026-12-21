import { Cube, generateScramble, makeRng, formatAlg, CORNER_DEFS, EDGE_DEFS } from '../src/cube/engine.js';
import { solveCross } from '../src/solver/cross.js';
import { initTracked, getPairPdb, pairIndex } from '../src/solver/tables.js';
import { SLOT_MOVE_NAMES, SLOT_NAMES } from '../src/solver/f2l.js';

const cube = new Cube().applyAlg("L2 F2 U' B' U2 R' U2 L2 F U2 L' D' R U D R2 B U F B2");
const cross = solveCross(cube, 'U', { timeLimitMs: 200, extraDepth: 2 });
console.log('cross', formatAlg(cross.best.moves));
cube.applyAlg(cross.best.moves);
const tr = initTracked(cube, 'U');
for (let j = 0; j < 4; j++) {
  const cPos = tr.pos[8 + j], cOri = tr.ori[8 + j], ePos = tr.pos[4 + j], eOri = tr.ori[4 + j];
  const pdb = getPairPdb(4 + j, 8 + j, 4 + j, 8 + j, SLOT_MOVE_NAMES[j]);
  const idx = pairIndex(cPos, cOri, ePos, eOri);
  console.log(SLOT_NAMES[j], 'corner piece', CORNER_DEFS[4 + j].name, 'at', CORNER_DEFS[cPos].name, 'ori', cOri,
    'edge piece', EDGE_DEFS[8 + j].name, 'at', EDGE_DEFS[ePos].name, 'ori', eOri,
    'h=', pdb.dist[idx]);
}
// how many states reachable, and which positions for corner/edge?
const pdb = getPairPdb(4, 8, 4, 8, SLOT_MOVE_NAMES[0]);
for (let cp = 0; cp < 8; cp++) {
  let cnt = 0, tot = 0;
  for (let co = 0; co < 3; co++) for (let ep = 0; ep < 12; ep++) for (let eo = 0; eo < 2; eo++) {
    tot++; if (pdb.dist[pairIndex(cp, co, ep, eo)] !== 255) cnt++;
  }
  console.log('cornerPos', CORNER_DEFS[cp].name, 'reachable', cnt, '/', tot);
}
