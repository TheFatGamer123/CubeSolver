import { Cube, parseAlg, invertAlg } from '../src/cube/engine.js';
import { OLL_CASES, PLL_CASES, F2L_SIGNATURES } from '../src/algs/data.js';

const cpOnly = [], epOnly = [], both = [];
for (const cs of PLL_CASES) {
  const cls = new Set();
  for (const a of cs.algs) {
    const b = new Cube().applyAlg(invertAlg(parseAlg(a.moves)));
    const epId = b.ep.slice(0,4).every((v,i)=>v===i) && b.eo.slice(0,4).every(v=>v===0);
    const cpId = b.cp.slice(0,4).every((v,i)=>v===i) && b.co.slice(0,4).every(v=>v===0);
    if (epId && !cpId) cls.add('corner'); else if (cpId && !epId) cls.add('edge'); else if (!cpId && !epId) cls.add('both'); else cls.add('solved?');
  }
  console.log(cs.id, [...cls].join('/'), 'algs', cs.algs.length, cs.algs.map(a=>a.freeTail??0).join(''));
  if (cls.has('corner')) cpOnly.push(cs.id); if (cls.has('edge')) epOnly.push(cs.id);
}
console.log('corner-only cases:', cpOnly.join(','));
console.log('edge-only cases:', epOnly.join(','));
console.log('F2L sample', F2L_SIGNATURES.slice(0,3));
console.log('OLL 21-27 alg counts', OLL_CASES.filter(c=>[21,22,23,24,25,26,27].includes(+c.id.slice(4))).map(c=>c.id+':'+c.algs.length).join(' '));
console.log('OLL names', OLL_CASES.slice(0,2).map(c=>c.name));

