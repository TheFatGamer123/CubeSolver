// Pure facelet-state model used by the 3D viewer and by Node tests.
//
// Given the 54-character facelet string returned by the Rust core (standard
// U, R, F, D, L, B layout, letters = sticker colours), work out where every
// cubie sits and which world directions its home axes point along. No Three.js
// dependency here, so the geometry can be checked directly against the JS
// oracle engine in tests.
import {
  FACE_ORDER,
  FACE_INDEX,
  NORMAL,
  CORNER_DEFS,
  EDGE_DEFS,
  CORNER_FACELETS,
  EDGE_FACELETS,
  MOVES_BY_NAME,
} from '../cube/engine.js';

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const CORNER_BY_COLORS = new Map(
  CORNER_DEFS.map((d, i) => [d.faces.slice().sort().join(''), i]),
);
const EDGE_BY_COLORS = new Map(
  EDGE_DEFS.map((d, i) => [d.faces.slice().sort().join(''), i]),
);

/** Parse a 54-char facelet string into per-cubie transforms. Returns null if malformed. */
export function cubiesFromFacelets(facelets) {
  if (typeof facelets !== 'string' || facelets.length !== 54) return null;
  const corners = [];
  for (let p = 0; p < 8; p++) {
    const idxs = CORNER_FACELETS[p];
    const colors = idxs.map((i) => facelets[i]);
    const home = CORNER_BY_COLORS.get(colors.slice().sort().join(''));
    if (home === undefined) return null;
    const local = [];
    const world = [];
    const homeFaces = CORNER_DEFS[home].faces;
    const posFaces = CORNER_DEFS[p].faces;
    for (let k = 0; k < 3; k++) {
      const l = homeFaces.indexOf(colors[k]);
      if (l < 0) return null;
      local.push(NORMAL[homeFaces[l]]);
      world.push(NORMAL[posFaces[k]]);
    }
    corners.push({ kind: 'corner', home, pos: CORNER_DEFS[p].pos.slice(), local, world });
  }
  const edges = [];
  for (let p = 0; p < 12; p++) {
    const idxs = EDGE_FACELETS[p];
    const colors = idxs.map((i) => facelets[i]);
    const home = EDGE_BY_COLORS.get(colors.slice().sort().join(''));
    if (home === undefined) return null;
    const local = [];
    const world = [];
    const homeFaces = EDGE_DEFS[home].faces;
    const posFaces = EDGE_DEFS[p].faces;
    for (let k = 0; k < 2; k++) {
      const l = homeFaces.indexOf(colors[k]);
      if (l < 0) return null;
      local.push(NORMAL[homeFaces[l]]);
      world.push(NORMAL[posFaces[k]]);
    }
    local.push(cross(local[0], local[1]));
    world.push(cross(world[0], world[1]));
    edges.push({ kind: 'edge', home, pos: EDGE_DEFS[p].pos.slice(), local, world });
  }
  const centers = [];
  for (let f = 0; f < 6; f++) {
    const face = FACE_ORDER[f];
    const color = facelets[f * 9 + 4];
    const home = FACE_INDEX[color];
    if (home === undefined) return null;
    const local = [NORMAL[FACE_ORDER[home]]];
    const world = [NORMAL[face]];
    centers.push({ kind: 'center', home, pos: world[0].slice(), local, world });
  }
  return { corners, edges, centers };
}

/** All 26 cubies keyed by home slot ("c0".."c7", "e0".."e11", "m0".."m5"). */
export function cubiesByHome(facelets) {
  const c = cubiesFromFacelets(facelets);
  if (!c) return null;
  const out = new Map();
  for (const x of c.corners) out.set(`c${x.home}`, x);
  for (const x of c.edges) out.set(`e${x.home}`, x);
  for (const x of c.centers) out.set(`m${x.home}`, x);
  return out;
}

