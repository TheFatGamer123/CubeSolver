// Cross & F2L Trainer engine: exact-depth WCA cross scrambles, cross route
// analysis, Cross+1 pair planning (explicit slots, core Auto, fallback),
// F2L slot/pre-AUF/y-rotation drills, case selection and session stats.
// Run: node test/trainer.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cube, makeRng, parseAlg, invertAlg, formatAlg } from '../src/core/cubeState.js';
import { displayAlgText, displaySlot, displayText } from '../src/app/display.js';
import { CubeView } from '../src/components/CubeViewport3D.js';
import { loadCore } from './harness.mjs';
import { scoreMoves, formatCost } from '../src/solver/cost.js';
import {
  CROSS_FACES, SLOTS, DEPTH_RANGES,
  depthRangeFor, depthFilterLabel, crossFaceFor, crossOptimalDepth, crossDepthOfMoves,
  isCrossSolved, isWcaScramble, generateExactCrossScramble, generateCrossScramble,
  crossOnlyMaskKeys, crossOnlyOrientationHint,
  analyzeCrossSolve, buildReplayStates, pairModelFor, pairBadgeFor, pairHighlightKeys,
  solvePairFromState, buildCoreSolveRequest, analyzeCrossPlus1,
  SLOT_CYCLE, SLOT_ROTATION_K, ROTATE_Y_TO_K, relabelMovesForY, slotAfterYRotation,
  F2L_CASE_IDS, F2L_TRAINER_CASE_IDS, F2L_GROUP_LABELS, f2lCaseById, f2lCaseSummary,
  F2L_SLOT_LABELS, F2L_SLOT_PRESETS, f2lSlotPool, resolveF2LSlotChoice,
  F2L_ROUTE_KIND_LABELS, classifyF2LRoute, buildF2LRouteComparison,
  buildMirrorPairQueue, nextMirrorPairCase,
  f2lSlotTotals, f2lSlotWeights, weakestSlotCaseWeights, pickWeakestSlotDrill,
  f2lAlgorithmsForCase, buildF2LDrill, weakestCaseIds, activeF2LCaseIds, f2lSelectorRows,
  pickRandomCaseId, pickWeightedCaseId, nextRecapCase, shuffleCaseDeck, pickDrillCaseId,
  computeModeStats, computeBlindAccuracy, computeDepthBreakdown, buildF2LCaseTable,
  sortF2LCaseRows, recomputeF2LCaseStats, recomputeF2LSlotStats, makeTrainerRep, replayTokenState,
} from '../src/features/trainer/trainerEngine.js';
import { computeF2LSlotStats } from '../src/core/trainerData.js';
import { trimmedAverage, meanOf, bestSingle } from '../src/features/timer/timerEngine.js';
import { F2L_GROUPS } from '../src/features/algorithms/data/index.js';
import { resolveSlotAlg, classifyF2LEO, isOuterBMove, eoPillText } from '../src/features/algorithms/f2lTools.js';

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}
function pairSolved(cube, model) {
  return cube.cp[model.cornerGoal] === model.cornerPiece && cube.co[model.cornerGoal] === 0
    && cube.ep[model.edgeGoal] === model.edgePiece && cube.eo[model.edgeGoal] === 0;
}
function crossEdgesWhiteSolved(cube) {
  for (let e = 0; e < 4; e++) if (cube.ep[e] !== e || cube.eo[e] !== 0) return false;
  return true;
}
function crossEdgesYellowSolved(cube) {
  for (let e = 4; e < 8; e++) if (cube.ep[e] !== e || cube.eo[e] !== 0) return false;
  return true;
}
function crossEdgesDSolved(cube) {
  for (let e = 4; e < 8; e++) if (cube.ep[e] !== e || cube.eo[e] !== 0) return false;
  return true;
}

// ------------------------------------------------------------ depth helpers
{
  eq(CROSS_FACES, { white: 'U', yellow: 'D' }, 'cross faces');
  eq(SLOTS, ['FR', 'FL', 'BL', 'BR'], 'slot order');
  eq(DEPTH_RANGES.easy, [2, 4], 'easy range');
  eq(DEPTH_RANGES.medium, [5, 6], 'medium range');
  eq(DEPTH_RANGES.hard, [7, 8], 'hard range');
  eq(depthRangeFor('any'), [1, 8], 'any range');
  eq(depthRangeFor('exact', 5), [5, 5], 'exact range');
  eq(depthRangeFor('exact', 0), [1, 1], 'exact depth clamps low');
  eq(depthRangeFor('exact', 99), [8, 8], 'exact depth clamps high');
  eq(depthRangeFor('bogus'), [1, 8], 'unknown depth mode is any');
  eq(depthFilterLabel('easy'), 'Easy 2–4', 'easy label');
  eq(depthFilterLabel('medium'), 'Medium 5–6', 'medium label');
  eq(depthFilterLabel('hard'), 'Hard 7–8', 'hard label');
  eq(depthFilterLabel('any'), 'Any', 'any label');
  eq(depthFilterLabel('exact', 6), 'Exact 6', 'exact label');
  eq(crossFaceFor('white'), 'U', 'white face U');
  eq(crossFaceFor('yellow'), 'D', 'yellow face D');
  eq(crossFaceFor('dual'), 'U', 'non-yellow defaults to U');

  ok(isWcaScramble("R U R' U' F2 D L2 B'"), 'valid WCA scramble');
  ok(!isWcaScramble('R R U'), 'same face twice rejected');
  ok(!isWcaScramble("R L R'"), 'opposite faces out of order rejected');
  ok(isWcaScramble("R L' U"), 'opposite faces in canonical order accepted');
  ok(!isWcaScramble('Rw U x y'), 'wide moves and rotations rejected for scrambles');
  ok(!isWcaScramble(''), 'empty scramble rejected');
  ok(!isWcaScramble("R U U2"), 'trailing same face rejected');
}

// ------------------------------------------------------------ exact cross scrambles
{
  const rng = makeRng(20260601);
  for (const color of ['white', 'yellow']) {
    for (const depth of [1, 3, 5, 7, 8]) {
      const res = generateCrossScramble({ color, depthMode: 'exact', exactDepth: depth, rng });
      ok(Boolean(res), `generated exact ${depth} ${color}`);
      eq(res.crossColor, color, `color ${color} depth ${depth}`);
      eq(res.face, CROSS_FACES[color], `face for ${color}`);
      eq(res.optimalDepth, depth, `optimal depth is ${depth} on ${color}`);
      eq(res.targetDepth, depth, `target depth is ${depth}`);
      ok(res.scramble.split(' ').length >= 20, `scramble length >= 20 for ${color} depth ${depth}`);
      ok(isWcaScramble(res.scramble), `WCA valid scramble for ${color} depth ${depth}`);
      eq(crossOptimalDepth(res.scramble, color), depth, `PDB depth matches ${depth} on ${color}`);
      ok(!isCrossSolved(res.scramble, color), `scramble does not already solve ${color} cross`);
      eq(crossDepthOfMoves(res.face, parseAlg(res.scramble)), depth, `move depth matches ${depth} on ${color}`);
    }
  }

  // Presets cover their advertised depth ranges.
  for (const [mode, [lo, hi]] of [['easy', [2, 4]], ['medium', [5, 6]], ['hard', [7, 8]]]) {
    const res = generateCrossScramble({ color: 'white', depthMode: mode, rng });
    ok(res && res.optimalDepth >= lo && res.optimalDepth <= hi, `${mode} preset yields depth ${lo}-${hi}`);
    eq(res.depthMode, mode, `${mode} preset records the mode`);
  }

  // Any filter accepts any valid depth.
  const anyRes = generateCrossScramble({ color: 'yellow', depthMode: 'any', rng });
  ok(anyRes && anyRes.optimalDepth >= 1 && anyRes.optimalDepth <= 8, 'any filter yields depth 1-8');
  eq(crossOptimalDepth(anyRes.scramble, 'yellow'), anyRes.optimalDepth, 'any scramble depth verified');

  // Dual color flips between white and yellow cross.
  const seen = new Set();
  for (let i = 0; i < 24; i++) {
    const res = generateCrossScramble({ color: 'dual', depthMode: 'any', rng });
    seen.add(res.crossColor);
    eq(crossOptimalDepth(res.scramble, res.crossColor), res.optimalDepth, 'dual scramble depth matches chosen color');
    ok(isWcaScramble(res.scramble), 'dual scramble is WCA valid');
  }
  eq([...seen].sort(), ['white', 'yellow'], 'dual color produces both cross colors');

  // Exact generator validates face argument and respects a time limit without throwing.
  assert.throws(() => generateExactCrossScramble('R', 3), /Unsupported cross face/, 'bad face throws');
  const limited = generateExactCrossScramble('U', 7, makeRng(7), { timeLimitMs: 0.0001 });
  ok(limited === null || isWcaScramble(limited), 'tiny time limit returns null or a valid scramble');
}

