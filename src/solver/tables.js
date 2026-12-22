// Pattern databases and move data for the solver.
// Everything here is generated at runtime from the engine's move tables.

import { FACE_MOVES, MOVES_BY_NAME, CORNER_DEFS, EDGE_DEFS } from '../cube/engine.js';

// ---------------------------------------------------------------------------
// Per-move destination/orientation data for a single piece
// ---------------------------------------------------------------------------
export function makeCornerMoveData(move) {
  const dest = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let d = 0; d < 8; d++) {
    const s = move.cpSrc[d];
    dest[s] = d;
    co[s] = move.coAdd[d];
  }
  return { dest, co };
}

export function makeEdgeMoveData(move) {
  const dest = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let d = 0; d < 12; d++) {
    const s = move.epSrc[d];
    dest[s] = d;
    eo[s] = move.eoAdd[d];
  }
  return { dest, eo };
}

const cornerDataCache = new Map();
const edgeDataCache = new Map();
export function cornerMoveData(move) {
  let d = cornerDataCache.get(move);
  if (!d) { d = makeCornerMoveData(move); cornerDataCache.set(move, d); }
  return d;
}
export function edgeMoveData(move) {
  let d = edgeDataCache.get(move);
  if (!d) { d = makeEdgeMoveData(move); edgeDataCache.set(move, d); }
  return d;
}

export const FACE_MOVE_DATA = FACE_MOVES.map((m) => ({
  move: m,
  corner: cornerMoveData(m),
  edge: edgeMoveData(m),
}));

// ---------------------------------------------------------------------------
// Cross PDB: 4 edges, exact distance to the cross goal
// ---------------------------------------------------------------------------
export const CROSS_PDB_SIZE = 12 * 12 * 12 * 12 * 16; // 331776

export function crossIndex(pos, ori) {
  return ((((pos[0] * 12 + pos[1]) * 12 + pos[2]) * 12 + pos[3]) * 16)
    | (ori[0] | (ori[1] << 1) | (ori[2] << 2) | (ori[3] << 3));
}

function decodeCrossIndex(idx) {
  const ori = [idx & 1, (idx >> 1) & 1, (idx >> 2) & 1, (idx >> 3) & 1];
  let rest = idx >>> 4;
  const p3 = rest % 12; rest = (rest / 12) | 0;
  const p2 = rest % 12; rest = (rest / 12) | 0;
  const p1 = rest % 12; rest = (rest / 12) | 0;
  const p0 = rest;
  return { pos: [p0, p1, p2, p3], ori };
}

const crossPdbCache = new Map();

/**
 * Build (or return cached) exact cross distance table for a target color.
 * targetFace: 'U' (white) or 'D' (yellow), or any color face.
 */
export function getCrossPdb(targetFace = 'U') {
  if (crossPdbCache.has(targetFace)) return crossPdbCache.get(targetFace);

  const targetEdges = [];
  for (let i = 0; i < 12; i++) {
    if (EDGE_DEFS[i].faces.includes(targetFace)) targetEdges.push(i);
  }
  if (targetEdges.length !== 4) throw new Error(`Bad cross color ${targetFace}`);

  // A cross edge's goal is its home slot on the same layer as targetFace
  // (U layer 0..3 for white, D layer 4..7 for yellow).
  const goalPositions = targetEdges.map((q) => {
    const other = EDGE_DEFS[q].faces.find((f) => f !== targetFace);
    const p = EDGE_DEFS.findIndex((e) => e.faces.includes(targetFace) && e.faces.includes(other));
    if (p < 0) throw new Error(`No goal for edge ${EDGE_DEFS[q].name}`);
    return p;
  });

  const dist = new Uint8Array(CROSS_PDB_SIZE).fill(255);
  const goalIdx = crossIndex(goalPositions, [0, 0, 0, 0]);
  dist[goalIdx] = 0;
  const queue = new Int32Array(190080);
  let head = 0, tail = 0;
  queue[tail++] = goalIdx;

  const data = FACE_MOVE_DATA;
  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx];
    const { pos, ori } = decodeCrossIndex(idx);
    for (let mi = 0; mi < 18; mi++) {
      const md = data[mi].edge;
      let nidx = 0;
      let bits = 0;
      for (let k = 0; k < 4; k++) {
        const p = pos[k];
        const np = md.dest[p];
        nidx = nidx * 12 + np;
        bits |= (ori[k] ^ md.eo[p]) << k;
      }
      nidx = nidx * 16 + bits;
      if (dist[nidx] === 255) {
        dist[nidx] = d + 1;
        queue[tail++] = nidx;
      }
    }
  }

  const pdb = { targetFace, targetEdges, goalPositions, dist };
  crossPdbCache.set(targetFace, pdb);
  return pdb;
}

