import { Cube, parseAlg, invertAlg } from '../src/cube/engine.js';
import { OLL_CASES } from '../src/algs/data.js';

const A = "F R U R' U' F'";
const S = new Cube().applyAlg(parseAlg(A));

function llPattern(cube) {
  let key = '';
  for (let i = 0; i < 4; i++) key += cube.co[i];
  key += '/';
  for (let i = 0; i < 4; i++) key += cube.eo[i];
  return key;
}
const sPat = llPattern(S);
console.log('S pattern', sPat);

let matchBefore = [], matchAfter = [];
for (const c of OLL_CASES) {
  for (const a of c.algs) {
    const alg = parseAlg(a.moves);
    const before = new Cube().applyAlg(invertAlg(alg));
    const after = new Cube().applyAlg(alg);
    if (llPattern(before) === sPat) matchBefore.push(`${c.id}: ${a.moves}`);
    if (llPattern(after) === sPat) matchAfter.push(`${c.id}: ${a.moves}`);
  }
}
console.log('before matches:', matchBefore.length, matchBefore.slice(0, 5));
console.log('after matches:', matchAfter.length, matchAfter.slice(0, 5));

// Does applying any logged alg to S solve it?
for (const c of OLL_CASES) {
  for (const a of c.algs) {
    const t = S.clone().applyAlg(parseAlg(a.moves));
    if (t.isSolved()) console.log('SOLVES S:', c.id, a.moves);
  }
}

// Which OLL case is the pattern of S compared to standard case patterns?
// For each OLL alg, check where F R U R' U' F' or inverse appears in data
for (const c of OLL_CASES) for (const a of c.algs) {
  if (a.moves.includes("F R U R' U' F'") || a.moves.includes("F U R U' R' F'")) console.log(c.id, '|', a.moves);
}
