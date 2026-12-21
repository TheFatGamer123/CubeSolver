import { getPairPdb } from '../src/solver/tables.js';
const names = [];
for (const f of ['R', 'F', 'U']) for (const s of ['', '2', "'"]) names.push(f + s);
const p = getPairPdb(0, 8, 4, 8, names);
let c = 0;
for (const v of p.dist) if (v !== 255) c++;
console.log('reachable', c, 'of', p.dist.length, 'max dist', Math.max(...p.dist.filter(v => v !== 255)));