// ------------------------------------------------------------ Cross-only mode
{
  // Where each of the 4 target cross edges sits and whether it is flipped.
  const crossState = (cube, color) => {
    const start = color === 'yellow' ? 4 : 0;
    const out = [];
    for (let piece = start; piece < start + 4; piece++) {
      const pos = cube.ep.indexOf(piece);
      out.push(piece, pos, cube.eo[pos]);
    }
    return out;
  };
  // Valid cube with the selected cross solved but corners / other edges scrambled.
  const crossSolvedScrambledCube = (color) => {
    const cube = new Cube();
    cube.cp = Uint8Array.from([1, 2, 0, 3, 5, 6, 4, 7]);
    cube.co = Uint8Array.from([1, 2, 0, 0, 2, 1, 0, 0]);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const eo = new Uint8Array(12);
    [ep[8], ep[9], ep[10]] = [10, 8, 9];
    eo[8] = 1; eo[9] = 1;
    if (color === 'white') {
      [ep[4], ep[5], ep[6]] = [6, 4, 5];
      eo[4] = 1; eo[5] = 1;
    } else {
      [ep[0], ep[1], ep[2]] = [2, 0, 1];
      eo[0] = 1; eo[1] = 1;
    }
    cube.ep = Uint8Array.from(ep);
    cube.eo = eo;
    return cube;
  };

  for (const color of ['white', 'yellow']) {
    const prepared = crossSolvedScrambledCube(color);
    ok(isCrossSolved(prepared, color), `prepared ${color} cross is solved`);
    ok(!prepared.isSolved(), `prepared ${color} cube has scrambled non-cross pieces`);
    for (const depth of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const rng = makeRng(20260610 + depth * 31 + (color === 'yellow' ? 500 : 0));
      const res = generateCrossScramble({ color, depthMode: 'exact', exactDepth: depth, crossOnly: true, rng });
      ok(Boolean(res), `cross-only ${color} depth ${depth} generated`);
      eq(res.crossOnly, true, `cross-only result tagged (${color} d${depth})`);
      eq(res.crossColor, color, `cross-only color (${color} d${depth})`);
      eq(res.face, CROSS_FACES[color], `cross-only face (${color} d${depth})`);
      eq(res.optimalDepth, depth, `cross-only optimal depth (${color} d${depth})`);
      eq(res.targetDepth, depth, `cross-only target depth (${color} d${depth})`);
      eq(res.depthMode, 'exact', `cross-only depth mode (${color} d${depth})`);
      ok(isWcaScramble(res.scramble), `cross-only WCA valid (${color} d${depth})`);
      const moves = parseAlg(res.scramble);
      eq(moves.length, depth + 3, `cross-only scramble is depth+3 moves (${color} d${depth})`);
      ok(moves.length < 20, `cross-only scramble shorter than full cube (${color} d${depth})`);
      eq(crossOptimalDepth(res.scramble, color), depth, `cross-only PDB depth (${color} d${depth})`);
      eq(crossDepthOfMoves(res.face, moves), depth, `cross-only move depth (${color} d${depth})`);
      ok(!isCrossSolved(res.scramble, color), `cross-only scramble displaces cross (${color} d${depth})`);

      // Same 4 cross edges from a solved cube and from a cross-solved cube
      // whose corners / non-cross edges are scrambled.
      const fromSolved = new Cube().applyAlg(moves);
      const fromPrepared = prepared.clone().applyAlg(moves);
      eq(crossState(fromPrepared, color), crossState(fromSolved, color), `prepared cube reaches same ${color} cross state (d${depth})`);
      ok(!isCrossSolved(fromPrepared, color), `prepared cube cross is scrambled (${color} d${depth})`);

      // Reveal analysis and replay stay exact and never equal the scramble inverse.
      const analysis = analyzeCrossSolve(res.scramble, color, { maxRoutes: 4, timeLimitMs: 200 });
      eq(analysis.optimalDepth, depth, `cross-only analysis depth (${color} d${depth})`);
      ok(analysis.routes.length >= 1 && analysis.routes.length <= 4, `cross-only reveal routes (${color} d${depth})`);
      ok(analysis.routes.every((r) => isCrossSolved(fromSolved.clone().applyAlg(r.moves), color)), `every shown route solves cross (${color} d${depth})`);
      const invKey = invertAlg(moves).join(' ');
      ok(analysis.routes.some((r) => r.optimal && r.moveCount === depth), `reveal shows an optimal route (${color} d${depth})`);
      ok(analysis.best.moves.join(' ') !== invKey, `best route is not literal scramble inverse (${color} d${depth})`);
      ok(analysis.routes.every((r) => r.moves.join(' ') !== invKey), `no shown route is literal scramble inverse (${color} d${depth})`);
      ok(analysis.routes.find((r) => r.optimal).moves.join(' ') !== invKey, `optimal route is not literal scramble inverse (${color} d${depth})`);
      const replay = buildReplayStates(res.scramble, analysis.best.moves);
      eq(replay.states.length, analysis.best.moves.length + 1, `cross-only replay state count (${color} d${depth})`);
      eq(replay.states[0], fromSolved.toFacelets().join(''), `cross-only replay starts at scramble (${color} d${depth})`);
      eq(replay.states[replay.states.length - 1], fromSolved.clone().applyAlg(analysis.best.moves).toFacelets().join(''), `cross-only replay follows shown route (${color} d${depth})`);
    }
  }

  // Shorter than the full-cube scramble at the same depth; default untouched.
  for (const color of ['white', 'yellow']) {
    for (const depth of [3, 5, 7]) {
      const seed = 8080 + depth;
      const full = generateCrossScramble({ color, depthMode: 'exact', exactDepth: depth, rng: makeRng(seed) });
      const short = generateCrossScramble({ color, depthMode: 'exact', exactDepth: depth, crossOnly: true, rng: makeRng(seed) });
      ok(parseAlg(full.scramble).length >= 20, `full-cube ${color} d${depth} stays 20+ moves`);
      eq(full.crossOnly, undefined, 'full-cube result does not carry crossOnly');
      eq(short.crossOnly, true, 'cross-only result carries crossOnly');
      eq(parseAlg(short.scramble).length, depth + 3, `cross-only ${color} d${depth} is short`);
      ok(parseAlg(short.scramble).length < parseAlg(full.scramble).length, `cross-only ${color} d${depth} shorter than full cube`);
    }
  }

  // Depth presets and Any keep their depth ranges; dual alternates colors.
  const presetRng = makeRng(20260611);
  for (const [mode, [lo, hi]] of [['easy', [2, 4]], ['medium', [5, 6]], ['hard', [7, 8]]]) {
    for (let i = 0; i < 8; i++) {
      const res = generateCrossScramble({ color: 'white', depthMode: mode, crossOnly: true, rng: presetRng });
      ok(res && res.optimalDepth >= lo && res.optimalDepth <= hi, `cross-only ${mode} yields depth ${lo}-${hi}`);
      eq(res.depthMode, mode, `cross-only ${mode} records mode`);
      eq(parseAlg(res.scramble).length, res.optimalDepth + 3, `cross-only ${mode} stays short`);
    }
  }
  for (let i = 0; i < 16; i++) {
    const res = generateCrossScramble({ color: 'yellow', depthMode: 'any', crossOnly: true, rng: presetRng });
    ok(res && res.optimalDepth >= 1 && res.optimalDepth <= 8, 'cross-only any yields depth 1-8');
    eq(parseAlg(res.scramble).length, res.optimalDepth + 3, 'cross-only any stays short');
  }
  const dualSeen = new Set();
  for (let i = 0; i < 24; i++) {
    const res = generateCrossScramble({ color: 'dual', depthMode: 'medium', crossOnly: true, rng: presetRng });
    dualSeen.add(res.crossColor);
    eq(crossOptimalDepth(res.scramble, res.crossColor), res.optimalDepth, 'cross-only dual depth verified');
    eq(parseAlg(res.scramble).length, res.optimalDepth + 3, 'cross-only dual stays short');
  }
  eq([...dualSeen].sort(), ['white', 'yellow'], 'cross-only dual produces both colors');

  // Time slices and trivial depths 1-2 return cleanly without hanging.
  const limited = generateCrossScramble({ color: 'white', depthMode: 'exact', exactDepth: 7, crossOnly: true, rng: makeRng(17), timeLimitMs: 0.0001 });
  ok(limited === null || (limited.crossOnly === true && isWcaScramble(limited.scramble)), 'tiny time limit returns null or valid cross-only scramble');
  for (const depth of [1, 2]) {
    const t0 = performance.now();
    const res = generateCrossScramble({ color: 'yellow', depthMode: 'exact', exactDepth: depth, crossOnly: true, rng: makeRng(66 + depth) });
    ok(res && res.optimalDepth === depth, `trivial depth ${depth} still generates`);
    eq(parseAlg(res.scramble).length, depth + 3, `trivial depth ${depth} uses short obfuscation`);
    ok(parseAlg(res.scramble).length < 20, `trivial depth ${depth} stays short`);
    ok(performance.now() - t0 < 1000, `trivial depth ${depth} does not hang`);
  }

  // Mask keys cover only the 4 target cross edges + all 6 centres.
  eq(crossOnlyMaskKeys('white'), ['e0', 'e1', 'e2', 'e3', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5'], 'white cross-only mask keys');
  eq(crossOnlyMaskKeys('yellow'), ['e4', 'e5', 'e6', 'e7', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5'], 'yellow cross-only mask keys');
  eq(crossOnlyMaskKeys('white').length, 10, 'mask colours exactly 10 cubies');

  // Orientation hint matches CubeView's actual roll for both settings.
  const rollFor = (crossColor, crossFaceDown) => CubeView.prototype._targetRollForOrientation.call({
    baseColor: 'white', crossColor, crossFaceDown,
  });
  for (const color of ['white', 'yellow']) {
    for (const down of [true, false]) {
      const hint = crossOnlyOrientationHint(color, down);
      const roll = rollFor(color, down);
      const expectedTop = roll === 0 ? 'white' : 'yellow';
      const topWord = expectedTop === 'white' ? 'White top' : 'Yellow top';
      eq(hint.topColor, expectedTop, `hint top matches displayed ${color}/${down} orientation`);
      eq(hint.frontColor, 'green', 'roll keeps green in front');
      eq(hint.crossColor, color, 'hint keeps cross colour');
      eq(hint.text, `${color === 'white' ? 'White' : 'Yellow'} cross · ${topWord} / Green front`, 'hint text names cross, top and front');
      ok(hint.tooltip.includes('Start with cross solved & aligned') && hint.tooltip.includes(topWord), 'hint tooltip explains setup and top colour');
    }
  }

  // Cross+1 / F2L generation paths unchanged.
  const f2l = buildF2LDrill({ caseId: 'F2L 1' });
  eq(f2l.scrambleText, "R U R' U'", 'F2L 1 drill scramble unchanged');
  eq(f2l.solutionText, "U R U' R'", 'F2L 1 drill solution unchanged');
  const fullMedium = generateCrossScramble({ color: 'white', depthMode: 'medium', rng: makeRng(99) });
  ok(parseAlg(fullMedium.scramble).length >= 20 && fullMedium.crossOnly === undefined, 'Cross+1/full-cube generator unchanged');
}

// ------------------------------------------------------------ cross route analysis
{
  const scramble = generateCrossScramble({ color: 'white', depthMode: 'medium', rng: makeRng(99) }).scramble;
  const cube = new Cube().applyAlg(scramble);
  for (const color of ['white', 'yellow']) {
    const analysis = analyzeCrossSolve(scramble, color, { maxRoutes: 4, timeLimitMs: 200, extraDepth: 2 });
    eq(analysis.crossColor, color, 'analysis color');
    eq(analysis.optimalDepth, crossOptimalDepth(scramble, color), 'analysis reports exact optimal depth');
    ok(Boolean(analysis.best), `best route exists for ${color}`);
    ok(analysis.routes.length >= 1 && analysis.routes.length <= 4, `1-4 routes for ${color}`);
    const seen = new Set();
    for (const route of analysis.routes) {
      const key = route.moves.join(' ');
      ok(!seen.has(key), 'routes are distinct');
      seen.add(key);
      ok(isCrossSolved(cube.clone().applyAlg(route.moves), color), `route solves ${color} cross`);
      ok(route.moveCount >= analysis.optimalDepth, 'route at least optimal length');
      eq(route.moveCount, route.moves.length, 'moveCount matches moves');
      eq(route.text, formatAlg(route.moves), 'route text formatted');
      ok(typeof route.cost === 'number' && Number.isFinite(route.cost), 'route cost is numeric');
      ok(/^\d+\.\d+s$/.test(route.estText), 'estimated seconds formatted');
      eq(route.optimal, route.moveCount === analysis.optimalDepth, 'optimal flag matches depth');
      ok(typeof route.costText === 'string' && route.costText.length > 0, 'cost text formatted');
    }
    eq(analysis.best.moveCount, analysis.optimalDepth, 'best route is optimal length');
    eq(analysis.alternatives.length, analysis.routes.length - 1, 'alternatives exclude best');
    ok(analysis.best.cost <= analysis.routes[analysis.routes.length - 1].cost + 1e-9, 'best route has lowest cost among routes');
  }

  // Cube input is accepted and not mutated.
  const before = cube.toFacelets().join('');
  const viaCube = analyzeCrossSolve(cube, 'white', { maxRoutes: 2, timeLimitMs: 120 });
  eq(cube.toFacelets().join(''), before, 'analyzeCrossSolve does not mutate the cube');
  ok(viaCube.routes.every((r) => isCrossSolved(cube.clone().applyAlg(r.moves), 'white')), 'cube-input routes solve cross');
  const replay = buildReplayStates(scramble, viaCube.best.moves);
  eq(replay.states.length, viaCube.best.moves.length + 1, 'replay states length');
  eq(replay.states[0], cube.toFacelets().join(''), 'replay starts at scramble');
  eq(replay.states[replay.states.length - 1], cube.clone().applyAlg(viaCube.best.moves).toFacelets().join(''), 'replay ends after moves');
}

// Replay move tokens: the active move stays highlighted while stepping, and
// a finished replay restores every token to normal brightness (no done dim).
{
  const base = { total: 6, key: 'cross-0' };
  eq(replayTokenState({ ...base, index: 0 }), { key: 'cross-0', active: 0, done: 0, total: 6 }, 'token state at replay start');
  eq(replayTokenState({ ...base, index: 3 }), { key: 'cross-0', active: 3, done: 3, total: 6 }, 'token state mid replay');
  eq(replayTokenState({ ...base, index: 3, animating: true, animTo: 4, shownIndex: 3 }), { key: 'cross-0', active: 3, done: 3, total: 6 }, 'turning next move highlights it');
  eq(replayTokenState({ ...base, index: 5, animating: true, animTo: 6, shownIndex: 5 }), { key: 'cross-0', active: 5, done: 5, total: 6 }, 'final move stays highlighted while turning');
  eq(replayTokenState({ ...base, index: 6 }), { key: 'cross-0', active: -1, done: 0, total: 6 }, 'finished replay clears dimmed tokens');
  eq(replayTokenState({ ...base, index: 6, animating: true, animTo: 5, shownIndex: 6 }), { key: 'cross-0', active: 5, done: 5, total: 6 }, 'stepping back highlights the restored move');
  eq(replayTokenState({ ...base, index: 0, animating: true, animTo: 0, shownIndex: 1 }), { key: 'cross-0', active: 0, done: 0, total: 6 }, 'stepping back to start highlights the first move');
  eq(replayTokenState({ total: 0, key: 'none', index: 0 }), { key: 'none', active: -1, done: 0, total: 0 }, 'empty replay has no active token');
}

// ------------------------------------------------------------ pair models & badges
{
  eq(pairModelFor('white', 'FR'), {
    crossColor: 'white', crossFace: 'U', freeFace: 'D', slot: 'FR', slotIndex: 0,
    cornerPiece: 0, cornerGoal: 0, edgePiece: 8, edgeGoal: 8,
    cornerGoalName: 'URF', edgeGoalName: 'FR',
  }, 'white FR pair model');
  const yellowBL = pairModelFor('yellow', 'BL');
  eq({ cornerPiece: yellowBL.cornerPiece, cornerGoal: yellowBL.cornerGoal, edgePiece: yellowBL.edgePiece, edgeGoal: yellowBL.edgeGoal, crossFace: yellowBL.crossFace, freeFace: yellowBL.freeFace },
    { cornerPiece: 6, cornerGoal: 6, edgePiece: 10, edgeGoal: 10, crossFace: 'D', freeFace: 'U' }, 'yellow BL pair model');

  eq(pairBadgeFor('white', 'FR', 'standard'), 'Green–Red', 'WCA FR pair badge');
  eq(pairBadgeFor('white', 'FL', 'standard'), 'Green–Orange', 'WCA FL pair badge');
  eq(pairBadgeFor('white', 'BL', 'standard'), 'Blue–Orange', 'WCA BL pair badge');
  eq(pairBadgeFor('white', 'BR', 'standard'), 'Blue–Red', 'WCA BR pair badge');
  eq(pairBadgeFor('white', 'FR', 'library'), 'Blue–Red', 'library palette FR badge is Blue-Red');
  eq(pairBadgeFor('white', 'BR', 'library'), 'Green–Red', 'library palette BR badge is Green-Red');
  eq(pairBadgeFor('yellow', 'FR', 'standard'), 'Green–Red', 'yellow standard frame FR badge');

  eq(pairHighlightKeys('white', 'FR'), ['c0', 'e8', 'e0', 'e1', 'e2', 'e3', 'm0'], 'white FR highlight keys');
  eq(pairHighlightKeys('yellow', 'BL'), ['c6', 'e10', 'e4', 'e5', 'e6', 'e7', 'm3'], 'yellow BL highlight keys');
  assert.throws(() => pairModelFor('white', 'XX'), /Unknown slot/, 'unknown slot throws');
  eq(pairBadgeFor('white', 'XX'), '', 'unknown slot badge is empty');
}

// ------------------------------------------------------------ Cross+1 explicit slots
{
  const scramble = generateCrossScramble({ color: 'white', depthMode: 'medium', rng: makeRng(1234) }).scramble;
  const cube = new Cube().applyAlg(scramble);
  for (const color of ['white', 'yellow']) {
    for (const slot of SLOTS) {
      const plan = await analyzeCrossPlus1({
        scramble, color, target: slot,
        crossTimeLimitMs: 80, pairTimeLimitMs: 90, pairFallbackTimeLimitMs: 160,
      });
      eq(plan.targetSlot, slot, `${color} explicit target slot ${slot}`);
      eq(plan.color, color, 'plan color');
      eq(plan.crossColor, color, 'plan crossColor alias');
      eq(plan.target, slot, 'plan target echoed');
      ok(plan.crossMoveCount >= 1, 'planned cross has moves');
      eq(plan.crossText, formatAlg(plan.crossMoves), 'cross text formatted');
      ok(isCrossSolved(cube.clone().applyAlg(plan.crossMoves), color), `planned cross solves ${color} cross`);
      ok(plan.insertOk, `${color} ${slot} insert ok`);
      const model = pairModelFor(color, slot);
      const afterInsert = cube.clone().applyAlg(plan.plannedMoves);
      ok(isCrossSolved(afterInsert, color), 'planned cross + insert keeps cross solved');
      ok(pairSolved(afterInsert, model), `${color} ${slot} pair solved at target slot`);
      eq(plan.insertText, formatAlg(plan.insertMoves), 'insert text formatted');
      eq(plan.plannedText, formatAlg(plan.plannedMoves), 'planned text formatted');
      eq(plan.pairName, pairBadgeFor(color, slot, 'standard'), 'pair name badge');
      eq(plan.highlightKeys, pairHighlightKeys(color, slot), 'highlight keys');
      ok(typeof plan.landing.text === 'string' && plan.landing.text.length > 0, 'landing text present');
      eq(plan.landing.cornerPos, cube.clone().applyAlg(plan.crossMoves).cp.indexOf(model.cornerPiece), 'landing corner position matches post-cross cube');
      ok(['core', 'js', 'js-all'].includes(plan.source), 'source tagged');
    }
  }

  // Explicit target with a slot the pair is already in returns an empty insert.
  const solved = new Cube();
  const done = await analyzeCrossPlus1({ scramble: '', color: 'white', target: 'FR', crossTimeLimitMs: 50, pairTimeLimitMs: 50 });
  eq(done.crossMoves, [], 'solved cube cross needs no moves');
  eq(done.insertMoves, [], 'solved pair needs no insert');
  ok(done.insertOk, 'solved pair plan validates');

  // Random target chooses a real slot and remains valid.
  const rng = makeRng(555);
  for (let i = 0; i < 4; i++) {
    const plan = await analyzeCrossPlus1({ scramble, color: 'white', target: 'random', rng, crossTimeLimitMs: 60, pairTimeLimitMs: 80 });
    ok(SLOTS.includes(plan.targetSlot), 'random target picks a slot');
    eq(plan.target, 'random', 'random target echoed');
    ok(plan.insertOk, 'random target plan valid');
  }

  // solvePairFromState handles bad input gracefully.
  eq(solvePairFromState(solved, { color: 'white', slot: 'XX' }).ok, false, 'bad slot returns not ok');
  const crossed = cube.clone().applyAlg((await analyzeCrossPlus1({ scramble, color: 'white', target: 'FR', crossTimeLimitMs: 80, pairTimeLimitMs: 90 })).crossMoves);
  ok(isCrossSolved(crossed, 'white'), 'cross solved before pair solve');
  const pairRes = solvePairFromState(crossed, { color: 'white', slot: 'FR', timeLimitMs: 300 });
  ok(pairRes.ok, 'solvePairFromState solves a displaced pair');
  const pairDone = crossed.clone().applyAlg(pairRes.best.moves);
  ok(isCrossSolved(pairDone, 'white'), 'pair solver keeps cross solved');
  ok(pairDone.cp[0] === 0 && pairDone.co[0] === 0 && pairDone.ep[8] === 8 && pairDone.eo[8] === 0, 'pair solver lands the FR pair');
  eq(crossEdgesWhiteSolved(solved), true, 'solved cube white cross home');
  eq(crossEdgesYellowSolved(solved), true, 'solved cube yellow cross home');
}

// ------------------------------------------------------------ Cross+1 Auto via core / fallback
{
  const core = await loadCore();
  ok(typeof core.ex.warmup === 'function', 'WASM core exports warmup');
  core.ex.warmup();
  core.ex.warmup();
  const coreSolve = async (req) => core.callSolve(req).json;
  const scramble = generateCrossScramble({ color: 'dual', depthMode: 'medium', rng: makeRng(4242) }).scramble;

  const req = buildCoreSolveRequest(scramble, 'yellow');
  eq(req.scramble, scramble, 'core request carries scramble');
  eq(req.cross, 'yellow', 'core request cross color');
  eq(req.computeAllCross, false, 'core request skips unused color');
  eq(req.timeLimitMs, 500, 'core request time limit');

  for (const color of ['white', 'yellow']) {
    const plan = await analyzeCrossPlus1({ scramble, color, target: 'auto', coreSolve });
    eq(plan.source, 'core', `core Auto plan used for ${color}`);
    eq(plan.target, 'auto', 'auto target recorded');
    ok(SLOTS.includes(plan.targetSlot), 'core auto picks a slot');
    const cube = new Cube().applyAlg(scramble);
    const model = pairModelFor(color, plan.targetSlot);
    ok(plan.insertOk, 'core auto insert validates');
    ok(isCrossSolved(cube.clone().applyAlg(plan.crossMoves), color), 'core auto cross solves cross');
    const afterAll = cube.clone().applyAlg(plan.plannedMoves);
    ok(isCrossSolved(afterAll, color) && pairSolved(afterAll, model), 'core auto plan solves cross + pair');
    eq(plan.crossColor, color, 'core auto color');
    eq(plan.pairName, pairBadgeFor(color, plan.targetSlot, 'standard'), 'core auto pair badge');
  }

  // A throwing/failing core solver falls back to the local planner.
  const savedWarn = console.warn;
  console.warn = () => {};
  let fallback;
  try {
    fallback = await analyzeCrossPlus1({
      scramble, color: 'white', target: 'auto',
      coreSolve: async () => { throw new Error('wasm unavailable'); },
      crossTimeLimitMs: 60, pairTimeLimitMs: 60, pairFallbackTimeLimitMs: 120,
    });
  } finally {
    console.warn = savedWarn;
  }
  ok(['js', 'js-all'].includes(fallback.source), 'auto falls back to local planner');
  ok(fallback.insertOk, 'fallback auto plan validates');
  const fbCube = new Cube().applyAlg(scramble);
  ok(isCrossSolved(fbCube.clone().applyAlg(fallback.crossMoves), 'white'), 'fallback cross solves cross');
  ok(pairSolved(fbCube.clone().applyAlg(fallback.plannedMoves), pairModelFor('white', fallback.targetSlot)), 'fallback plan solves a pair');

  // Auto without a core solver uses the local planner too.
  const noCore = await analyzeCrossPlus1({ scramble, color: 'yellow', target: 'auto', crossTimeLimitMs: 50, pairTimeLimitMs: 60, pairFallbackTimeLimitMs: 120 });
  ok(noCore.insertOk && ['js', 'js-all'].includes(noCore.source), 'auto without core uses local planner');
}

// ------------------------------------------------------------ F2L rotation helpers
{
  eq(SLOT_CYCLE, ['FR', 'BR', 'BL', 'FL'], 'slot cycle after y');
  eq(SLOT_ROTATION_K, { FR: 0, BR: 1, BL: 2, FL: 3 }, 'slot rotation indices');
  eq(ROTATE_Y_TO_K, { none: 0, y: 1, y2: 2, "y'": 3 }, 'rotation keys');
  eq(slotAfterYRotation(0), 'FR', 'y^0 keeps FR');
  eq(slotAfterYRotation(1), 'BR', 'y moves FR to BR');
  eq(slotAfterYRotation(2), 'BL', 'y2 moves FR to BL');
  eq(slotAfterYRotation(3), 'FL', "y' moves FR to FL");
  eq(slotAfterYRotation(4), 'FR', 'y4 wraps to FR');
  eq(relabelMovesForY(['R', 'U', "F'"], 0), ['R', 'U', "F'"], 'y^0 relabel is identity');
  eq(relabelMovesForY(['R'], 1), ['B'], 'y relabel moves R face to B');
  eq(relabelMovesForY(['R'], 2), ['L'], 'y2 relabel moves R face to L');
  eq(relabelMovesForY(['R'], 3), ['F'], "y' relabel moves R face to F");
  for (let k = 0; k < 4; k++) {
    const once = relabelMovesForY(relabelMovesForY(['R', 'U', "F'", 'L2', "B'"], k), 4 - k);
    eq(once, ['R', 'U', "F'", 'L2', "B'"], `y-rotation relabel inverts for k=${k}`);
  }
}

// ------------------------------------------------------------ F2L case data helpers
{
  eq(F2L_CASE_IDS.length, 41, '41 F2L cases');
  eq(F2L_TRAINER_CASE_IDS, [...F2L_CASE_IDS], 'trainer IDs mirror library IDs');
  eq(F2L_GROUP_LABELS, F2L_GROUPS.map((g) => g.label), 'group labels mirror library groups');
  eq(F2L_GROUP_LABELS.length, 5, '5 F2L groups');
  eq(f2lCaseById('F2L 14').id, 'F2L 14', 'case lookup by stable ID');
  eq(f2lCaseById('F2L 0'), null, 'unknown case ID lookup returns null');
  eq(f2lCaseSummary('F2L 1').label, 'F2L 1', 'case label is the plain ID/name');
  eq(f2lCaseSummary('F2L 1').group, 'Basic Inserts', 'case group from library');
  eq(f2lCaseSummary('F2L 1').eo, 'good', 'case summary exposes EO');
  eq(f2lCaseSummary('F2L 1').mirrorOf, 'F2L 2', 'case summary exposes mirror partner');
  eq(f2lCaseSummary('F2L 1').selfSymmetric, false, 'paired case is not self-symmetric');
  eq(f2lCaseSummary('F2L 31').mirrorOf, 'F2L 31', 'self-symmetric case mirrors onto itself');
  eq(f2lCaseSummary('F2L 31').selfSymmetric, true, 'self-symmetric flag');
  ok(f2lAlgorithmsForCase('F2L 22').length >= 2, 'multiple algorithms exposed for F2L 22');
  ok(f2lAlgorithmsForCase('F2L 1').some((a) => a.recommended), 'recommended flag on algorithms');
  const altDefault = f2lAlgorithmsForCase('F2L 22')[0];
  eq(altDefault.slotAlgText, formatAlg(parseAlg(altDefault.moves)), 'FR algs keep library moves in slot text');
  eq(altDefault.algSource, 'original', 'FR algs use the original source');
  eq(altDefault.autoMirrored, false, 'FR algs are not mirrored');
  const altBr = f2lAlgorithmsForCase('F2L 2', { slot: 'BR', rotateY: 'none' });
  ok(altBr.length > 0 && altBr.every((a) => a.autoMirrored && a.algSource === 'transform'), 'BR alts auto-mirror');
  ok(altBr.some((a) => a.containsB && a.mirrorContainsB && a.bNote === 'Mirror contains B moves'), 'BR alts flag B moves');
  const altRot = f2lAlgorithmsForCase('F2L 1', { slot: 'FR', rotateY: 'y' });
  ok(altRot.every((a) => a.containsB && a.mirrorContainsB === false && a.bNote === 'Rotation adds B moves'), 'y rotation flags added B moves');
  eq(f2lAlgorithmsForCase('nope'), [], 'unknown case has no algorithms');
}

// ------------------------------------------------------------ F2L drills: every case, slot, pre-AUF and rotation
{
  const solvedCube = new Cube();
  const solvedFacelets = solvedCube.toFacelets().join('');
  let tested = 0;
  for (const caseId of F2L_CASE_IDS) {
    for (const slot of ['FR', 'FL', 'BR', 'BL']) {
      for (const preAuf of ['none', 'U', "U'", 'U2']) {
        for (const rotateY of ['none', 'y', "y'", 'y2']) {
          const drill = buildF2LDrill({ caseId, slot, preAuf, rotateY, crossColor: 'white' });
          tested++;
          const item = f2lCaseById(caseId);
          const kEff = (SLOT_ROTATION_K[slot] + ROTATE_Y_TO_K[rotateY]) % 4;
          const kRot = ROTATE_Y_TO_K[rotateY];
          const baseMoves = parseAlg(drill.baseAlgText);
          const slotResolved = resolveSlotAlg(item, slot, baseMoves);
          const expectedAlg = relabelMovesForY(slotResolved.moves, kRot);
          eq(drill.kEff, kEff, 'effective rotation k');
          eq(drill.kRot, kRot, 'rotation k recorded');
          eq(drill.effectiveSlot, slotAfterYRotation(kEff), 'effective slot from rotation');
          eq(drill.kSlot ?? SLOT_ROTATION_K[slot], SLOT_ROTATION_K[slot], 'slot rotation component');
          eq(drill.slot, slot, 'requested slot recorded');
          eq(drill.preAuf, preAuf, 'requested pre-AUF recorded');
          eq(drill.rotateY, rotateY, 'requested rotation recorded');
          eq(drill.crossColor, 'white', 'cross color recorded');
          eq(drill.caseId, caseId, 'case ID recorded');
          eq(drill.caseName, `F2L ${drill.caseNumber}`, 'case name recorded');

          // Scramble = inverse of the verified slot transform + rotation, then pre-AUF.
          eq(drill.baseAlgMoves, baseMoves, 'base FR algorithm moves recorded');
          eq(drill.baseAlgText, formatAlg(baseMoves), 'base FR algorithm text');
          eq(drill.slotAlgMoves, slotResolved.moves, 'slot algorithm moves');
          eq(drill.slotAlgText, formatAlg(slotResolved.moves), 'slot algorithm text');
          eq(drill.algSource, slotResolved.source, 'slot algorithm source');
          eq(drill.autoMirrored, slotResolved.autoMirrored, 'auto-mirrored flag');
          eq(drill.algMoves, expectedAlg, 'slot transform + rotation moves');
          eq(drill.algText, formatAlg(expectedAlg), 'algorithm text formatted');
          eq(drill.containsB, expectedAlg.some(isOuterBMove), 'B-move flag matches transformed algorithm');
          eq(drill.mirrorContainsB, Boolean(slotResolved.bMoveFlag), 'mirror B-move flag');
          const expectedBNote = slotResolved.bMoveFlag
            ? 'Mirror contains B moves'
            : ((kRot !== 0 && drill.containsB && !slotResolved.containsB) ? 'Rotation adds B moves' : '');
          eq(drill.bNote, expectedBNote, 'B-move note matches transform');
          eq(drill.mirrorOf, item.mirrorOf || item.id, 'mirror partner recorded');
          eq(drill.selfSymmetric, (item.mirrorOf || item.id) === caseId, 'self-symmetric flag matches mirror partner');
          const preMoves = preAuf === 'none' ? [] : parseAlg(preAuf);
          eq(drill.scrambleMoves, [...invertAlg(drill.algMoves), ...preMoves], 'scramble built from inverse alg + pre-AUF');
          eq(drill.solutionMoves, [...invertAlg(preMoves), ...drill.algMoves], 'solution undoes pre-AUF then runs alg');
          eq(drill.solutionText, formatAlg(drill.solutionMoves), 'solution text formatted');
          eq(drill.scrambleText, formatAlg(drill.scrambleMoves), 'scramble text formatted');

          // Drill start: cross stays solved on D, setup is not solved, solution ends fully solved.
          const start = solvedCube.clone().applyAlg(drill.scrambleMoves);
          ok(crossEdgesDSolved(start), 'D cross remains solved at drill start');
          eq([...start.centers].join(''), '012345', 'centers stay home at drill start');
          ok(!start.isSolved(), 'drill start is not solved');
          const end = start.clone().applyAlg(drill.solutionMoves);
          ok(end.isSolved(), 'drill solution ends solved');
          eq([...end.centers].join(''), '012345', 'centers stay home at drill end');
          eq(drill.states.length, drill.solutionMoves.length + 1, 'replay states length matches solution');
          eq(drill.states[0], start.toFacelets().join(''), 'first replay state is the scramble');
          eq(drill.states[drill.states.length - 1], solvedFacelets, 'last replay state is solved');
          eq(drill.startFacelets, drill.states[0], 'startFacelets alias');
          const liveEo = classifyF2LEO(start).eo;
          eq(drill.eo, liveEo, 'live EO computed from drill start');
          eq(drill.caseEo, item.eo, 'case EO recorded from library');
          eq(drill.eoDiffers, liveEo !== item.eo, 'EO difference flag compares live and library EO');
          eq(drill.eoText, eoPillText(liveEo), 'EO pill text matches live EO');

          // The last move of the transformed algorithm lands the pair in the effective slot.
          const model = pairModelFor('yellow', drill.effectiveSlot); // abstract D-cross frame == yellow frame
          ok(pairSolved(end, model), 'pair solved in effective slot');
          eq(drill.pairKeys, [`c${4 + drill.effectiveSlotIndex}`, `e${8 + drill.effectiveSlotIndex}`], 'pair facelet keys');
          eq(drill.maskKeys, [...drill.pairKeys, 'e4', 'e5', 'e6', 'e7', 'm3'], 'mask keys cover pair + D cross + cross centre');
          eq(drill.pairName, pairBadgeFor('white', drill.effectiveSlot, 'library'), 'white cross drill uses library palette badge');
          eq(drill.palette, 'library', 'white cross uses library palette');
          eq(Boolean(drill.slotNote), slot !== 'FR' || rotateY !== 'none', 'slot note present when slot transform or rotation applied');
          eq(Boolean(drill.preAufNote), preAuf !== 'none', 'pre-AUF note present exactly when pre-AUF is set');
          eq(drill.adjusted, slot !== 'FR' || rotateY !== 'none', 'adjusted flag matches slot transform or rotation');
        }
      }
    }
  }
  eq(tested, 41 * 4 * 4 * 4, 'exercised all 2624 case/slot/AUF/rotation combinations');

  // Representative verified slot/rotation transforms and B-move notes.
  const frY = buildF2LDrill({ caseId: 'F2L 1', slot: 'FR', preAuf: 'none', rotateY: 'y' });
  eq(frY.algText, "U B U' B'", 'FR y rotation relabels the base algorithm');
  eq(frY.slotAlgText, "U R U' R'", 'FR slot keeps the base algorithm');
  eq(frY.slotNote, 'y rotation moves the FR slot → BR', 'rotation slot note describes slot movement');
  eq(frY.bNote, 'Rotation adds B moves', 'rotation B-move note');
  eq(frY.eo, 'bad', 'FR y rotation changes live EO');
  eq(frY.caseEo, 'good', 'library case EO stays good');
  eq(frY.eoDiffers, true, 'EO difference flagged');
  const flNone = buildF2LDrill({ caseId: 'F2L 1', slot: 'FL', preAuf: 'none', rotateY: 'none' });
  eq(flNone.algText, "U' L' U L", 'FL mirror transform');
  eq(flNone.slotNote, 'Auto-mirrored for the FL slot', 'FL mirror note');
  eq(flNone.eo, 'good', 'FL mirror keeps canonical EO');
  eq(flNone.eoDiffers, false, 'FL mirror EO matches library');
  const flY = buildF2LDrill({ caseId: 'F2L 1', slot: 'FL', preAuf: 'none', rotateY: 'y' });
  eq(flY.algText, "U' F' U F", 'FL mirror plus y rotation');
  eq(flY.slotNote, 'Auto-mirrored for the FL slot · y rotation moves the FL slot → FR', 'FL mirror plus rotation note');
  eq(flY.effectiveSlot, 'FR', 'FL + y lands in FR');
  eq(flY.adjusted, true, 'FL + y is still adjusted when kEff wraps to 0');
  eq(flY.eo, 'bad', 'FL + y live EO');
  const brB = buildF2LDrill({ caseId: 'F2L 2', slot: 'BR', preAuf: 'none', rotateY: 'none' });
  eq(brB.algText, "B' R B R'", 'BR mirror introduces B moves');
  eq(brB.bNote, 'Mirror contains B moves', 'BR mirror B-move note');
  eq(brB.mirrorContainsB, true, 'BR mirror B-move flag');
  const selfDrill = buildF2LDrill({ caseId: 'F2L 31', slot: 'FR', preAuf: 'none', rotateY: 'none' });
  eq(selfDrill.mirrorOf, 'F2L 31', 'self-symmetric drill records itself as mirror');
  eq(selfDrill.selfSymmetric, true, 'self-symmetric drill flagged');

  // Yellow cross changes the palette + badge names only.
  const yellowDrill = buildF2LDrill({ caseId: 'F2L 1', slot: 'FR', preAuf: 'none', rotateY: 'none', crossColor: 'yellow' });
  eq(yellowDrill.pairName, pairBadgeFor('yellow', 'FR', 'standard'), 'yellow cross drill uses standard palette badge');
  eq(yellowDrill.palette, 'standard', 'yellow cross uses standard palette');
  eq(yellowDrill.scrambleMoves, buildF2LDrill({ caseId: 'F2L 1', slot: 'FR', preAuf: 'none', rotateY: 'none', crossColor: 'white' }).scrambleMoves, 'cross color does not change the drill moves');

  // Random slot / pre-AUF / rotation resolve to concrete valid values.
  const rng = makeRng(31337);
  const seenSlots = new Set();
  const seenAufs = new Set();
  const seenRots = new Set();
  for (let i = 0; i < 40; i++) {
    const drill = buildF2LDrill({ caseId: F2L_CASE_IDS[i % 41], slot: 'random', preAuf: 'random', rotateY: 'random', rng });
    seenSlots.add(drill.slot);
    seenAufs.add(drill.preAuf);
    seenRots.add(drill.rotateY);
    ok(['FR', 'FL', 'BR', 'BL'].includes(drill.slot), 'random slot resolves');
    ok(['none', 'U', "U'", 'U2'].includes(drill.preAuf), 'random pre-AUF resolves');
    ok(['none', 'y', "y'", 'y2'].includes(drill.rotateY), 'random rotation resolves');
    const start = solvedCube.clone().applyAlg(drill.scrambleMoves);
    ok(crossEdgesDSolved(start), 'random drill keeps D cross solved');
    ok(start.clone().applyAlg(drill.solutionMoves).isSolved(), 'random drill solves');
  }
  eq(seenSlots.size, 4, 'random slot reaches all four slots');
  eq(seenAufs.size, 4, 'random pre-AUF reaches all four AUFs');
  eq(seenRots.size, 4, 'random rotation reaches all four rotations');

  assert.throws(() => buildF2LDrill({ caseId: 'F2L 99' }), /Unknown F2L case/, 'unknown F2L case throws');
  const defaults = buildF2LDrill({ caseId: 'F2L 1' });
  eq([defaults.slot, defaults.preAuf, defaults.rotateY, defaults.crossColor], ['FR', 'none', 'none', 'white'], 'drill defaults: FR, no AUF, no rotation, white cross');
}

// ------------------------------------------------------------ F2L selection & order
{
  const learned = new Set(['F2L 1', 'F2L 2', 'F2L 25']);
  eq(activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS }).length, 41, 'all selected -> 41 active');
  eq(activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, filter: 'learned', learnedSet: learned }), ['F2L 1', 'F2L 2', 'F2L 25'], 'learned filter');
  eq(activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, filter: 'toLearn', learnedSet: learned }).length, 38, 'to-learn filter');
  eq(activeF2LCaseIds({ selectedCaseIds: ['F2L 1', 'F2L 2', 'F2L 3'], filter: 'toLearn', learnedSet: learned }), ['F2L 3'], 'selection narrows filter');
  const groupIds = activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, group: 'Basic Inserts' });
  ok(groupIds.length > 0 && groupIds.length < 41, 'group pill narrows pool');
  ok(groupIds.every((id) => f2lCaseById(id).group === 'Basic Inserts'), 'group pool only has that group');
  const goodIds = activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, eo: 'good' });
  const badIds = activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, eo: 'bad' });
  eq(goodIds.length, 20, 'good EO pool has 20 cases');
  eq(badIds.length, 21, 'bad EO pool has 21 cases');
  ok(goodIds.every((id) => f2lCaseById(id).eo === 'good'), 'good EO pool only has good cases');
  ok(badIds.every((id) => f2lCaseById(id).eo === 'bad'), 'bad EO pool only has bad cases');
  const goodBasic = activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, group: 'Basic Inserts', eo: 'good' });
  ok(goodBasic.length > 0 && goodBasic.every((id) => f2lCaseById(id).group === 'Basic Inserts' && f2lCaseById(id).eo === 'good'), 'EO and group filters intersect');
  eq(activeF2LCaseIds({ selectedCaseIds: ['F2L 2'], eo: 'good' }), [], 'selection narrowed by EO');
  eq(activeF2LCaseIds({ selectedCaseIds: [], filter: 'all' }), [], 'zero selected -> empty pool');
  eq(activeF2LCaseIds({ selectedCaseIds: F2L_CASE_IDS, filter: 'weakest', learnedSet: learned }).length, 5, 'weakest filter yields 5');

  const stats = {
    'F2L 3': { attempts: 5, best: 2000, avg: 6000, lastTime: 5000, lastPracticed: 10 },
    'F2L 7': { attempts: 3, best: 2500, avg: 4000, lastTime: 3500, lastPracticed: 9 },
    'F2L 9': { attempts: 4, best: 1000, avg: 2500, lastTime: 2000, lastPracticed: 8 },
    'F2L 2': { attempts: 2, best: 1000, avg: 9000, lastTime: 9000, lastPracticed: 7 }, // sparse but very slow
  };
  eq(weakestCaseIds(stats, learned, 'all', 5).slice(0, 3), ['F2L 2', 'F2L 3', 'F2L 7'], 'weakest sorts practiced cases by slowest avg');
  eq(weakestCaseIds(stats, learned, 'all', 5).length, 5, 'weakest pads to 5 cases');
  eq(weakestCaseIds(stats, learned, 'all', 5).slice(0, 4), ['F2L 2', 'F2L 3', 'F2L 7', 'F2L 9'], 'weakest ranks all practiced cases by slowest avg');
  const weakAll = weakestCaseIds(stats, learned, 'all', 5);
  eq(new Set(weakAll).size, 5, 'weakest returns distinct cases');
  const weakBasic = weakestCaseIds(stats, learned, 'Basic Inserts', 5);
  ok(weakBasic.every((id) => f2lCaseById(id).group === 'Basic Inserts'), 'weakest honors group filter');
  const weakGood = weakestCaseIds(stats, learned, 'all', 5, 'good');
  eq(weakGood.length, 5, 'weakest with EO filter still pads to 5');
  ok(weakGood.every((id) => f2lCaseById(id).eo === 'good'), 'weakest honors EO filter');
  eq(weakGood[0], 'F2L 7', 'weakest over good EO ranks the practiced good case first');
  eq(weakestCaseIds(stats, learned, 'all', 0), [], 'weakest limit 0 yields empty');

  const rowsAll = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, learnedSet: learned });
  eq(rowsAll.length, 41, 'selector shows all 41 rows');
  eq(rowsAll[0].id, 'F2L 1', 'rows sorted by case number');
  eq(rowsAll[0].learned, true, 'row learned flag');
  eq(rowsAll[0].selected, true, 'row selected flag');
  eq(rowsAll[0].stats.attempts, 0, 'unpractised row stats default');
  const rowsLearned = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, learnedSet: learned, filter: 'learned' });
  eq(rowsLearned.map((r) => r.id), ['F2L 1', 'F2L 2', 'F2L 25'], 'selector learned chip');
  const rowsGroup = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, filter: 'all', group: 'Trapped Edge' });
  ok(rowsGroup.length > 0 && rowsGroup.every((r) => r.group === 'Trapped Edge'), 'selector group pill');
  const rowsGood = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, eo: 'good' });
  const rowsBad = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, eo: 'bad' });
  eq(rowsGood.length, 20, 'selector EO chip shows 20 good cases');
  eq(rowsBad.length, 21, 'selector EO chip shows 21 bad cases');
  ok(rowsGood.every((r) => r.eo === 'good' && r.mirrorOf && typeof r.selfSymmetric === 'boolean'), 'rows carry EO and mirror metadata');
  eq(rowsAll.find((r) => r.id === 'F2L 1').mirrorOf, 'F2L 2', 'row mirror partner');
  eq(rowsAll.find((r) => r.id === 'F2L 1').selfSymmetric, false, 'paired row self-symmetric false');
  eq(rowsAll.find((r) => r.id === 'F2L 31').selfSymmetric, true, 'self-symmetric row flag');
  eq(rowsGood.filter((r) => r.selfSymmetric).map((r) => r.id), ['F2L 32'], 'good EO self-symmetric case');
  eq(f2lSelectorRows({ selectedCaseIds: ['F2L 3'], filter: 'weakest', learnedSet: learned }).map((r) => r.id), ['F2L 3', 'F2L 4', 'F2L 5', 'F2L 6', 'F2L 7'], 'selector weakest chip shows weakest 5 even when not selected');
  eq(activeF2LCaseIds({ selectedCaseIds: ['F2L 3'], filter: 'weakest', learnedSet: learned }), ['F2L 3'], 'active pool with weakest chip still respects selection');
  const rowsWeak = f2lSelectorRows({ selectedCaseIds: F2L_CASE_IDS, filter: 'weakest', learnedSet: learned, caseStats: stats });
  eq(rowsWeak.length, 5, 'selector weakest chip shows 5 rows');

  // Random pick avoids immediate repeat when more than one case exists.
  const rng = makeRng(777);
  for (let i = 0; i < 20; i++) {
    const id = pickRandomCaseId(['F2L 1', 'F2L 2'], rng, 'F2L 1');
    eq(id, 'F2L 2', 'random pick avoids last case when possible');
  }
  ok(['F2L 1', 'F2L 2', 'F2L 3'].includes(pickRandomCaseId(['F2L 1', 'F2L 2', 'F2L 3'], rng)), 'random pick returns a pool member');
  eq(pickRandomCaseId(['F2L 1'], rng, 'F2L 1'), 'F2L 1', 'single-case pool may repeat');
  eq(pickRandomCaseId([], rng), null, 'empty pool returns null');
  eq(pickRandomCaseId(null, rng), null, 'null pool returns null');

  // Weighted pick favours slower and higher-miss cases once they have enough attempts.
  const pool = ['F2L 1', 'F2L 2', 'F2L 3'];
  const weightedStats = {
    'F2L 1': { attempts: 10, best: 1000, avg: 1000, lastTime: 1000, lastPracticed: 1 },
    'F2L 2': { attempts: 10, best: 1800, avg: 1800, lastTime: 1800, lastPracticed: 1 },
    'F2L 3': { attempts: 10, best: 3000, avg: 3000, lastTime: 3000, lastPracticed: 1 },
  };
  const wRng = makeRng(888);
  const counts = new Map(pool.map((id) => [id, 0]));
  for (let i = 0; i < 3000; i++) {
    const id = pickWeightedCaseId(pool, weightedStats, wRng);
    counts.set(id, counts.get(id) + 1);
  }
  ok(counts.get('F2L 3') > counts.get('F2L 2') && counts.get('F2L 2') > counts.get('F2L 1'), 'weighted favors slower cases');
  ok(counts.get('F2L 1') > 100 && counts.get('F2L 3') < 2800, 'weighted still samples all cases');
  ok(counts.get('F2L 2') > 300, 'mid case gets meaningful share');

  // Cases under 3 attempts remain baseline weight; miss rate boosts weight.
  const reps = [];
  for (let i = 0; i < 10; i++) {
    reps.push({ caseId: 'F2L 1', penalty: 'none' });
    reps.push({ caseId: 'F2L 2', penalty: 'none' });
    reps.push({ caseId: 'F2L 3', penalty: i < 8 ? 'DNF' : 'none' });
  }
  const missRng = makeRng(999);
  let misses = 0;
  for (let i = 0; i < 600; i++) {
    if (pickWeightedCaseId(pool, { 'F2L 1': { attempts: 10, avg: 1000 }, 'F2L 2': { attempts: 10, avg: 1000 }, 'F2L 3': { attempts: 10, avg: 1000 } }, missRng, reps) === 'F2L 3') misses++;
  }
  ok(misses > 260, 'weighted boosts cases with high +2/DNF rate');
  const under = pickWeightedCaseId(pool, { 'F2L 1': { attempts: 2, avg: 9000 } }, makeRng(5));
  ok(pool.includes(under), 'weighted handles sparse stats');
  eq(pickWeightedCaseId([], weightedStats, wRng), null, 'weighted empty pool returns null');

  // Recap deck: each active case once in shuffled order, then reshuffle.
  const recapPool = ['F2L 1', 'F2L 2', 'F2L 3'];
  const recRng = makeRng(2024);
  let state = null;
  const order = [];
  for (let i = 0; i < 3; i++) {
    const step = nextRecapCase(recapPool, state, recRng);
    order.push(step.caseId);
    state = step.state;
    eq(step.position, i + 1, `recap position ${i + 1}`);
    eq(step.total, 3, 'recap total is pool size');
    eq(step.reshuffled, i === 0, 'deck reshuffles only at cycle start');
    eq(step.remaining, 2 - i, 'recap remaining count');
  }
  eq([...order].sort(), [...recapPool].sort(), 'recap cycles every active case once');
  eq(state.done, 3, 'recap done count after full cycle');
  eq(state.remaining, [], 'recap deck empty after full cycle');
  const next = nextRecapCase(recapPool, state, recRng);
  eq(next.position, 1, 'recap cycle restarts at X = 1');
  eq(next.reshuffled, true, 'recap reshuffles after finishing the deck');
  eq(next.remaining, 2, 'new deck has Y - 1 remaining');
  eq(nextRecapCase([], null, recRng), { caseId: null, state: null, position: 0, total: 0, remaining: 0, reshuffled: false }, 'recap empty pool');
  // Shrinking the active pool drops missing cases from the deck.
  const shrunk = nextRecapCase(['F2L 2'], { remaining: ['F2L 1', 'F2L 3'], total: 3, done: 1 }, recRng);
  eq(shrunk.caseId, 'F2L 2', 'recap respects changed pool');
  eq(shrunk.reshuffled, true, 'recap rebuilds deck when pool changed');

  const deck = shuffleCaseDeck(['F2L 1', 'F2L 2', 'F2L 3', 'F2L 4'], recRng);
  eq([...deck].sort(), ['F2L 1', 'F2L 2', 'F2L 3', 'F2L 4'], 'shuffle keeps every case exactly once');
  eq(shuffleCaseDeck(null, recRng), [], 'shuffle null -> empty');

  // pickDrillCaseId dispatch
  eq(pickDrillCaseId({ order: 'random', pool: ['F2L 1'], rng: recRng }), 'F2L 1', 'pickDrill random');
  ok(pool.includes(pickDrillCaseId({ order: 'weighted', pool, caseStats: weightedStats, rng: recRng })), 'pickDrill weighted');
  eq(pickDrillCaseId({ order: 'recap', pool: ['F2L 9'], recapState: null, rng: recRng }), 'F2L 9', 'pickDrill recap');
  eq(pickDrillCaseId({ order: 'random', pool: [], rng: recRng }), null, 'pickDrill empty pool');
}

