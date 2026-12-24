// Validates the 3D viewer's pure facelet model against the JS oracle engine:
//  - cubiesFromFacelets must recover the same cubie positions/orientations
//  - rotating cubies by moveRotation() must reproduce every move of the engine.
import {
  Cube, ALL_MOVES, ROTATION_MOVES, MOVES_BY_NAME, FACE_ORDER, CORNER_DEFS, EDGE_DEFS, NORMAL,
  generateScramble, makeRng, parseAlg, invertAlg,
} from '../src/cube/engine.js';
import {
  cubiesFromFacelets, simulateTurn, moveRotation, cubiesByHome, stagePieces,
  willMoveCubieIds, highlightKeysForStage, stageActiveMoveIndex,
} from '../src/app/model.js';

const eq = (a, b) => a.every((v, i) => v === b[i]);
const norm = (v) => {
  // Snap tiny float noise for comparisons.
  return v.map((x) => Math.round(x * 1e6) / 1e6 + 0);
};
function checkAgainstCube(facelets, cube, label) {
  const m = cubiesFromFacelets(facelets);
  if (!m) throw new Error(`${label}: model parse failed`);
  for (let p = 0; p < 8; p++) {
    const e = m.corners[p];
    if (e.home !== cube.cp[p]) throw new Error(`${label}: corner ${p} piece ${e.home} != ${cube.cp[p]}`);
    // U/D-colour normal: find the world normal paired with the piece's U or D home face.
    const homeFace = CORNER_DEFS[e.home].faces[0]; // U or D
    const idx = e.local.findIndex((n) => eq(n, NORMAL[homeFace]));
    const w = e.world[idx];
    const posFaces = CORNER_DEFS[p].faces;
    const ori = posFaces.findIndex((f) => eq(NORMAL[f], w));
    if (ori !== cube.co[p]) throw new Error(`${label}: corner ${p} ori ${ori} != ${cube.co[p]}`);
  }
  for (let p = 0; p < 12; p++) {
    const e = m.edges[p];
    if (e.home !== cube.ep[p]) throw new Error(`${label}: edge ${p} piece ${e.home} != ${cube.ep[p]}`);
    const homeFace = EDGE_DEFS[e.home].faces[0];
    const idx = e.local.findIndex((n) => eq(n, NORMAL[homeFace]));
    const w = e.world[idx];
    const posFaces = EDGE_DEFS[p].faces;
    const ori = eq(NORMAL[posFaces[0]], w) ? 0 : 1;
    if (ori !== cube.eo[p]) throw new Error(`${label}: edge ${p} ori ${ori} != ${cube.eo[p]}`);
  }
  // Centers: spatial face f holds the cap whose home face is cube.centers[f].
  const byHome = new Map(m.centers.map((c) => [c.home, c]));
  for (let f = 0; f < 6; f++) {
    const home = cube.centers ? cube.centers[f] : f;
    const c = byHome.get(home);
    if (!c || !eq(c.pos, NORMAL[FACE_ORDER[f]])) throw new Error(`${label}: center ${f} mislocated`);
    if (c.home !== home) throw new Error(`${label}: center ${f} wrong home`);
  }
  // Basis orthonormality
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const list of [m.corners, m.edges]) {
    for (const x of list) {
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(dot(x.local[a], x.local[b])) > 1e-9) throw new Error(`${label}: local basis not orthogonal`);
        if (Math.abs(dot(x.world[a], x.world[b])) > 1e-9) throw new Error(`${label}: world basis not orthogonal`);
      }
    }
  }
}

// 1) Solved + random states
let checked = 0;
{
  const solved = new Cube();
  checkAgainstCube(solved.toFacelets().join(''), solved, 'solved');
  checked++;
}
for (let seed = 1; seed <= 6; seed++) {
  const scramble = generateScramble(24, makeRng(seed * 991));
  const c = new Cube().applyAlg(parseAlg(scramble));
  const f = c.toFacelets().join('');
  checkAgainstCube(f, c, `random ${seed}`);
  // Also after each prefix of the scramble.
  const pref = new Cube();
  for (const m of parseAlg(scramble)) {
    pref.applyMove(m);
    checkAgainstCube(pref.toFacelets().join(''), pref, `seed ${seed} prefix ${m}`);
    checked++;
  }
}
// Center caps must follow slice, wide and whole-cube moves in the facelet states.
for (const alg of [
  'M', 'M2', "M'", 'E', 'E2', "E'", 'S', 'S2', "S'",
  'r', "u'", 'f2', 'x', "y'", 'z2',
  "M2 U M2 U2 M2 U M2", "x R' U R' D2 R U' R' D2 R2 x'",
]) {
  const c = new Cube().applyAlg(parseAlg(alg));
  checkAgainstCube(c.toFacelets().join(''), c, `centers ${alg}`);
  checked++;
}
console.log(`state model check: ${checked} states ok`);

