// 3x3x3 cube engine: cubie-level state, geometric move tables, facelets, notation.
//
// Coordinate system (right-handed):
//   +x = R, +y = U, +z = F
// Clockwise face turns (viewed from outside the face) are generated from
// explicit 3D rotations of cubies + sticker normals, so there is no hand-typed
// move table that could rot.

export const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];
export const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

export const FACE_COLORS = {
  U: '#f2f2f2', // white
  R: '#d62828', // red
  F: '#1a9c4a', // green
  D: '#ffd60a', // yellow
  L: '#ff8a1e', // orange
  B: '#1e5ad6', // blue
};

export const NORMAL = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};

// Corner positions (same order as Kociemba: URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB).
// `faces` is in cyclic order, starting with the U/D face.
export const CORNER_DEFS = [
  { name: 'URF', pos: [1, 1, 1], faces: ['U', 'R', 'F'] },
  { name: 'UFL', pos: [-1, 1, 1], faces: ['U', 'F', 'L'] },
  { name: 'ULB', pos: [-1, 1, -1], faces: ['U', 'L', 'B'] },
  { name: 'UBR', pos: [1, 1, -1], faces: ['U', 'B', 'R'] },
  { name: 'DFR', pos: [1, -1, 1], faces: ['D', 'F', 'R'] },
  { name: 'DLF', pos: [-1, -1, 1], faces: ['D', 'L', 'F'] },
  { name: 'DBL', pos: [-1, -1, -1], faces: ['D', 'B', 'L'] },
  { name: 'DRB', pos: [1, -1, -1], faces: ['D', 'R', 'B'] },
];

// Edge positions (UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR).
// `faces[0]` is the primary color/face of the piece/position.
export const EDGE_DEFS = [
  { name: 'UR', pos: [1, 1, 0], faces: ['U', 'R'] },
  { name: 'UF', pos: [0, 1, 1], faces: ['U', 'F'] },
  { name: 'UL', pos: [-1, 1, 0], faces: ['U', 'L'] },
  { name: 'UB', pos: [0, 1, -1], faces: ['U', 'B'] },
  { name: 'DR', pos: [1, -1, 0], faces: ['D', 'R'] },
  { name: 'DF', pos: [0, -1, 1], faces: ['D', 'F'] },
  { name: 'DL', pos: [-1, -1, 0], faces: ['D', 'L'] },
  { name: 'DB', pos: [0, -1, -1], faces: ['D', 'B'] },
  { name: 'FR', pos: [1, 0, 1], faces: ['F', 'R'] },
  { name: 'FL', pos: [-1, 0, 1], faces: ['F', 'L'] },
  { name: 'BL', pos: [-1, 0, -1], faces: ['B', 'L'] },
  { name: 'BR', pos: [1, 0, -1], faces: ['B', 'R'] },
];

export const CORNER_INDEX = Object.fromEntries(CORNER_DEFS.map((d, i) => [d.name, i]));
export const EDGE_INDEX = Object.fromEntries(EDGE_DEFS.map((d, i) => [d.name, i]));

const posKey = (p) => p.join(',');
const CORNER_BY_POS = new Map(CORNER_DEFS.map((d, i) => [posKey(d.pos), i]));
const EDGE_BY_POS = new Map(EDGE_DEFS.map((d, i) => [posKey(d.pos), i]));

export function rotateVec(v, axis, degrees) {
  const a = ((degrees % 360) + 360) % 360;
  let [x, y, z] = v;
  const step = () => {
    if (axis === 'x') return [x, -z, y];
    if (axis === 'y') return [z, y, -x];
    return [-y, x, z];
  };
  const r1 = step();
  if (a === 0) return [x, y, z];
  if (a === 90) return r1;
  const r2 = [r1[0], r1[1], r1[2]];
  [x, y, z] = r2;
  const s2 = step();
  if (a === 180) return s2;
  [x, y, z] = s2;
  return step();
}

const vecEq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// ---------------------------------------------------------------------------
// Facelet layout (standard net, 9 stickers per face in U,R,F,D,L,B order)
// ---------------------------------------------------------------------------
export const FACE_START = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };

