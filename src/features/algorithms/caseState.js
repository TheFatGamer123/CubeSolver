// Pure cube-state helpers for the algorithm library: initial inverse states,
// PLL permutation arrows, OLL masks and F2L target-pair facelets.
//
// Every algorithm starts from the inverse of itself applied to a solved cube,
// so executing the algorithm brings the cube back to solved. The library
// viewer uses the standard Western yellow-top frame: yellow U, white D,
// blue F, green B, red R, orange L.
import {
  Cube, parseAlg, invertAlg, FACE_ORDER, FACE_START,
  CORNER_FACELETS, EDGE_FACELETS,
} from '../../core/cubeState.js';
import { primaryAlgorithm } from './data/index.js';
import { F2L_SLOTS, F2L_SLOT_INFO, normalizeSlot } from './f2lTools.js';

// Library frame: yellow U, white D, blue F, green B, red R, orange L.
export const LIBRARY_COLORS = {
  U: '#f4cb1b',
  D: '#e9ecef',
  R: '#d22328',
  F: '#1f50c4',
  L: '#e5801b',
  B: '#1a9e4f',
};

export const LIBRARY_COLOR_MAP = LIBRARY_COLORS;

export const LIBRARY_COLOR_NAMES = {
  U: 'yellow', D: 'white', R: 'red', F: 'blue', L: 'orange', B: 'green',
};

export const SOLVED_FACELETS = FACE_ORDER.map((f) => f.repeat(9)).join('');

const stateCache = new Map();

/**
 * Build move list and facelet states for an algorithm starting from its
 * inverse. states[0] = unsolved start, states[N] = solved.
 */
export function buildAlgorithmStates(movesInput) {
  const key = Array.isArray(movesInput) ? movesInput.join(' ') : String(movesInput ?? '').trim();
  if (stateCache.has(key)) return stateCache.get(key);
  const moves = Array.isArray(movesInput) ? movesInput.slice() : parseAlg(key);
  if (!moves.length) throw new Error('Algorithm is empty.');
  const startCube = new Cube().applyAlg(invertAlg(moves));
  const cube = startCube.clone();
  const states = [cube.toFacelets().join('')];
  for (const mv of moves) {
    cube.applyMove(mv);
    states.push(cube.toFacelets().join(''));
  }
  const entry = {
    moves,
    states,
    startCube,
    endCube: cube,
    solved: states[states.length - 1] === SOLVED_FACELETS,
  };
  if (stateCache.size > 256) stateCache.clear();
  stateCache.set(key, entry);
  return entry;
}

/** Start cube for a case's primary curated algorithm (used by icons). */
export function caseStartCube(item) {
  const primary = primaryAlgorithm(item);
  if (!primary.moves) return null;
  try {
    return buildAlgorithmStates(primary.moves).startCube;
  } catch (err) {
    console.warn(`Could not compute state for ${item && item.id}:`, err);
    return null;
  }
}

/**
 * Canonical PLL diagrams, matched to the standard / Cubology arrow layout.
 * Each state only permutes the four U-layer corners and edges (co = eo = 0).
 * Every entry sits in the primary algorithm's AUF double coset, so a U turn
 * before and/or after the algorithm solves it.
 * cp / ep digits are piece indices at positions 0..3:
 *   corners 0 URF, 1 UFL, 2 ULB, 3 UBR
 *   edges   0 UR,  1 UF,  2 UL,  3 UB
 */
export const PLL_CANONICAL_STATES = {
  Aa: { cp: '2130', ep: '0123' },
  Ab: { cp: '3102', ep: '0123' },
  E: { cp: '3210', ep: '0123' },
  F: { cp: '0213', ep: '0321' },
  Ga: { cp: '3120', ep: '2031' },
  Gb: { cp: '3120', ep: '1302' },
  Gc: { cp: '3120', ep: '2310' },
  Gd: { cp: '3120', ep: '3201' },
  H: { cp: '0123', ep: '2301' },
  Ja: { cp: '1023', ep: '1023' },
  Jb: { cp: '3120', ep: '1023' },
  Na: { cp: '0321', ep: '2103' },
  Nb: { cp: '2103', ep: '2103' },
  Ra: { cp: '0213', ep: '1023' },
  Rb: { cp: '0132', ep: '1023' },
  T: { cp: '3120', ep: '2103' },
  Ua: { cp: '0123', ep: '3102' },
  Ub: { cp: '0123', ep: '2130' },
  V: { cp: '2103', ep: '3120' },
  Y: { cp: '2103', ep: '0132' },
  Z: { cp: '0123', ep: '1032' },
};