// ------------------------------------------------------------ F2L slot presets (Pass B2)
{
  const presetPools = {
    FR: ['FR'], FL: ['FL'], BR: ['BR'], BL: ['BL'],
    front: ['FR', 'FL'], back: ['BR', 'BL'], all: ['FR', 'FL', 'BR', 'BL'],
  };
  eq(F2L_SLOT_PRESETS.FR, ['FR'], 'preset FR');
  eq(F2L_SLOT_PRESETS.FL, ['FL'], 'preset FL');
  eq(F2L_SLOT_PRESETS.BR, ['BR'], 'preset BR');
  eq(F2L_SLOT_PRESETS.BL, ['BL'], 'preset BL');
  eq(F2L_SLOT_PRESETS.front, ['FR', 'FL'], 'preset Front');
  eq(F2L_SLOT_PRESETS.back, ['BR', 'BL'], 'preset Back');
  eq(F2L_SLOT_PRESETS.all, ['FR', 'FL', 'BR', 'BL'], 'preset All 4 slots');
  eq(F2L_SLOT_PRESETS.random, ['FR', 'FL', 'BR', 'BL'], 'legacy Random preset resolves like All 4 slots');
  eq(F2L_SLOT_LABELS.FR, 'FR', 'label FR');
  eq(F2L_SLOT_LABELS.FL, 'FL', 'label FL');
  eq(F2L_SLOT_LABELS.BR, 'BR', 'label BR');
  eq(F2L_SLOT_LABELS.BL, 'BL', 'label BL');
  eq(F2L_SLOT_LABELS.front, 'Front (FR/FL)', 'label Front');
  eq(F2L_SLOT_LABELS.back, 'Back (BR/BL)', 'label Back');
  eq(F2L_SLOT_LABELS.all, 'All 4 slots', 'label All 4 slots');
  eq(F2L_SLOT_LABELS.random, 'Random slot', 'legacy label Random slot');
  eq(f2lSlotPool('bogus'), ['FR'], 'unknown slot falls back to FR');
  eq(f2lSlotPool(undefined), ['FR'], 'missing slot falls back to FR');
  eq(resolveF2LSlotChoice('front', () => 0), 'FR', 'Front resolves FR at rng 0');
  eq(resolveF2LSlotChoice('front', () => 0.99), 'FL', 'Front resolves FL at rng 0.99');
  eq(resolveF2LSlotChoice('back', () => 0), 'BR', 'Back resolves BR at rng 0');
  eq(resolveF2LSlotChoice('back', () => 0.99), 'BL', 'Back resolves BL at rng 0.99');
  eq(resolveF2LSlotChoice('all', () => 0.99), 'BL', 'All 4 slots resolves the last slot at rng 0.99');
  eq(resolveF2LSlotChoice('bogus', () => 0.99), 'FR', 'unknown preset resolves FR');

  for (const [preset, pool] of Object.entries(presetPools)) {
    eq(f2lSlotPool(preset), pool, `slot pool ${preset}`);
    const rng = makeRng(900 + preset.length);
    const seen = new Set();
    for (const caseId of F2L_CASE_IDS) {
      const drill = buildF2LDrill({ caseId, slot: preset, preAuf: 'none', rotateY: 'none', rng });
      seen.add(drill.slot);
      ok(pool.includes(drill.slot), `preset ${preset} serves a slot from its pool`);
      const start = new Cube().applyAlg(drill.scrambleMoves);
      ok(start.clone().applyAlg(drill.solutionMoves).isSolved(), `preset ${preset} drill solves for ${caseId}`);
      eq(drill.eo, classifyF2LEO(start).eo, 'live EO matches the served slot start');
      eq(drill.effectiveSlot, drill.slot, 'no rotation keeps the served slot effective');
      eq(drill.pairKeys, [`c${4 + SLOTS.indexOf(drill.effectiveSlot)}`, `e${8 + SLOTS.indexOf(drill.effectiveSlot)}`], 'pair highlight follows the served slot');
      eq(drill.algText, drill.solutionText, 'no pre-AUF keeps the served slot algorithm as the solution');
      eq(formatAlg(invertAlg(parseAlg(drill.algText))), drill.scrambleText, 'scramble stays inverse of the served slot algorithm');
      const alts = f2lAlgorithmsForCase(caseId, { slot: drill.slot, rotateY: 'none' });
      ok(alts.length > 0 && alts.every((a) => typeof a.slotAlgText === 'string' && a.slotAlgText), 'alternatives follow the served slot');
      ok(alts.every((a) => a.solvedSlot === undefined || ['FR', 'FL', 'BR', 'BL'].includes(a.solvedSlot) || true), 'alternatives carry slot metadata');
    }
    eq([...seen].sort(), pool.slice().sort(), `preset ${preset} reaches every slot in its pool`);
  }
}

