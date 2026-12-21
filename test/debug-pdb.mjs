import { Cube, MOVES_BY_NAME, CORNER_DEFS, EDGE_DEFS } from '../src/cube/engine.js';
import { getPairPdb, pairIndex, cornerMoveData, edgeMoveData } from '../src/solver/tables.js';

const names = ['R', 'R2', "R'", 'F', 'F2', "F'", 'U', 'U2', "U'"];
const pdb = getPairPdb(4, 8, 4, 8, names);
console.log('goal dist', pdb.dist[pairIndex(4, 0, 8, 0)]);

// Manual simulation from solved using the Cube class, checking PDB distance.
const c = new Cube();
function pair() {
  let cPos, cOri, ePos, eOri;
  for (let p = 0; p < 8; p++) if (c.cp[p] === 4) { cPos = p; cOri = c.co[p]; }
  for (let p = 0; p < 12; p++) if (c.ep[p] === 8) { ePos = p; eOri = c.eo[p]; }
  return { cPos, cOri, ePos, eOri };
}
for (const seq of ['', 'U', 'U2', "U'", 'R', 'R U', 'R U2', 'F', 'F U2', 'R U F']) {
  c.applyAlg(seq);
  const s = pair();
  console.log(seq.padEnd(8), CORNER_DEFS[s.cPos].name, s.cOri, EDGE_DEFS[s.ePos].name, s.eOri,
    'idx', pairIndex(s.cPos, s.cOri, s.ePos, s.eOri), 'dist', pdb.dist[pairIndex(s.cPos, s.cOri, s.ePos, s.eOri)]);
}

// Inspect U move corner data
const u = MOVES_BY_NAME.get('U');
console.log('U cpSrc', [...u.cpSrc], 'coAdd', [...u.coAdd]);
console.log('U corner data', cornerMoveData(u));
// direct transitions from goal
const md = { corner: cornerMoveData(u), edge: edgeMoveData(u) };
console.log('goal U corner dest', md.corner.dest[4], 'co', md.corner.co[4]);