export function faceletSpec(face, r, c) {
  switch (face) {
    case 'U': return { pos: [c - 1, 1, r - 1], normal: [0, 1, 0] };
    case 'R': return { pos: [1, 1 - r, 1 - c], normal: [1, 0, 0] };
    case 'F': return { pos: [c - 1, 1 - r, 1], normal: [0, 0, 1] };
    case 'D': return { pos: [c - 1, -1, 1 - r], normal: [0, -1, 0] };
    case 'L': return { pos: [-1, 1 - r, c - 1], normal: [-1, 0, 0] };
    case 'B': return { pos: [1 - c, 1 - r, -1], normal: [0, 0, -1] };
    default: throw new Error(`bad face ${face}`);
  }
}

const stickerIndex = new Map();
const faceletInfo = [];
for (const face of FACE_ORDER) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const { pos, normal } = faceletSpec(face, r, c);
      const idx = FACE_START[face] + r * 3 + c;
      stickerIndex.set(`${posKey(pos)}|${normal.join(',')}`, idx);
      faceletInfo[idx] = { face, r, c, pos, normal, index: idx };
    }
  }
}
export { faceletInfo };

function stickerOf(pos, face) {
  const idx = stickerIndex.get(`${posKey(pos)}|${NORMAL[face].join(',')}`);
  if (idx === undefined) throw new Error(`no sticker at ${pos} face ${face}`);
  return idx;
}

export const CORNER_FACELETS = CORNER_DEFS.map((d) => d.faces.map((f) => stickerOf(d.pos, f)));
export const EDGE_FACELETS = EDGE_DEFS.map((d) => d.faces.map((f) => stickerOf(d.pos, f)));

// Sanity check the net mapping: every corner/edge triple must be three distinct facelets.
for (const group of [...CORNER_FACELETS, ...EDGE_FACELETS]) {
  if (new Set(group).size !== group.length) throw new Error('duplicate facelet in piece mapping');
}

// ---------------------------------------------------------------------------
// Move generation
// ---------------------------------------------------------------------------
const FACE_BASE = [
  { face: 'U', axis: 'y', sign: 1, dir: -90 },
  { face: 'R', axis: 'x', sign: 1, dir: -90 },
  { face: 'F', axis: 'z', sign: 1, dir: -90 },
  { face: 'D', axis: 'y', sign: -1, dir: 90 },
  { face: 'L', axis: 'x', sign: -1, dir: 90 },
  { face: 'B', axis: 'z', sign: -1, dir: 90 },
];
const SUFFIX = ['', '2', "'"];
const AMOUNTS = [1, 2, 3];
// A double turn is two clockwise quarter turns, so its signed angle must keep
// the clockwise direction (R2 = -180°, same way as R) rather than always +180°.
// Both signs land on the same state, but the animation path differs: +180° for
// R2 would visibly spin the layer through R' instead of R.
const angleFor = (dir, amount) => (amount === 1 ? dir : amount === 2 ? dir * 2 : -dir);

const AXIS_OF = { x: 0, y: 1, z: 2 };

function makeTable(name, axis, angle, predicate, opts = {}) {
  const cpSrc = new Uint8Array(8);
  const coAdd = new Uint8Array(8);
  const epSrc = new Uint8Array(12);
  const eoAdd = new Uint8Array(12);

  for (let q = 0; q < 8; q++) {
    const def = CORNER_DEFS[q];
    let pos = def.pos;
    let normals = def.faces.map((f) => NORMAL[f]);
    if (predicate(pos)) {
      pos = rotateVec(pos, axis, angle);
      normals = normals.map((n) => rotateVec(n, axis, angle));
    }
    const np = CORNER_BY_POS.get(posKey(pos));
    if (np === undefined) throw new Error(`bad corner pos for ${name}`);
    cpSrc[np] = q;
    const posFaces = CORNER_DEFS[np].faces;
    let ori = 0;
    for (let i = 0; i < 3; i++) {
      if (vecEq(normals[0], NORMAL[posFaces[i]])) { ori = i; break; }
    }
    coAdd[np] = ori;
  }

  for (let q = 0; q < 12; q++) {
    const def = EDGE_DEFS[q];
    let pos = def.pos;
    let normals = def.faces.map((f) => NORMAL[f]);
    if (predicate(pos)) {
      pos = rotateVec(pos, axis, angle);
      normals = normals.map((n) => rotateVec(n, axis, angle));
    }
    const np = EDGE_BY_POS.get(posKey(pos));
    if (np === undefined) throw new Error(`bad edge pos for ${name}`);
    epSrc[np] = q;
    const primaryNormal = NORMAL[EDGE_DEFS[np].faces[0]];
    eoAdd[np] = vecEq(normals[0], primaryNormal) ? 0 : 1;
  }

  // Center caps move with wide/slice/rotation turns. The piece solver ignores
  // centers (they are fixed), but algorithm validation uses this to reject
  // sequences whose net effect is a whole-cube rotation.
  const centerDest = new Uint8Array(6);
  for (let c = 0; c < 6; c++) {
    let pos = NORMAL[FACE_ORDER[c]];
    if (predicate(pos)) pos = rotateVec(pos, axis, angle);
    const nf = FACE_ORDER.findIndex((f) => vecEq(NORMAL[f], pos));
    if (nf < 0) throw new Error(`bad center move for ${name}`);
    centerDest[c] = nf;
  }

  return {
    name, axis, angle, ...opts,
    cpSrc, coAdd, epSrc, eoAdd, centerDest,
  };
}