/** Right-handed rotation of vector v about axis (0=x,1=y,2=z) by deg degrees. */
export function rotateVec(v, axisIdx, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y, z] = v;
  if (axisIdx === 0) return [x, y * c - z * s, y * s + z * c];
  if (axisIdx === 1) return [x * c + z * s, y, -x * s + z * c];
  return [x * c - y * s, x * s + y * c, z];
}

const FACE_SIGN = { U: 1, R: 1, F: 1, D: -1, L: -1, B: -1 };
const AXIS_IDX = { x: 0, y: 1, z: 2 };

/**
 * Geometry of a move for animation: rotation axis, signed angle (degrees,
 * right-handed) and a predicate selecting which cubie positions turn.
 */
export function moveRotation(name) {
  const m = MOVES_BY_NAME.get(name);
  if (!m) return null;
  const axisIdx = AXIS_IDX[m.axis];
  const sign = FACE_SIGN[m.face] ?? 0;
  let select;
  if (m.kind === 'face') select = (p) => p[axisIdx] === sign;
  else if (m.kind === 'wide') select = (p) => p[axisIdx] * sign >= 0;
  else if (m.kind === 'slice') select = (p) => p[axisIdx] === 0;
  else select = () => true;
  return { axisIdx, angle: m.angle, kind: m.kind, amount: m.amount, face: m.face, select };
}

/** Simulate a move on the model (used by tests to validate animation geometry). */
export function simulateTurn(cubies, moveName) {
  const rot = moveRotation(moveName);
  if (!rot) throw new Error(`unknown move ${moveName}`);
  const turn = (x) => {
    if (!rot.select(x.pos)) return x;
    return {
      ...x,
      pos: rotateVec(x.pos, rot.axisIdx, rot.angle),
      world: x.world.map((w) => rotateVec(w, rot.axisIdx, rot.angle)),
    };
  };
  return {
    corners: cubies.corners.map(turn),
    edges: cubies.edges.map(turn),
    centers: cubies.centers.map(turn),
  };
}

/**
 * Home IDs of the cubies that will be affected by `moves` from `facelets`.
 *
 * Used by the follow-along viewer for dynamic "will move" highlighting: at
 * state `i` pass `moves.slice(i)` and every cubie sitting in (or later landing
 * in) a turning layer stays bright, while untouched cubies dim. Cubies are
 * identified by their stable home key (`c0..c7`, `e0..e11`, `m0..m5`), not by
 * grid position. Centre caps travel with slice/wide turns and spin in place
 * on face turns; whole-cube rotations (x/y/z) re-orient every tracked position
 * for later moves but never mark the whole cube as moving on their own.
 */
export function willMoveCubieIds(facelets, moves) {
  const map = cubiesByHome(facelets);
  if (!map) return [];
  const items = [];
  for (const [id, c] of map) {
    items.push({ id, kind: c.kind, pos: c.pos.slice() });
  }
  const snap = (p) => [Math.round(p[0]) + 0, Math.round(p[1]) + 0, Math.round(p[2]) + 0];
  const affected = new Set();
  for (const name of moves || []) {
    const rot = moveRotation(name);
    if (!rot) continue;
    if (rot.kind === 'rotation') {
      // Re-orient every position (including centers) for later moves, but do
      // not mark the whole cube as "moving" for a whole-cube rotation.
      for (const item of items) {
        item.pos = snap(rotateVec(item.pos, rot.axisIdx, rot.angle));
      }
      continue;
    }
    for (const item of items) {
      if (!rot.select(item.pos)) continue;
      affected.add(item.id);
      item.pos = snap(rotateVec(item.pos, rot.axisIdx, rot.angle));
    }
  }
  return [...affected];
}

/** Cross-coloured centre home key for a plan layer (0 white, 1 yellow). */
function crossCenterKey(layer) {
  return layer === 0 ? 'm0' : 'm3';
}