/** Canonical start cube for a PLL diagram (falls back to the raw inverse). */
export function canonicalPllCube(item) {
  const spec = item && PLL_CANONICAL_STATES[item.id];
  if (!spec) return caseStartCube(item);
  const cube = new Cube();
  for (let i = 0; i < 4; i++) {
    cube.cp[i] = spec.cp.charCodeAt(i) - 48;
    cube.ep[i] = spec.ep.charCodeAt(i) - 48;
  }
  return cube;
}

export function faceColorHex(code, palette = null) {
  const custom = palette && typeof palette === 'object' ? palette[code] : '';
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  return LIBRARY_COLORS[code] || '#2A2F35';
}

/** OLL pattern as a 3×3 boolean mask (true = yellow sticker facing up). */
export function ollMask(facelets) {
  return facelets.slice(0, 9).split('').map((code) => code === 'U');
}

/**
 * Top-layer side strips around the U face, ordered for a top-down diagram
 * with the front face at the bottom (blue front, green back, red right,
 * orange left in the library colour frame).
 */
export function pllSideStrips(facelets) {
  return {
    top: [facelets[47], facelets[46], facelets[45]], // B row, left to right
    right: [facelets[11], facelets[10], facelets[9]], // R row, back to front
    bottom: [facelets[18], facelets[19], facelets[20]], // F row, left to right
    left: [facelets[36], facelets[37], facelets[38]], // L row, back to front
  };
}

// Top-layer ring positions as 3×3 grid coordinates [col, row].
const CORNER_GRID = [[2, 2], [0, 2], [0, 0], [2, 0]];
const EDGE_GRID = [[2, 1], [1, 2], [0, 1], [1, 0]];

/** Center of a top-face sticker in the 0..96 PLL icon, from [col, row]. */
export function pllGridPoint([col, row]) {
  return [29 + col * 19, 29 + row * 19];
}

/** 3×3 grid of sticker centers: PLL_GRID_POINTS[row][col] = [x, y]. */
export const PLL_GRID_POINTS = [0, 1, 2].map((row) => [0, 1, 2].map((col) => pllGridPoint([col, row])));

/**
 * U-layer permutation arrows for a PLL start state, in 3×3 grid coordinates
 * [col, row] (col, row ∈ {0, 1, 2}; [0, 0] is the top-left corner).
 * An arrow from p to q means the piece sitting at p belongs at q, so solving
 * moves it p → q. 2-cycles become one double-headed arrow (`both: true`);
 * 3- and 4-cycles become single-headed directed arrows.
 */
export function pllArrows(startCube) {
  const arrows = [];
  if (!startCube) return arrows;
  const kinds = [
    ['corner', startCube.cp, CORNER_GRID],
    ['edge', startCube.ep, EDGE_GRID],
  ];
  for (const [kind, perm, gridByPos] of kinds) {
    const seen = new Set();
    for (let p = 0; p < 4; p++) {
      if (seen.has(p)) continue;
      const first = perm[p];
      if (!(first >= 0 && first < 4) || first === p) {
        seen.add(p);
        continue;
      }
      const cycle = [];
      let q = p;
      while (q >= 0 && q < 4 && !seen.has(q)) {
        seen.add(q);
        cycle.push(q);
        q = perm[q];
      }
      if (q !== p) continue; // not a clean U-layer cycle
      if (cycle.length === 2) {
        const [a, b] = cycle[0] < cycle[1] ? cycle : [cycle[1], cycle[0]];
        arrows.push({ kind, from: gridByPos[a].slice(), to: gridByPos[b].slice(), both: true });
      } else if (cycle.length > 2) {
        for (let i = 0; i < cycle.length; i++) {
          const a = cycle[i];
          const b = cycle[(i + 1) % cycle.length];
          arrows.push({ kind, from: gridByPos[a].slice(), to: gridByPos[b].slice(), both: false });
        }
      }
    }
  }
  return arrows;
}