const ALL_MOVES = [];
const MOVES_BY_NAME = new Map();

function addMove(table) {
  ALL_MOVES.push(table);
  MOVES_BY_NAME.set(table.name, table);
}

// 18 face moves
for (const base of FACE_BASE) {
  for (let k = 0; k < 3; k++) {
    const amount = AMOUNTS[k];
    const name = base.face + SUFFIX[k];
    const table = makeTable(name, base.axis, angleFor(base.dir, amount),
      (p) => p[AXIS_OF[base.axis]] === base.sign,
      { kind: 'face', face: base.face, amount });
    addMove(table);
  }
}

// 18 wide moves (two layers): r, u, f, l, d, b
for (const base of FACE_BASE) {
  for (let k = 0; k < 3; k++) {
    const amount = AMOUNTS[k];
    const name = base.face.toLowerCase() + SUFFIX[k];
    const table = makeTable(name, base.axis, angleFor(base.dir, amount),
      (p) => p[AXIS_OF[base.axis]] * base.sign >= 0,
      { kind: 'wide', face: base.face, amount });
    addMove(table);
  }
}

// 9 slice moves: M (like L), E (like D), S (like F)
const SLICE_BASE = [
  { face: 'M', axis: 'x', dir: 90 },
  { face: 'E', axis: 'y', dir: 90 },
  { face: 'S', axis: 'z', dir: -90 },
];
for (const base of SLICE_BASE) {
  for (let k = 0; k < 3; k++) {
    const amount = AMOUNTS[k];
    const name = base.face + SUFFIX[k];
    const table = makeTable(name, base.axis, angleFor(base.dir, amount),
      (p) => p[AXIS_OF[base.axis]] === 0,
      { kind: 'slice', face: base.face, amount });
    addMove(table);
  }
}

// 9 whole-cube rotations: x, y, z (kept separate from solving moves)
const ROTATION_BASE = [
  { face: 'x', axis: 'x', dir: -90 },
  { face: 'y', axis: 'y', dir: -90 },
  { face: 'z', axis: 'z', dir: -90 },
];
export const ROTATION_MOVES = [];
for (const base of ROTATION_BASE) {
  for (let k = 0; k < 3; k++) {
    const amount = AMOUNTS[k];
    const name = base.face + SUFFIX[k];
    const table = makeTable(name, base.axis, angleFor(base.dir, amount),
      () => true,
      { kind: 'rotation', face: base.face, amount });
    ROTATION_MOVES.push(table);
    MOVES_BY_NAME.set(name, table);
  }
}

export { ALL_MOVES, MOVES_BY_NAME };

/** Net center-cap permutation of a move sequence: true if centers return home. */
export function centersReturnHome(alg) {
  const moves = typeof alg === 'string' ? parseAlg(alg) : alg;
  const perm = [0, 1, 2, 3, 4, 5];
  for (const name of moves) {
    const m = MOVES_BY_NAME.get(name);
    if (!m) throw new Error(`Unknown move: ${name}`);
    for (let c = 0; c < 6; c++) perm[c] = m.centerDest[perm[c]];
  }
  return perm.every((v, i) => v === i);
}

// Fast index of the 18 face moves: FACES order U,R,F,D,L,B x [1,2,3]
export const FACE_MOVES = ALL_MOVES.filter((m) => m.kind === 'face');
export const FACE_MOVE_INDEX = new Map(FACE_MOVES.map((m, i) => [m.name, i]));
export const MOVE_INDEX = new Map(ALL_MOVES.map((m, i) => [m.name, i]));