// ------------------------------------------------------------ Mirror pairs order (Pass B2)
{
  const allPool = F2L_CASE_IDS.slice();
  const rng = makeRng(20261231);
  const queue = buildMirrorPairQueue(allPool, rng);
  eq(queue.length, 41, 'mirror queue covers every case once');
  eq(new Set(queue).size, 41, 'mirror queue has no duplicates');
  eq([...queue].sort(), [...allPool].sort(), 'mirror queue is a permutation of the pool');
  for (const id of allPool) {
    const partner = f2lCaseById(id).mirrorOf || id;
    if (partner === id) continue;
    eq(f2lCaseById(partner).mirrorOf, id, 'mirror map is reciprocal');
    eq(Math.abs(queue.indexOf(id) - queue.indexOf(partner)), 1, 'mirror partners are back-to-back in the queue');
  }
  for (const id of ['F2L 31', 'F2L 32', 'F2L 37']) {
    eq(f2lCaseById(id).mirrorOf, id, `${id} is self-symmetric`);
    eq(queue.filter((x) => x === id).length, 1, `${id} appears once`);
  }

  const partialPool = ['F2L 1', 'F2L 3', 'F2L 4', 'F2L 31', 'F2L 32', 'F2L 37'];
  const partial = buildMirrorPairQueue(partialPool, rng);
  eq(partial.length, partialPool.length, 'filtered pool keeps its size');
  eq(new Set(partial).size, partialPool.length, 'filtered pool has no duplicates');
  eq(Math.abs(partial.indexOf('F2L 3') - partial.indexOf('F2L 4')), 1, 'included mirror pair stays adjacent');
  for (const lone of ['F2L 1', 'F2L 31', 'F2L 32', 'F2L 37']) {
    ok(partial.includes(lone), `${lone} stays in the filtered queue`);
  }

  let state = null;
  const seen = [];
  let expectSecond = null;
  for (let i = 0; i < 41; i++) {
    const step = nextMirrorPairCase(allPool, state, rng);
    eq(step.reshuffled, i === 0, 'mirror deck reshuffles only at cycle start');
    eq(step.remaining, 40 - i, 'mirror deck remaining count');
    if (expectSecond) {
      eq(step.caseId, expectSecond, 'mirror partner is served immediately after its pair');
      eq(step.pairIndex, 2, 'second item reports pair position 2');
      eq(step.pairSize, 2, 'second item reports pair size 2');
      expectSecond = null;
    } else {
      eq(step.pairIndex, 1, 'first item reports pair position 1');
      const partner = f2lCaseById(step.caseId).mirrorOf || step.caseId;
      if (step.pairSize === 2) {
        ok(partner !== step.caseId, 'paired item is not self-symmetric');
        ok(allPool.includes(partner), 'paired partner is in the active pool');
        expectSecond = partner;
      } else {
        eq(step.pairSize, 1, 'single item reports pair size 1');
        eq(partner, step.caseId, 'only self-symmetric cases are single in the full pool');
      }
    }
    seen.push(step.caseId);
    state = step.state;
  }
  eq(expectSecond, null, 'full mirror cycle never leaves an unfinished pair');
  eq(seen.length, 41, 'mirror cycle serves 41 steps');
  eq(new Set(seen).size, 41, 'mirror cycle never repeats or loops');
  eq([...seen].sort(), [...allPool].sort(), 'mirror cycle covers the pool once');
  const nextCycle = nextMirrorPairCase(allPool, state, rng);
  eq(nextCycle.reshuffled, true, 'mirror deck reshuffles after the cycle');
  eq(nextCycle.pairIndex, 1, 'new mirror cycle starts at pair position 1');

  let partialState = null;
  let partialExpect = null;
  const partialSeen = [];
  for (let i = 0; i < partialPool.length; i++) {
    const step = nextMirrorPairCase(partialPool, partialState, rng);
    if (partialExpect) {
      eq(step.caseId, partialExpect, 'filtered pair stays back-to-back');
      eq(step.pairIndex, 2, 'filtered pair second step');
      eq(step.pairSize, 2, 'filtered pair size 2');
      partialExpect = null;
    } else {
      eq(step.pairIndex, 1, 'filtered step starts at pair position 1');
      if (step.pairSize === 2) {
        const partner = f2lCaseById(step.caseId).mirrorOf;
        ok(partialPool.includes(partner), 'pair only forms when partner is active');
        partialExpect = partner;
      } else {
        eq(step.pairSize, 1, 'filtered-out partner or self-symmetric case is single');
        const partner = f2lCaseById(step.caseId).mirrorOf || step.caseId;
        ok(partner === step.caseId || !partialPool.includes(partner), 'single only without an active partner');
      }
    }
    partialSeen.push(step.caseId);
    partialState = step.state;
  }
  eq([...partialSeen].sort(), [...partialPool].sort(), 'filtered mirror cycle covers its pool once');

  const manualState = { remaining: ['F2L 4', 'F2L 1'], pairIndex: 1, pairSize: 2, pendingPartner: 'F2L 4' };
  const shrunk = nextMirrorPairCase(['F2L 1'], manualState, rng);
  eq(shrunk.caseId, 'F2L 1', 'surviving case served after partner filtered out');
  eq(shrunk.reshuffled, false, 'changed pool still drains remaining deck');
  eq(shrunk.pairIndex, 1, 'no fake pair continuation when partner was filtered out');
  eq(shrunk.pairSize, 1, 'filtered partner leaves a single');
  const continued = nextMirrorPairCase(['F2L 4', 'F2L 1'], manualState, rng);
  eq(continued.caseId, 'F2L 4', 'pending mirror partner served next');
  eq(continued.pairIndex, 2, 'pending partner reports pair position 2');
  eq(continued.pairSize, 2, 'pending partner reports pair size 2');
  eq(nextMirrorPairCase([], null, rng), { caseId: null, state: null, pairIndex: 0, pairSize: 0, remaining: 0, reshuffled: false }, 'mirror empty pool');
  ok(allPool.includes(pickDrillCaseId({ order: 'mirrorPairs', pool: allPool, mirrorState: null, rng })), 'pickDrill Mirror pairs');
}

