import * as E from '../src/cube/engine.js';
import * as M from '../src/app/model.js';
const n = (v) => v.map((x) => Math.round(x * 1e6) / 1e6 + 0);
const clean = (m) => ({
  corners: m.corners.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
  edges: m.edges.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
  centers: m.centers.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
});
const fmt = (m) => {
  const out = [];
  for (const kind of ['corners', 'edges', 'centers']) {
    for (const e of m[kind]) {
      const real = kind === 'corners' ? e.local.length : kind === 'edges' ? 2 : 1;
      const pairs = [];
      for (let i = 0; i < real; i++) pairs.push(`${e.local[i].join(',')}>${e.world[i].join(',')}`);
      out.push(`${kind[0]}${e.home}@${e.pos.join(',')}[${pairs.sort().join(';')}]`);
    }
  }
  return out;
};
const mv = process.argv[2] ?? 'u';
const base = new E.Cube().applyAlg(E.parseAlg("R U F' L2 D B' R2 U' F"));
const before = M.cubiesFromFacelets(base.toFacelets().join(''));
const turned = clean(M.simulateTurn(before, mv));
const expect = clean(M.cubiesFromFacelets(base.clone().applyMove(mv).toFacelets().join('')));
const A = fmt(turned).sort(), B = fmt(expect).sort();
const setB = new Set(B);
console.log('only turned:', A.filter((x) => !setB.has(x)));
console.log('only expect:', B.filter((x) => !A.includes(x)));
console.log('rot', M.moveRotation(mv));