// ---------------------------------------------------------------------------
// Notation
// ---------------------------------------------------------------------------
/**
 * Parse an algorithm string into canonical move names.
 * Supports: U D L R F B, u d l r f b, Uw/Dw/... wide moves, M E S, x y z,
 * suffixes ' and 2. Whitespace, commas and parentheses are ignored.
 */
export function parseAlg(alg) {
  if (Array.isArray(alg)) return alg;
  const src = String(alg).trim();
  const moves = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/[\s,()[\]]/.test(ch)) { i++; continue; }
    let letter = ch;
    let j = i + 1;
    let wide = false;
    if (j < src.length && src[j] === 'w') { wide = true; j++; }
    let suffix = '';
    if (j < src.length && src[j] === "'") { suffix = "'"; j++; }
    else if (j < src.length && src[j] === '2') {
      suffix = '2'; j++;
      if (j < src.length && src[j] === "'") j++; // treat "2'" as 2
    } else if (j < src.length && src[j] === '’') { suffix = "'"; j++; }

    let base;
    if (wide) {
      base = letter.toLowerCase();
      if (!/^[udlrfb]$/.test(base)) throw new Error(`Bad wide move in alg: ${src.slice(i, j)}`);
    } else if (/^[UDLRFBudlrfbMESxyz]$/.test(letter)) {
      base = letter;
    } else {
      throw new Error(`Unexpected character "${letter}" in alg: ${alg}`);
    }
    const name = base + suffix;
    if (!MOVES_BY_NAME.has(name)) throw new Error(`Unknown move "${name}" in alg: ${alg}`);
    moves.push(name);
    i = j;
  }
  return moves;
}

export function formatAlg(moves) {
  return (Array.isArray(moves) ? moves : parseAlg(moves)).join(' ');
}

export function invertMove(name) {
  if (name.endsWith('2')) return name;
  if (name.endsWith("'")) return name.slice(0, -1);
  return name + "'";
}

export function invertAlg(alg) {
  const moves = Array.isArray(alg) ? alg : parseAlg(alg);
  return moves.slice().reverse().map(invertMove);
}

// ---------------------------------------------------------------------------
// Cube state
// ---------------------------------------------------------------------------
// Face indices 0..5 follow FACE_ORDER (U,R,F,D,L,B); the center caps are part
// of the state just like in the Rust core, so slice/wide/rotation moves carry
// them around the cube instead of leaving six fixed colours behind.
export class Cube {
  constructor() {
    this.cp = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = new Uint8Array(8);
    this.ep = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = new Uint8Array(12);
    // centers[face] = home face of the center cap currently at spatial `face`.
    this.centers = Uint8Array.from([0, 1, 2, 3, 4, 5]);
  }

  static solved() { return new Cube(); }

  clone() {
    const c = new Cube();
    c.cp = this.cp.slice(); c.co = this.co.slice();
    c.ep = this.ep.slice(); c.eo = this.eo.slice();
    c.centers = this.centers.slice();
    return c;
  }

  copyFrom(other) {
    this.cp = other.cp.slice(); this.co = other.co.slice();
    this.ep = other.ep.slice(); this.eo = other.eo.slice();
    this.centers = other.centers.slice();
    return this;
  }