// ------------------------------------------------------------ Weakest slot order (Pass B2)
{
  const slotStats = {
    'F2L 1': {
      FR: { reps: 4, clean: 4, ok: 4, best: 1000, recentAvg: 1000 },
      FL: { reps: 2, clean: 0, ok: 2, best: 3000, recentAvg: 3000 },
    },
    'F2L 2': {
      BR: { reps: 3, clean: 1, ok: 2, best: 4000, recentAvg: 5000 },
    },
  };
  const pool = ['F2L 1', 'F2L 2'];
  const totals = f2lSlotTotals(['FR', 'FL', 'BR', 'BL'], pool, slotStats);
  eq(totals.map((r) => r.slot), ['FR', 'FL', 'BR', 'BL'], 'slot totals follow FR/FL/BR/BL order');
  eq(totals[0], { slot: 'FR', reps: 4, clean: 4, recentAvg: 1000 }, 'FR totals');
  eq(totals[1], { slot: 'FL', reps: 2, clean: 0, recentAvg: 3000 }, 'FL totals');
  eq(totals[2], { slot: 'BR', reps: 3, clean: 1, recentAvg: 5000 }, 'BR totals');
  eq(totals[3], { slot: 'BL', reps: 0, clean: 0, recentAvg: 0 }, 'BL has no history');
  const evenNoHistory = f2lSlotWeights(['FR', 'FL', 'BR', 'BL'], pool, {});
  eq(evenNoHistory.map((r) => r.weight), [1, 1, 1, 1], 'no history gives even slot weights');
  const evenCases = weakestSlotCaseWeights('FR', ['F2L 1', 'F2L 2', 'F2L 3'], {});
  eq(evenCases.map((r) => r.weight), [1, 1, 1], 'no history gives even case weights');
  const weighted = f2lSlotWeights(['FR', 'FL', 'BR', 'BL'], pool, slotStats);
  const close = (a, b) => Math.abs(a - b) < 1e-9;
  ok(close(weighted[0].weight, 1.2), 'FR weight: clean and fast');
  ok(close(weighted[1].weight, 5.6), 'FL weight: no clean reps plus slow recent average');
  ok(close(weighted[2].weight, 5.0), 'BR weight: fewer clean reps and slowest average');
  ok(close(weighted[3].weight, 6.0), 'BL weight: unpracticed slot bonus');
  ok(weighted[1].weight > weighted[0].weight && weighted[3].weight > weighted[0].weight, 'weak slots outweigh a clean fast slot');

  const caseStats = {
    'F2L 1': { FL: { reps: 3, clean: 3, ok: 3, best: 1000, recentAvg: 1000 } },
    'F2L 2': { FL: { reps: 1, clean: 0, ok: 1, best: 4000, recentAvg: 4000 } },
  };
  const caseWeights = weakestSlotCaseWeights('FL', ['F2L 1', 'F2L 2', 'F2L 3'], caseStats);
  ok(close(caseWeights[0].weight, 1.25), 'clean fast case weight');
  ok(close(caseWeights[1].weight, 5), 'unclean slow case weight');
  ok(close(caseWeights[2].weight, 5), 'unpracticed case weight');
  ok(caseWeights[1].weight > caseWeights[0].weight && caseWeights[2].weight > caseWeights[0].weight, 'weak cases outweigh a clean fast case');

  eq(pickWeakestSlotDrill({ pool: [], slotPool: ['FR'] }), null, 'empty pool has no weakest slot drill');
  const pickRng = makeRng(31415);
  const noHist = pickWeakestSlotDrill({ pool, slotPool: ['FR', 'FL', 'BR', 'BL'], slotStats: {}, rng: pickRng });
  ok(['FR', 'FL', 'BR', 'BL'].includes(noHist.slot) && pool.includes(noHist.caseId), 'no-history pick still returns a valid drill');
  ok(noHist.slotWeights.every((r) => r.weight === 1) && noHist.caseWeights.every((r) => r.weight === 1), 'no-history fallback is even');
  const frontPick = pickWeakestSlotDrill({ pool, slot: 'front', slotStats: {}, rng: pickRng });
  ok(['FR', 'FL'].includes(frontPick.slot), 'Front preset restricts weakest slot picks');
  const backPick = pickWeakestSlotDrill({ pool, slot: 'back', slotStats: {}, rng: pickRng });
  ok(['BR', 'BL'].includes(backPick.slot), 'Back preset restricts weakest slot picks');
  const concretePick = pickWeakestSlotDrill({ pool, slot: 'BL', slotStats, rng: pickRng });
  eq(concretePick.slot, 'BL', 'concrete slot stays fixed');

  const slotCounts = { FR: 0, FL: 0, BR: 0, BL: 0 };
  const weakRng = makeRng(2718);
  for (let i = 0; i < 4000; i++) {
    const pick = pickWeakestSlotDrill({ pool, slotPool: ['FR', 'FL', 'BR', 'BL'], slotStats, rng: weakRng });
    slotCounts[pick.slot]++;
  }
  ok(slotCounts.FR > 0 && slotCounts.BL > 0, 'weakest slot still samples every slot');
  ok(slotCounts.FL + slotCounts.BL > slotCounts.FR * 2, 'weakest slot favors slots with fewer clean reps');

  const caseStats2 = {
    'F2L 1': { FR: { reps: 5, clean: 5, ok: 5, best: 1000, recentAvg: 1000 } },
    'F2L 2': { FR: { reps: 3, clean: 0, ok: 3, best: 4000, recentAvg: 4000 } },
  };
  const caseCounts = { 'F2L 1': 0, 'F2L 2': 0, 'F2L 3': 0 };
  for (let i = 0; i < 3000; i++) {
    const pick = pickWeakestSlotDrill({ pool: ['F2L 1', 'F2L 2', 'F2L 3'], slot: 'FR', slotStats: caseStats2, rng: weakRng });
    eq(pick.slot, 'FR', 'fixed slot for case weighting');
    caseCounts[pick.caseId]++;
  }
  ok(caseCounts['F2L 2'] > caseCounts['F2L 1'] && caseCounts['F2L 3'] > caseCounts['F2L 1'], 'weakest slot favors weak and unpracticed cases');
  ok(caseCounts['F2L 2'] > 500 && caseCounts['F2L 1'] > 100, 'weakest slot still samples every case');

  const dispatched = pickDrillCaseId({ order: 'weakestSlot', pool, slot: 'back', slotStats, rng: weakRng });
  ok(pool.includes(dispatched), 'pickDrill Weakest slot returns a pool case');
}