// 2) Animation geometry: turning the model by moveRotation must match Cube.applyMove for all 54 moves.
let moveChecks = 0;
function clean(m) {
  const n = (v) => v.map((x) => Math.round(x * 1e6) / 1e6 + 0);
  return {
    corners: m.corners.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
    edges: m.edges.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
    centers: m.centers.map((x) => ({ ...x, pos: n(x.pos), world: x.world.map(n) })),
  };
}
// Orientation/position fingerprint independent of basis vector ordering:
// for each cubie, where its centre is plus the set of (home normal -> world normal) pairs.
function sortedState(m) {
  const out = [];
  for (const kind of ['corners', 'edges', 'centers']) {
    for (const e of m[kind]) {
      const real = kind === 'corners' ? e.local.length : kind === 'edges' ? 2 : 1;
      const pairs = [];
      for (let i = 0; i < real; i++) pairs.push(`${e.local[i].join(',')}>${e.world[i].join(',')}`);
      out.push(`${kind === 'centers' ? 'm' : kind[0]}${e.home}@${e.pos.join(',')}[${pairs.sort().join(';')}]`);
    }
  }
  return out.sort().join('\n');
}
{
  const base = new Cube().applyAlg(parseAlg("R U F' L2 D B' R2 U' F"));
  for (const mv of [...ALL_MOVES, ...ROTATION_MOVES]) {
    const rot = moveRotation(mv.name);
    if (!rot) throw new Error(`no rotation info for ${mv.name}`);
    const before = cubiesFromFacelets(base.toFacelets().join(''));
    const turned = clean(simulateTurn(before, mv.name));
    const expect = clean(cubiesFromFacelets(base.clone().applyMove(mv.name).toFacelets().join('')));
    const a = sortedState(turned);
    const b = sortedState(expect);
    if (a !== b) {
      const al = a.split('\n');
      const bl = b.split('\n');
      const diff = al.find((x, i) => x !== bl[i]);
      throw new Error(`animation mismatch for move ${mv.name}: ${diff} vs ${bl[al.indexOf(diff)]}`);
    }
    moveChecks++;
  }
}
console.log(`move animation geometry: ${moveChecks} moves ok`);

