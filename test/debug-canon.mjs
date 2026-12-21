import { Cube, parseAlg, MOVES_BY_NAME, invertAlg } from '../src/cube/engine.js';
import { F2L_SIGNATURES } from '../src/algs/data.js';

const dest = (m, kind) => {
  const src = MOVES_BY_NAME.get(m)[kind + 'Src'];
  const d = [];
  for (let i = 0; i < src.length; i++) d[src[i]] = i;
  return d;
};
const XC = dest('x', 'cp'), XE = dest('x', 'ep');
const YC = dest('y', 'cp'), YE = dest('y', 'ep');

function canon(b, layer, slot) {
  // find corner piece layer*4+slot, edge piece 8+slot
  let cpos, cori, epos, eori;
  for (let p = 0; p < 8; p++) if (b.cp[p] === layer * 4 + slot) { cpos = p; cori = b.co[p]; }
  for (let p = 0; p < 12; p++) if (b.ep[p] === 8 + slot) { epos = p; eori = b.eo[p]; }
  let yk;
  if (layer === 0) {
    cpos = XC[XC[cpos]]; epos = XE[XE[epos]];
    yk = (1 + 4 - (slot & 3)) & 3;
  } else {
    yk = (4 - (slot & 3)) & 3;
  }
  while (yk-- > 0) { cpos = YC[cpos]; epos = YE[epos]; }
  return `${cpos},${cori},${epos},${eori}`;
}

// 1) yellow-first canonical frame check: before state of exampleNorm, slot FR (layer 1, slot 0)
let ok = 0, bad = 0;
for (const s of F2L_SIGNATURES) {
  const alg = parseAlg(s.exampleNorm);
  const b = new Cube().applyAlg(invertAlg(alg));
  const got = canon(b, 1, 0);
  if (got === s.sig) ok++; else { bad++; if (bad < 8) console.log('yellow mismatch', s.id, 'expected', s.sig, 'got', got); }
}
console.log('yellow canonical check:', ok, 'ok,', bad, 'bad');

// 2) For every F2L example state, rotate the whole cube by y^k and relabel slot, ensure the same id is found.
let ok2 = 0, bad2 = 0;
const yk = (arr, k) => { let v = arr; for (let i = 0; i < k; i++) v = arr[v]; return v; };
for (const s of F2L_SIGNATURES) {
  const b = new Cube().applyAlg(invertAlg(parseAlg(s.exampleNorm)));
  for (let k = 0; k < 4; k++) {
    // apply whole-cube y^k to the state: rotate all cubies. We can do this by applying move y k times.
    const r = b.clone(); for (let i = 0; i < k; i++) r.applyMove('y');
    // the slot originally FR (slot 0) moved to slot (0+k)%4... target corner piece 4 now sits at yk corner dest, which is the slot position 4+((0+k)%4) = 4+slot'
    const slot = k;
    // easy check: piece 4 is now at some D corner position 4+slot', edge 8 at 8+slot'; just brute force find slot'
    let cpos, epos; for (let p = 0; p < 8; p++) if (r.cp[p] === 4) cpos = p; for (let p = 0; p < 12; p++) if (r.ep[p] === 8) epos = p;
    const s2 = cpos - 4; // 0..3
    const got = canon(r, 1, s2);
    if (got === s.sig && epos === 8 + s2) ok2++; else { bad2++; if (bad2 < 8) console.log('rot mismatch', s.id, 'k', k, 'slot', s2, 'expected', s.sig, 'got', got, 'epos', epos); }
  }
}
console.log('rotated yellow check:', ok2, 'ok,', bad2, 'bad');