/** Center coordinates of U-layer positions inside the 0..96 PLL icon viewBox. */
export const PLL_POINTS = {
  corner: CORNER_GRID.map(pllGridPoint),
  edge: EDGE_GRID.map(pllGridPoint),
};

/**
 * Stable cubie keys (home ids) of the F2L target pair in the library frame:
 * the DFR corner (white-blue-red, c4) and the FR edge (blue-red, e8). Every
 * library F2L algorithm inserts these two pieces into the front-right slot.
 */
export const F2L_TARGET_CUBIE_KEYS = ['c4', 'e8'];

/** Home cubie keys (highlight ids) for an F2L slot, e.g. FL -> ['c5', 'e9']. */
export function f2lSlotCubieKeys(slot = 'FR') {
  const key = normalizeSlot(slot) || 'FR';
  return F2L_SLOT_INFO[key].keys.slice();
}

/** Target home corner/edge indices for an F2L slot. */
export function f2lSlotPieces(slot = 'FR') {
  const key = normalizeSlot(slot) || 'FR';
  return { slot: key, corner: F2L_SLOT_INFO[key].corner, edge: F2L_SLOT_INFO[key].edge };
}

/** True when the slot's home corner and edge are solved in place. */
export function f2lSlotSolved(cube, slot = 'FR') {
  const { corner, edge } = f2lSlotPieces(slot);
  if (!cube) return false;
  return cube.cp[corner] === corner && cube.co[corner] === 0
    && cube.ep[edge] === edge && cube.eo[edge] === 0;
}

/** Facelet indices of the target pair (corner + edge) for an F2L slot at start. */
export function f2lTargetFaceletsForSlot(startCube, slot = 'FR') {
  const set = new Set();
  if (!startCube) return set;
  const { corner, edge } = f2lSlotPieces(slot);
  const cornerPos = startCube.cp.indexOf(corner);
  if (cornerPos >= 0) for (const idx of CORNER_FACELETS[cornerPos]) set.add(idx);
  const edgePos = startCube.ep.indexOf(edge);
  if (edgePos >= 0) for (const idx of EDGE_FACELETS[edgePos]) set.add(idx);
  return set;
}

/** Facelet indices of the F2L target pair (FR corner + FR edge) at start. */
export function f2lTargetFacelets(startCube) {
  return f2lTargetFaceletsForSlot(startCube, 'FR');
}

/**
 * Per-facelet role for the F2L icon (54 entries):
 *  - 'pair'   stickers of the target corner + edge pieces for the slot
 *  - 'base'   centers and D-layer cross edges (dim frame of reference)
 *  - 'hidden' last-layer pieces and the other three F2L pairs (blacked out)
 */
export function f2lFaceletRolesForSlot(startCube, slot = 'FR') {
  const roles = new Array(54).fill('hidden');
  for (const face of FACE_ORDER) roles[FACE_START[face] + 4] = 'base';
  if (!startCube) return roles;
  const { corner, edge } = f2lSlotPieces(slot);
  for (let p = 0; p < 8; p++) {
    const role = startCube.cp[p] === corner ? 'pair' : 'hidden';
    for (const idx of CORNER_FACELETS[p]) roles[idx] = role;
  }
  for (let p = 0; p < 12; p++) {
    const piece = startCube.ep[p];
    const role = piece === edge ? 'pair' : (piece >= 4 && piece <= 7 ? 'base' : 'hidden');
    for (const idx of EDGE_FACELETS[p]) roles[idx] = role;
  }
  return roles;
}

export function f2lFaceletRoles(startCube) {
  return f2lFaceletRolesForSlot(startCube, 'FR');
}

export { F2L_SLOTS };
