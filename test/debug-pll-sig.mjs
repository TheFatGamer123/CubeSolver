import { Cube, parseAlg, invertAlg } from '../src/cube/engine.js';
import { PLL_CASES } from '../src/algs/data.js';

for (const cs of PLL_CASES) {
  for (const a of cs.algs.slice(0, 1)) {
    const c = new Cube().applyAlg(invertAlg(parseAlg(a.moves)));
    console.log(cs.id, a.moves, 'freeTail', a.freeTail);
    console.log('  cp', [...c.cp], 'co', [...c.co], 'ep', [...c.ep], 'eo', [...c.eo]);
  }
}
