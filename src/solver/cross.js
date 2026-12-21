// Cross solver: exact distance PDB + cost-aware search.
// The PDB is exact in move count; the search then chooses the cheapest
// execution among all solutions within a small depth allowance.

import { FACE_MOVES, FACE_INDEX } from '../cube/engine.js';
import { getCrossPdb, crossIndex, FACE_MOVE_DATA, initTracked } from './tables.js';
import { scoreMoves, moveBase, transitionCost } from './cost.js';

const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

// cheap moves first
const CROSS_MOVES = FACE_MOVES.map((m, i) => ({
  name: m.name,
  face: m.face,
  faceIndex: FACE_INDEX[m.face],
  data: FACE_MOVE_DATA[i].edge,
  base: moveBase(m.name),
})).sort((a, b) => a.base - b.base);

export function solveCross(cube, targetFace = 'U', opts = {}) {
  const timeLimitMs = opts.timeLimitMs ?? 250;
  const extraDepth = opts.extraDepth ?? 2;
  const maxSolutions = opts.maxSolutions ?? 80;
  const pdb = getCrossPdb(targetFace);
  const tracked = initTracked(cube, targetFace);
  const startPos = Uint8Array.from(tracked.pos.subarray(0, 4));
  const startOri = Uint8Array.from(tracked.ori.subarray(0, 4));
  const startIdx = crossIndex(startPos, startOri);
  const h0 = pdb.dist[startIdx];
  if (h0 === 255) throw new Error('Cross state unreachable');
  if (h0 === 0) {
    return {
      targetFace, optimalDepth: 0, best: { moves: [], cost: 0, moveCount: 0 },
      solutions: [{ moves: [], cost: 0, moveCount: 0 }], nodes: 0,
    };
  }

  const maxDepth = Math.min(h0 + extraDepth, 12);
  const pos = startPos.slice();
  const ori = startOri.slice();
  const savedPos = Array.from({ length: maxDepth + 1 }, () => new Uint8Array(4));
  const savedOri = Array.from({ length: maxDepth + 1 }, () => new Uint8Array(4));
  const moves = [];
  const found = [];
  let nodes = 0;
  let bestCost = Infinity;
  let best = null;
  let timedOut = false;
  const deadline = performance.now() + timeLimitMs;
  const seen = new Set();

  function dfs(g, limit, costSoFar, prevMove, prevFace) {
    if (timedOut) return;
    if ((++nodes & 1023) === 0 && performance.now() > deadline) { timedOut = true; return; }
    const h = pdb.dist[crossIndex(pos, ori)];
    if (h === 255) return;
    if (g + h > limit) return;
    // every remaining move costs at least 1.0
    if (costSoFar + h >= bestCost - 1e-9) return;
    if (h === 0) {
      const sol = moves.slice();
      const key = sol.join(' ');
      if (!seen.has(key)) {
        seen.add(key);
        const score = scoreMoves(sol);
        if (score.total < bestCost - 1e-9) bestCost = score.total;
        if (found.length < 4000) {
          found.push({ moves: sol, cost: score.total, moveCount: sol.length, score });
        }
        if (!best || score.total < best.cost - 1e-9) {
          best = { moves: sol, cost: score.total, moveCount: sol.length, score };
        }
      }
      return;
    }
    if (g >= limit) return;

    for (const mv of CROSS_MOVES) {
      if (mv.face === prevFace) continue;
      if (prevFace && OPPOSITE[mv.face] === prevFace && mv.faceIndex < FACE_INDEX[prevFace]) continue;
      const d = mv.data;
      let changed = false;
      for (let k = 0; k < 4; k++) {
        const p = pos[k];
        const np = d.dest[p];
        const no = ori[k] ^ d.eo[p];
        if (np !== p || no !== ori[k]) changed = true;
        savedPos[g][k] = p;
        savedOri[g][k] = ori[k];
        pos[k] = np; ori[k] = no;
      }
      if (!changed) { pos.set(savedPos[g]); ori.set(savedOri[g]); continue; }
      moves.push(mv.name);
      const stepCost = costSoFar + mv.base + (prevMove ? transitionCost(prevMove, mv.name) : 0);
      dfs(g + 1, limit, stepCost, mv.name, mv.face);
      moves.pop();
      pos.set(savedPos[g]); ori.set(savedOri[g]);
      if (timedOut) return;
    }
  }

  for (let limit = h0; limit <= maxDepth; limit++) {
    if (limit >= bestCost - 1e-9) break;
    dfs(0, limit, 0, null, null);
    if (timedOut) break;
  }

  if (!best) {
    // Time limit hit before any solution (extremely unlikely); return an
    // unoptimised but valid path via a second, larger search is not possible.
    throw new Error('Cross search timed out before finding a solution');
  }

  const solutions = found
    .slice()
    .sort((a, b) => a.cost - b.cost || a.moveCount - b.moveCount)
    .slice(0, maxSolutions);

  return {
    targetFace,
    optimalDepth: h0,
    best,
    solutions,
    nodes,
    timedOut,
    pdb,
    tracked,
  };
}
