import { F2L_SIGNATURES } from '../src/algs/data.js';
import { MOVES_BY_NAME } from '../src/cube/engine.js';

const dest = (m, kind) => {
  const src = MOVES_BY_NAME.get(m)[kind + 'Src'];
  const d = [];
  for (let i = 0; i < src.length; i++) d[src[i]] = i;
  return d;
};
const UC = dest('U', 'cp'), UE = dest('U', 'ep');
const apply = (map, arr, k) => { let v = arr; for (let i = 0; i < k; i++) v = v.map((x) => map[x]); return v; };
// With k = number of U turns, position p moves to map^k[p].
const [c0, c1, c2, c3] = [0, 1, 2, 3].map((k) => apply(UC, [0, 1, 2, 3, 4, 5, 6, 7], k));
const [e0, e1, e2, e3] = [0, 1, 2, 3].map((k) => apply(UE, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], k));
const C = [c0, c1, c2, c3], E = [e0, e1, e2, e3];

const canonKeys = new Set(F2L_SIGNATURES.map((s) => s.sig));
const canonId = new Map(F2L_SIGNATURES.map((s) => [s.sig, s.id]));
let conflicts = [];
const full = new Map();
for (const s of F2L_SIGNATURES) {
  const [cp, co, ep, eo] = s.sig.split(',').map(Number);
  for (let k = 0; k < 4; k++) {
    const ncp = cp < 4 ? C[k][cp] : cp;
    const nep = ep < 4 ? E[k][ep] : ep;
    const key = `${ncp},${co},${nep},${eo}`;
    if (full.has(key) && full.get(key) !== s.id) conflicts.push([key, full.get(key), s.id]);
    else full.set(key, s.id);
  }
}
console.log('canonical keys', canonKeys.size, 'auf-closure keys', full.size, 'conflicts', conflicts.length, conflicts.slice(0, 10));

// Count possible combos (cpos in U layer or slot 4; epos in U layer or 8; rough)
let total = 0, covered = 0;
const slots = [0];
for (let cp = 0; cp < 8; cp++) for (let co = 0; co < 3; co++) for (let ep = 0; ep < 12; ep++) for (let eo = 0; eo < 2; eo++) {
  const cInSlot = cp === 4, cInTop = cp < 4, eInSlot = ep === 8, eInTop = ep < 4;
  if (!((cInSlot || cInTop) && (eInSlot || eInTop))) continue;
  if (cInSlot && co !== 0 && false) continue;
  total++;
  if (full.has(`${cp},${co},${ep},${eo}`)) covered++;
}
console.log('combos corner-top/slot x edge-top/slot:', total, 'covered', covered);
