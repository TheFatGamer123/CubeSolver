import { loadCore } from './harness.mjs';
import { Cube, parseAlg } from '../src/cube/engine.js';

const { callSolve } = await loadCore();
const scrambles = [
  "F",
  "F R U R' U' F'",
  "R U R' U'",
  "U R U' R'",
  "D' R' D R U' R' D' R D",
  "R U R' U' R' F R2 U' R' U' R U R' F'",
  "F R U R' U' F' f R U R' U' f'",
  "M E S x y z",
];
for (const sc of scrambles) {
  const { json } = callSolve({ scramble: sc, timeLimitMs: 500, cross: 'white' });
  const js = new Cube().applyAlg(parseAlg(sc));
  const jsF = js.toFacelets().join('');
  const wasmF = json.scrambleFacelets;
  const face = (s) => s.slice(0, 9);
  // Compare non-center stickers only for rotations/slices (JS centers are fixed).
  let diffs = [];
  for (let i = 0; i < 54; i++) {
    if (i % 9 === 4) continue;
    if (jsF[i] !== wasmF[i]) diffs.push(i + `:${jsF[i]}/${wasmF[i]}`);
  }
  console.log(`${diffs.length ? 'DIFF' : 'ok  '} ${sc}  ${diffs.slice(0, 8).join(' ')}`);
}
