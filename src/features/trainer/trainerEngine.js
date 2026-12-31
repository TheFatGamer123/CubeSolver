// Cross & F2L Trainer engine (pure JS, no DOM).
//
// Everything the Trainer UI and the Node tests need:
//   - exact-depth WCA cross scramble generation from the cross PDBs
//   - human-scored cross route analysis (reuses solver/cross.js)
//   - Cross+1 target pair models, core "Auto (Pair 1)" plans and a generic
//     cross + pair solver fallback
//   - F2L case drills built from the Algorithm Library's 41 stable case IDs,
//     verified mirror/slot transforms (f2lTools.js), pre-AUF, whole-cube
//     y-rotation relabeling, live edge-orientation and mirror metadata
//   - case selection (random / weighted / recap) and session statistics
//
// Frames
//   Cross / Cross+1: raw WCA frame (U white, D yellow, F green, R red).
//     White cross is solved on U, so its pairs solve at home in the U layer
//     (corner pieces 0..3 -> goals 0..3, edges 8..11 -> 8..11, free face D).
//     Yellow cross is solved on D, its pairs are corner pieces 4..7 -> goals
//     4..7 and edges 8..11 -> 8..11 (free face U).
//   F2L mode: abstract frame with the solved cross on D and the free layer on
//     U (rendered with the library palette when crossColor is white and the
//     standard palette when yellow).

import {
  Cube, ALL_MOVES, ROTATION_MOVES, MOVES_BY_NAME, parseAlg, invertAlg, invertMove, formatAlg,
  generateScramble, makeRng, FACE_INDEX, EDGE_DEFS, CORNER_DEFS,
} from '../../core/cubeState.js';
import {
  getCrossPdb, crossIndex, FACE_MOVE_DATA, initTracked, getPairPdb, pairIndex,
  edgeMoveData, cornerMoveData, findEdge, findCorner, F2L_EDGE_PIECES, F2L_CORNER_PIECES,
} from '../../solver/tables.js';
import { solveCross } from '../../solver/cross.js';
import { SLOT_FACES } from '../../solver/f2l.js';
import { scoreMoves, moveBase, transitionCost, formatCost } from '../../solver/cost.js';
import {
  F2L_CASES, F2L_GROUPS, caseAlgorithms, primaryAlgorithm, caseLabel,
} from '../algorithms/data/index.js';
import { LIBRARY_COLOR_NAMES } from '../algorithms/caseState.js';
import {
  resolveSlotAlg, classifyF2LEO, isOuterBMove, eoPillText,
} from '../algorithms/f2lTools.js';
import { F2L_SIGNATURES } from '../../algs/data.js';
import {
  computeF2LCaseStats, computeF2LSlotStats, F2L_CASE_IDS as STORE_F2L_CASE_IDS,
  F2L_SLOT_KEYS,
} from '../../core/trainerData.js';
import {
  trimmedAverage, meanOf, bestSingle, formatTime, formatMetric,
} from '../timer/timerEngine.js';

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

export const CROSS_FACES = Object.freeze({ white: 'U', yellow: 'D' });
export const CROSS_COLOR_LABELS = Object.freeze({ white: 'White', yellow: 'Yellow', dual: 'White / Yellow' });
export const CROSS_FACE_LABELS = Object.freeze({ U: 'White', D: 'Yellow' });
export const SLOTS = Object.freeze(['FR', 'FL', 'BL', 'BR']);
export const SLOT_SIDE_FACES = Object.freeze(SLOT_FACES);

export const DEPTH_RANGES = Object.freeze({
  any: [1, 8],
  easy: [2, 4],
  medium: [5, 6],
  hard: [7, 8],
});

export const F2L_SLOT_LABELS = Object.freeze({
  FR: 'FR', FL: 'FL', BR: 'BR', BL: 'BL',
  front: 'Front (FR/FL)', back: 'Back (BR/BL)', all: 'All 4 slots', random: 'Random slot',
});
export const F2L_ROTATE_Y_OPTIONS = Object.freeze(['none', 'y', "y'", 'y2']);
export const F2L_PRE_AUF_OPTIONS = Object.freeze(['none', 'U', "U'", 'U2']);

// Slot presets: concrete slots plus the Front/Back/All pools. The legacy
// persisted 'random' key stays valid and resolves exactly like 'all'.
export const F2L_SLOT_PRESETS = Object.freeze({
  FR: Object.freeze(['FR']),
  FL: Object.freeze(['FL']),
  BR: Object.freeze(['BR']),
  BL: Object.freeze(['BL']),
  front: Object.freeze(['FR', 'FL']),
  back: Object.freeze(['BR', 'BL']),
  all: Object.freeze(['FR', 'FL', 'BR', 'BL']),
  random: Object.freeze(['FR', 'FL', 'BR', 'BL']),
});

/** Concrete slot pool for a slot setting (invalid values fall back to FR). */
export function f2lSlotPool(slotSetting) {
  const key = String(slotSetting ?? 'FR');
  const preset = F2L_SLOT_PRESETS[key] || F2L_SLOT_PRESETS.FR;
  return preset.slice();
}

/** Resolve one concrete served slot for a slot setting using `rng`. */
export function resolveF2LSlotChoice(slotSetting, rng = Math.random) {
  const pool = f2lSlotPool(slotSetting);
  return pool.length === 1 ? pool[0] : pickOne(pool, rng);
}

const CUBE_FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
const SUFFIXES = ['', '2', "'"];

const STANDARD_COLOR_NAMES = { U: 'white', D: 'yellow', R: 'red', F: 'green', L: 'orange', B: 'blue' };