// 2b) Double turns (R2, U2, F2, wide/slice/rotation doubles) must spin the same
// direction as the clockwise quarter turn, i.e. two quarter turns (dir * 2),
// not always +180°. Both signs reach the same state, but +180° for R2 made the
// layer animate through R' and look wrong.
{
  const all = [...ALL_MOVES, ...ROTATION_MOVES];
  const rotationOf = new Map(all.map((m) => [m.name, moveRotation(m.name)]));
  for (const mv of all) {
    const rot = rotationOf.get(mv.name);
    if (rot.amount === 1) {
      const base = mv.name.replace(/['2]$/, '');
      const double = rotationOf.get(`${base}2`);
      if (!double) throw new Error(`missing double turn for ${mv.name}`);
      if (double.angle !== rot.angle * 2) {
        throw new Error(`${base}2 angle ${double.angle} should be ${rot.angle * 2} (same direction as ${mv.name})`);
      }
      const prime = rotationOf.get(`${base}'`);
      if (prime && prime.angle !== -rot.angle) {
        throw new Error(`${base}' angle ${prime.angle} should be ${-rot.angle}`);
      }
    }
  }
  const expectAngle = (name, angle) => {
    const got = moveRotation(name).angle;
    if (got !== angle) throw new Error(`${name} angle ${got} != ${angle}`);
  };
  for (const n of ['R2', 'U2', 'F2', 'r2', 'u2', 'f2', 'x2', 'y2', 'z2', 'S2']) expectAngle(n, -180);
  for (const n of ['L2', 'D2', 'B2', 'l2', 'd2', 'b2', 'M2', 'E2']) expectAngle(n, 180);
}
console.log('double-turn animation direction ok');

// 3) Highlight helpers
{
  const a = stagePieces(1, { type: 'f2l', slot: 'BL' });
  if (a.join(',') !== 'c6,e10,m3') throw new Error('stagePieces f2l BL wrong: ' + a.join(','));
  const b = stagePieces(1, { type: 'cross' });
  if (b.join(',') !== 'e4,e5,e6,e7,m3') throw new Error('stagePieces cross yellow wrong: ' + b.join(','));
  const bWhite = stagePieces(0, { type: 'cross' });
  if (bWhite.join(',') !== 'e0,e1,e2,e3,m0') throw new Error('stagePieces cross white wrong: ' + bWhite.join(','));
  const c = stagePieces(0, { type: 'oll' });
  if (c.join(',') !== 'c4,e4,c5,e5,c6,e6,c7,e7,m0') throw new Error('stagePieces white LL wrong: ' + c.join(','));
  const d = stagePieces(1, { type: 'pll' });
  if (d.join(',') !== 'c0,e0,c1,e1,c2,e2,c3,e3,m3') throw new Error('stagePieces yellow LL wrong: ' + d.join(','));
  const byHome = cubiesByHome(new Cube().toFacelets().join(''));
  if (byHome.size !== 26) throw new Error('expected 26 cubies');
}
console.log('helpers ok');

// 3b) Cross/F2L always highlight only their own pieces, in every mode
{
  const solved = new Cube().toFacelets().join('');
  const moves = ['R', 'U', 'R', 'U', 'R', 'U'];
  const stages = [
    { type: 'cross', moveStart: 0, moveCount: 2 },
    { type: 'f2l', slot: 'FR', moveStart: 2, moveCount: 2 },
    { type: 'oll', moveStart: 4, moveCount: 1 },
    { type: 'pll', moveStart: 5, moveCount: 1 },
  ];
  const plan = { crossColor: 'white', moves, states: moves.map(() => ({ facelets: solved })), stages };
  const expectIds = (got, expected, label) => {
    if (got.slice().sort().join(',') !== expected) throw new Error(`${label}: got ${got.join(',')}`);
  };
  const WHITE_CROSS = 'e0,e1,e2,e3,m0';
  const YELLOW_CROSS = 'e4,e5,e6,e7,m3';
  if (highlightKeysForStage(null, 0, 0).length !== 0) throw new Error('null plan highlights nothing');
  if (highlightKeysForStage(plan, 0, 0, 'off').length !== 0) throw new Error('off mode highlights nothing');
  if (highlightKeysForStage({ stages: [] }, 0, 0).length !== 0) throw new Error('empty plan highlights nothing');
  for (const mode of ['remaining', 'next', 'all']) {
    // Mid-stage: the turn R would also move many other pieces, but Cross/F2L
    // must still outline only the cross edges + white centre / F2L pair + centre.
    expectIds(highlightKeysForStage(plan, 0, 0, mode), WHITE_CROSS, `white cross mode ${mode}`);
    expectIds(highlightKeysForStage(plan, 0, 1, mode), WHITE_CROSS, `white cross mid mode ${mode}`);
    expectIds(highlightKeysForStage(plan, 1, 2, mode), 'c0,e8,m0', `white F2L FR mode ${mode}`);
    expectIds(highlightKeysForStage(plan, 1, 3, mode), 'c0,e8,m0', `white F2L FR late mode ${mode}`);
  }
  const yellow = { ...plan, crossColor: 'yellow', stages: [
    { type: 'cross', moveStart: 0, moveCount: 2 },
    { type: 'f2l', slot: 'BL', moveStart: 2, moveCount: 2 },
  ] };
  expectIds(highlightKeysForStage(yellow, 0, 0, 'remaining'), YELLOW_CROSS, 'yellow cross');
  expectIds(highlightKeysForStage(yellow, 1, 2, 'next'), 'c6,e10,m3', 'yellow F2L BL');
  // Stage index clamps to the available stages (no crash on stale indices).
  expectIds(highlightKeysForStage(yellow, 99, 0, 'remaining'), 'c6,e10,m3', 'clamped stage index');

  // OLL/PLL outline only the single active notation's moved cubies plus the
  // cross-coloured centre, in every non-off highlight mode.
  const withCenter = (ids, center) => (ids.includes(center) ? ids.slice() : [...ids, center]);
  const sorted = (ids) => ids.slice().sort().join(',');
  const rKeys = withCenter(willMoveCubieIds(solved, [moves[4]]), 'm0');
  const uKeys = withCenter(willMoveCubieIds(solved, [moves[5]]), 'm0');
  for (const mode of ['remaining', 'next', 'all']) {
    expectIds(highlightKeysForStage(plan, 2, 4, mode), sorted(rKeys), `OLL active move mode ${mode}`);
    expectIds(highlightKeysForStage(plan, 2, 5, mode), sorted(rKeys), `OLL after its move mode ${mode}`);
    expectIds(highlightKeysForStage(plan, 3, 6, mode), sorted(uKeys), `PLL active last move mode ${mode}`);
  }
  expectIds(highlightKeysForStage(plan, 2, 6, 'next'), sorted(rKeys), 'next mode past move keeps last active notation');

  // Multi-move OLL stage: active notation follows moveIndex and activeMove override.
  const ollMoves = ['R', 'U', 'F'];
  const ollPlan = {
    crossColor: 'white',
    moves: ollMoves,
    states: ollMoves.map(() => ({ facelets: solved })),
    stages: [{ type: 'oll', moveStart: 0, moveCount: ollMoves.length }],
  };
  const ollStage = ollPlan.stages[0];
  if (stageActiveMoveIndex(ollStage, 0, 3) !== 0) throw new Error('active move at stage start');
  if (stageActiveMoveIndex(ollStage, 1, 3) !== 0) throw new Error('active move after first turn');
  if (stageActiveMoveIndex(ollStage, 2, 3) !== 1) throw new Error('active move mid stage');
  if (stageActiveMoveIndex({ moveStart: 2, moveCount: 3 }, 0, 6) !== 2) throw new Error('active move clamps to stage start');
  if (stageActiveMoveIndex({ moveStart: 2, moveCount: 3 }, 5, 6) !== 4) throw new Error('active move at stage end');
  if (stageActiveMoveIndex({ moveStart: 0, moveCount: 0 }, 0, 3) !== -1) throw new Error('zero-move stage has no active move');
  const rOnly = sorted(withCenter(willMoveCubieIds(solved, [ollMoves[0]]), 'm0'));
  const uOnly = sorted(withCenter(willMoveCubieIds(solved, [ollMoves[1]]), 'm0'));
  const fOnly = sorted(withCenter(willMoveCubieIds(solved, [ollMoves[2]]), 'm0'));
  expectIds(highlightKeysForStage(ollPlan, 0, 1, 'remaining'), rOnly, 'OLL moveIndex 1 shows move 0');
  expectIds(highlightKeysForStage(ollPlan, 0, 2, 'remaining'), uOnly, 'OLL moveIndex 2 shows move 1');
  expectIds(highlightKeysForStage(ollPlan, 0, 2, 'remaining', 2), fOnly, 'explicit activeMove overrides default');
  if (highlightKeysForStage(ollPlan, 0, 2, 'remaining', -1).length !== 0) throw new Error('negative activeMove highlights nothing');
  if (highlightKeysForStage(ollPlan, 0, 0, 'off', 0).length !== 0) throw new Error('off mode ignores activeMove');
  const zeroPlan = { crossColor: 'white', moves: [], states: [{ facelets: solved }], stages: [{ type: 'oll', moveStart: 0, moveCount: 0 }] };
  if (highlightKeysForStage(zeroPlan, 0, 0, 'remaining').length !== 0) throw new Error('zero-move OLL stage highlights nothing');
  // A whole-cube rotation active notation leaves only the cross centre.
  const rotPlan = {
    crossColor: 'white',
    moves: ["x'"],
    states: [{ facelets: solved }, { facelets: solved }],
    stages: [{ type: 'pll', moveStart: 0, moveCount: 1 }],
  };
  expectIds(highlightKeysForStage(rotPlan, 0, 0, 'remaining'), 'm0', 'rotation active notation keeps cross centre');
}
console.log('stage highlight keys ok');

// 4) Dynamic "will move" highlight keys
{
  const solved = new Cube().toFacelets().join('');
  const sorted = (ids) => ids.slice().sort().join(',');
  const rSet = 'c0,c3,c4,c7,e0,e11,e4,e8,m1';
  // R / R2 turn the whole right layer: 4 corners + 4 edges + R centre (9),
  // including D-layer / F2L pieces while untouched L-side pieces stay out.
  if (sorted(willMoveCubieIds(solved, ['R'])) !== rSet) throw new Error('R moving set wrong');
  if (sorted(willMoveCubieIds(solved, ['R2'])) !== rSet) throw new Error('R2 moving set wrong');
  if (willMoveCubieIds(solved, ['R2']).includes('e9')) throw new Error('untouched FL edge should stay dim');
  // Wide and slice moves include their middle layer: centers in the turning
  // layers travel with the slice and count as moving pieces too.
  const wide = willMoveCubieIds(solved, ['r']);
  if (wide.length !== 17 || !wide.includes('e1') || !wide.includes('m1')
    || !wide.includes('m0') || !wide.includes('m2') || !wide.includes('m3') || !wide.includes('m5')
    || wide.includes('m4') || wide.includes('e9')) throw new Error('wide r moving set wrong');
  if (sorted(willMoveCubieIds(solved, ['M'])) !== 'e1,e3,e5,e7,m0,m2,m3,m5') throw new Error('slice M moving set wrong');
  if (sorted(willMoveCubieIds(solved, ['E'])) !== 'e10,e11,e8,e9,m1,m2,m4,m5') throw new Error('slice E moving set wrong');
  if (sorted(willMoveCubieIds(solved, ['S'])) !== 'e0,e2,e4,e6,m0,m1,m3,m4') throw new Error('slice S moving set wrong');
  // Whole-cube rotations never mark everything as moving; later turns still
  // pick the re-oriented cubies correctly.
  if (willMoveCubieIds(solved, ['y']).length !== 0) throw new Error('rotation y should not highlight');
  if (sorted(willMoveCubieIds(solved, ['R', 'y'])) !== rSet) throw new Error('trailing rotation y added highlights');
  const yR = willMoveCubieIds(solved, ['y', 'R']);
  // After y, the R face carries the old B centre cap (m5), not m1.
  if (sorted(yR) !== 'c2,c3,c6,c7,e10,e11,e3,e7,m5') throw new Error('rotation y + R moving set wrong');
  // Monotonic shrink across a real algorithm with whole-cube rotations (PLL Aa)
  // and double turns (OLL 22).
  for (const alg of ["x R' U R' D2 R U' R' D2 R2 x'", "R U2 R2 U' R2 U' R2 U2 R"]) {
    const moves = parseAlg(alg);
    const start = new Cube().applyAlg(invertAlg(moves));
    const states = [start.toFacelets().join('')];
    const cube = start.clone();
    for (const mv of moves) {
      cube.applyMove(mv);
      states.push(cube.toFacelets().join(''));
    }
    let prev = null;
    for (let i = 0; i < states.length; i++) {
      const cur = new Set(willMoveCubieIds(states[i], moves.slice(i)));
      if (i === states.length - 1 && cur.size !== 0) throw new Error(`solved state still highlighted for ${alg}`);
      if (prev) {
        for (const id of cur) if (!prev.has(id)) throw new Error(`moving set grew at step ${i} for ${alg}: ${id}`);
      }
      prev = cur;
    }
  }
  // OLL 22 opens with R and R2: F2L / white-layer cubies moved by the right
  // slice must be highlighted, not filtered out as "non-U-layer".
  {
    const moves = parseAlg("R U2 R2 U' R2 U' R2 U2 R");
    const start = new Cube().applyAlg(invertAlg(moves)).toFacelets().join('');
    const keys = new Set(willMoveCubieIds(start, moves));
    for (const id of ['c4', 'c7', 'e4', 'e8', 'e11', 'm1']) {
      if (!keys.has(id)) throw new Error(`OLL 22 start missing right-slice cubie ${id}`);
    }
    if (keys.size >= 26) throw new Error('OLL 22 start should leave untouched cubies dimmed');
  }
}
console.log('dynamic highlight helpers ok');

// 5) Center-cap tracking: M/E/S four-way permutation and H-Perm M2 state
{
  const col = (f, base, c) => `${f[base + c]}${f[base + 3 + c]}${f[base + 6 + c]}`;
  // H-Perm (library frame: U yellow, D white, F blue, B green).
  const hMoves = parseAlg('M2 U M2 U2 M2 U M2');
  const start = new Cube().applyAlg(invertAlg(hMoves));
  const f0 = start.toFacelets().join('');
  // Move 0/7: UF shows green (B) on the F face, F center blue (F), DF blue (F).
  if (f0[19] !== 'B' || f0[22] !== 'F' || f0[25] !== 'F') throw new Error(`H-Perm start F column wrong: ${col(f0, 18, 1)}`);
  const afterM2 = start.clone().applyMove('M2');
  const f1 = afterM2.toFacelets().join('');
  if (col(f1, 0, 1) !== 'DDD') throw new Error(`H-Perm M2 U middle column should be white/white/white, got ${col(f1, 0, 1)}`);
  if (col(f1, 18, 1) !== 'BBF') throw new Error(`H-Perm M2 F middle column should be green/green/blue, got ${col(f1, 18, 1)}`);
  if (f1[4] !== 'D' || f1[22] !== 'B' || f1[31] !== 'U' || f1[49] !== 'F') {
    throw new Error('H-Perm M2 centers should swap U<->D and F<->B');
  }
  const solvedEnd = start.clone().applyAlg(hMoves).toFacelets().join('');
  if (solvedEnd !== new Cube().toFacelets().join('')) throw new Error('H-Perm should finish solved with centers home');

  // E (like D, +90 about y): F->R->B->L->F center cycle (+ the same for edges).
  {
    const cube = new Cube().applyMove('E');
    const expected = [0, 2, 4, 3, 5, 1]; // centers[spatial face] = home face
    if (cube.centers.join() !== expected.join()) throw new Error(`E center permutation wrong: ${[...cube.centers]}`);
    const f = cube.toFacelets().join('');
    if (f[4] !== 'U' || f[13] !== 'F' || f[22] !== 'L' || f[31] !== 'D' || f[40] !== 'B' || f[49] !== 'R') {
      throw new Error(`E center facelets wrong: ${[4, 13, 22, 31, 40, 49].map((i) => f[i]).join('')}`);
    }
    const e2 = new Cube().applyAlg('E2');
    if (e2.centers.join() !== [0, 4, 5, 3, 1, 2].join()) throw new Error('E2 center permutation wrong');
    const e4 = new Cube().applyAlg('E E E E');
    if (e4.centers.join() !== '0,1,2,3,4,5') throw new Error('E^4 did not return centers home');
  }
  // S (like F, -90 about z): U->R->D->L->U center cycle (+ the same for edges).
  {
    const cube = new Cube().applyMove('S');
    const expected = [4, 0, 2, 1, 3, 5];
    if (cube.centers.join() !== expected.join()) throw new Error(`S center permutation wrong: ${[...cube.centers]}`);
    const f = cube.toFacelets().join('');
    if (f[4] !== 'L' || f[13] !== 'U' || f[22] !== 'F' || f[31] !== 'R' || f[40] !== 'D' || f[49] !== 'B') {
      throw new Error(`S center facelets wrong: ${[4, 13, 22, 31, 40, 49].map((i) => f[i]).join('')}`);
    }
    const s2 = new Cube().applyAlg('S2');
    if (s2.centers.join() !== [3, 4, 2, 0, 1, 5].join()) throw new Error('S2 center permutation wrong');
    const s4 = new Cube().applyAlg('S S S S');
    if (s4.centers.join() !== '0,1,2,3,4,5') throw new Error('S^4 did not return centers home');
  }
  // M (like L, +90 about x): U->F->D->B->U center cycle; M2 swaps U<->D and F<->B.
  {
    const m1 = new Cube().applyMove('M');
    if (m1.centers.join() !== [5, 1, 0, 2, 4, 3].join()) throw new Error(`M center permutation wrong: ${[...m1.centers]}`);
    const m2 = new Cube().applyMove('M2');
    if (m2.centers.join() !== [3, 1, 5, 0, 4, 2].join()) throw new Error(`M2 center permutation wrong: ${[...m2.centers]}`);
  }
}
console.log('center tracking helpers ok');
