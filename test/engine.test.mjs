import assert from 'node:assert/strict';
import {
  Cube, MOVES_BY_NAME, FACE_MOVES, ALL_MOVES, ROTATION_MOVES, parseAlg, formatAlg, invertAlg,
  CORNER_DEFS, EDGE_DEFS,
  NORMAL, FACE_START, FACE_ORDER, faceletInfo, rotateVec, generateScramble, makeRng,
} from '../src/cube/engine.js';

// independent geometric simulator
const CORNER_BY_POS = new Map(CORNER_DEFS.map((d, i) => [d.pos.join(','), i]));
function geoMove(name) {
  const m = MOVES_BY_NAME.get(name);
  return m;
}

function inLayer(m, pos) {
  const ax = { x: 0, y: 1, z: 2 }[m.axis];
  const coord = pos[ax];
  if (m.kind === 'face') {
    const sign = ['U', 'R', 'F'].includes(m.face) ? 1 : -1;
    return coord === sign;
  }
  if (m.kind === 'wide') {
    const sign = ['U', 'R', 'F'].includes(m.face) ? 1 : -1;
    return coord * sign >= 0;
  }
  if (m.kind === 'slice') return coord === 0;
  return true;
}

function makeGeo() {
  const corners = CORNER_DEFS.map((d) => ({
    piece: d.name, home: d.pos.slice(), pos: d.pos.slice(),
    stickers: d.faces.map((f) => ({ color: f, normal: NORMAL[f].slice() })),
  }));
  const edges = EDGE_DEFS.map((d) => ({
    piece: d.name, home: d.pos.slice(), pos: d.pos.slice(),
    stickers: d.faces.map((f) => ({ color: f, normal: NORMAL[f].slice() })),
  }));
  const centers = FACE_ORDER.map((f) => ({
    piece: f, home: NORMAL[f].slice(), pos: NORMAL[f].slice(),
    stickers: [{ color: f, normal: NORMAL[f].slice() }],
  }));
  return { corners, edges, centers };
}

function geoApply(geo, name) {
  const m = MOVES_BY_NAME.get(name);
  for (const p of [...geo.corners, ...geo.edges, ...geo.centers]) {
    if (inLayer(m, p.pos)) {
      p.pos = rotateVec(p.pos, m.axis, m.angle);
      for (const s of p.stickers) s.normal = rotateVec(s.normal, m.axis, m.angle);
    }
  }
}

function readGeo(geo) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const facelets = new Array(54).fill('?');
  const centers = new Array(6);
  const key = (pos, n) => pos.join(',') + '|' + n.join(',');
  const stickerLookup = new Map();
  for (const info of faceletInfo) stickerLookup.set(key(info.pos, info.normal), info.index);

  for (const c of geo.corners) {
    const p = CORNER_BY_POS.get(c.pos.join(','));
    const q = CORNER_DEFS.findIndex((d) => d.name === c.piece);
    cp[p] = q;
    const posFaces = CORNER_DEFS[p].faces;
    const prim = c.stickers[0]; // first home face is the U/D color
    co[p] = posFaces.findIndex((f) => {
      const n = NORMAL[f];
      return prim.normal[0] === n[0] && prim.normal[1] === n[1] && prim.normal[2] === n[2];
    });
    assert.ok(co[p] >= 0, 'corner primary sticker must land on a position face');
    for (const s of c.stickers) {
      const idx = stickerLookup.get(key(c.pos, s.normal));
      assert.ok(idx !== undefined, 'corner sticker must exist');
      facelets[idx] = s.color;
    }
  }
  for (const e of geo.edges) {
    const p = EDGE_DEFS.findIndex((d) => d.pos.join(',') === e.pos.join(','));
    const q = EDGE_DEFS.findIndex((d) => d.name === e.piece);
    ep[p] = q;
    const primNormal = NORMAL[EDGE_DEFS[p].faces[0]];
    const prim = e.stickers[0];
    eo[p] = (prim.normal[0] === primNormal[0] && prim.normal[1] === primNormal[1] && prim.normal[2] === primNormal[2]) ? 0 : 1;
    for (const s of e.stickers) {
      const idx = stickerLookup.get(key(e.pos, s.normal));
      assert.ok(idx !== undefined, 'edge sticker must exist');
      facelets[idx] = s.color;
    }
  }
  for (const c of geo.centers) {
    const spatial = FACE_ORDER.findIndex((f) => NORMAL[f].every((v, i) => v === c.pos[i]));
    assert.ok(spatial >= 0, 'center must sit on a face');
    const home = FACE_ORDER.indexOf(c.piece);
    centers[spatial] = home;
    const idx = stickerLookup.get(key(c.pos, c.stickers[0].normal));
    assert.ok(idx !== undefined, 'center sticker must exist');
    facelets[idx] = c.stickers[0].color;
  }
  return { cp, co, ep, eo, centers, facelets };
}

function assertCubeMatchesGeo(cube, geo, label) {
  const g = readGeo(geo);
  for (let i = 0; i < 8; i++) {
    assert.equal(cube.cp[i], g.cp[i], `${label}: cp[${i}]`);
    assert.equal(cube.co[i], g.co[i], `${label}: co[${i}]`);
  }
  for (let i = 0; i < 12; i++) {
    assert.equal(cube.ep[i], g.ep[i], `${label}: ep[${i}]`);
    assert.equal(cube.eo[i], g.eo[i], `${label}: eo[${i}]`);
  }
  assert.deepEqual([...cube.centers], g.centers, `${label}: centers`);
  assert.deepEqual(cube.toFacelets(), g.facelets, `${label}: facelets`);
}