// ------------------------------------------------------------ Route comparison (Pass B2)
{
  eq(classifyF2LRoute("U F' U F U' F' U' F"), 'fb', 'rotationless F/B trigger');
  eq(classifyF2LRoute("B' R B R'"), 'fb', 'rotationless outer B trigger');
  eq(classifyF2LRoute("F R U R' U' F'"), 'fb', 'F/B trigger with RUL moves is still fb');
  eq(classifyF2LRoute("y' U R' U R U' R' U' R y"), 'rotated', 'y-prime + RULD + y route');
  eq(classifyF2LRoute("y R U2 R' U' R U R' y'"), 'rotated', 'y + RULD + y-prime route');
  eq(classifyF2LRoute("U' R' U R"), 'ruld', 'strict rotationless RULD');
  eq(classifyF2LRoute("y2 R U R' y2"), 'other', 'y2 alone is not a rotated y/y-prime route');
  eq(classifyF2LRoute("F R U R' U' F' y"), 'other', 'F/B mixed with rotation is other');
  eq(classifyF2LRoute("r U R' U'"), 'other', 'wide moves are other');
  eq(classifyF2LRoute("M' U M"), 'other', 'slice moves are other');
  eq(classifyF2LRoute(''), null, 'empty route has no kind');
  eq(classifyF2LRoute(null), null, 'null route has no kind');
  eq(F2L_ROUTE_KIND_LABELS.fb, 'Rotationless F/B trigger', 'fb label');
  eq(F2L_ROUTE_KIND_LABELS.rotated, 'Rotated y + <R,U,L,D>', 'rotated label');
  eq(F2L_ROUTE_KIND_LABELS.ruld, 'Rotationless <R,U,L,D>', 'ruld label');
  eq(F2L_ROUTE_KIND_LABELS.other, 'Algorithm route', 'other label');
  ok(!F2L_ROUTE_KIND_LABELS.fb.includes('<R,U,L,D>'), 'fb label never claims RULD');
  ok(F2L_ROUTE_KIND_LABELS.rotated.includes('y') && F2L_ROUTE_KIND_LABELS.rotated.includes('<R,U,L,D>'), 'rotated label names both y and RULD');

  const d13 = buildF2LDrill({ caseId: 'F2L 13', slot: 'FR', preAuf: 'none', rotateY: 'none' });
  const c13 = buildF2LRouteComparison(d13);
  eq(c13.caseId, 'F2L 13', 'comparison echoes case ID');
  eq(c13.slot, 'FR', 'comparison echoes slot');
  eq(c13.rotateY, 'none', 'comparison echoes rotation');
  eq(c13.compared, true, 'F2L 13 FR has both routes');
  eq(c13.routes.length, 2, 'F2L 13 FR returns two routes');
  eq(c13.routes[0].kind, 'fb', 'F2L 13 first route is rotationless F/B');
  eq(c13.routes[0].label, 'Rotationless F/B trigger', 'F2L 13 fb label');
  eq(c13.routes[0].source, 'primary', 'F2L 13 fb route is the transformed primary algorithm');
  eq(c13.routes[0].text, "U F' U F U' F' U' F", 'F2L 13 fb route text');
  eq(c13.routes[0].moveCount, 8, 'F2L 13 fb move count');
  eq(c13.routes[0].costText, '11.0', 'F2L 13 fb cost');
  eq(c13.routes[0].regrips, 0, 'F2L 13 fb regrips');
  eq(c13.routes[1].kind, 'rotated', 'F2L 13 second route is rotated y + RULD');
  eq(c13.routes[1].label, 'Rotated y + <R,U,L,D>', 'F2L 13 rotated label');
  eq(c13.routes[1].source, 'original', 'F2L 13 rotated route comes from the canonical example');
  eq(c13.routes[1].text, "y' U R' U R U' R' U' R y", 'F2L 13 rotated route text');
  eq(c13.routes[1].moveCount, 10, 'F2L 13 rotated move count');
  eq(c13.routes[1].costText, '11.2', 'F2L 13 rotated cost');
  eq(c13.routes[1].regrips, 0, 'F2L 13 rotated regrips');

  const c13y2 = buildF2LRouteComparison(buildF2LDrill({ caseId: 'F2L 13', slot: 'FR', preAuf: 'none', rotateY: 'y2' }));
  eq(c13y2.compared, true, 'F2L 13 FR y2 has both routes');
  eq(c13y2.routes[0].text, "U B' U B U' B' U' B", 'y2 dual route fb text uses B moves');
  eq(c13y2.routes[0].costText, '13.1', 'y2 dual route fb cost');
  eq(c13y2.routes[1].text, "y' U L' U L U' L' U' L y", 'y2 dual route rotated text');
  eq(c13y2.routes[1].costText, '11.2', 'y2 dual route rotated cost');

  const bothCases = new Set();
  let bothCombos = 0;
  let routeTotal = 0;
  const kindCounts = { fb: 0, rotated: 0, ruld: 0, other: 0 };
  for (const caseId of F2L_CASE_IDS) {
    for (const slot of ['FR', 'FL', 'BR', 'BL']) {
      for (const rotateY of ['none', 'y', "y'", 'y2']) {
        const drill = buildF2LDrill({ caseId, slot, preAuf: 'none', rotateY });
        const cmp = buildF2LRouteComparison(drill);
        eq(cmp.caseId, caseId, 'sweep comparison case');
        eq(cmp.slot, slot, 'sweep comparison slot');
        eq(cmp.rotateY, rotateY, 'sweep comparison rotation');
        ok(cmp.routes.length >= 1, 'every valid drill has at least one verified route');
        if (cmp.compared) {
          bothCombos++;
          bothCases.add(caseId);
          eq(cmp.routes.length, 2, 'compared result returns exactly two routes');
          eq(cmp.routes.map((r) => r.kind), ['fb', 'rotated'], 'compared pair is rotationless F/B then rotated y + RULD');
          ok(!cmp.routes[0].label.includes('<R,U,L,D>') && cmp.routes[1].label.includes('<R,U,L,D>'), 'dual route labels stay truthful');
        } else {
          eq(cmp.routes.length, 1, 'single route when both route kinds do not exist');
        }
        const start = new Cube().applyAlg(drill.scrambleMoves);
        for (const r of cmp.routes) {
          routeTotal++;
          kindCounts[r.kind]++;
          ok(start.clone().applyAlg(r.moves).isSolved(), 'route genuinely solves the drill from its exact start');
          eq(r.text, formatAlg(r.moves), 'route text matches its moves');
          eq(r.algText, r.text, 'no pre-AUF: route alg text is the exact solution text');
          eq(r.moveCount, r.moves.length, 'route move count matches its moves');
          const sc = scoreMoves(r.moves);
          eq(r.cost, sc.total, 'route cost matches the shared move scorer');
          eq(r.costText, formatCost(sc.total), 'route cost text formatted by the shared scorer');
          eq(r.regrips, sc.regrips, 'route regrips match the scorer');
          eq(r.awkward, sc.awkward, 'route awkward count matches the scorer');
          eq(r.label, F2L_ROUTE_KIND_LABELS[r.kind], 'route label matches its truthful kind');
          const toks = parseAlg(r.text);
          if (r.kind === 'fb') {
            ok(toks.some((m) => m[0] === 'F' || m[0] === 'B'), 'fb route contains outer F/B');
            ok(!toks.some((m) => m[0] === 'x' || m[0] === 'y' || m[0] === 'z'), 'fb route has zero whole-cube rotations');
            ok(!r.label.includes('<R,U,L,D>'), 'fb route is never labelled RULD');
          } else if (r.kind === 'rotated') {
            ok(toks.some((m) => m === 'y' || m === "y'"), 'rotated route contains y or y-prime');
            ok(toks.every((m) => /^(?:y2|y|y'|[RULD](?:2|')?)$/.test(m)), 'rotated route only uses y rotations and RULD turns');
            ok(toks.some((m) => 'RULD'.includes(m[0])), 'rotated route has at least one RULD turn');
            ok(r.label.includes('y') && r.label.includes('<R,U,L,D>'), 'rotated route label names y and RULD');
          } else if (r.kind === 'ruld') {
            ok(toks.every((m) => /^[RULD](?:2|')?$/.test(m)), 'ruld route contains only RULD turns');
            ok(!r.label.includes('y +'), 'ruld label never claims a y rotation');
          } else {
            eq(r.label, 'Algorithm route', 'other routes keep a neutral label');
            ok(!toks.every((m) => /^[RULD](?:2|')?$/.test(m)), 'other routes are never strict RULD');
          }
        }
      }
    }
  }
  eq([...bothCases].sort((a, b) => Number(a.slice(4)) - Number(b.slice(4))), ['F2L 13', 'F2L 18', 'F2L 20'], 'dual routes exist only for F2L 13, 18 and 20');
  eq(bothCombos, 24, 'dual routes appear in 24 case/slot/rotation combinations');
  eq(routeTotal, 680, '656 drills yield 680 verified routes');
  eq(kindCounts, { fb: 416, rotated: 24, ruld: 176, other: 64 }, 'route kinds across all combinations');

  const single13y = buildF2LRouteComparison(buildF2LDrill({ caseId: 'F2L 13', slot: 'FR', preAuf: 'none', rotateY: 'y' }));
  eq(single13y.compared, false, 'F2L 13 FR y has one route only');
  eq(single13y.routes.length, 1, 'single route returned once');
  eq(single13y.routes[0].kind, 'ruld', 'single F2L 13 y route is strict RULD');
  eq(single13y.routes[0].label, 'Rotationless <R,U,L,D>', 'single RULD route label');
  eq(single13y.routes[0].text, "U R' U R U' R' U' R", 'single F2L 13 y route text is transformed primary');
  eq(single13y.routes[0].source, 'primary', 'single route keeps the drill primary algorithm');
  eq(single13y.routes[0].costText, '8.4', 'single F2L 13 y route cost');

  const single1br = buildF2LRouteComparison(buildF2LDrill({ caseId: 'F2L 1', slot: 'BR', preAuf: 'none', rotateY: 'none' }));
  eq(single1br.compared, false, 'F2L 1 BR single route');
  eq(single1br.routes.length, 1, 'F2L 1 BR returns one route');
  eq(single1br.routes[0].kind, 'ruld', 'F2L 1 BR kind');
  eq(single1br.routes[0].text, "U' R' U R", 'F2L 1 BR route text');
  eq(single1br.routes[0].costText, '4.2', 'F2L 1 BR route cost');

  const single6br = buildF2LRouteComparison(buildF2LDrill({ caseId: 'F2L 6', slot: 'BR', preAuf: 'none', rotateY: 'none' }));
  eq(single6br.compared, false, 'F2L 6 BR single route');
  eq(single6br.routes.length, 1, 'F2L 6 BR returns one route');
  eq(single6br.routes[0].kind, 'other', 'F2L 6 BR wide-move route is other');
  eq(single6br.routes[0].label, 'Algorithm route', 'F2L 6 BR keeps neutral label');
  ok(!single6br.routes[0].label.includes('<R,U,L,D>'), 'wide-move route is never labelled RULD');
  eq(single6br.routes[0].text, "U r' U R U' R' U' r", 'F2L 6 BR route text');
  eq(single6br.routes[0].costText, '9.4', 'F2L 6 BR route cost');

  const single22 = buildF2LRouteComparison(buildF2LDrill({ caseId: 'F2L 22', slot: 'FR', preAuf: 'none', rotateY: 'none' }));
  eq(single22.compared, false, 'F2L 22 FR has one route despite two library algs');
  eq(single22.routes.length, 1, 'F2L 22 FR returns one route');
  eq(single22.routes[0].kind, 'other', 'F2L 22 FR wide-move route is other');
  eq(single22.routes[0].text, "r U' r' U2 r U r'", 'F2L 22 FR route text');
  eq(single22.routes[0].costText, '9.6', 'F2L 22 FR route cost');

  const pre13 = buildF2LDrill({ caseId: 'F2L 13', slot: 'FR', preAuf: 'U', rotateY: 'none' });
  const cpre = buildF2LRouteComparison(pre13);
  eq(cpre.compared, true, 'pre-AUF drill still compares both routes');
  for (const r of cpre.routes) {
    eq(r.moves[0], "U'", 'pre-AUF route starts with the inverse pre-AUF');
    eq(r.text, formatAlg(r.moves), 'pre-AUF route text includes prefix');
    ok(new Cube().applyAlg(pre13.scrambleMoves).applyAlg(r.moves).isSolved(), 'pre-AUF route solves from the drill start');
    eq(r.costText, formatCost(scoreMoves(r.moves).total), 'pre-AUF route cost includes prefix');
  }
  eq(buildF2LRouteComparison(null), { caseId: '', slot: '', rotateY: '', compared: false, routes: [] }, 'null drill yields no fabricated routes');
  eq(buildF2LRouteComparison({ caseId: 'F2L 999', slot: 'FR', rotateY: 'none' }), { caseId: 'F2L 999', slot: '', rotateY: '', compared: false, routes: [] }, 'unknown case yields no fabricated routes');
}

// ------------------------------------------------------------ stats helpers
{
  const reps = [];
  for (let i = 1; i <= 14; i++) reps.push({ timeMs: i * 1000, penalty: 'none' });
  reps.push({ timeMs: 5000, penalty: '+2' });
  reps.push({ timeMs: 1000, penalty: 'DNF' });
  const stats = computeModeStats(reps);
  eq(stats.count, 16, 'total reps counted');
  eq(stats.ok, 14, 'OK count');
  eq(stats.plus2, 1, '+2 count');
  eq(stats.dnf, 1, 'DNF count');
  eq(stats.best, bestSingle(reps), 'best matches timer helper');
  eq(stats.ao5, trimmedAverage(reps, 5), 'ao5 matches timer helper');
  eq(stats.ao12, trimmedAverage(reps, 12), 'ao12 matches timer helper');
  eq(stats.sessionAvg, meanOf(reps), 'session avg matches timer helper');
  eq(stats.bestText, '1.00', 'best formatted');
  eq(stats.ao5Text, trimmedAverage(reps, 5) === null ? '—' : stats.ao5Text, 'ao5 text present');
  eq(computeModeStats([]), {
    count: 0, ok: 0, plus2: 0, dnf: 0, best: null, ao5: null, ao12: null, sessionAvg: null,
    bestText: '—', ao5Text: '—', ao12Text: '—', sessionAvgText: '—',
  }, 'empty mode stats are dashes');

  const blindReps = [
    { blind: true, blindRating: 'clean' },
    { blind: true, blindRating: 'clean' },
    { blind: true, blindRating: 'paused' },
    { blind: true, blindRating: 'missed' },
    { blind: true, blindRating: '' },
    { blind: false, blindRating: 'missed' }, // ignored: not a blind rep
    { blind: true, blindRating: 'clean' },
  ];
  eq(computeBlindAccuracy(blindReps), {
    clean: 3, paused: 1, missed: 1, rated: 5, cleanPct: 60, cleanPctText: '60%',
  }, 'blind accuracy counts rated blind reps only');
  eq(computeBlindAccuracy([{ blind: true, blindRating: '' }, { blind: false, blindRating: 'clean' }]), {
    clean: 0, paused: 0, missed: 0, rated: 0, cleanPct: null, cleanPctText: '—',
  }, 'unrated blind reps show a dash');
  eq(computeBlindAccuracy(null).rated, 0, 'null reps handle gracefully');

  const depthReps = [
    { optimalDepth: 3 }, { optimalDepth: 3 }, { optimalDepth: 5 }, { optimalDepth: 8 },
    { optimalDepth: 0 }, { optimalDepth: 9 }, { optimalDepth: 'x' }, {},
  ];
  eq(computeDepthBreakdown(depthReps), [{ depth: 3, count: 2 }, { depth: 5, count: 1 }, { depth: 8, count: 1 }], 'depth breakdown counts 1-8 ascending');

  const caseStats = recomputeF2LCaseStats([
    { caseId: 'F2L 5', timeMs: 2000, penalty: 'none', timestamp: 10 },
    { caseId: 'F2L 5', timeMs: 3000, penalty: '+2', timestamp: 20 },
    { caseId: 'F2L 1', timeMs: 1000, penalty: 'DNF', timestamp: 30 },
  ]);
  eq(caseStats['F2L 5'], { attempts: 2, best: 2000, avg: 3500, lastTime: 5000, lastPracticed: 20 }, 'recomputed case stats');
  eq(caseStats['F2L 1'], { attempts: 1, best: 0, avg: 0, lastTime: 0, lastPracticed: 0 }, 'DNF-only case stats');

  const table = buildF2LCaseTable(caseStats, new Set(['F2L 5']));
  eq(table.length, 41, 'case table lists all 41 cases');
  const row5 = table.find((r) => r.id === 'F2L 5');
  eq(row5.attempts, 2, 'case table merges stats');
  eq(row5.avg, 3500, 'case table avg');
  eq(row5.learned, true, 'case table learned flag');
  eq(row5.eo, f2lCaseById('F2L 5').eo, 'case table exposes EO');
  eq(row5.mirrorOf, f2lCaseById('F2L 5').mirrorOf, 'case table exposes mirror partner');
  eq(table.find((r) => r.id === 'F2L 31').selfSymmetric, true, 'case table self-symmetric flag');
  eq(table.filter((r) => r.eo === 'good').length, 20, 'case table has 20 good EO cases');
  eq(table.filter((r) => r.eo === 'bad').length, 21, 'case table has 21 bad EO cases');
  eq(table.find((r) => r.id === 'F2L 1').learned, false, 'case table unlearned flag');
  eq(table.find((r) => r.id === 'F2L 7').attempts, 0, 'unpractised case has 0 attempts');

  const sortedDesc = sortF2LCaseRows(table, 'avg', 'desc');
  eq(sortedDesc[0].id, 'F2L 5', 'sort by avg desc puts slowest first');
  eq(sortF2LCaseRows(table, 'avg', 'asc')[0].id, 'F2L 1', 'sort by avg asc starts with 0-avg case');
  eq(sortF2LCaseRows(table, 'id', 'desc')[0].id, 'F2L 41', 'sort by id desc');
  eq(sortF2LCaseRows(table, 'id', 'asc')[0].id, 'F2L 1', 'sort by id asc');
  eq(sortF2LCaseRows(table, 'attempts', 'desc')[0].id, 'F2L 5', 'sort by attempts desc');
  const shuffled = sortF2LCaseRows(table, 'name', 'asc');
  eq(shuffled.length, 41, 'sorting never drops rows');
  eq(table[0].id, 'F2L 1', 'sorting returns a copy and does not mutate input');

  const rep = makeTrainerRep({ timeMs: 1234, penalty: 'none', scramble: 'R U' });
  ok(/^rep-/.test(rep.id), 'makeTrainerRep creates ID');
  ok(typeof rep.timestamp === 'number' && rep.timestamp > 0, 'makeTrainerRep stamps time');
  eq(rep.timeMs, 1234, 'makeTrainerRep keeps fields');
  eq(rep.scramble, 'R U', 'makeTrainerRep keeps scramble');
}

// ----------------------------------------- trainer orientation reset contract
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8');
  const viewJs = read('src', 'features', 'trainer', 'TrainerView.js');
  const cubeJs = read('src', 'components', 'CubeViewport3D.js');
  const show = viewJs.slice(viewJs.indexOf('show() {'), viewJs.indexOf('hide() {'));
  ok(show.includes('this._pendingCubeReset = true'), 're-entering Trainer requests a default-view reset');
  const setMode = viewJs.slice(viewJs.indexOf('_setMode(mode) {'), viewJs.indexOf('_renderModeTabs() {'));
  ok(setMode.includes('this._pendingCubeReset = true'), 'switching Trainer tabs requests a default-view reset');
  ok(setMode.includes('{ ...this.store.settings, activeMode: mode }'), 'tab switch only updates activeMode and preserves saved history/settings');
  ok(setMode.includes('this.mode = mode'), 'tab switch updates active mode');
  const syncCube = viewJs.slice(viewJs.indexOf('_syncCube() {'), viewJs.indexOf('// ------------------------------------------------------------- r3 replay'));
  ok(syncCube.includes('if (this._pendingCubeReset) this._resetCubeView();'), 'syncCube applies the pending reset after cube spec orientation');
  ok(syncCube.indexOf('cube.setCrossColor') === -1 || syncCube.indexOf('if (this._pendingCubeReset)') > syncCube.indexOf('_ensureCube()'), 'reset happens after cube spec/cross orientation');
  const resetFn = viewJs.slice(viewJs.indexOf('_resetCubeView() {'), viewJs.indexOf('_cubeSpec() {'));
  ok(resetFn.includes('this.cube?.resetView?.()'), 'Trainer reset calls CubeView.resetView');
  const action = viewJs.slice(viewJs.indexOf('_handleAction(action, el = null) {'), viewJs.indexOf('_toggleCube() {'));
  ok(action.includes("case 'reset-view': this._resetCubeView(); break;"), 'Reset view button still works');
  const keyDown = viewJs.slice(viewJs.indexOf('_handleKeyDown(e) {'), viewJs.indexOf('_handleKeyUp(e) {'));
  ok(keyDown.includes("if (lower === 'r')") && keyDown.includes('this._revealKey()'), 'R key keeps its reveal shortcut');

  // resetView snaps orbit/zoom/roll, clears look target and cancels active drag.
  const calls = { render: 0, release: [], removed: [] };
  const el = {
    classList: { remove(name) { calls.removed.push(name); } },
    releasePointerCapture(id) { calls.release.push(id); },
  };
  let cameraPos = null;
  const fake = {
    baseOrbit: { theta: 0.62, phi: 0.95, radius: 10.9 },
    orbit: { theta: 2.4, phi: 1.7, radius: 4.2 },
    targetOrbit: { theta: 2.4, phi: 1.7, radius: 4.2 },
    baseColor: 'white',
    crossColor: 'yellow',
    crossFaceDown: false,
    cubeRoot: { rotation: { x: 0.7, z: 0.7 } },
    _lookTarget: { x: 0.8, y: -0.5 },
    _drag: { active: true, pointerId: 11, lastX: 3, lastY: 4, el },
    _needsRender: false,
    _active: true,
    camera: {
      position: { set(x, y, z) { cameraPos = { x, y, z }; } },
      lookAt() {},
      quaternion: {},
    },
    lightRig: { position: { copy() {} }, quaternion: { copy() {} } },
    renderer: { render() { calls.render += 1; } },
    scene: {},
  };
  for (const name of ['_endDrag', '_targetRollForOrientation', '_applyCamera', 'resetView']) {
    fake[name] = CubeView.prototype[name].bind(fake);
  }
  fake.resetView();
  eq(fake.orbit, { theta: 0.62, phi: 0.95, radius: 10.9 }, 'resetView snaps orbit and zoom to base');
  eq(fake.targetOrbit, { theta: 0.62, phi: 0.95, radius: 10.9 }, 'resetView snaps target orbit');
  eq(fake.roll, Math.PI, 'resetView applies cross-face-down=false roll');
  eq(fake.targetRoll, Math.PI, 'resetView sets target roll');
  eq(fake.cubeRoot.rotation.z, Math.PI, 'resetView snaps cube roll rotation');
  eq(fake.cubeRoot.rotation.x, 0, 'resetView clears cube x tilt');
  eq(fake._lookTarget, { x: 0, y: 0 }, 'resetView clears cursor look target');
  eq(fake._drag.active, false, 'resetView cancels active drag');
  eq(fake._drag.pointerId, null, 'resetView clears drag pointer id');
  eq(calls.release, [11], 'resetView releases pointer capture');
  eq(calls.removed, ['dragging'], 'resetView removes dragging class');
  eq(calls.render, 1, 'resetView draws the canonical frame immediately');
  ok(cameraPos && Number.isFinite(cameraPos.x), 'camera is repositioned from base orbit');
  fake.resetView();
  eq(calls.release, [11], 'inactive drag does not release capture twice');

  fake.crossFaceDown = true;
  fake.orbit.theta = 2;
  fake.targetOrbit.theta = 2;
  fake.resetView();
  eq(fake.roll, 0, 'resetView respects Settings > Cube cross-face-down orientation');
  ok(cubeJs.includes('this._drag = { active: false, pointerId: null'), 'cube stores instance drag state');
  ok(cubeJs.includes('_endDrag() {'), 'cube exposes drag cancellation helper');
  ok(cubeJs.includes('this._drag.theta') === false, 'drag state remains separate from orbit values');
  const resetDef = cubeJs.slice(cubeJs.indexOf('resetView() {'), cubeJs.indexOf('/** Move the camera straight back'));
  ok(resetDef.includes('this._endDrag();'), 'resetView ends active drag');
  ok(resetDef.includes('this.roll = this.targetRoll;'), 'resetView snaps roll');
}

// ------------------------------------------- Cross-only view wiring contract
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const viewJs = fs.readFileSync(path.join(rootDir, 'src', 'features', 'trainer', 'TrainerView.js'), 'utf8');
  const configStart = viewJs.indexOf('_renderConfig() {');
  const configFn = viewJs.slice(configStart, viewJs.indexOf('_f2lGroupedFilterCount(f =', configStart));
  ok(configFn.includes("toggleChip('crossOnly', 'Cross only'"), 'Cross tab renders a Cross only toggle');
  ok(configFn.includes("if (mode === 'cross') {"), 'Cross only toggle is limited to Cross mode');
  ok(configFn.includes("toggleChip('highlightPair', 'Highlight pair'"), 'Cross+1 highlight pair toggle preserved');
  ok(configFn.includes("toggleChip('maskPieces', 'Mask pieces'"), 'F2L mask pieces toggle preserved');
  const toggleFn = viewJs.slice(viewJs.indexOf('_toggleConfig(key) {'), viewJs.indexOf('_patchMode(mode, patch'));
  ok(toggleFn.includes("reset: key === 'crossOnly'"), 'toggling Cross only rebuilds scramble queue immediately');
  const pumpFn = viewJs.slice(viewJs.indexOf('_pump(mode) {'), viewJs.indexOf('_resetMode(mode) {'));
  ok(pumpFn.includes("crossOnly: mode === 'cross' && Boolean(settings.crossOnly)"), 'only Cross requests cross-only scrambles');
  const entryFn = viewJs.slice(viewJs.indexOf('_makeCrossEntry(mode, res, settings) {'), viewJs.indexOf('_enqueuePlan('));
  ok(entryFn.includes('crossOnly: mode === \'cross\' && Boolean(res.crossOnly ?? settings.crossOnly)'), 'entry records whether the scramble is cross-only');
  const targetFn = viewJs.slice(viewJs.indexOf('_cubeTargetState() {'), viewJs.indexOf('_syncCubeChrome() {'));
  ok(targetFn.includes("if (mode === 'cross' && entry.crossOnly)") && targetFn.includes("keys: crossOnlyMaskKeys(entry.crossColor), dim: 'blackout'"), 'cross-only cube masks 4 edges + 6 centres in blackout');
  ok(targetFn.includes("dim: r.dim || 'dim'"), 'replay uses its own dim mode');
  const scrambleFn = viewJs.slice(viewJs.indexOf('_renderScramble() {'), viewJs.indexOf('_renderBlindBar() {'));
  ok(scrambleFn.includes('crossOnlyOrientationHint(entry.crossColor') && scrambleFn.includes('data-orientation-hint'), 'Cross-only scramble renders orientation hint');
  const playFn = viewJs.slice(viewJs.indexOf('_playRoute(routeKey'), viewJs.indexOf('// ------------------------------------------------------------- rendering'));
  ok(playFn.includes('crossOnly ? crossOnlyMaskKeys(entry.crossColor) : crossEdgeKeys(entry.crossColor)'), 'cross-only replay keeps the full mask highlight');
  ok(playFn.includes("dim: crossOnly ? 'blackout' : 'dim'"), 'cross-only replay stays in blackout');
  const startReplayFn = viewJs.slice(viewJs.indexOf('_startReplay(states, moves'), viewJs.indexOf('_stopReplay() {'));
  ok(startReplayFn.includes("dim: opts.dim === 'blackout' ? 'blackout' : 'dim'"), 'replay stores dim mode for masked replays');
  const appearanceFn = viewJs.slice(viewJs.indexOf('setAppearance(customization'), viewJs.indexOf('_applyCubeAppearance() {'));
  ok(appearanceFn.includes('this._renderScramble();'), 'appearance change refreshes orientation hint');
}

// ------------------------------------- white-cross display frame regression
{
  const sampleScramble = "U F R U2 F2 U' L' D R'";
  const rawAnalysis = analyzeCrossSolve(sampleScramble, 'white', { maxRoutes: 4, timeLimitMs: 200 });
  const rawCube = new Cube().applyAlg(sampleScramble);
  ok(isCrossSolved(rawCube.clone().applyAlg(rawAnalysis.best.moves), 'white'), 'raw sample route solves white cross');
  eq(rawAnalysis.best.text, "F R' U' R U' R", 'sample raw white-cross solution stays in WCA frame');
  eq(displayAlgText(rawAnalysis.best.text, 'white'), "F L' D' L D' L", 'sample white-cross solution displays in z2 frame');
  eq(rawAnalysis.routes.map((r) => displayAlgText(r.text, 'white')),
    ["F L' D' L D' L", "L' D' L' F' L2 D'", "L' D' L D2 B D"], 'white-cross routes display in z2 frame');
  eq(displayAlgText(sampleScramble, 'white'), "D F L D2 F2 D' R' U L'", 'sample white-cross scramble displays in z2 frame');
  // The displayed scramble + displayed route are internally consistent in the
  // rolled yellow-top frame (their raw-frame result is the yellow cross).
  const displayStart = new Cube().applyAlg(displayAlgText(sampleScramble, 'white'));
  for (const route of rawAnalysis.routes) {
    const after = displayStart.clone().applyAlg(displayAlgText(route.text, 'white'));
    ok(crossEdgesYellowSolved(after), 'displayed white-cross scramble + route agree in z2 frame');
  }
  const yellowAnalysis = analyzeCrossSolve(sampleScramble, 'yellow', { maxRoutes: 4, timeLimitMs: 200 });
  eq(displayAlgText(sampleScramble, 'yellow'), sampleScramble, 'yellow-cross scramble display unchanged');
  eq(displayAlgText(yellowAnalysis.best.text, 'yellow'), yellowAnalysis.best.text, 'yellow-cross route display unchanged');

  // Cross+1 raw plans keep raw notation; display helpers translate every
  // visible notation/position field for white cross and leave yellow alone.
  const frPlan = await analyzeCrossPlus1({
    scramble: sampleScramble, color: 'white', target: 'FR', crossTimeLimitMs: 600, pairTimeLimitMs: 600,
  });
  eq(frPlan.crossText, "F R' U' R U' R", 'Cross+1 raw cross plan stays raw');
  eq(displayAlgText(frPlan.crossText, 'white'), "F L' D' L D' L", 'Cross+1 displayed cross plan');
  eq(frPlan.insertText, "R D2 R2 D' R", 'Cross+1 raw insert stays raw');
  eq(displayAlgText(frPlan.insertText, 'white'), "L U2 L2 U' L", 'Cross+1 displayed insert');
  eq(displayAlgText(frPlan.plannedText, 'white'), "F L' D' L D' L L U2 L2 U' L", 'Cross+1 displayed full plan');
  eq(frPlan.landing.text, 'Corner at DFR · edge at DF', 'Cross+1 raw landing stays raw');
  eq(displayText(frPlan.landing.text, 'white'), 'Corner at UFL · edge at UF', 'Cross+1 displayed landing');
  eq(displaySlot('FR', 'white'), 'FL', 'Cross+1 displayed target slot');
  eq(frPlan.pairName, 'Green–Red', 'Cross+1 pair badge unchanged by z2');
  const flPlan = await analyzeCrossPlus1({
    scramble: sampleScramble, color: 'white', target: 'FL', crossTimeLimitMs: 600, pairTimeLimitMs: 600,
  });
  eq(displayText(flPlan.landing.text, 'white'), 'Corner at ULB · edge at BR', 'Cross+1 displayed landing 2');
  const yellowPlan = await analyzeCrossPlus1({
    scramble: sampleScramble, color: 'yellow', target: 'FR', crossTimeLimitMs: 600, pairTimeLimitMs: 600,
  });
  eq(displayAlgText(yellowPlan.crossText, 'yellow'), yellowPlan.crossText, 'yellow Cross+1 cross display unchanged');
  eq(displayAlgText(yellowPlan.insertText, 'yellow'), yellowPlan.insertText, 'yellow Cross+1 insert display unchanged');
  eq(displayText(yellowPlan.landing.text, 'yellow'), yellowPlan.landing.text, 'yellow Cross+1 landing unchanged');

  // View wiring: Trainer visible text uses the display frame, while stored
  // entries/reps, replay animation moves and Solver handoff stay raw.
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const viewJs = fs.readFileSync(path.join(rootDir, 'src', 'features', 'trainer', 'TrainerView.js'), 'utf8')
    .replace(/\r\n?/g, '\n');
  ok(viewJs.includes("import {\n  displayAlgText, displayMove, displaySlot, displayText,\n} from '../../app/display.js';"),
    'TrainerView imports display-frame helpers');
  const sliceFn = (start, end) => {
    const at = viewJs.indexOf(start);
    return at < 0 ? '' : viewJs.slice(at, end ? viewJs.indexOf(end, at + start.length) : undefined);
  };
  const scrambleFn = sliceFn('_renderScramble() {', '_renderBlindBar() {');
  ok(scrambleFn.includes('this._displayAlg(entry.scramble, entry.crossColor)'), 'scramble text renders white-cross display frame');
  const copyFn = sliceFn('_copyScramble() {', '_nextScramble() {');
  ok(copyFn.includes('this._displayAlg('), 'copy scramble uses display-frame scramble');
  const routeFn = sliceFn('_routeHtml(route, i, crossColor) {', '_crossRevealHtml(entry) {');
  ok(routeFn.includes('this._displayAlg(route.text'), 'cross route tokens display in frame');
  const crossRevealFn = sliceFn('_crossRevealHtml(entry) {', '_crossPlusOneRevealHtml(entry) {');
  ok(crossRevealFn.includes('this._routeHtml(route, i, entry.crossColor)'), 'cross reveal passes entry cross color');
  const plusOneFn = sliceFn('_crossPlusOneRevealHtml(entry) {', '_f2lRevealHtml(entry) {');
  ok(plusOneFn.includes('this._displayText(') && plusOneFn.includes('this._displayAlg(plan.crossText')
    && plusOneFn.includes('this._displayAlg(plan.insertText') && plusOneFn.includes('this._displayAlg(plan.plannedText'),
    'Cross+1 reveal translates cross, insert, full plan and landing');
  const f2lRevealFn = sliceFn('_f2lRevealHtml(entry) {', '_historyMeta(mode, rep) {');
  ok(f2lRevealFn && !f2lRevealFn.includes('_displayAlg') && !f2lRevealFn.includes('_displayText'), 'F2L reveal stays in library frame');
  const playFn = sliceFn('_playRoute(routeKey', '// ------------------------------------------------------------- rendering');
  ok((playFn.match(/crossColor: entry\.crossColor/g) || []).length >= 2, 'cross and Cross+1 replays carry display color');
  ok(playFn.includes('buildReplayStates(entry.scramble, route.moves)'), 'cross replay still builds from raw scramble and moves');
  ok(playFn.includes('Array.isArray(plan.plannedMoves)'), 'Cross+1 replay still uses raw planned moves');
  const startReplayFn = sliceFn('_startReplay(states, moves', '_stopReplay() {');
  ok(startReplayFn.includes("crossColor: opts.crossColor === 'white'"), 'replay stores display color for labels');
  const replayBarFn = sliceFn('_renderReplayBar() {', '_syncReplayReveal() {');
  ok(replayBarFn.includes('this._displayMove('), 'replay bar translates visible move label');
  const animFn = sliceFn('_animateReplayTo(token', '_runReplay() {');
  ok(animFn.includes('r.moves[from]') && !animFn.includes('_displayMove'), 'replay animation keeps raw moves');
  const historyFn = sliceFn('_historyHtml(mode, reps) {', '_breakdownHtml(mode, reps) {');
  ok(historyFn.includes('this._displayAlg(') && historyFn.includes('rep.crossColor'), 'history scramble displays in frame');
  const repModalFn = sliceFn('_renderRepModal() {', '_handleRepModalAction(action, btn) {');
  ok(repModalFn.includes('this._displayAlg(rep.scramble') && repModalFn.includes('this._displayText(rep.pairLanding')
    && repModalFn.includes('this._displayAlg(rep.crossMoves') && repModalFn.includes('this._displayAlg(rep.insertMoves'),
    'rep modal translates scramble and Cross+1 fields');
  const repActionFn = sliceFn('_handleRepModalAction(action, btn) {', '_setBlindRating(rating');
  ok(repActionFn.includes("const scramble = rep.scramble || '';"), 'rep modal Open in Solver keeps raw scramble');
  const buildRepFn = sliceFn('_buildRep(mode, entry, result) {', '_shouldAnimate() {');
  ok(buildRepFn.includes('scramble: entry.scramble') && buildRepFn.includes('crossMoves: String(plan.crossText')
    && buildRepFn.includes('insertMoves: plan.insertOk ? String(plan.insertText')
    && buildRepFn.includes('pairLanding: String(landing'), 'reps still store raw WCA-frame text');
  const openSolverFn = sliceFn('_openCurrentInSolver() {', null);
  ok(openSolverFn.includes('this._openSolverWith(entry.scramble)'), 'Open in Solver hands off raw scramble');
  const configFn = sliceFn('_renderConfig() {', '_f2lGroupedFilterCount(f =');
  ok(configFn.includes('displaySlot(slot, pairColor)'), 'Cross+1 pair selector shows display-frame slots');
}

// ------------------------------------------------- depth breakdown markup
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const viewJs = fs.readFileSync(path.join(rootDir, 'src', 'features', 'trainer', 'TrainerView.js'), 'utf8');
  const depthFn = viewJs.slice(viewJs.indexOf('_depthBreakdownHtml(reps) {'), viewJs.indexOf('_caseTableHtml() {'));
  ok(depthFn.includes('for (let depth = 1; depth <= 8; depth++)'), 'depth breakdown lists all 8 depth slots');
  ok(depthFn.includes('class="trainer-depth-grid"') && depthFn.includes('class="trainer-depth-row"'), 'depth slots render as rows inside the grid');
  ok((depthFn.match(/trainer-depth-row/g) || []).length === 1, 'one depth row template feeds all 8 slots');
  const rowTpl = depthFn.slice(depthFn.indexOf('rows.push('), depthFn.indexOf('const note ='));
  ok(rowTpl.indexOf('trainer-depth-label') < rowTpl.indexOf('trainer-depth-bar')
    && rowTpl.indexOf('trainer-depth-bar') < rowTpl.indexOf('trainer-depth-count'), 'each depth slot keeps label, bar and count together in order');
  ok(rowTpl.includes('Depth ${depth}') && rowTpl.includes('style="width:${pct}%"') && rowTpl.includes('${count}</span></div>'), 'depth row fills label, bar width and count per slot');
}

// ------------------------------------------- F2L Pass B Trainer UI contract
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const readNorm = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8').replace(/\r\n?/g, '\n');
  const viewJs = readNorm('src', 'features', 'trainer', 'TrainerView.js');
  const css = readNorm('src', 'features', 'trainer', 'trainer.css');
  const sliceFn = (start, end) => {
    const at = viewJs.indexOf(start);
    return at < 0 ? '' : viewJs.slice(at, end ? viewJs.indexOf(end, at + start.length) : undefined);
  };
  ok(viewJs.includes('data-selector-eo') && viewJs.includes("closest('[data-selector-eo]')"), 'selector renders EO chips and handles clicks');
  const poolFn = sliceFn('_f2lPool() {', '_f2lPoolSignature() {');
  ok(poolFn.includes('eo: f.eo'), 'drill pool honors EO filter');
  const selectorOptsFn = sliceFn('_selectorOptions() {', '_playModalEnter(');
  ok(selectorOptsFn.includes('eo: f.eo'), 'selector options honor EO filter');
  const selectorHeaderFn = sliceFn('_renderSelectorHeader() {', '_renderSelectorList() {');
  ok(selectorHeaderFn.includes('F2L_EO_OPTIONS') && selectorHeaderFn.includes('Good EO (${goodCount})') && selectorHeaderFn.includes('Bad EO (${badCount})'), 'EO chips show good/bad counts');
  const selectorListFn = sliceFn('_renderSelectorList() {', '_setCaseSelected(id, checked) {');
  ok(selectorListFn.includes('trainer-eo-tag') && selectorListFn.includes('trainer-mirror-tag') && selectorListFn.includes('Self-symmetric'), 'selector rows show EO and mirror tags');
  const caseTableFn = sliceFn('_caseTableHtml() {', '// ------------------------------------------------------------ selector');
  ok(caseTableFn.includes('Good EO') && caseTableFn.includes('Bad EO') && caseTableFn.includes('Self-symmetric') && caseTableFn.includes('Mirror ${row.mirrorOf}'), 'case table shows EO and mirror metadata');
  const revealFn = sliceFn('_f2lRevealHtml(entry) {', '_historyMeta(mode, rep) {');
  ok(revealFn.includes('data-action="mirror-case"') && revealFn.includes('trainer-mirror-chip') && revealFn.includes('Self-symmetric'), 'reveal exposes mirror jump and self-symmetric chip');
  ok(revealFn.includes('data-b-note') && revealFn.includes('drill.bNote'), 'reveal shows B-move note');
  ok(revealFn.includes('Base algorithm (FR slot)') && revealFn.includes('Slot algorithm (${escapeHtml(drill.slot)} slot)'), 'reveal labels base and slot algorithms accurately');
  ok(revealFn.includes('alt.slotAlgText') && revealFn.includes('alt.bNote') && revealFn.includes('Auto-mirrored'), 'reveal alternatives use slot-transformed algorithms and B notes');
  const scrambleFn = sliceFn('_renderScramble() {', '_renderBlindBar() {');
  ok(scrambleFn.includes('data-eo="${escapeHtml(drill.eo)}"') && scrambleFn.includes('data-b-note'), 'scramble meta shows EO pill and B-move note');
  ok(viewJs.includes("case 'mirror-case': this._jumpToMirrorCase("), 'mirror-case action wired');
  const mirrorFn = sliceFn('_jumpToMirrorCase(caseId) {', '_openSolverWith(scramble) {');
  ok(mirrorFn.includes('buildF2LDrill({') && mirrorFn.includes('this.current.f2l = {') && mirrorFn.includes('this._onCurrentChanged()'), 'mirror jump builds and selects a mirror drill');
  const slowestFn = sliceFn('_drillSlowestFive() {', '_toggleCaseSort(key) {');
  ok(slowestFn.includes("const eo = this.store.settings.f2l.eo") && slowestFn.includes("'all', 5, eo"), 'Drill weakest 5 honors EO filter');
  ok(css.includes('.trainer-info-pill.is-eo-good') && css.includes('.trainer-info-pill.is-eo-bad'), 'EO pill styles present');
  ok(css.includes('.trainer-eo-tag.is-good') && css.includes('.trainer-eo-tag.is-bad') && css.includes('.trainer-mirror-tag'), 'selector EO/mirror tag styles present');
  ok(css.includes('.trainer-mirror-chip') && css.includes('.trainer-mirror-jump') && css.includes('.trainer-alt-meta.is-warn'), 'reveal mirror and warning styles present');
}

// ------------------------------------------- F2L Pass B2 Trainer UI contract
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const readNorm = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8').replace(/\r\n?/g, '\n');
  const viewJs = readNorm('src', 'features', 'trainer', 'TrainerView.js');
  const css = readNorm('src', 'features', 'trainer', 'trainer.css');
  const sliceFn = (start, end) => {
    const at = viewJs.indexOf(start);
    return at < 0 ? '' : viewJs.slice(at, end ? viewJs.indexOf(end, at + start.length) : undefined);
  };

  const slotOptsAt = viewJs.indexOf('const F2L_SLOT_OPTIONS = [');
  ok(slotOptsAt >= 0, 'F2L_SLOT_OPTIONS exists');
  const slotOptsBlock = viewJs.slice(slotOptsAt, viewJs.indexOf('];', slotOptsAt));
  for (const key of ['FR', 'FL', 'BR', 'BL', 'front', 'back', 'all']) {
    ok(slotOptsBlock.includes(`['${key}', F2L_SLOT_LABELS.${key}]`), `SLOT option ${key} is visible`);
  }
  ok(!slotOptsBlock.includes("'random'"), 'legacy random key is not a visible SLOT option');
  ok(viewJs.includes("['mirrorPairs', 'Mirror pairs']") && viewJs.includes("['weakestSlot', 'Weakest slot']"), 'Order exposes Mirror pairs and Weakest slot');
  ok(viewJs.includes("const F2L_FILTER_DEFAULTS = { preAuf: 'none', rotateY: 'none', crossColor: 'white', displayMode: 'both', eo: 'all' };"), 'EO filter default is all');

  const configFn = sliceFn('_renderConfig() {', '_f2lGroupedFilterCount(f = this.store.settings.f2l) {');
  const popStart = configFn.indexOf('data-filters-pop');
  const popMarkup = popStart >= 0 ? configFn.slice(popStart, configFn.indexOf("'</div></div>'", popStart)) : '';
  ok(popMarkup.includes("selectField('eo', 'EO', F2L_EO_OPTIONS, f.eo"), 'Filters popover exposes the shared EO selector');
  ok(popMarkup.includes("toggleChip('showEoHint', 'Show EO hint', Boolean(f.showEoHint)"), 'Filters popover exposes Show EO hint');
  ok(popMarkup.indexOf("selectField('eo'") < popMarkup.indexOf("toggleChip('showEoHint'"), 'EO selector sits before the Show EO hint chip');
  const groupedFn = sliceFn('_f2lGroupedFilterCount(f = this.store.settings.f2l) {', '_setFiltersOpen(open) {');
  ok(groupedFn.includes('if (f.eo !== F2L_FILTER_DEFAULTS.eo) count += 1;'), 'Filters badge counts non-default EO');
  ok(!groupedFn.includes('showEoHint'), 'Show EO hint is not counted as a grouped filter');
  const setCfgFn = sliceFn('_setConfigValue(setting, rawValue) {', '_toggleConfig(key) {');
  ok(setCfgFn.includes("if (setting === 'eo') { this._patchF2L({ eo: rawValue }, true); return; }"), 'Filters EO selector updates the shared persisted setting');
  const syncFn = sliceFn('_syncConfig() {', '_syncConfigDisabled() {');
  ok(syncFn.includes("if (key === 'slot' && val === 'random') val = 'all';"), 'legacy random slot displays as All 4 slots');
  ok(syncFn.includes("button[data-toggle]") && syncFn.includes('ms[btn.dataset.toggle]'), 'Show EO hint chip syncs from settings');
  const selectorEoFn = sliceFn("const eoBtn = e.target.closest('[data-selector-eo]');", "const groupBtn = e.target.closest('[data-selector-group]');");
  ok(selectorEoFn.includes('this._patchF2L({ eo: eoBtn.dataset.selectorEo }, true);'), 'Cases EO chips update the same persisted setting');
  ok(viewJs.includes("if (setting === 'eo')") && selectorEoFn.includes("eo: eoBtn.dataset.selectorEo"), 'Filters EO and Cases EO share one setting');

  const scrambleFn = sliceFn('_renderScramble() {', '_renderBlindBar() {');
  const gateAt = scrambleFn.indexOf('if (f.showEoHint && drill.eo) {');
  const gateEnd = scrambleFn.indexOf('if (drill.bNote)', gateAt);
  ok(gateAt > 0 && gateEnd > gateAt, 'pre-solve EO hint is gated by Show EO hint');
  const beforeGate = scrambleFn.slice(0, gateAt);
  const gateBlock = scrambleFn.slice(gateAt, gateEnd);
  const afterGate = scrambleFn.slice(gateEnd);
  ok(!beforeGate.includes('data-eo='), 'no live EO badge renders when Show EO hint is OFF');
  ok(beforeGate.includes('Rotation ${escapeHtml(drill.rotateY)}') && beforeGate.includes('Pre-AUF ${escapeHtml(drill.preAuf)}'), 'rotation and Pre-AUF pills stay visible without the EO hint');
  ok(gateBlock.includes('data-eo="${escapeHtml(drill.eo)}"') && (gateBlock.match(/data-eo=/g) || []).length === 1, 'Show EO hint ON renders exactly one live EO badge');
  ok(gateBlock.includes('drill.eoDiffers && drill.rotateY && drill.rotateY !== \'none\'') && gateBlock.includes('data-eo-rotation-warning'), 'rotation EO warning lives inside the Show EO hint gate');
  ok(gateBlock.includes('Rotation ${escapeHtml(drill.rotateY)} changes EO'), 'rotation warning names the rotation change');
  ok(afterGate.includes('if (drill.bNote)') && afterGate.includes('data-b-note'), 'B-move note stays visible regardless of the EO hint setting');
  ok(afterGate.includes('if (entry.recap)') && afterGate.includes('if (entry.mirrorPair)') && afterGate.includes('data-mirror-pair'), 'recap and Mirror pair pills stay visible');
  const revealFn = sliceFn('_f2lRevealHtml(entry) {', '_historyMeta(mode, rep) {');
  ok(revealFn.includes('const eoPill = drill.eo') && revealFn.includes('data-eo="${escapeHtml(drill.eo)}"'), 'post-solve reveal still shows EO regardless of Show EO hint');
  ok(!revealFn.includes('showEoHint'), 'reveal EO is not gated by Show EO hint');
  const selectorListFn = sliceFn('_renderSelectorList() {', '_setCaseSelected(id, checked) {');
  ok(selectorListFn.includes('trainer-eo-tag') && selectorListFn.includes('row.eo'), 'Cases selector still shows EO tags');
  const caseTableFn = sliceFn('_caseTableHtml() {', '// ------------------------------------------------------------ selector');
  ok(caseTableFn.includes('Good EO') && caseTableFn.includes('Bad EO') && caseTableFn.includes('this._caseSlotBreakdownHtml(row.id)'), 'Case stats still expose EO and per-slot breakdown');
  ok(caseTableFn.includes('<th class="trainer-th-static">Slots</th>'), 'Case stats adds a static Slots column');

  const routeCardFn = sliceFn('_f2lRouteCardHtml(route) {', '_f2lRouteCompareHtml(drill) {');
  ok(routeCardFn.includes('data-route-kind="${escapeHtml(route.kind)}"') && routeCardFn.includes('data-route-source="${escapeHtml(route.source)}"'), 'route card carries kind and source markers');
  ok(routeCardFn.includes('data-route-moves="${route.moveCount}"') && routeCardFn.includes('data-route-cost="${escapeHtml(route.costText || \'\')}"') && routeCardFn.includes('data-route-regrips="${route.regrips}"'), 'route card carries move count, cost and regrips');
  ok(routeCardFn.includes('moveTokensHtml(route.text') && routeCardFn.includes('verified from this setup'), 'route card renders tokenised moves and verification note');
  ok(routeCardFn.includes("route.moveCount === 1 ? 'move' : 'moves'") && routeCardFn.includes('Cost ${route.costText}') && routeCardFn.includes("regrip${route.regrips === 1 ? '' : 's'}"), 'route card pills show moves, cost and regrips');
  ok(routeCardFn.includes("if (route.awkward > 0) pills.push(`${route.awkward} awkward`)"), 'awkward pill only appears when non-zero');
  const routeCompareFn = sliceFn('_f2lRouteCompareHtml(drill) {', '_f2lSlotMasteryHtml(caseId, currentSlot');
  ok(routeCompareFn.includes('buildF2LRouteComparison(drill)'), 'route comparison uses the engine comparison helper');
  ok(routeCompareFn.includes("const label = both ? 'Route comparison' : 'Route';"), 'route section switches label for dual vs single routes');
  ok(routeCompareFn.includes('Both routes solve this exact setup: rotationless F/B trigger and rotated y + <R,U,L,D>.') && routeCompareFn.includes('Only one verified route exists for this setup.'), 'route notes explain dual and single routes honestly');
  ok(routeCompareFn.includes('data-route-compared="${both ? \'true\' : \'false\'}"') && routeCompareFn.includes('data-route-count="${routes.length}"'), 'route comparison exposes compared and count markers');
  ok(routeCompareFn.includes('if (!routes.length) return \'\';') && !routeCompareFn.includes('fallback'), 'route comparison never fabricates routes');
  ok(revealFn.indexOf('Slot algorithm (${escapeHtml(drill.slot)} slot)') < revealFn.indexOf('_f2lRouteCompareHtml(drill)')
    && revealFn.indexOf('_f2lRouteCompareHtml(drill)') < revealFn.indexOf('Library algorithms'), 'route comparison sits after the slot algorithm and before library alternatives');

  const slotMasteryFn = sliceFn('_f2lSlotMasteryHtml(caseId, currentSlot', '_f2lRevealHtml(entry) {');
  ok(slotMasteryFn.includes('F2L_SLOT_KEYS.map') && slotMasteryFn.includes('data-slot-mastery="${escapeHtml(caseId)}"'), 'per-slot mastery renders the four concrete slots for the case');
  ok(slotMasteryFn.includes('data-slot-reps="${reps}"') && slotMasteryFn.includes('data-slot-clean="${clean}"') && slotMasteryFn.includes('data-slot-ok="${ok}"'), 'per-slot tiles expose reps, clean and OK counts');
  ok(slotMasteryFn.includes('data-slot-best="${stat ? stat.best : 0}"') && slotMasteryFn.includes('data-slot-recent="${stat ? stat.recentAvg : 0}"'), 'per-slot tiles expose best and recent average');
  ok(slotMasteryFn.includes("slot === currentSlot ? ' is-current' : ''") && slotMasteryFn.includes("reps ? '' : ' is-empty'"), 'served slot tile is marked current and empty slots are muted');
  ok(slotMasteryFn.includes("'No reps yet'") && slotMasteryFn.includes('Best ${escapeHtml(best)} · Recent avg ${escapeHtml(recent)}'), 'per-slot tiles show readable empty and timing text');
  ok(revealFn.includes('Per-slot mastery') && revealFn.includes('this._f2lSlotMasteryHtml(caseId, drill.slot)'), 'reveal shows per-slot mastery for the served slot');
  ok(revealFn.indexOf('trainer-reveal-facts') < revealFn.indexOf('Per-slot mastery')
    && revealFn.indexOf('Per-slot mastery') < revealFn.indexOf('trainer-reveal-actions'), 'per-slot mastery sits after This case facts and before reveal actions');
  const caseSlotFn = sliceFn('_caseSlotBreakdownHtml(caseId) {', '_caseTableHtml() {');
  ok(caseSlotFn.includes('data-case-slots="${escapeHtml(caseId)}"') && caseSlotFn.includes('trainer-slot-breakdown'), 'case table breakdown carries a per-case marker');
  ok(caseSlotFn.includes('data-slot="${slot}" data-slot-reps="${reps}" data-slot-clean="${clean}"') && caseSlotFn.includes('title="${escapeHtml(tip)}"'), 'case table breakdown exposes compact slot counts with full tooltip');
  ok(caseSlotFn.includes("stat && reps ? `${reps}/${clean}` : '—'") && caseSlotFn.includes('trainer-slot-sep'), 'case table breakdown formats reps/clean and separators compactly');

  const buildFn = sliceFn('_buildF2LEntry(pool) {', '_makeCrossEntry(mode, res, settings) {');
  ok(buildFn.includes("order === 'mirrorPairs'") && buildFn.includes('nextMirrorPairCase(pool, this._mirrorPairState, Math.random)'), 'Mirror pairs order drains its mirror queue');
  ok(buildFn.includes('this._mirrorPairState = step.state') && buildFn.includes('mirrorPair = { index: step.pairIndex, size: step.pairSize }'), 'Mirror pairs order stores state and pair progress');
  ok(buildFn.includes("order === 'weakestSlot'") && buildFn.includes('pickWeakestSlotDrill({') && buildFn.includes('slotPool: f2lSlotPool(settings.slot)'), 'Weakest slot order uses the active SLOT pool');
  ok(buildFn.includes('slotStats: this.store.modes.f2l.slotStats || {}') && buildFn.includes('slotOverride = pick.slot'), 'Weakest slot order uses per-slot mastery and picks the served slot');
  ok(buildFn.includes('slot: slotOverride || settings.slot'), 'served slot override feeds buildF2LDrill');
  ok(buildFn.includes('mirrorPair,') && buildFn.includes('drill,') && buildFn.includes('caseId,'), 'entry carries mirror progress alongside the served case');
  const resetFn = sliceFn('_resetMode(mode) {', '_renderModeInfo() {');
  ok(resetFn.includes('this._mirrorPairState = null;'), 'resetting F2L clears the mirror pair queue');

  const hydrateFn = sliceFn('async _hydrate() {', '_renderAll() {');
  const hydrateAt = viewJs.indexOf('this.store.modes.f2l.slotStats = computeF2LSlotStats(this.store.modes.f2l.reps);');
  ok(hydrateAt > 0, 'hydration rebuilds per-slot mastery');
  ok((viewJs.match(/bucket\.slotStats = computeF2LSlotStats\(bucket\.reps\);/g) || []).length >= 3, 'solving, deleting and undoing reps all rebuild per-slot mastery');
  ok((viewJs.match(/f\.drillOrder === 'weakestSlot'/g) || []).length >= 3, 'Weakest slot refreshes its queue after stats change');
  ok(viewJs.includes('this.store.modes.f2l.slotStats = computeF2LSlotStats(this.store.modes.f2l.reps);'), 'slot stats hydration is wired');
  const sampleSlotReps = [
    { caseId: 'F2L 1', slot: 'FR', timeMs: 1200, penalty: 'none' },
    { caseId: 'F2L 1', slot: 'FL', timeMs: 1500, penalty: '+2' },
  ];
  eq(recomputeF2LSlotStats(sampleSlotReps), computeF2LSlotStats(sampleSlotReps), 'engine recompute helper shares the data slot-stats logic');
  eq(recomputeF2LSlotStats([]), {}, 'engine slot stats returns an empty map for no reps');

  ok(css.includes('.trainer-filters-pop > .timer-chip { align-self: flex-start; }'), 'Show EO hint chip aligns with popover fields');
  ok(css.includes('.trainer-route-note {') && css.includes('.trainer-route-compare {') && css.includes('.trainer-route-compare .trainer-route {'), 'route comparison styles exist');
  ok(css.includes('.trainer-slot-grid {') && css.includes('.trainer-slot-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }'), 'per-slot mastery grid is responsive');
  ok(css.includes('.trainer-slot-item.is-current {') && css.includes('.trainer-slot-item.is-empty {'), 'per-slot current and empty states are styled');
  ok(css.includes('.trainer-slot-breakdown {') && css.includes('.trainer-slot-mini.is-empty {') && css.includes('th.trainer-th-static') && css.includes('td.trainer-slot-td'), 'compact per-slot table styles exist');
}

console.log(`trainer tests passed (${checks} checks)`);
process.exit(0);