  applyMove(name) {
    const m = typeof name === 'string' ? MOVES_BY_NAME.get(name) : name;
    if (!m) throw new Error(`Unknown move: ${name}`);
    const { cp, co, ep, eo, centers } = this;
    const ncp = new Uint8Array(8), nco = new Uint8Array(8);
    const nep = new Uint8Array(12), neo = new Uint8Array(12);
    const ncenters = new Uint8Array(6);
    for (let i = 0; i < 8; i++) {
      const s = m.cpSrc[i];
      ncp[i] = cp[s];
      nco[i] = (co[s] + m.coAdd[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      const s = m.epSrc[i];
      nep[i] = ep[s];
      neo[i] = eo[s] ^ m.eoAdd[i];
    }
    for (let c = 0; c < 6; c++) ncenters[m.centerDest[c]] = centers[c];
    this.cp = ncp; this.co = nco; this.ep = nep; this.eo = neo;
    this.centers = ncenters;
    return this;
  }

  applyAlg(alg) {
    const moves = typeof alg === 'string' ? parseAlg(alg) : alg;
    for (const mv of moves) this.applyMove(mv);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** Returns 54 color letters ('U','R','F','D','L','B') in net order. */
  toFacelets() {
    const f = new Array(54);
    for (let i = 0; i < 6; i++) {
      const face = FACE_ORDER[i];
      f[FACE_START[face] + 4] = FACE_ORDER[this.centers ? this.centers[i] : i];
    }
    for (let p = 0; p < 8; p++) {
      const q = this.cp[p], o = this.co[p];
      const qf = CORNER_DEFS[q].faces;
      const pf = CORNER_FACELETS[p];
      for (let i = 0; i < 3; i++) f[pf[i]] = qf[(i - o + 3) % 3];
    }
    for (let p = 0; p < 12; p++) {
      const q = this.ep[p], o = this.eo[p];
      const qf = EDGE_DEFS[q].faces;
      const pf = EDGE_FACELETS[p];
      f[pf[0]] = qf[o];
      f[pf[1]] = qf[1 - o];
    }
    return f;
  }

  equals(other) {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== other.cp[i] || this.co[i] !== other.co[i]) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== other.ep[i] || this.eo[i] !== other.eo[i]) return false;
    for (let i = 0; i < 6; i++) {
      const a = this.centers ? this.centers[i] : i;
      const b = other.centers ? other.centers[i] : i;
      if (a !== b) return false;
    }
    return true;
  }
}

// ---------------------------------------------------------------------------
// Helpers for pieces
// ---------------------------------------------------------------------------
export const CENTER_FACELETS = Object.fromEntries(FACE_ORDER.map((f) => [f, FACE_START[f] + 4]));

/** Facelet colors of an edge piece at a position with orientation (for UI). */
export function edgeColorsAt(piece, pos, ori) {
  return [EDGE_DEFS[piece].faces[ori], EDGE_DEFS[piece].faces[1 - ori]];
}

export function cornerColorsAt(piece, pos, ori) {
  const out = [];
  for (let i = 0; i < 3; i++) out.push(CORNER_DEFS[piece].faces[(i - ori + 3) % 3]);
  return out;
}

// ---------------------------------------------------------------------------
// Scramble generation
// ---------------------------------------------------------------------------
export function generateScramble(length = 20, rng = Math.random) {
  const faces = FACE_BASE.map((b) => b.face); // U R F D L B
  const opposite = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
  const out = [];
  let last = null;
  let last2 = null;
  while (out.length < length) {
    const face = faces[Math.floor(rng() * faces.length)];
    if (face === last) continue;
    // Avoid adjacent opposite-face moves in both orders (they commute).
    if (last && opposite[face] === last && FACE_ORDER.indexOf(face) < FACE_ORDER.indexOf(last)) continue;
    const amount = 1 + Math.floor(rng() * 3);
    out.push(face + SUFFIX[amount - 1]);
    last2 = last;
    last = face;
  }
  return out.join(' ');
}

/** Deterministic RNG (mulberry32) for testing. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Fast functional move application for search (operates on typed arrays)
// ---------------------------------------------------------------------------
// move is a table from MOVES_BY_NAME.
export function applyMoveState(state, move) {
  const { cp, co, ep, eo } = state;
  const ncp = new Uint8Array(8), nco = new Uint8Array(8);
  const nep = new Uint8Array(12), neo = new Uint8Array(12);
  const { cpSrc, coAdd, epSrc, eoAdd } = move;
  for (let i = 0; i < 8; i++) {
    const s = cpSrc[i];
    ncp[i] = cp[s];
    nco[i] = (co[s] + coAdd[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const s = epSrc[i];
    nep[i] = ep[s];
    neo[i] = eo[s] ^ eoAdd[i];
  }
  return { cp: ncp, co: nco, ep: nep, eo: neo };
}

export function stateFromCube(cube) {
  return {
    cp: cube.cp.slice(), co: cube.co.slice(),
    ep: cube.ep.slice(), eo: cube.eo.slice(),
    centers: cube.centers ? cube.centers.slice() : Uint8Array.from([0, 1, 2, 3, 4, 5]),
  };
}

export function cubeFromState(state) {
  const c = new Cube();
  c.cp = state.cp.slice(); c.co = state.co.slice();
  c.ep = state.ep.slice(); c.eo = state.eo.slice();
  if (state.centers) c.centers = state.centers.slice();
  return c;
}
