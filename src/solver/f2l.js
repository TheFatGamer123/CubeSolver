// F2L pair solver.
//
// For a target slot we track the 12 relevant pieces (4 cross edges, 4 F2L
// edges, 4 F2L corners). A pair is solved when its corner + edge are home.
// The heuristic is the max of exact pattern databases for:
//   - the cross edges (all 18 moves)
//   - the target pair (current move set)
//   - every already-solved pair (current move set)
// That guarantees the solution keeps the cross and earlier pairs intact.
//
// Two move sets:
//   - slot: U + the two side faces of the slot (e.g. R,U,F for FR). Fast and
//     human-like; fails when a piece is stuck in an unreachable empty slot.
//   - all: all 18 face moves. Used as a fallback (extraction) when the pair
//     cannot be reached with the slot's own faces.

import { MOVES_BY_NAME, FACE_MOVES, FACE_INDEX } from '../cube/engine.js';
import {
  getCrossPdb, getPairPdb, crossIndex, pairIndex,
  edgeMoveData, cornerMoveData, F2L_EDGE_PIECES, F2L_CORNER_PIECES, SLOT_NAMES,
} from './tables.js';
import { scoreMoves, moveBase, transitionCost } from './cost.js';

const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

// FR uses R,U,F; FL uses L,U,F; BL uses L,U,B; BR uses R,U,B.
export const SLOT_FACES = [['R', 'F'], ['L', 'F'], ['L', 'B'], ['R', 'B']];
export const SLOT_MOVESETS = SLOT_FACES.map(([a, b]) => [a, b, 'U']);

function moveEntry(name, face) {
  const m = MOVES_BY_NAME.get(name);
  return {
    name, face, faceIndex: FACE_INDEX[face],
    edge: edgeMoveData(m), corner: cornerMoveData(m),
    base: moveBase(name),
  };
}

function buildMoveData(faces) {
  const out = [];
  for (const face of faces) {
    for (const suffix of ['', '2', "'"]) out.push(moveEntry(face + suffix, face));
  }
  return out.sort((a, b) => a.base - b.base);
}

export const SLOT_MOVE_DATA = SLOT_MOVESETS.map((faces) => buildMoveData(faces));
export const SLOT_MOVE_NAMES = SLOT_MOVE_DATA.map((arr) => arr.map((m) => m.name));

const ALL_FACES = ['U', 'D', 'R', 'L', 'F', 'B'];
export const ALL_FACE_MOVE_DATA = buildMoveData(ALL_FACES);
export const ALL_FACE_MOVE_NAMES = ALL_FACE_MOVE_DATA.map((m) => m.name);

/**
 * Find the cheapest solution for one F2L slot.
 * @param tracked initTracked(cube, crossTarget) result
 * @param crossTarget 'U' or 'D'
 * @param slot 0..3 (FR, FL, BL, BR)
 * @param solvedSlots array of already-solved slots
 * @param opts { timeLimitMs, extraDepth, fullMoveSet }
 */
export function solvePair(tracked, crossTarget, slot, solvedSlots = [], opts = {}) {
  const useAll = !!opts.fullMoveSet;
  const moveData = useAll ? ALL_FACE_MOVE_DATA : SLOT_MOVE_DATA[slot];
  const moveNames = useAll ? ALL_FACE_MOVE_NAMES : SLOT_MOVE_NAMES[slot];
  return runPairSearch(tracked, crossTarget, slot, solvedSlots, moveData, moveNames, opts);
}

export function solvePairFull(tracked, crossTarget, slot, solvedSlots = [], opts = {}) {
  return runPairSearch(
    tracked, crossTarget, slot, solvedSlots, ALL_FACE_MOVE_DATA, ALL_FACE_MOVE_NAMES,
    { ...opts, fullMoveSet: true },
  );
}