// ---------------------------------------------------------------------------
// Pair PDB: one corner + one edge, exact distance to a solved slot
// ---------------------------------------------------------------------------
export const PAIR_PDB_SIZE = 8 * 3 * 12 * 2; // 576

export function pairIndex(cPos, cOri, ePos, eOri) {
  return (((cPos * 3 + cOri) * 12 + ePos) * 2) + eOri;
}

function decodePairIndex(idx) {
  const eOri = idx & 1;
  let rest = idx >>> 1;
  const ePos = rest % 12; rest = (rest / 12) | 0;
  const cOri = rest % 3; rest = (rest / 3) | 0;
  return { cPos: rest, cOri, ePos, eOri };
}

const pairPdbCache = new Map();

/**
 * Build (or return cached) exact distance for one F2L pair under a move set.
 * moveNames should be an array like ["R","R2","R'","U",...].
 */
export function getPairPdb(cornerPiece, edgePiece, cornerGoal, edgeGoal, moveNames) {
  const key = `${cornerPiece}|${edgePiece}|${cornerGoal}|${edgeGoal}|${moveNames.join(',')}`;
  if (pairPdbCache.has(key)) return pairPdbCache.get(key);

  const moves = moveNames.map((n) => {
    const m = MOVES_BY_NAME.get(n);
    if (!m) throw new Error(`Unknown move in pair PDB: ${n}`);
    return { name: n, corner: cornerMoveData(m), edge: edgeMoveData(m) };
  });

  const dist = new Uint8Array(PAIR_PDB_SIZE).fill(255);
  const goalIdx = pairIndex(cornerGoal, 0, edgeGoal, 0);
  dist[goalIdx] = 0;
  const queue = new Int32Array(PAIR_PDB_SIZE);
  let head = 0, tail = 0;
  queue[tail++] = goalIdx;

  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx];
    const { cPos, cOri, ePos, eOri } = decodePairIndex(idx);
    for (const m of moves) {
      const ncp = m.corner.dest[cPos];
      const nco = (cOri + m.corner.co[cPos]) % 3;
      const nep = m.edge.dest[ePos];
      const neo = eOri ^ m.edge.eo[ePos];
      const nidx = pairIndex(ncp, nco, nep, neo);
      if (dist[nidx] === 255) {
        dist[nidx] = d + 1;
        queue[tail++] = nidx;
      }
    }
  }

  const pdb = { cornerPiece, edgePiece, cornerGoal, edgeGoal, moveNames, dist };
  pairPdbCache.set(key, pdb);
  return pdb;
}

// ---------------------------------------------------------------------------
// Tracked pieces for F2L search
// ---------------------------------------------------------------------------
// Order: 4 cross edges, 4 F2L edges (FR FL BL BR), 4 F2L corners (DFR DLF DBL DRB)
export const F2L_EDGE_PIECES = [8, 9, 10, 11];
export const F2L_CORNER_PIECES = [4, 5, 6, 7];
export const SLOT_NAMES = ['FR', 'FL', 'BL', 'BR'];

/** Find position/orientation of an edge piece in a Cube. */
export function findEdge(cube, piece) {
  for (let p = 0; p < 12; p++) if (cube.ep[p] === piece) return { pos: p, ori: cube.eo[p] };
  throw new Error(`edge ${piece} not found`);
}
export function findCorner(cube, piece) {
  for (let p = 0; p < 8; p++) if (cube.cp[p] === piece) return { pos: p, ori: cube.co[p] };
  throw new Error(`corner ${piece} not found`);
}

/**
 * Build the 12 tracked pieces for a solve:
 * cross edges first (4), then F2L edges, then F2L corners.
 */
export function initTracked(cube, crossTarget = 'U') {
  const crossPdb = getCrossPdb(crossTarget);
  const pos = new Uint8Array(12);
  const ori = new Uint8Array(12);
  for (let i = 0; i < 4; i++) {
    const f = findEdge(cube, crossPdb.targetEdges[i]);
    pos[i] = f.pos; ori[i] = f.ori;
  }
  for (let i = 0; i < 4; i++) {
    const f = findEdge(cube, F2L_EDGE_PIECES[i]);
    pos[4 + i] = f.pos; ori[4 + i] = f.ori;
  }
  for (let i = 0; i < 4; i++) {
    const f = findCorner(cube, F2L_CORNER_PIECES[i]);
    pos[8 + i] = f.pos; ori[8 + i] = f.ori;
  }
  return { pos, ori };
}