// 1. solved state
{
  const c = new Cube();
  assert.ok(c.isSolved());
  const f = c.toFacelets();
  for (const face of FACE_ORDER) {
    for (let i = 0; i < 9; i++) assert.equal(f[FACE_START[face] + i], face);
  }
}

// 2. move order 4 and inverse
for (const m of ALL_MOVES) {
  const c = new Cube();
  for (let i = 0; i < 4; i++) c.applyMove(m.name);
  assert.ok(c.isSolved(), `${m.name}^4 should be solved`);
  const c2 = new Cube();
  c2.applyMove(m.name);
  assert.ok(c2.applyMove(invertAlg([m.name])[0]).isSolved(), `${m.name} then inverse`);
  const c3 = new Cube();
  c3.applyMove(m.name).applyMove(m.name);
  const c4 = new Cube();
  if (m.name.endsWith('2')) {
    // already double
  } else {
    const base = m.name.endsWith("'") ? m.name.slice(0, -1) : m.name;
    c4.applyMove(base + '2');
    assert.ok(c3.equals(c4), `${m.name} twice == ${base}2`);
  }
}

// 3. known cycles (sanity on directions)
{
  const c = new Cube().applyMove('U');
  // URF -> UFL -> ULB -> UBR -> URF
  assert.equal(c.cp[1], 0, 'URF piece goes to UFL under U');
  assert.equal(c.cp[2], 1, 'UFL piece goes to ULB under U');
  assert.equal(c.cp[3], 2, 'ULB piece goes to UBR under U');
  assert.equal(c.cp[0], 3, 'UBR piece goes to URF under U');

  const r = new Cube().applyMove('R');
  // R: URF -> UBR -> DRB -> DFR -> URF
  assert.equal(r.cp[3], 0, 'URF piece goes to UBR under R');
  assert.equal(r.cp[7], 3, 'UBR piece goes to DRB under R');
  assert.equal(r.cp[4], 7, 'DRB piece goes to DFR under R');
  assert.equal(r.cp[0], 4, 'DFR piece goes to URF under R');
  // R does not flip edges
  assert.deepEqual([...r.eo], new Array(12).fill(0));

  const f = new Cube().applyMove('F');
  // F: URF -> DFR -> DLF -> UFL -> URF
  assert.equal(f.cp[4], 0, 'URF piece goes to DFR under F');
  // F flips exactly UF, DF, FR, FL
  const flipped = [];
  for (let i = 0; i < 12; i++) if (f.eo[i]) flipped.push(EDGE_DEFS[i].name);
  assert.deepEqual(flipped.sort(), ['DF', 'FL', 'FR', 'UF']);
}

// 3b. center caps follow every move's centerDest permutation, return after 4
// turns / the inverse, and show up in toFacelets at the right spatial face.
{
  const solvedCenters = [0, 1, 2, 3, 4, 5];
  for (const m of [...ALL_MOVES, ...ROTATION_MOVES]) {
    const expected = new Array(6);
    for (let k = 0; k < 6; k++) expected[m.centerDest[k]] = k;
    const c = new Cube().applyMove(m.name);
    assert.deepEqual([...c.centers], expected, `${m.name} center permutation`);
    const f = c.toFacelets();
    for (let face = 0; face < 6; face++) {
      assert.equal(f[face * 9 + 4], FACE_ORDER[expected[face]], `${m.name} center facelet ${face}`);
    }
    const c4 = new Cube();
    for (let i = 0; i < 4; i++) c4.applyMove(m.name);
    assert.deepEqual([...c4.centers], solvedCenters, `${m.name}^4 centers home`);
    const inv = new Cube().applyMove(m.name).applyAlg(invertAlg([m.name]));
    assert.deepEqual([...inv.centers], solvedCenters, `${m.name} inverse centers home`);
  }
}
console.log('center cap engine checks ok');

// 4. random sequences: table-based cubie state vs independent geometry
{
  const rng = makeRng(12345);
  const pool = ALL_MOVES.map((m) => m.name);
  for (let trial = 0; trial < 60; trial++) {
    const cube = new Cube();
    const geo = makeGeo();
    const seq = [];
    const len = 1 + Math.floor(rng() * 40);
    for (let i = 0; i < len; i++) {
      const name = pool[Math.floor(rng() * pool.length)];
      seq.push(name);
      cube.applyMove(name);
      geoApply(geo, name);
    }
    assertCubeMatchesGeo(cube, geo, `random sequence ${trial}: ${formatAlg(seq)}`);
  }
}

// 5. parsing
{
  assert.deepEqual(parseAlg("R U R' U'"), ['R', 'U', "R'", "U'"]);
  assert.deepEqual(parseAlg("Rw2 U' M2 x'"), ['r2', "U'", 'M2', "x'"]);
  assert.deepEqual(parseAlg("r U2 R' U' R U' r'"), ['r', 'U2', "R'", "U'", 'R', "U'", "r'"]);
  assert.deepEqual(invertAlg("R U R' U'"), ['U', 'R', "U'", "R'"]);
  const c = new Cube().applyAlg("R U R' U'").applyAlg(invertAlg("R U R' U'"));
  assert.ok(c.isSolved());
}

// 6. scramble + inverse
{
  const rng = makeRng(999);
  for (let i = 0; i < 30; i++) {
    const scr = generateScramble(20, rng);
    const c = new Cube().applyAlg(scr);
    c.applyAlg(invertAlg(scr));
    assert.ok(c.isSolved(), `scramble inverse failed: ${scr}`);
  }
}

console.log('engine tests passed');