function runPairSearch(tracked, crossTarget, slot, solvedSlots, moveData, moveNames, opts) {
  const timeLimitMs = opts.timeLimitMs ?? 600;
  const extraDepth = opts.extraDepth ?? 6;
  const crossPdb = getCrossPdb(crossTarget);

  const active = [slot, ...solvedSlots];
  const pdbs = active.map((j) => getPairPdb(
    F2L_CORNER_PIECES[j], F2L_EDGE_PIECES[j], 4 + j, 8 + j, moveNames,
  ));

  const pos = tracked.pos.slice();
  const ori = tracked.ori.slice();

  function heuristic() {
    let h = crossPdb.dist[crossIndex(pos, ori)];
    if (h === 255) return 255;
    for (let a = 0; a < active.length; a++) {
      const j = active[a];
      const v = pdbs[a].dist[pairIndex(pos[8 + j], ori[8 + j], pos[4 + j], ori[4 + j])];
      if (v === 255) return 255;
      if (v > h) h = v;
    }
    return h;
  }

  const h0 = heuristic();
  if (h0 === 255) {
    return { ok: false, reason: 'unreachable', slot, nodes: 0, fullMoveSet: !!opts.fullMoveSet };
  }
  if (h0 === 0) {
    return {
      ok: true, slot, best: { moves: [], cost: 0, moveCount: 0 },
      solutions: [{ moves: [], cost: 0, moveCount: 0 }],
      h0: 0, firstDepth: 0, nodes: 0, timedOut: false, fullMoveSet: !!opts.fullMoveSet,
    };
  }

  const maxDepth = Math.min(h0 + extraDepth, 16);
  const savedPos = Array.from({ length: maxDepth + 1 }, () => new Uint8Array(12));
  const savedOri = Array.from({ length: maxDepth + 1 }, () => new Uint8Array(12));
  const moves = [];
  const found = [];
  const seen = new Set();
  const deadline = performance.now() + timeLimitMs;
  let nodes = 0;
  let bestCost = Infinity;
  let best = null;
  let firstDepth = null;
  let timedOut = false;

  function dfs(g, limit, costSoFar, prevMove, prevFace, prevFaceIndex) {
    if (timedOut) return;
    if ((++nodes & 1023) === 0 && performance.now() > deadline) { timedOut = true; return; }
    const h = heuristic();
    if (h === 255) return;
    if (g + h > limit) return;
    if (costSoFar + h >= bestCost - 1e-9) return;
    if (h === 0) {
      const sol = moves.slice();
      const key = sol.join(' ');
      if (!seen.has(key)) {
        seen.add(key);
        const score = scoreMoves(sol);
        if (firstDepth === null) firstDepth = g;
        if (score.total < bestCost - 1e-9) bestCost = score.total;
        if (found.length < 2000) {
          found.push({ moves: sol, cost: score.total, moveCount: sol.length, score });
        }
        if (!best || score.total < best.cost - 1e-9) {
          best = { moves: sol, cost: score.total, moveCount: sol.length, score };
        }
      }
      return;
    }
    if (g >= limit) return;

    for (const mv of moveData) {
      if (mv.face === prevFace) continue;
      // opposite faces commute: keep only one order in the full move set
      if (prevFace && OPPOSITE[mv.face] === prevFace && mv.faceIndex < prevFaceIndex) continue;
      savedPos[g].set(pos);
      savedOri[g].set(ori);
      const ed = mv.edge, cd = mv.corner;
      for (let i = 0; i < 8; i++) {
        const p = pos[i];
        pos[i] = ed.dest[p];
        ori[i] ^= ed.eo[p];
      }
      for (let i = 8; i < 12; i++) {
        const p = pos[i];
        pos[i] = cd.dest[p];
        ori[i] = (ori[i] + cd.co[p]) % 3;
      }
      moves.push(mv.name);
      const stepCost = costSoFar + mv.base + (prevMove ? transitionCost(prevMove, mv.name) : 0);
      dfs(g + 1, limit, stepCost, mv.name, mv.face, mv.faceIndex);
      moves.pop();
      pos.set(savedPos[g]);
      ori.set(savedOri[g]);
      if (timedOut) return;
    }
  }

  for (let limit = h0; limit <= maxDepth; limit++) {
    if (limit >= bestCost - 1e-9) break;
    dfs(0, limit, 0, null, null, 0);
    if (timedOut) break;
  }

  if (!best) {
    return {
      ok: false, reason: timedOut ? 'timeout' : 'no-solution', slot,
      h0, nodes, timedOut, solvedSlots, fullMoveSet: !!opts.fullMoveSet,
    };
  }

  const solutions = found
    .slice()
    .sort((a, b) => a.cost - b.cost || a.moveCount - b.moveCount)
    .slice(0, 40);

  return {
    ok: true, slot, best, solutions, h0, firstDepth, nodes, timedOut,
    fullMoveSet: !!opts.fullMoveSet,
  };
}

export { SLOT_NAMES };