function titleCase(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

function pickOne(list, rng) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

function shuffleInPlace(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------------------------------------------------------------------------
// Cross depth helpers
// ---------------------------------------------------------------------------

export function depthRangeFor(depthMode, exactDepth) {
  if (depthMode === 'exact') {
    const d = Math.min(8, Math.max(1, Math.round(Number(exactDepth) || 1)));
    return [d, d];
  }
  return (DEPTH_RANGES[depthMode] || DEPTH_RANGES.any).slice();
}

export function depthFilterLabel(depthMode, exactDepth) {
  if (depthMode === 'exact') return `Exact ${Math.min(8, Math.max(1, Math.round(Number(exactDepth) || 1)))}`;
  if (depthMode === 'easy') return 'Easy 2–4';
  if (depthMode === 'medium') return 'Medium 5–6';
  if (depthMode === 'hard') return 'Hard 7–8';
  return 'Any';
}

export function crossFaceFor(crossColor) {
  return CROSS_FACES[crossColor === 'yellow' ? 'yellow' : 'white'];
}

/**
 * Home cubie keys coloured while Cross-only masking is active: the 4 target
 * cross edges plus all 6 centres (so the cube stays aligned and readable).
 */
export function crossOnlyMaskKeys(crossColor) {
  const edges = crossColor === 'yellow'
    ? ['e4', 'e5', 'e6', 'e7']
    : ['e0', 'e1', 'e2', 'e3'];
  return [...edges, 'm0', 'm1', 'm2', 'm3', 'm4', 'm5'];
}

/**
 * Orientation hint for a Cross-only setup. The trainer cube is always drawn
 * in the standard white-base frame; the selected cross faces down by default
 * (`crossFaceDown` true) or up when Settings > Cube flips it. Roll is about the
 * front-back axis, so the front face stays green either way.
 */
export function crossOnlyOrientationHint(crossColor = 'white', crossFaceDown = true) {
  const color = crossColor === 'yellow' ? 'yellow' : 'white';
  const down = crossFaceDown !== false;
  const top = down ? (color === 'white' ? 'yellow' : 'white') : color;
  const colorLabel = titleCase(color);
  const topLabel = titleCase(top);
  const frontLabel = 'Green';
  return {
    crossColor: color,
    topColor: top,
    frontColor: 'green',
    text: `${colorLabel} cross · ${topLabel} top / ${frontLabel} front`,
    tooltip: `Start with cross solved & aligned, ${topLabel} top / ${frontLabel} front (${colorLabel.toLowerCase()} cross).`,
  };
}

/** Optimal cross move count for a scramble (or Cube) on the selected color. */
export function crossOptimalDepth(scrambleOrCube, crossColor = 'white') {
  const cube = scrambleOrCube instanceof Cube
    ? scrambleOrCube
    : new Cube().applyAlg(Array.isArray(scrambleOrCube) ? scrambleOrCube : String(scrambleOrCube || ''));
  const face = crossFaceFor(crossColor);
  const tracked = initTracked(cube, face);
  const pdb = getCrossPdb(face);
  return pdb.dist[crossIndex(tracked.pos.subarray(0, 4), tracked.ori.subarray(0, 4))];
}

export function crossDepthOfMoves(face, moves) {
  const cube = new Cube().applyAlg(moves);
  const tracked = initTracked(cube, face);
  return getCrossPdb(face).dist[crossIndex(tracked.pos.subarray(0, 4), tracked.ori.subarray(0, 4))];
}

/** True when the 4 cross edges of `crossColor` are home and untwisted. */
export function isCrossSolved(cubeOrScramble, crossColor = 'white') {
  const cube = cubeOrScramble instanceof Cube ? cubeOrScramble : new Cube().applyAlg(cubeOrScramble);
  const face = crossFaceFor(crossColor);
  const pdb = getCrossPdb(face);
  for (const edge of pdb.targetEdges) {
    if (cube.ep[edge] !== edge || cube.eo[edge] !== 0) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Exact-depth WCA scramble generation
// ---------------------------------------------------------------------------

function allowedNextFace(face, last) {
  if (!last) return true;
  if (face === last) return false;
  if (OPPOSITE[face] === last && FACE_INDEX[face] < FACE_INDEX[last]) return false;
  return true;
}

export function isWcaScramble(movesOrText) {
  let moves;
  try {
    moves = Array.isArray(movesOrText) ? movesOrText : parseAlg(movesOrText);
  } catch (err) {
    return false;
  }
  if (!moves.length) return false;
  let last = null;
  for (const token of moves) {
    const name = String(token);
    if (!/^[URFDLB](?:2|')?$/.test(name)) return false;
    const face = name[0];
    if (!allowedNextFace(face, last)) return false;
    last = face;
  }
  return true;
}

function crossCandidates(pdb, pos, ori, last, wantDepth) {
  const out = [];
  for (let fi = 0; fi < CUBE_FACES.length; fi++) {
    const face = CUBE_FACES[fi];
    if (!allowedNextFace(face, last)) continue;
    for (let k = 0; k < 3; k++) {
      const d = FACE_MOVE_DATA[fi * 3 + k].edge;
      const np = new Uint8Array(4);
      const no = new Uint8Array(4);
      for (let q = 0; q < 4; q++) {
        const p = pos[q];
        np[q] = d.dest[p];
        no[q] = ori[q] ^ d.eo[p];
      }
      const nd = pdb.dist[crossIndex(np, no)];
      if (nd === wantDepth) out.push({ name: face + SUFFIXES[k], face, np, no, nd });
    }
  }
  return out;
}

/**
 * Generate a 20+ move WCA scramble whose optimal cross distance on `face`
 * is exactly `targetDepth` (1..8). Randomized DFS climbs the PDB from the
 * goal to the target depth, then extends at the same distance until the
 * scramble is long enough. Returns null on budget/time exhaustion so callers
 * can retry asynchronously without blocking the UI.
 */
export function generateExactCrossScramble(face, targetDepth, rng = Math.random, opts = {}) {
  if (face !== 'U' && face !== 'D') throw new Error(`Unsupported cross face: ${face}`);
  const depth = Math.max(1, Math.min(8, Math.round(Number(targetDepth) || 1)));
  const minLength = Math.max(1, Math.round(Number(opts.minLength) || 20));
  const maxAttempts = Math.max(1, Math.round(Number(opts.maxAttempts) || 80));
  const climbBudget = Math.max(500, Math.round(Number(opts.climbBudget) || 8000));
  const extendBudget = Math.max(1000, Math.round(Number(opts.extendBudget) || 40000));
  const timeLimitMs = Number(opts.timeLimitMs) > 0 ? Number(opts.timeLimitMs) : 0;
  const deadline = timeLimitMs ? performance.now() + timeLimitMs : 0;
  let ticks = 0;
  let expired = false;
  const outOfTime = () => {
    if (!deadline) return false;
    if ((++ticks & 127) !== 0) return expired;
    if (performance.now() > deadline) expired = true;
    return expired;
  };
  const pdb = getCrossPdb(face);
  const goalPos = Uint8Array.from(pdb.goalPositions);
  const goalOri = new Uint8Array(4);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (expired) break;
    const moves = [];
    let pos = goalPos.slice();
    let ori = goalOri.slice();
    let depthNow = 0;
    let last = null;

    const climb = (budget) => {
      if (depthNow === depth) return true;
      if (budget.n <= 0 || outOfTime()) return false;
      budget.n--;
      const options = shuffleInPlace(crossCandidates(pdb, pos, ori, last, depthNow + 1), rng);
      for (const c of options) {
        moves.push(c.name);
        const savedPos = pos; const savedOri = ori; const savedLast = last; const savedDepth = depthNow;
        pos = c.np; ori = c.no; last = c.face; depthNow = c.nd;
        if (climb(budget)) return true;
        moves.pop();
        pos = savedPos; ori = savedOri; last = savedLast; depthNow = savedDepth;
        if (budget.n <= 0 || expired) return false;
      }
      return false;
    };

    if (!climb({ n: climbBudget })) {
      if (expired) break;
      continue;
    }

    const extend = (budget) => {
      if (moves.length >= minLength) return true;
      if (budget.n <= 0 || outOfTime()) return false;
      budget.n--;
      const options = shuffleInPlace(crossCandidates(pdb, pos, ori, last, depth), rng);
      for (const c of options) {
        moves.push(c.name);
        const savedPos = pos; const savedOri = ori; const savedLast = last;
        pos = c.np; ori = c.no; last = c.face;
        if (extend(budget)) return true;
        moves.pop();
        pos = savedPos; ori = savedOri; last = savedLast;
        if (budget.n <= 0 || expired) return false;
      }
      return false;
    };

    if (!extend({ n: extendBudget })) continue;
    if (!isWcaScramble(moves)) continue;
    if (crossDepthOfMoves(face, moves) !== depth) continue;
    return moves.join(' ');
  }
  return null;
}

// Extra moves appended at the same cross distance so a Cross-only scramble is
// never the literal inverse of the optimal solution (which is `target` moves).
const CROSS_ONLY_EXTRA_MOVES = 3;

// "Any depth" sampling weights for depths 1..8. Full-cube 20-move scrambles
// cluster around depth 5-6; mirroring that keeps Cross-only "Any depth" useful
// while still allowing every depth 1-8.
const CROSS_ONLY_ANY_WEIGHTS = Object.freeze([1, 2, 4, 12, 28, 40, 20, 5]);

function pickCrossOnlyDepth(depthMode, exactDepth, rng) {
  const [lo, hi] = depthRangeFor(depthMode, exactDepth);
  if (depthMode !== 'any') {
    const span = hi - lo + 1;
    return lo + (Math.floor(rng() * span) % span);
  }
  const total = CROSS_ONLY_ANY_WEIGHTS.reduce((sum, w) => sum + w, 0);
  let roll = Math.floor(rng() * total);
  if (roll >= total) roll = total - 1;
  for (let i = 0; i < CROSS_ONLY_ANY_WEIGHTS.length; i++) {
    roll -= CROSS_ONLY_ANY_WEIGHTS[i];
    if (roll < 0) return i + 1;
  }
  return 5;
}

/**
 * Cross-only mode: climb the cross PDB to the target depth and add three
 * same-distance moves. The scramble is therefore short (depth + 3 moves),
 * exact-depth and WCA-valid, and its inverse (a depth + 3 move solution) can
 * never equal the optimal depth-move solution shown in the reveal. Depths
 * 1-2 work the same way thanks to the obfuscation padding.
 */
function generateCrossOnlyScramble(face, color, depthMode, exactDepth, rng, deadline, outOfTime) {
  for (let attempt = 0; attempt < 16; attempt++) {
    if (outOfTime()) return null;
    const target = pickCrossOnlyDepth(depthMode, exactDepth, rng);
    const remaining = deadline ? Math.max(1, Math.floor(deadline - performance.now())) : 0;
    const scramble = generateExactCrossScramble(face, target, rng, {
      minLength: target + CROSS_ONLY_EXTRA_MOVES,
      timeLimitMs: remaining || 0,
      maxAttempts: 120,
    });
    if (!scramble) {
      if (outOfTime()) return null;
      continue;
    }
    const moves = parseAlg(scramble);
    if (!isWcaScramble(moves) || moves.length <= target) continue;
    const optimalDepth = crossDepthOfMoves(face, moves);
    if (optimalDepth !== target) continue;
    return {
      scramble, crossColor: color, face, optimalDepth, depthMode,
      targetDepth: target, crossOnly: true,
    };
  }
  return null;
}

/**
 * Generate one cross scramble for the chosen color/depth settings.
 * Returns { scramble, crossColor, face, optimalDepth, depthMode, targetDepth }
 * (plus crossOnly: true in Cross-only mode) or null when a supplied
 * timeLimitMs ran out (retry asynchronously). The default stays the full-cube
 * 20+ move scramble; `crossOnly` produces a short exact-cross scramble.
 */
export function generateCrossScramble(opts = {}) {
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const color = opts.color === 'dual'
    ? (rng() < 0.5 ? 'white' : 'yellow')
    : opts.color === 'yellow' ? 'yellow' : 'white';
  const face = CROSS_FACES[color];
  const depthMode = opts.depthMode || 'any';
  const exactDepth = opts.exactDepth ?? 5;
  const timeLimitMs = Number(opts.timeLimitMs) > 0 ? Number(opts.timeLimitMs) : 0;
  const deadline = timeLimitMs ? performance.now() + timeLimitMs : 0;
  const outOfTime = () => Boolean(deadline) && performance.now() > deadline;

  if (opts.crossOnly) {
    return generateCrossOnlyScramble(face, color, depthMode, exactDepth, rng, deadline, outOfTime);
  }

  if (depthMode === 'any') {
    for (let i = 0; i < 24; i++) {
      const scramble = generateScramble(20, rng);
      const depth = crossOptimalDepth(scramble, color);
      if (depth >= 1 && depth <= 8) {
        return { scramble, crossColor: color, face, optimalDepth: depth, depthMode };
      }
      if (outOfTime()) return null;
    }
    // Fall through to the exact generator with a random depth if the loop failed.
  }

  const [lo, hi] = depthRangeFor(depthMode, exactDepth);
  const span = hi - lo + 1;
  for (let attempt = 0; attempt < 16; attempt++) {
    if (outOfTime()) return null;
    const target = lo + (Math.floor(rng() * span) % span);
    const remaining = deadline ? Math.max(1, Math.floor(deadline - performance.now())) : 0;
    const scramble = generateExactCrossScramble(face, target, rng, {
      timeLimitMs: remaining || 0,
      maxAttempts: remaining ? 6 : 80,
    });
    if (!scramble) {
      if (outOfTime()) return null;
      continue;
    }
    const optimalDepth = crossOptimalDepth(scramble, color);
    if (optimalDepth === target) {
      return {
        scramble, crossColor: color, face, optimalDepth, depthMode,
        targetDepth: target,
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cross route analysis
// ---------------------------------------------------------------------------

function routeFromSolution(sol, optimalDepth) {
  const moves = sol.moves.slice();
  const score = sol.score || scoreMoves(moves);
  return {
    moves,
    text: formatAlg(moves),
    moveCount: moves.length,
    cost: score.total,
    costText: formatCost(score.total),
    estSec: score.total / 6,
    estText: `${(score.total / 6).toFixed(1)}s`,
    score,
    optimal: moves.length === optimalDepth,
  };
}

/**
 * Human-scored cross solution: best route plus up to `maxRoutes - 1`
 * distinct alternatives, each with move count, cost and estimated seconds.
 */
export function analyzeCrossSolve(scrambleOrCube, crossColor = 'white', opts = {}) {
  const cube = scrambleOrCube instanceof Cube
    ? scrambleOrCube.clone()
    : new Cube().applyAlg(Array.isArray(scrambleOrCube) ? scrambleOrCube : String(scrambleOrCube || ''));
  const color = crossColor === 'yellow' ? 'yellow' : 'white';
  const face = CROSS_FACES[color];
  const maxRoutes = Math.max(1, Math.round(Number(opts.maxRoutes) || 4));
  const res = solveCross(cube, face, {
    timeLimitMs: opts.timeLimitMs ?? 140,
    extraDepth: opts.extraDepth ?? 2,
    maxSolutions: opts.maxSolutions ?? 100,
  });
  const routes = [];
  const seen = new Set();
  const add = (sol) => {
    if (!sol || routes.length >= maxRoutes) return;
    const key = sol.moves.join(' ');
    if (seen.has(key)) return;
    if (opts.validate !== false) {
      const test = cube.clone().applyAlg(sol.moves);
      if (!isCrossSolved(test, color)) return;
    }
    seen.add(key);
    routes.push(routeFromSolution(sol, res.optimalDepth));
  };
  add(res.best);
  for (const sol of res.solutions) {
    if (routes.length >= maxRoutes) break;
    add(sol);
  }
  // Cost-aware search may return only routes one or two moves longer when
  // they are cheaper to execute. Keep one exact-optimal route in view so the
  // reveal always matches the exact "Optimal N moves" depth pill.
  if (maxRoutes > 1 && !routes.some((route) => route.optimal)) {
    let optimalSol = res.solutions.find((sol) => sol.moves.length === res.optimalDepth);
    if (!optimalSol) {
      try {
        const exact = solveCross(cube, face, {
          timeLimitMs: Math.min(60, Number(opts.timeLimitMs ?? 140) || 140),
          extraDepth: 0,
          maxSolutions: Math.max(4, maxRoutes),
        });
        if (exact.best && exact.best.moves.length === res.optimalDepth) optimalSol = exact.best;
      } catch { optimalSol = null; }
    }
    if (optimalSol) {
      const route = routeFromSolution(optimalSol, res.optimalDepth);
      const key = route.moves.join(' ');
      if (!seen.has(key)) {
        if (routes.length < maxRoutes) routes.push(route);
        else routes[routes.length - 1] = route;
        seen.add(key);
      }
    }
  }
  return {
    crossColor: color,
    face,
    optimalDepth: res.optimalDepth,
    best: routes[0] || null,
    alternatives: routes.slice(1),
    routes,
    nodes: res.nodes,
    timedOut: Boolean(res.timedOut),
  };
}

// ---------------------------------------------------------------------------
// Replay helpers
// ---------------------------------------------------------------------------

/** Build facelet states for a move sequence starting from a scramble. */
export function buildReplayStates(scramble, moves) {
  const cube = scramble instanceof Cube ? scramble.clone() : new Cube().applyAlg(scramble || []);
  const startFacelets = cube.toFacelets().join('');
  const states = [startFacelets];
  const list = Array.isArray(moves) ? moves.slice() : parseAlg(moves || '');
  for (const mv of list) {
    cube.applyMove(mv);
    states.push(cube.toFacelets().join(''));
  }
  return { moves: list, states, startFacelets };
}

/**
 * Which move token a 3D replay should highlight.
 * While a move is being turned, the active token stays highlighted and the
 * moves already applied dim. Once the replay reaches the end there is no
 * active move and no dimmed tokens: every move returns to normal brightness
 * (the same state as when no replay is running).
 */
export function replayTokenState({
  total = 0, key = '', index = 0, animating = false, animTo = -1, shownIndex = 0,
} = {}) {
  const count = Math.max(0, Number(total) || 0);
  const tokenKey = String(key || '');
  const to = Number(animTo);
  let stateIndex = Number(index) || 0;
  if (animating && Number.isFinite(to) && to >= 0) {
    const shown = Number(shownIndex) || 0;
    if (to > shown && count > 0) {
      const active = Math.max(0, Math.min(count - 1, to - 1));
      return { key: tokenKey, active, done: active, total: count };
    }
    stateIndex = to;
  }
  const done = Math.max(0, Math.min(count, stateIndex));
  if (done >= count) return { key: tokenKey, active: -1, done: 0, total: count };
  return { key: tokenKey, active: done, done, total: count };
}

// ---------------------------------------------------------------------------
// Cross + 1 target pair models (WCA frame)
// ---------------------------------------------------------------------------

/**
 * Model of the pair belonging to `slot` for a cross color in the WCA frame.
 * A cross is solved at home on its own face, so the pairs solve at home too:
 *   white cross on U: corner pieces 0..3 -> goals 0..3, free face D
 *   yellow cross on D: corner pieces 4..7 -> goals 4..7, free face U
 * Edges are always 8..11 -> 8..11 (FR, FL, BL, BR).
 */
export function pairModelFor(crossColor, slot) {
  const j = SLOTS.indexOf(slot);
  if (j < 0) throw new Error(`Unknown slot: ${slot}`);
  const white = crossColor !== 'yellow';
  return {
    crossColor: white ? 'white' : 'yellow',
    crossFace: white ? 'U' : 'D',
    freeFace: white ? 'D' : 'U',
    slot,
    slotIndex: j,
    cornerPiece: white ? j : 4 + j,
    cornerGoal: white ? j : 4 + j,
    edgePiece: 8 + j,
    edgeGoal: 8 + j,
    cornerGoalName: CORNER_DEFS[white ? j : 4 + j].name,
    edgeGoalName: EDGE_DEFS[8 + j].name,
  };
}

/** Two-color pair badge, e.g. "Green–Red" for the WCA FR pair. */
export function pairBadgeFor(crossColor, slot, palette = 'standard') {
  const j = SLOTS.indexOf(slot);
  if (j < 0) return '';
  const names = palette === 'library' ? LIBRARY_COLOR_NAMES : STANDARD_COLOR_NAMES;
  const faces = EDGE_DEFS[8 + j].faces;
  return `${titleCase(names[faces[0]])}–${titleCase(names[faces[1]])}`;
}

/** CubeView highlight keys for the target pair plus the 4 cross edges and cross centre. */
export function pairHighlightKeys(crossColor, slot) {
  const model = pairModelFor(crossColor, slot);
  const pdb = getCrossPdb(model.crossFace);
  return [
    `c${model.cornerPiece}`,
    `e${model.edgePiece}`,
    ...pdb.targetEdges.map((e) => `e${e}`),
    crossColor === 'yellow' ? 'm3' : 'm0',
  ];
}

function describePairLanding(cube, crossColor, targetSlot) {
  const model = pairModelFor(crossColor, targetSlot);
  const cInfo = findCorner(cube, model.cornerPiece);
  const eInfo = findEdge(cube, model.edgePiece);
  const cornerPosName = CORNER_DEFS[cInfo.pos].name;
  const edgePosName = EDGE_DEFS[eInfo.pos].name;
  let pairedSlot = null;
  for (let j = 0; j < 4; j++) {
    const m = pairModelFor(crossColor, SLOTS[j]);
    if (cInfo.pos === m.cornerGoal && eInfo.pos === m.edgeGoal) { pairedSlot = SLOTS[j]; break; }
  }
  const inTargetSlot = pairedSlot === targetSlot;
  const twisted = Boolean(pairedSlot) && (cInfo.ori !== 0 || eInfo.ori !== 0);
  let text;
  if (pairedSlot) {
    text = twisted
      ? `Corner + edge together in the ${pairedSlot} slot (twisted)`
      : `Paired in the ${pairedSlot} slot`;
  } else {
    text = `Corner at ${cornerPosName} · edge at ${edgePosName}`;
  }
  return {
    cornerPos: cInfo.pos,
    cornerOri: cInfo.ori,
    cornerPosName,
    edgePos: eInfo.pos,
    edgeOri: eInfo.ori,
    edgePosName,
    pairedSlot,
    paired: Boolean(pairedSlot),
    oriented: Boolean(pairedSlot) && !twisted,
    twisted,
    inTargetSlot,
    text,
  };
}

// ---------------------------------------------------------------------------
// Generic cross + pair solver (used for explicit Cross+1 targets)
// ---------------------------------------------------------------------------

const moveEntryCache = new Map();

function moveEntriesForFaces(faces) {
  const key = faces.slice().sort().join('');
  const cached = moveEntryCache.get(key);
  if (cached) return cached;
  const entries = [];
  for (const face of faces) {
    for (const suffix of SUFFIXES) {
      const name = face + suffix;
      const table = MOVES_BY_NAME.get(name);
      entries.push({
        name,
        face,
        faceIndex: FACE_INDEX[face],
        edge: edgeMoveData(table),
        corner: cornerMoveData(table),
        base: moveBase(name),
      });
    }
  }
  entries.sort((a, b) => a.base - b.base || a.faceIndex - b.faceIndex);
  moveEntryCache.set(key, entries);
  return entries;
}

function trackedForCrossPair(cube, crossColor) {
  const white = crossColor !== 'yellow';
  const pdb = getCrossPdb(white ? 'U' : 'D');
  const pos = new Uint8Array(12);
  const ori = new Uint8Array(12);
  for (let i = 0; i < 4; i++) {
    const f = findEdge(cube, pdb.targetEdges[i]);
    pos[i] = f.pos; ori[i] = f.ori;
  }
  for (let i = 0; i < 4; i++) {
    const f = findEdge(cube, F2L_EDGE_PIECES[i]);
    pos[4 + i] = f.pos; ori[4 + i] = f.ori;
  }
  const cornerPieces = white ? [0, 1, 2, 3] : F2L_CORNER_PIECES;
  for (let i = 0; i < 4; i++) {
    const f = findCorner(cube, cornerPieces[i]);
    pos[8 + i] = f.pos; ori[8 + i] = f.ori;
  }
  return { pos, ori };
}

/**
 * Solve one pair while keeping the cross intact.
 * By default searches the slot move set (free face + the slot's two side
 * faces); pass fullMoveSet=true to allow all 18 face turns.
 */
export function solvePairFromState(cube, opts = {}) {
  const crossColor = opts.color === 'yellow' ? 'yellow' : 'white';
  const slot = opts.slot;
  const j = SLOTS.indexOf(slot);
  if (j < 0) return { ok: false, reason: 'bad-slot', moves: [], moveCount: 0 };
  const model = pairModelFor(crossColor, slot);
  const crossPdb = getCrossPdb(model.crossFace);
  const tracked = trackedForCrossPair(cube, crossColor);
  const pos = tracked.pos.slice();
  const ori = tracked.ori.slice();
  const timeLimitMs = Math.max(10, Number(opts.timeLimitMs) || 90);
  const extraDepth = Math.max(0, Math.round(Number(opts.extraDepth ?? (opts.fullMoveSet ? 7 : 4))));
  const fullMoveSet = Boolean(opts.fullMoveSet);
  const faces = fullMoveSet ? ['U', 'D', 'R', 'L', 'F', 'B'] : [model.freeFace, ...SLOT_FACES[j]];
  const moveData = moveEntriesForFaces(faces);
  const moveNames = moveData.map((m) => m.name);
  const cornerGoal = model.cornerGoal;
  const edgeGoal = model.edgeGoal;
  const cornerPiece = model.cornerPiece;
  const edgePiece = model.edgePiece;
  const pairPdb = getPairPdb(cornerPiece, edgePiece, cornerGoal, edgeGoal, moveNames);

  const heuristic = () => {
    const hc = crossPdb.dist[crossIndex(pos, ori)];
    if (hc === 255) return 255;
    const hp = pairPdb.dist[pairIndex(pos[8 + j], ori[8 + j], pos[4 + j], ori[4 + j])];
    if (hp === 255) return 255;
    return hc > hp ? hc : hp;
  };

  const h0 = heuristic();
  if (h0 === 255) return { ok: false, reason: 'unreachable', moves: [], moveCount: 0, fullMoveSet };
  if (h0 === 0) {
    return {
      ok: true, best: { moves: [], cost: 0, moveCount: 0, score: scoreMoves([]) },
      solutions: [], h0: 0, nodes: 0, timedOut: false, fullMoveSet,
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
  let timedOut = false;

  function dfs(g, limit, costSoFar, prevMove, prevFace, prevFaceIndex) {
    if (timedOut) return;
    if ((++nodes & 511) === 0 && performance.now() > deadline) { timedOut = true; return; }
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
        if (score.total < bestCost - 1e-9) bestCost = score.total;
        if (found.length < 200) found.push({ moves: sol, cost: score.total, moveCount: sol.length, score });
        if (!best || score.total < best.cost - 1e-9) {
          best = { moves: sol, cost: score.total, moveCount: sol.length, score };
        }
      }
      return;
    }
    if (g >= limit) return;

    for (const mv of moveData) {
      if (mv.face === prevFace) continue;
      if (prevFace && OPPOSITE[mv.face] === prevFace && mv.faceIndex < prevFaceIndex) continue;
      savedPos[g].set(pos);
      savedOri[g].set(ori);
      const ed = mv.edge;
      const cd = mv.corner;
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
      ok: false, reason: timedOut ? 'timeout' : 'no-solution', moves: [], moveCount: 0,
      h0, nodes, timedOut, fullMoveSet,
    };
  }
  return {
    ok: true,
    best,
    solutions: found.sort((a, b) => a.cost - b.cost || a.moveCount - b.moveCount).slice(0, 12),
    h0, nodes, timedOut, fullMoveSet,
    moveNames,
  };
}

// ---------------------------------------------------------------------------
// Cross + 1 analysis
// ---------------------------------------------------------------------------

export const CORE_SOLVE_DEFAULTS = Object.freeze({
  timeLimitMs: 500, crossTimeMs: 200, pairTimeMs: 30, beamWidth: 10,
  crossCandidates: 10, pairCandidates: 3, crossExtraDepth: 2, pairExtraDepth: 5, tps: 6,
});

export function buildCoreSolveRequest(scramble, crossColor) {
  return {
    scramble,
    cross: crossColor === 'yellow' ? 'yellow' : 'white',
    computeAllCross: false,
    ...CORE_SOLVE_DEFAULTS,
  };
}

/**
 * Recover the core's Pair 1 plan. The core merges adjacent moves across
 * stage boundaries, so the cross stage alone can end one move short (the
 * merged move is attributed to the next stage). When the raw stage slices
 * don't validate, take the original cross solution from `layerInfo.<color>
 * .crossOptions` (the cross stage is always a prefix of it) and solve the
 * pair insert locally from the post-cross state.
 */
function extractAutoPairPlan(cube, coreResult, crossColor) {
  if (!coreResult || typeof coreResult !== 'object') return null;
  const tab = coreResult.crossTabs && coreResult.crossTabs[crossColor];
  if (!tab || !Array.isArray(tab.stages)) return null;
  const stages = tab.stages;
  const crossStage = stages.find((s) => s && s.type === 'cross');
  const pairStage = stages.find((s) => s && s.type === 'f2l' && SLOTS.includes(s.slot));
  if (!crossStage || !pairStage) return null;
  const slot = pairStage.slot;
  const caseId = pairStage.caseId || '';
  const caseName = pairStage.caseName || '';
  const stageCross = Array.isArray(crossStage.moves) ? crossStage.moves.slice() : [];
  const stageInsert = Array.isArray(pairStage.moves) ? pairStage.moves.slice() : [];
  if (validateCrossPlus1(cube, crossColor, slot, stageCross, stageInsert)) {
    return { slot, crossMoves: stageCross, insertMoves: stageInsert, caseId, caseName };
  }
  const info = coreResult.layerInfo && coreResult.layerInfo[crossColor];
  const options = info && Array.isArray(info.crossOptions) ? info.crossOptions : [];
  let fullCross = null;
  for (const opt of options) {
    const moves = opt && Array.isArray(opt.moves) ? opt.moves : null;
    if (!moves || moves.length < stageCross.length) continue;
    if (!stageCross.every((m, i) => m === moves[i])) continue;
    if (!fullCross || moves.length < fullCross.length) fullCross = moves.slice();
  }
  if (!fullCross) {
    const analyzed = analyzeCrossSolve(cube, crossColor, { maxRoutes: 1 });
    fullCross = analyzed.best ? analyzed.best.moves.slice() : null;
  }
  if (!fullCross) return null;
  const afterCross = cube.clone().applyAlg(fullCross);
  let pair = solvePairFromState(afterCross, {
    color: crossColor, slot, timeLimitMs: 70, extraDepth: 4,
  });
  if (!pair.ok) {
    pair = solvePairFromState(afterCross, {
      color: crossColor, slot, timeLimitMs: 140, extraDepth: 7, fullMoveSet: true,
    });
  }
  if (!pair.ok) return null;
  const insertMoves = pair.best.moves.slice();
  if (!validateCrossPlus1(cube, crossColor, slot, fullCross, insertMoves)) return null;
  return { slot, crossMoves: fullCross, insertMoves, caseId, caseName };
}

function pairSolvedCheck(cube, model) {
  return cube.cp[model.cornerGoal] === model.cornerPiece && cube.co[model.cornerGoal] === 0
    && cube.ep[model.edgeGoal] === model.edgePiece && cube.eo[model.edgeGoal] === 0;
}

function validateCrossPlus1(cube, crossColor, slot, crossMoves, insertMoves) {
  const model = pairModelFor(crossColor, slot);
  const afterCross = cube.clone().applyAlg(crossMoves);
  if (!isCrossSolved(afterCross, crossColor)) return false;
  if (!Array.isArray(insertMoves)) return false;
  const afterInsert = afterCross.clone().applyAlg(insertMoves);
  return isCrossSolved(afterInsert, crossColor) && pairSolvedCheck(afterInsert, model);
}

function finishCrossPlus1(cube, color, slot, target, crossMoves, insertMoves, insertOk, extra = {}) {
  const model = pairModelFor(color, slot);
  const afterCross = cube.clone().applyAlg(crossMoves);
  const landing = describePairLanding(afterCross, color, slot);
  const plannedMoves = [...crossMoves, ...(insertMoves || [])];
  return {
    color,
    crossColor: color,
    target,
    targetSlot: slot,
    slot,
    pairName: pairBadgeFor(color, slot, 'standard'),
    pairBadge: pairBadgeFor(color, slot, 'standard'),
    cornerPiece: model.cornerPiece,
    edgePiece: model.edgePiece,
    cornerGoal: model.cornerGoal,
    edgeGoal: model.edgeGoal,
    crossFace: model.crossFace,
    freeFace: model.freeFace,
    crossMoves: crossMoves.slice(),
    crossText: formatAlg(crossMoves),
    crossMoveCount: crossMoves.length,
    insertMoves: (insertMoves || []).slice(),
    insertText: formatAlg(insertMoves || []),
    insertMoveCount: (insertMoves || []).length,
    insertOk: Boolean(insertOk),
    landing,
    plannedMoves,
    plannedText: formatAlg(plannedMoves),
    highlightKeys: pairHighlightKeys(color, slot),
    caseId: extra.caseId || '',
    caseName: extra.caseName || '',
    source: extra.source || 'js',
    crossOptimalDepth: extra.crossOptimalDepth ?? null,
    crossRoutes: extra.crossRoutes || null,
  };
}

function analyzeCrossPlus1Explicit(cube, color, slot, opts = {}) {
  const face = CROSS_FACES[color];
  const crossInfo = analyzeCrossSolve(cube, color, {
    timeLimitMs: opts.crossTimeLimitMs ?? 100,
    extraDepth: 1,
    maxRoutes: 4,
  });
  const crossMoves = crossInfo.best ? crossInfo.best.moves.slice() : [];
  const afterCross = cube.clone().applyAlg(crossMoves);
  let insert = solvePairFromState(afterCross, {
    color, slot, timeLimitMs: opts.pairTimeLimitMs ?? 70, extraDepth: 4,
  });
  let source = 'js';
  if (!insert.ok) {
    insert = solvePairFromState(afterCross, {
      color, slot, timeLimitMs: opts.pairFallbackTimeLimitMs ?? 160, extraDepth: 7, fullMoveSet: true,
    });
    source = 'js-all';
  }
  const insertMoves = insert.ok ? insert.best.moves.slice() : [];
  const ok = insert.ok && validateCrossPlus1(cube, color, slot, crossMoves, insertMoves);
  return finishCrossPlus1(cube, color, slot, 'auto', crossMoves, insertMoves, Boolean(ok), {
    source,
    crossOptimalDepth: crossInfo.optimalDepth,
    crossRoutes: crossInfo.routes,
  });
}

/**
 * Prepare a Cross+1 plan: target slot, pair badge, planned cross moves,
 * where the tracked pair lands after the cross, and pair insert moves.
 *
 * target: 'auto' | 'random' | 'FR' | 'FL' | 'BL' | 'BR'
 * Auto uses the Rust core's first F2L pair (Pair 1) when `coreSolve` is
 * supplied, otherwise it picks the slot with the shortest cross + insert.
 * `coreSolve(req)` may be sync or return a Promise.
 */
export async function analyzeCrossPlus1(opts = {}) {
  const scramble = String(opts.scramble || '').trim();
  const color = opts.color === 'yellow' ? 'yellow' : 'white';
  const target = opts.target || 'auto';
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const cube = new Cube().applyAlg(scramble);

  // Auto via solver core Pair 1
  if (target === 'auto' && typeof opts.coreSolve === 'function') {
    let coreResult = null;
    try {
      coreResult = await opts.coreSolve(buildCoreSolveRequest(scramble, color));
    } catch (err) {
      console.warn('Trainer core solve failed, using the local pair planner:', err);
      coreResult = null;
    }
    const plan = extractAutoPairPlan(cube, coreResult, color);
    if (plan) {
      return finishCrossPlus1(cube, color, plan.slot, 'auto', plan.crossMoves, plan.insertMoves, true, {
        source: 'core', caseId: plan.caseId, caseName: plan.caseName,
      });
    }
  }

  let slot;
  if (target === 'random') slot = pickOne(SLOTS, rng);
  else if (SLOTS.includes(target)) slot = target;
  else slot = null;

  if (slot) {
    const plan = analyzeCrossPlus1Explicit(cube, color, slot, opts);
    plan.target = target;
    return plan;
  }

  // Auto fallback (no core): try every slot and keep the cheapest insert.
  let best = null;
  for (const candidate of SLOTS) {
    const plan = analyzeCrossPlus1Explicit(cube, color, candidate, opts);
    const total = plan.crossMoveCount + (plan.insertOk ? plan.insertMoveCount : 99);
    if (!best || total < best.total) best = { total, plan };
  }
  best.plan.target = 'auto';
  return best.plan;
}

// ---------------------------------------------------------------------------
// F2L rotation relabeling tables (numeric conjugation, built once)
// ---------------------------------------------------------------------------

function rotationMovesFor(k) {
  if (k === 1) return ['y'];
  if (k === 2) return ['y', 'y'];
  if (k === 3) return ["y'"];
  return [];
}

function buildRelabelTables() {
  const names = [...ALL_MOVES.map((m) => m.name), ...ROTATION_MOVES.map((m) => m.name)];
  const signature = (seq) => {
    const c = new Cube().applyAlg(seq);
    return `${[...c.cp].join('')}|${[...c.co].join('')}|${[...c.ep].join('')}|${[...c.eo].join('')}|${[...c.centers].join('')}`;
  };
  const bySignature = new Map(names.map((name) => [signature([name]), name]));
  const tables = [];
  for (let k = 0; k < 4; k++) {
    const rot = rotationMovesFor(k);
    const inv = invertAlg(rot);
    const table = {};
    for (const name of names) {
      const target = bySignature.get(signature([...rot, name, ...inv]));
      if (!target) throw new Error(`No relabel for ${name} at y-rotation ${k}`);
      table[name] = target;
    }
    tables.push(table);
  }
  return tables;
}

const RELABEL_BY_Y = buildRelabelTables();

// y rotations map FR -> BR -> BL -> FL -> FR.
export const SLOT_CYCLE = Object.freeze(['FR', 'BR', 'BL', 'FL']);
export const SLOT_ROTATION_K = Object.freeze({ FR: 0, BR: 1, BL: 2, FL: 3 });
export const ROTATE_Y_TO_K = Object.freeze({ none: 0, y: 1, y2: 2, "y'": 3 });

/** Relabel every move in `moves` for a whole-cube y rotation y^k. */
export function relabelMovesForY(moves, k) {
  const table = RELABEL_BY_Y[((k % 4) + 4) % 4];
  return moves.map((m) => table[m] || m);
}

/** Slot index (0..3 in SLOTS order) reached after y^k on FR. */
export function slotAfterYRotation(k) {
  return SLOT_CYCLE[((k % 4) + 4) % 4];
}

const F2L_DRILL_SLOTS = Object.freeze(['FR', 'FL', 'BR', 'BL']);

/**
 * Resolve one F2L algorithm for a Trainer drill: Pass A's verified mirror/slot
 * transform (or slotAlgs override) for the requested slot, then any requested
 * whole-cube y rotation as a numeric relabel on top.
 */
export function resolveF2LDrillAlg(item, movesInput, slot = 'FR', rotateY = 'none') {
  const requestedSlot = F2L_DRILL_SLOTS.includes(slot) ? slot : 'FR';
  const kRot = typeof rotateY === 'number'
    ? ((Math.round(rotateY) % 4) + 4) % 4
    : (ROTATE_Y_TO_K[rotateY] ?? 0);
  const baseMoves = Array.isArray(movesInput) ? movesInput.slice() : parseAlg(String(movesInput ?? ''));
  const slotResolved = resolveSlotAlg(item, requestedSlot, baseMoves);
  const slotMoves = slotResolved.moves.slice();
  const moves = relabelMovesForY(slotMoves, kRot);
  const containsB = moves.some(isOuterBMove);
  const mirrorContainsB = Boolean(slotResolved.bMoveFlag);
  let bNote = '';
  if (mirrorContainsB) bNote = 'Mirror contains B moves';
  else if (kRot !== 0 && containsB && !slotResolved.containsB) bNote = 'Rotation adds B moves';
  else if (containsB && slotResolved.source === 'override') bNote = 'Algorithm contains B moves';
  return {
    ...slotResolved,
    baseMoves,
    slotMoves,
    moves,
    alg: formatAlg(moves),
    kRot,
    containsB,
    mirrorContainsB,
    bNote,
  };
}

// ---------------------------------------------------------------------------
// F2L cases & drills
// ---------------------------------------------------------------------------

const F2L_BY_ID = new Map(F2L_CASES.map((c) => [c.id, c]));
export const F2L_CASE_IDS = Object.freeze(F2L_CASES.map((c) => c.id));
export const F2L_TRAINER_CASE_IDS = Object.freeze(F2L_CASE_IDS.slice());
export const F2L_GROUP_LABELS = Object.freeze(F2L_GROUPS.map((g) => g.label));

export function f2lCaseById(id) {
  return F2L_BY_ID.get(id) || null;
}

export function f2lCaseSummary(id) {
  const item = F2L_BY_ID.get(id);
  if (!item) return null;
  const mirrorOf = item.mirrorOf || item.id;
  return {
    id: item.id,
    number: item.number,
    name: item.name,
    label: caseLabel(item),
    group: item.group,
    subgroup: item.subgroup,
    recognition: item.recognition,
    eo: item.eo || null,
    mirrorOf,
    selfSymmetric: mirrorOf === item.id,
  };
}

export function f2lAlgorithmsForCase(id, opts = {}) {
  const item = F2L_BY_ID.get(id);
  if (!item) return [];
  const slot = F2L_DRILL_SLOTS.includes(opts.slot) ? opts.slot : 'FR';
  const rotateY = F2L_ROTATE_Y_OPTIONS.includes(opts.rotateY) ? opts.rotateY : 'none';
  return caseAlgorithms(item).map((a) => {
    const resolved = resolveF2LDrillAlg(item, a.moves, slot, rotateY);
    return {
      moves: a.moves,
      moveCount: a.moveCount,
      difficulty: a.difficulty,
      difficultyLabel: a.difficultyLabel,
      recommended: a.recommended,
      label: a.label,
      triggers: a.triggers,
      note: a.note,
      slotAlgMoves: resolved.moves,
      slotAlgText: resolved.alg,
      algSource: resolved.source,
      autoMirrored: resolved.autoMirrored,
      containsB: resolved.containsB,
      mirrorContainsB: resolved.mirrorContainsB,
      bNote: resolved.bNote,
    };
  });
}

/**
 * Build one F2L drill: scramble, relabeled solution, replay states and
 * display metadata.
 *   slot: 'FR'|'FL'|'BR'|'BL'|'random'|'front'|'back'|'all' (concrete slot served)
 *   preAuf: 'none'|'random'|'U'|"U'"|'U2'
 *   rotateY: 'none'|'random'|'y'|"y'"|'y2'
 */
export function buildF2LDrill(opts = {}) {
  const caseId = String(opts.caseId || '');
  const item = F2L_BY_ID.get(caseId);
  if (!item) throw new Error(`Unknown F2L case: ${caseId}`);
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const crossColor = opts.crossColor === 'yellow' ? 'yellow' : 'white';
  const slot = resolveF2LSlotChoice(opts.slot, rng);
  const resolvedPreAuf = opts.preAuf === 'random' || !F2L_PRE_AUF_OPTIONS.includes(opts.preAuf)
    ? (opts.preAuf === 'random' ? pickOne(F2L_PRE_AUF_OPTIONS, rng) : 'none')
    : opts.preAuf;
  const resolvedRotateY = opts.rotateY === 'random' || !F2L_ROTATE_Y_OPTIONS.includes(opts.rotateY)
    ? (opts.rotateY === 'random' ? pickOne(F2L_ROTATE_Y_OPTIONS, rng) : 'none')
    : opts.rotateY;

  const primary = primaryAlgorithm(item);
  const baseMoves = parseAlg(primary.moves);
  const kSlot = SLOT_ROTATION_K[slot];
  const kRot = ROTATE_Y_TO_K[resolvedRotateY];
  const kEff = (kSlot + kRot) % 4;
  const effectiveSlot = slotAfterYRotation(kEff);
  const effectiveSlotIndex = SLOTS.indexOf(effectiveSlot);
  const rotLabel = rotationMovesFor(kRot).length ? formatAlg(rotationMovesFor(kRot)) : '';
  const resolvedAlg = resolveF2LDrillAlg(item, baseMoves, slot, resolvedRotateY);
  const noteBits = [];
  if (resolvedAlg.autoMirrored) noteBits.push(`Auto-mirrored for the ${slot} slot`);
  if (resolvedAlg.source === 'override') noteBits.push(`Library slot algorithm used for the ${slot} slot`);
  if (kRot !== 0) {
    noteBits.push(effectiveSlot !== slot
      ? `${rotLabel} rotation moves the ${slot} slot → ${effectiveSlot}`
      : `${rotLabel} rotation applied`);
  }
  const slotNote = noteBits.join(' · ');
  const algMoves = resolvedAlg.moves;
  const preAufMoves = resolvedPreAuf === 'none' ? [] : parseAlg(resolvedPreAuf);
  const preAufPrefix = invertAlg(preAufMoves);
  const scrambleMoves = [...invertAlg(algMoves), ...preAufMoves];
  const solutionMoves = [...preAufPrefix, ...algMoves];

  const startCube = new Cube().applyAlg(scrambleMoves);
  const states = [startCube.toFacelets().join('')];
  const runner = startCube.clone();
  for (const mv of solutionMoves) {
    runner.applyMove(mv);
    states.push(runner.toFacelets().join(''));
  }

  const pairName = pairBadgeFor(crossColor, effectiveSlot, crossColor === 'white' ? 'library' : 'standard');
  const pairKeys = [`c${4 + effectiveSlotIndex}`, `e${8 + effectiveSlotIndex}`];
  const crossKeys = ['e4', 'e5', 'e6', 'e7', 'm3'];
  const maskKeys = [...pairKeys, ...crossKeys];
  const adjusted = resolvedAlg.source !== 'original' || kRot !== 0;
  const eo = classifyF2LEO(startCube).eo;
  const caseEo = item.eo || eo;
  const mirrorOf = item.mirrorOf || item.id;

  return {
    caseId,
    caseName: caseLabel(item),
    caseNumber: item.number,
    group: item.group,
    subgroup: item.subgroup,
    recognition: item.recognition,
    baseAlgMoves: baseMoves,
    baseAlgText: formatAlg(baseMoves),
    slotAlgMoves: resolvedAlg.slotMoves,
    slotAlgText: formatAlg(resolvedAlg.slotMoves),
    algMoves,
    algText: formatAlg(algMoves),
    algSource: resolvedAlg.source,
    autoMirrored: resolvedAlg.autoMirrored,
    containsB: resolvedAlg.containsB,
    mirrorContainsB: resolvedAlg.mirrorContainsB,
    bNote: resolvedAlg.bNote,
    solutionMoves,
    solutionText: formatAlg(solutionMoves),
    preAuf: resolvedPreAuf,
    preAufMoves,
    preAufPrefix,
    scrambleMoves,
    scrambleText: formatAlg(scrambleMoves),
    slot,
    rotateY: resolvedRotateY,
    kRot,
    kEff,
    effectiveSlot,
    effectiveSlotIndex,
    slotNote,
    preAufNote: resolvedPreAuf === 'none'
      ? ''
      : `Begin with ${formatAlg(preAufPrefix)} to undo the ${resolvedPreAuf} pre-AUF, then run the algorithm`,
    eo,
    caseEo,
    eoDiffers: eo !== caseEo,
    eoText: eoPillText(eo),
    mirrorOf,
    selfSymmetric: mirrorOf === caseId,
    crossColor,
    palette: crossColor === 'white' ? 'library' : 'standard',
    pairName,
    pairKeys,
    crossKeys,
    maskKeys,
    startFacelets: states[0],
    states,
    adjusted,
    alternatives: f2lAlgorithmsForCase(caseId, { slot, rotateY: resolvedRotateY }),
  };
}

// ---------------------------------------------------------------------------
// F2L route comparison (rotationless F/B trigger vs rotated y + <R,U,L,D>)
// ---------------------------------------------------------------------------

const F2L_SIGNATURE_BY_NUMBER = new Map(
  (Array.isArray(F2L_SIGNATURES) ? F2L_SIGNATURES : [])
    .filter((s) => s && Number.isFinite(Number(s.id)))
    .map((s) => [Number(s.id), s]),
);

const ROTATED_RULD_TOKEN = /^(?:y2|y|y'|[RULD](?:2|')?)$/;
const STRICT_RULD_TOKEN = /^[RULD](?:2|')?$/;

export const F2L_ROUTE_KIND_LABELS = Object.freeze({
  fb: 'Rotationless F/B trigger',
  rotated: 'Rotated y + <R,U,L,D>',
  ruld: 'Rotationless <R,U,L,D>',
  other: 'Algorithm route',
});

/**
 * Classify one route's algorithm moves:
 *   fb      outer F/B trigger moves with zero whole-cube rotation tokens
 *   rotated y/y' rotation mixed only with <R,U,L,D> moves (at least one turn)
 *   ruld    rotationless strict <R,U,L,D>
 *   other   wide/slice or otherwise mixed routes — never mislabelled
 */
export function classifyF2LRoute(movesInput) {
  let tokens;
  if (Array.isArray(movesInput)) tokens = movesInput.map((m) => String(m).trim()).filter(Boolean);
  else {
    try { tokens = parseAlg(String(movesInput ?? '')); } catch (err) { return null; }
  }
  if (!tokens.length) return null;
  const hasOuterFB = tokens.some((m) => m[0] === 'F' || m[0] === 'B');
  const hasRotation = tokens.some((m) => m[0] === 'x' || m[0] === 'y' || m[0] === 'z');
  if (hasOuterFB && !hasRotation) return 'fb';
  const hasY = tokens.some((m) => m === 'y' || m === "y'");
  const allRotYOrRULD = tokens.every((m) => ROTATED_RULD_TOKEN.test(m));
  const hasRULD = tokens.some((m) => 'RULD'.includes(m[0]));
  if (hasY && allRotYOrRULD && hasRULD) return 'rotated';
  if (tokens.every((m) => STRICT_RULD_TOKEN.test(m))) return 'ruld';
  return 'other';
}

/**
 * Compare the drill's genuine routes after transforming the primary
 * algorithm, library alternatives and the library's normalised example
 * (F2L_SIGNATURES.exampleNorm) for the served slot and rotation. Every
 * candidate is applied to the real drill start and kept only when it solves.
 * When both a rotationless F/B route and a rotated y + <R,U,L,D> route exist
 * both are returned; otherwise a single verified route is returned.
 */
export function buildF2LRouteComparison(drill) {
  const caseId = drill && typeof drill.caseId === 'string' ? drill.caseId : '';
  const item = F2L_BY_ID.get(caseId);
  if (!item) return { caseId, slot: '', rotateY: '', compared: false, routes: [] };
  const slot = F2L_DRILL_SLOTS.includes(drill.slot) ? drill.slot : 'FR';
  const rotateY = F2L_ROTATE_Y_OPTIONS.includes(drill.rotateY) ? drill.rotateY : 'none';
  const prefix = Array.isArray(drill.preAufPrefix) ? drill.preAufPrefix.slice() : [];
  let start;
  try {
    const startMoves = Array.isArray(drill.scrambleMoves)
      ? drill.scrambleMoves
      : invertAlg(Array.isArray(drill.algMoves) ? drill.algMoves : []);
    start = new Cube().applyAlg(startMoves);
  } catch (err) {
    return { caseId, slot, rotateY, compared: false, routes: [] };
  }

  const candidates = [];
  const ordered = caseAlgorithms(item).slice()
    .sort((a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)));
  for (const alg of ordered) {
    candidates.push({ source: alg.recommended ? 'primary' : 'library', moves: alg.moves });
  }
  const sig = F2L_SIGNATURE_BY_NUMBER.get(Number(item.number));
  if (sig && sig.exampleNorm) candidates.push({ source: 'original', moves: sig.exampleNorm });

  const seen = new Set();
  const verified = [];
  const special = new Map();
  for (const cand of candidates) {
    let resolved;
    try { resolved = resolveF2LDrillAlg(item, cand.moves, slot, rotateY); } catch (err) { continue; }
    const solution = [...prefix, ...resolved.moves];
    if (!solution.length) continue;
    const text = formatAlg(solution);
    if (seen.has(text)) continue;
    seen.add(text);
    let end;
    try { end = start.clone().applyAlg(solution); } catch (err) { continue; }
    if (!end.isSolved()) continue;
    const kind = classifyF2LRoute(resolved.moves) || 'other';
    const scored = scoreMoves(solution);
    const route = {
      kind,
      label: F2L_ROUTE_KIND_LABELS[kind],
      source: cand.source,
      algText: resolved.alg,
      moves: solution,
      text,
      moveCount: solution.length,
      cost: scored.total,
      costText: formatCost(scored.total),
      regrips: scored.regrips,
      awkward: scored.awkward,
    };
    verified.push(route);
    if ((kind === 'fb' || kind === 'rotated') && !special.has(kind)) special.set(kind, route);
  }

  const fb = special.get('fb') || null;
  const rotated = special.get('rotated') || null;
  if (fb && rotated) return { caseId, slot, rotateY, compared: true, routes: [fb, rotated] };
  // Only one genuine route: keep the drill's transformed primary algorithm
  // with its truthful label (never swap in a different example route).
  const single = verified[0] || null;
  return { caseId, slot, rotateY, compared: false, routes: single ? [single] : [] };
}

// ---------------------------------------------------------------------------
// F2L pool filtering, selection & stats
// ---------------------------------------------------------------------------

function toIdSet(idsOrSet) {
  if (idsOrSet instanceof Set) return idsOrSet;
  if (Array.isArray(idsOrSet)) return new Set(idsOrSet);
  return new Set();
}

/**
 * Weakest N cases (slowest average first) within a group. Cases without
 * attempts fill any remaining slots (unlearned first, then case order).
 */
export function weakestCaseIds(caseStats, learnedSet, group = 'all', limit = 5, eo = 'all') {
  const learned = toIdSet(learnedSet);
  const stats = caseStats && typeof caseStats === 'object' ? caseStats : {};
  const eoFilter = eo === 'good' || eo === 'bad' ? eo : 'all';
  const candidates = F2L_TRAINER_CASE_IDS.filter((id) => {
    const item = f2lCaseById(id);
    if (group && group !== 'all' && item?.group !== group) return false;
    if (eoFilter !== 'all' && item?.eo !== eoFilter) return false;
    return true;
  });
  const practiced = candidates
    .filter((id) => stats[id] && stats[id].attempts > 0 && stats[id].avg > 0)
    .sort((a, b) => stats[b].avg - stats[a].avg || stats[b].attempts - stats[a].attempts
      || Number(a.slice(4)) - Number(b.slice(4)));
  const out = practiced.slice(0, limit);
  if (out.length < limit) {
    const rest = candidates
      .filter((id) => !out.includes(id))
      .sort((a, b) => {
        const la = learned.has(a) ? 1 : 0;
        const lb = learned.has(b) ? 1 : 0;
        if (la !== lb) return la - lb;
        return Number(a.slice(4)) - Number(b.slice(4));
      });
    for (const id of rest) {
      if (out.length >= limit) break;
      out.push(id);
    }
  }
  return out;
}

/**
 * Active drill pool: selected case IDs narrowed by the filter chip and
 * subgroup pill. Order follows case numbers.
 */
export function activeF2LCaseIds(opts = {}) {
  const selected = toIdSet(opts.selectedCaseIds);
  const learned = toIdSet(opts.learnedSet);
  const stats = opts.caseStats || {};
  const filter = opts.filter || 'all';
  const group = opts.group || 'all';
  const eo = opts.eo === 'good' || opts.eo === 'bad' ? opts.eo : 'all';
  let ids = F2L_TRAINER_CASE_IDS.filter((id) => selected.has(id));
  if (group !== 'all') ids = ids.filter((id) => f2lCaseById(id)?.group === group);
  if (eo !== 'all') ids = ids.filter((id) => f2lCaseById(id)?.eo === eo);
  if (filter === 'learned') ids = ids.filter((id) => learned.has(id));
  else if (filter === 'toLearn') ids = ids.filter((id) => !learned.has(id));
  else if (filter === 'weakest') {
    const weak = new Set(weakestCaseIds(stats, learned, group, 5, eo));
    ids = ids.filter((id) => weak.has(id));
  }
  return ids;
}

/** Rows for the case selector, already narrowed by filter chip + group + EO pill. */
export function f2lSelectorRows(opts = {}) {
  const selected = toIdSet(opts.selectedCaseIds);
  const learned = toIdSet(opts.learnedSet);
  const stats = opts.caseStats || {};
  const filter = opts.filter || 'all';
  const group = opts.group || 'all';
  const eo = opts.eo === 'good' || opts.eo === 'bad' ? opts.eo : 'all';
  let ids = F2L_TRAINER_CASE_IDS.slice();
  if (group !== 'all') ids = ids.filter((id) => f2lCaseById(id)?.group === group);
  if (eo !== 'all') ids = ids.filter((id) => f2lCaseById(id)?.eo === eo);
  if (filter === 'learned') ids = ids.filter((id) => learned.has(id));
  else if (filter === 'toLearn') ids = ids.filter((id) => !learned.has(id));
  else if (filter === 'weakest') {
    const weak = new Set(weakestCaseIds(stats, learned, group, 5, eo));
    ids = ids.filter((id) => weak.has(id));
  }
  return ids.map((id) => {
    const summary = f2lCaseSummary(id);
    return {
      ...summary,
      learned: learned.has(id),
      selected: selected.has(id),
      stats: stats[id] || { attempts: 0, best: 0, avg: 0, lastTime: 0, lastPracticed: 0 },
    };
  });
}

/** Pick a uniform random case, avoiding an immediate repeat when possible. */
export function pickRandomCaseId(pool, rng = Math.random, lastId = null) {
  if (!Array.isArray(pool) || !pool.length) return null;
  const choices = pool.length > 1 && lastId ? pool.filter((id) => id !== lastId) : pool;
  return pickOne(choices.length ? choices : pool, rng);
}

/**
 * Weighted pick: cases with at least 3 attempts are weighted by how much
 * slower their average time is than the pool mean (squared, clamped) and by
 * their +2 / DNF rate. Unpracticed cases keep a baseline weight of 1.
 */
export function pickWeightedCaseId(pool, caseStats, rng = Math.random, reps = null) {
  if (!Array.isArray(pool) || !pool.length) return null;
  const stats = caseStats && typeof caseStats === 'object' ? caseStats : {};
  const penaltyCounts = new Map();
  const attemptCounts = new Map();
  if (Array.isArray(reps)) {
    for (const rep of reps) {
      if (!rep || !pool.includes(rep.caseId)) continue;
      attemptCounts.set(rep.caseId, (attemptCounts.get(rep.caseId) || 0) + 1);
      if (rep.penalty === '+2' || rep.penalty === 'DNF') {
        penaltyCounts.set(rep.caseId, (penaltyCounts.get(rep.caseId) || 0) + 1);
      }
    }
  }
  let sum = 0;
  let count = 0;
  for (const id of pool) {
    const s = stats[id];
    if (s && s.attempts >= 3 && s.avg > 0) { sum += s.avg; count++; }
  }
  const meanAvg = count ? sum / count : 0;
  const weights = pool.map((id) => {
    const s = stats[id];
    if (!s || s.attempts < 3 || !s.avg || !meanAvg) return 1;
    const ratio = s.avg / meanAvg;
    const base = Math.max(0.5, Math.min(5, ratio * ratio));
    const attempts = attemptCounts.get(id) || s.attempts || 0;
    const missRate = attempts > 0 ? (penaltyCounts.get(id) || 0) / attempts : 0;
    return base * (1 + 2 * missRate);
  });
  let total = 0;
  for (const w of weights) total += w;
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * Recap deck: each active case once in shuffled order, then reshuffle.
 * `state` is { remaining: [caseIds], total, done } or null for a fresh deck.
 * Returns the drawn case plus the next state so the UI can show "X / Y".
 */
export function nextRecapCase(pool, state, rng = Math.random) {
  const list = Array.isArray(pool) ? pool.slice() : [];
  if (!list.length) {
    return { caseId: null, state: null, position: 0, total: 0, remaining: 0, reshuffled: false };
  }
  let remaining;
  let total;
  let done;
  let reshuffled = false;
  if (state && Array.isArray(state.remaining) && state.remaining.length > 0) {
    remaining = state.remaining.filter((id) => list.includes(id));
    total = Math.max(Number(state.total) || 0, remaining.length);
    done = Math.max(0, Number(state.done) || 0);
    if (!remaining.length) state = null;
  }
  if (!state || !remaining || !remaining.length) {
    remaining = shuffleInPlace(list.slice(), rng);
    total = remaining.length;
    done = 0;
    reshuffled = true;
  }
  const caseId = remaining[0];
  const nextState = { remaining: remaining.slice(1), total, done: done + 1 };
  return {
    caseId,
    state: nextState,
    position: done + 1,
    total,
    remaining: nextState.remaining.length,
    reshuffled,
  };
}

export function shuffleCaseDeck(ids, rng = Math.random) {
  return shuffleInPlace((Array.isArray(ids) ? ids.slice() : []), rng);
}

/**
 * Fresh cycle for Mirror pairs: every case in the pool exactly once, with
 * each asymmetric case and its mirror partner grouped back-to-back.
 * Self-symmetric cases and cases whose partner is filtered out form a
 * single-item pair, so no case ever repeats or loops.
 */
export function buildMirrorPairQueue(pool, rng = Math.random) {
  const list = Array.isArray(pool) ? pool.slice() : [];
  const poolSet = new Set(list);
  const visited = new Set();
  const groups = [];
  for (const id of list) {
    if (visited.has(id)) continue;
    visited.add(id);
    const partner = f2lCaseById(id)?.mirrorOf || id;
    if (partner !== id && poolSet.has(partner) && !visited.has(partner)) {
      visited.add(partner);
      const pair = [id, partner];
      if (rng() < 0.5) pair.reverse();
      groups.push(pair);
    } else {
      groups.push([id]);
    }
  }
  shuffleInPlace(groups, rng);
  const queue = [];
  for (const group of groups) queue.push(...group);
  return queue;
}

/**
 * Draw the next Mirror pairs case. State carries the remaining queue plus
 * the current pair position (1..pairSize) for progress display.
 */
export function nextMirrorPairCase(pool, state, rng = Math.random) {
  const list = Array.isArray(pool) ? pool.slice() : [];
  if (!list.length) {
    return { caseId: null, state: null, pairIndex: 0, pairSize: 0, remaining: 0, reshuffled: false };
  }
  const poolSet = new Set(list);
  let remaining = state && Array.isArray(state.remaining)
    ? state.remaining.filter((id) => poolSet.has(id))
    : [];
  let reshuffled = false;
  if (!remaining.length) {
    remaining = buildMirrorPairQueue(list, rng);
    reshuffled = true;
  }
  const caseId = remaining[0];
  let pairIndex = 1;
  let pairSize = 1;
  const partner = f2lCaseById(caseId)?.mirrorOf || caseId;
  if (!reshuffled && state && state.pendingPartner === caseId) {
    pairIndex = 2;
    pairSize = 2;
  } else if (partner !== caseId && remaining.length > 1 && remaining[1] === partner) {
    pairSize = 2;
  }
  const nextRemaining = remaining.slice(1);
  const pendingPartner = pairSize === 2 && pairIndex === 1 ? partner : null;
  return {
    caseId,
    state: { remaining: nextRemaining, pairIndex, pairSize, pendingPartner },
    pairIndex,
    pairSize,
    remaining: nextRemaining.length,
    reshuffled,
  };
}

function weightedPick(rows, rng) {
  if (!rows.length) return null;
  let total = 0;
  for (const row of rows) total += row.weight;
  if (!(total > 0)) return rows[rows.length - 1];
  let roll = rng() * total;
  for (const row of rows) {
    roll -= row.weight;
    if (roll <= 0) return row;
  }
  return rows[rows.length - 1];
}

/** Aggregate per-slot totals across the active case pool. */
export function f2lSlotTotals(slotPool, pool, slotStats) {
  const stats = slotStats && typeof slotStats === 'object' ? slotStats : {};
  const slots = Array.isArray(slotPool) && slotPool.length ? slotPool : ['FR'];
  const cases = Array.isArray(pool) ? [...new Set(pool)] : [];
  const rows = [];
  for (const slot of slots) {
    if (!F2L_SLOT_KEYS.includes(slot)) continue;
    let reps = 0;
    let clean = 0;
    let okWeighted = 0;
    let recentSum = 0;
    for (const id of cases) {
      const entry = stats[id] && stats[id][slot];
      if (!entry) continue;
      reps += Number(entry.reps) || 0;
      clean += Number(entry.clean) || 0;
      const ok = Number(entry.ok) || 0;
      const recent = Number(entry.recentAvg) || 0;
      if (ok > 0 && recent > 0) {
        okWeighted += ok;
        recentSum += recent * ok;
      }
    }
    rows.push({
      slot,
      reps,
      clean,
      recentAvg: okWeighted > 0 ? recentSum / okWeighted : 0,
    });
  }
  return rows;
}

/**
 * Slot weights for Weakest slot: fewer clean reps and a slower recent average
 * both raise the weight. With no history at all every slot has equal weight.
 */
export function f2lSlotWeights(slotPool, pool, slotStats) {
  const rows = f2lSlotTotals(slotPool, pool, slotStats);
  if (!rows.length) return [];
  const anyHistory = rows.some((r) => r.reps > 0);
  if (!anyHistory) return rows.map((r) => ({ ...r, weight: 1 }));
  const maxClean = Math.max(...rows.map((r) => r.clean));
  const maxAvg = Math.max(...rows.map((r) => r.recentAvg), 0);
  return rows.map((r) => ({
    ...r,
    weight: 1
      + (maxClean - r.clean)
      + (maxAvg > 0 ? r.recentAvg / maxAvg : 0)
      + (r.reps === 0 ? 1 : 0),
  }));
}

/** Case weights within one slot: fewest clean reps / slowest recent average. */
export function weakestSlotCaseWeights(slot, pool, slotStats) {
  const stats = slotStats && typeof slotStats === 'object' ? slotStats : {};
  const cases = Array.isArray(pool) ? pool : [];
  const rows = cases.map((id) => {
    const entry = stats[id] && stats[id][slot];
    return {
      id,
      reps: Number(entry?.reps) || 0,
      clean: Number(entry?.clean) || 0,
      ok: Number(entry?.ok) || 0,
      recentAvg: Number(entry?.recentAvg) || 0,
    };
  });
  if (!rows.length) return [];
  const anyHistory = rows.some((r) => r.reps > 0);
  if (!anyHistory) return rows.map((r) => ({ ...r, weight: 1 }));
  const maxClean = Math.max(...rows.map((r) => r.clean));
  const maxAvg = Math.max(...rows.map((r) => r.recentAvg), 0);
  return rows.map((r) => ({
    ...r,
    weight: 1
      + (maxClean - r.clean)
      + (maxAvg > 0 ? r.recentAvg / maxAvg : 0)
      + (r.reps === 0 ? 1 : 0),
  }));
}

/**
 * Pick one Weakest slot drill: choose a slot from the active SLOT pool by
 * weakness weights, then a case from the active case pool for that slot.
 * With no history both picks are uniform (even fallback).
 */
export function pickWeakestSlotDrill(opts = {}) {
  const pool = Array.isArray(opts.pool) ? opts.pool : [];
  if (!pool.length) return null;
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const slotPool = Array.isArray(opts.slotPool) && opts.slotPool.length
    ? opts.slotPool
    : f2lSlotPool(opts.slot);
  const slotWeights = f2lSlotWeights(slotPool, pool, opts.slotStats);
  const slotPick = weightedPick(slotWeights, rng);
  if (!slotPick) return null;
  const caseWeights = weakestSlotCaseWeights(slotPick.slot, pool, opts.slotStats);
  const casePick = weightedPick(caseWeights, rng);
  if (!casePick) return null;
  return {
    slot: slotPick.slot,
    caseId: casePick.id,
    slotWeights,
    caseWeights,
  };
}

/** Fresh drill case pick for the chosen order (Recap callers keep the state). */
export function pickDrillCaseId(opts = {}) {
  const order = opts.order || 'random';
  const pool = Array.isArray(opts.pool) ? opts.pool : [];
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  if (!pool.length) return null;
  if (order === 'weighted') return pickWeightedCaseId(pool, opts.caseStats, rng, opts.reps);
  if (order === 'recap') {
    const step = nextRecapCase(pool, opts.recapState || null, rng);
    return step.caseId;
  }
  if (order === 'mirrorPairs') {
    return nextMirrorPairCase(pool, opts.mirrorState || null, rng).caseId;
  }
  if (order === 'weakestSlot') {
    const pick = pickWeakestSlotDrill({
      pool, slot: opts.slot, slotPool: opts.slotPool, slotStats: opts.slotStats, rng,
    });
    return pick ? pick.caseId : null;
  }
  return pickRandomCaseId(pool, rng, opts.lastId);
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

/** Best / ao5 / ao12 / session average / penalty counts for one mode. */
export function computeModeStats(reps) {
  const list = Array.isArray(reps) ? reps : [];
  let ok = 0; let plus2 = 0; let dnf = 0;
  for (const rep of list) {
    if (!rep) continue;
    if (rep.penalty === 'DNF') dnf++;
    else if (rep.penalty === '+2') plus2++;
    else ok++;
  }
  const ao5Now = trimmedAverage(list, 5);
  const ao12Now = trimmedAverage(list, 12);
  const best = bestSingle(list);
  const sessionAvg = meanOf(list);
  return {
    count: list.length,
    ok,
    plus2,
    dnf,
    best,
    ao5: ao5Now,
    ao12: ao12Now,
    sessionAvg,
    bestText: formatMetric(best),
    ao5Text: formatMetric(ao5Now),
    ao12Text: formatMetric(ao12Now),
    sessionAvgText: formatMetric(sessionAvg),
  };
}

/** Blind accuracy across rated blind reps (Clean / Paused / Missed). */
export function computeBlindAccuracy(reps) {
  const list = Array.isArray(reps) ? reps : [];
  let clean = 0; let paused = 0; let missed = 0;
  for (const rep of list) {
    if (!rep || !rep.blind) continue;
    if (rep.blindRating === 'clean') clean++;
    else if (rep.blindRating === 'paused') paused++;
    else if (rep.blindRating === 'missed') missed++;
  }
  const rated = clean + paused + missed;
  return {
    clean, paused, missed, rated,
    cleanPct: rated ? Math.round((clean / rated) * 100) : null,
    cleanPctText: rated ? `${Math.round((clean / rated) * 100)}%` : '—',
  };
}

/** Count of reps grouped by optimal cross depth (1..8). */
export function computeDepthBreakdown(reps) {
  const counts = new Map();
  for (const rep of Array.isArray(reps) ? reps : []) {
    const d = Math.round(Number(rep && rep.optimalDepth));
    if (!Number.isFinite(d) || d < 1 || d > 8) continue;
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  const out = [];
  for (let d = 1; d <= 8; d++) {
    if (counts.has(d)) out.push({ depth: d, count: counts.get(d) });
  }
  return out;
}

/** Table rows (all 41 F2L cases) with merged stats + learned flag. */
export function buildF2LCaseTable(caseStats, learnedSet) {
  const stats = caseStats && typeof caseStats === 'object' ? caseStats : {};
  const learned = toIdSet(learnedSet);
  return F2L_TRAINER_CASE_IDS.map((id) => {
    const info = f2lCaseSummary(id);
    const s = stats[id] || {};
    return {
      id,
      name: info.name,
      group: info.group,
      subgroup: info.subgroup,
      eo: info.eo,
      mirrorOf: info.mirrorOf,
      selfSymmetric: info.selfSymmetric,
      learned: learned.has(id),
      attempts: Number(s.attempts) || 0,
      best: Number(s.best) || 0,
      avg: Number(s.avg) || 0,
      lastTime: Number(s.lastTime) || 0,
      lastPracticed: Number(s.lastPracticed) || 0,
    };
  });
}

export function sortF2LCaseRows(rows, key = 'id', dir = 'asc') {
  const sign = dir === 'desc' ? -1 : 1;
  const value = (row) => {
    if (key === 'id') return Number(row.id.slice(4));
    if (key === 'name' || key === 'group') return String(row[key] || '');
    return Number(row[key]) || 0;
  };
  return (Array.isArray(rows) ? rows.slice() : []).sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (typeof va === 'string') return va.localeCompare(vb) * sign || value(a) - value(b);
    return (va - vb) * sign || Number(a.id.slice(4)) - Number(b.id.slice(4));
  });
}

/** Rebuild F2L per-case aggregates from reps (same shape as trainerData). */
export function recomputeF2LCaseStats(reps) {
  return computeF2LCaseStats(reps);
}

/** Rebuild F2L per-case, per-slot mastery from reps (trainerData shape). */
export function recomputeF2LSlotStats(reps) {
  return computeF2LSlotStats(reps);
}

/** Add a rep to a mode list, keeping newest last. Returns the new rep. */
export function makeTrainerRep(fields) {
  const now = Date.now();
  return {
    id: `rep-${now}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: now,
    ...fields,
  };
}

export {
  formatTime, formatMetric, makeRng, formatAlg, parseAlg, invertAlg, invertMove,
  F2L_CASES, STORE_F2L_CASE_IDS,
};
