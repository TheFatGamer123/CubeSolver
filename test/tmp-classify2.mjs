import { Cube, parseAlg, invertAlg, formatAlg, invertMove, centersReturnHome } from '../src/cube/engine.js';
import { PLL_CASES } from '../src/algs/data.js';
const isU = (m) => /^U['2]?$/.test(m);
function stripAUF(moves){ let a=moves.slice(); while(a.length && isU(a[0])) a.shift(); while(a.length && isU(a[a.length-1])) a.pop(); return a; }
for (const cs of PLL_CASES) {
  let corner=[], edge=[], other=[];
  for (const a of cs.algs) {
    const dataMoves = parseAlg(a.moves);
    const real = dataMoves.slice(0, dataMoves.length - (a.freeTail||0));
    const core = stripAUF(real);
    const c = new Cube().applyAlg(core);
    const LL_ok = c.cp.slice(0,4).every(v=>v<4) && c.ep.slice(0,4).every(v=>v<4) && c.cp.slice(4).every((v,i)=>v===i+4) && c.ep.slice(4).every((v,i)=>v===i+4) && c.co.every(v=>v===0) && c.eo.every(v=>v===0);
    if (!LL_ok) { other.push('NONLL:'+formatAlg(real)); continue; }
    const epId = c.ep.slice(0,4).every((v,i)=>v===i);
    const cpId = c.cp.slice(0,4).every((v,i)=>v===i);
    if (epId && !cpId) corner.push(formatAlg(core)); else if (cpId && !epId) edge.push(formatAlg(core)); else other.push(formatAlg(core));
  }
  console.log(cs.id, 'corner:', corner.length, corner.slice(0,2).join(' || '), '| edge:', edge.length, edge.slice(0,2).join(' || '), '| other:', other.length, other[0]||'');
}