function withCrossCenter(keys, center) {
  const out = [];
  const seen = new Set();
  for (const key of keys || []) {
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  if (center && !seen.has(center)) out.push(center);
  return out;
}

/** Human-readable description of the cubie a stage is about, for highlights. */
export function stagePieces(layer /* 0 white, 1 yellow */, stage) {
  // layer 0 = white layer lives on the U side (corners 0..3, cross edges 0..3, LL on D)
  // layer 1 = yellow layer lives on the D side (corners 4..7, cross edges 4..7, LL on U)
  const cBase = layer === 0 ? 0 : 4;
  const eBase = layer === 0 ? 0 : 4;
  const llC = layer === 0 ? 4 : 0;
  const llE = layer === 0 ? 4 : 0;
  const center = crossCenterKey(layer);
  const out = [];
  if (!stage) return out;
  if (stage.type === 'cross') {
    for (let k = 0; k < 4; k++) out.push(`e${eBase + k}`);
    out.push(center);
  } else if (stage.type === 'f2l') {
    const slot = ['FR', 'FL', 'BL', 'BR'].indexOf(stage.slot);
    if (slot >= 0) {
      out.push(`c${cBase + slot}`, `e${8 + slot}`);
    }
    out.push(center);
  } else if (stage.type === 'oll' || stage.type === 'pll') {
    for (let k = 0; k < 4; k++) out.push(`c${llC + k}`, `e${llE + k}`);
    out.push(center);
  }
  return out;
}

/**
 * Move index of the notation the UI is "on" at a landed state (`moveIndex`
 * moves done) for the stage starting at `stage.moveStart`.
 *
 * At the start of a stage the first move is active, mid-stage the move just
 * completed is active, and at the end of the stage the last move stays active.
 * Returns -1 when the stage has no moves or the range is outside the plan.
 */
export function stageActiveMoveIndex(stage, moveIndex, moveCount = 0) {
  if (!stage) return -1;
  const total = Math.max(0, Math.trunc(Number(moveCount) || 0));
  if (!total) return -1;
  const start = Math.max(0, Math.min(total, Math.trunc(Number(stage.moveStart) || 0)));
  const count = Math.max(0, Math.trunc(Number(stage.moveCount) || 0));
  const end = Math.min(total, start + count);
  if (count <= 0 || start >= end) return -1;
  const m = Math.max(0, Math.min(total, Math.trunc(Number(moveIndex) || 0)));
  if (m >= end) return end - 1;
  if (m <= start) return start;
  return m - 1;
}

/**
 * Highlight keys for the stage at `stageIdx` while sitting at `moveIndex`.
 *
 * Cross and F2L stages always outline the pieces they solve plus the
 * cross-coloured centre in every non-off highlight mode. OLL/PLL stages
 * outline only the pieces moved by the single active notation (the move the
 * move strip currently points at), plus the cross-coloured centre. Pass
 * `activeMove` to force that move index while a turn is in flight; otherwise
 * it is derived from the landed state with stageActiveMoveIndex().
 */
export function highlightKeysForStage(plan, stageIdx, moveIndex, mode = 'remaining', activeMove = null) {
  if (!plan || !Array.isArray(plan.stages) || !plan.stages.length || mode === 'off') return [];
  const idx = Math.max(0, Math.min(plan.stages.length - 1, Math.trunc(Number(stageIdx) || 0)));
  const st = plan.stages[idx];
  if (!st) return [];
  const layer = plan.crossColor === 'white' ? 0 : 1;
  const center = crossCenterKey(layer);
  if (st.type === 'cross' || st.type === 'f2l') return stagePieces(layer, st);
  const moves = Array.isArray(plan.moves) ? plan.moves : [];
  const N = moves.length;
  let active;
  if (activeMove === null || activeMove === undefined) {
    active = stageActiveMoveIndex(st, moveIndex, N);
  } else {
    active = Math.trunc(Number(activeMove));
    if (!Number.isFinite(active)) active = -1;
  }
  if (active < 0 || active >= N) return [];
  const facelets = plan.states?.[active]?.facelets || '';
  return withCrossCenter(willMoveCubieIds(facelets, [moves[active]]), center);
}
