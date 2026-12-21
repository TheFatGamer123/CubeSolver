import { MOVES_BY_NAME, CORNER_DEFS } from '../src/cube/engine.js';
import { getPairPdb, pairIndex, cornerMoveData, edgeMoveData } from '../src/solver/tables.js';

const names = ['R', 'R2', "R'", 'F', 'F2', "F'", 'U', 'U2', "U'"];
const pdb = getPairPdb(4, 8, 4, 8, names);
const moves = names.map((n) => {
  const m = MOVES_BY_NAME.get(n);
  return { name: n, corner: cornerMoveData(m), edge: edgeMoveData(m) };
});

// manual BFS using a plain Map on "cPos,cOri,ePos,eOri"
const startKey = '4,0,8,0';
const dist = new Map([[startKey, 0]]);
const queue = [startKey];
let head = 0;
while (head < queue.length) {
  const key = queue[head++];
  const [cPos, cOri, ePos, eOri] = key.split(',').map(Number);
  for (const m of moves) {
    const ncp = m.corner.dest[cPos];
    const nco = (cOri + m.corner.co[cPos]) % 3;
    const nep = m.edge.dest[ePos];
    const neo = eOri ^ m.edge.eo[ePos];
    const nk = `${ncp},${nco},${nep},${neo}`;
    if (!dist.has(nk)) {
      dist.set(nk, dist.get(key) + 1);
      queue.push(nk);
    }
  }
}
console.log('manual reachable', dist.size);
const byCorner = {};
for (const key of dist.keys()) {
  const cp = Number(key.split(',')[0]);
  byCorner[cp] = (byCorner[cp] || 0) + 1;
}
console.log('by corner pos', byCorner);
let mismatches = 0;
for (const [key, d] of dist) {
  const [cPos, cOri, ePos, eOri] = key.split(',').map(Number);
  const idx = pairIndex(cPos, cOri, ePos, eOri);
  if (pdb.dist[idx] !== d) {
    if (mismatches < 10) console.log('mismatch', key, 'manual', d, 'pdb', pdb.dist[idx]);
    mismatches++;
  }
}
console.log('mismatches', mismatches);
console.log('pdb reachable', [...pdb.dist].filter((x) => x !== 255).length);
console.log('sample key ULB', [...dist.keys()].find((k) => k.startsWith('2,')));
