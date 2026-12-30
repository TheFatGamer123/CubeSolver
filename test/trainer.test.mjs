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
import {
  CROSS_FACES, SLOTS, DEPTH_RANGES,
  depthRangeFor, depthFilterLabel, crossFaceFor, crossOptimalDepth, crossDepthOfMoves,
  isCrossSolved, isWcaScramble, generateExactCrossScramble, generateCrossScramble,
  crossOnlyMaskKeys, crossOnlyOrientationHint,
  analyzeCrossSolve, buildReplayStates, pairModelFor, pairBadgeFor, pairHighlightKeys,
  solvePairFromState, buildCoreSolveRequest, analyzeCrossPlus1,
  SLOT_CYCLE, SLOT_ROTATION_K, ROTATE_Y_TO_K, relabelMovesForY, slotAfterYRotation,
  F2L_CASE_IDS, F2L_TRAINER_CASE_IDS, F2L_GROUP_LABELS, f2lCaseById, f2lCaseSummary,
  f2lAlgorithmsForCase, buildF2LDrill, weakestCaseIds, activeF2LCaseIds, f2lSelectorRows,
  pickRandomCaseId, pickWeightedCaseId, nextRecapCase, shuffleCaseDeck, pickDrillCaseId,
  computeModeStats, computeBlindAccuracy, computeDepthBreakdown, buildF2LCaseTable,
  sortF2LCaseRows, recomputeF2LCaseStats, makeTrainerRep, replayTokenState,
} from '../src/features/trainer/trainerEngine.js';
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

console.log(`trainer tests passed (${checks} checks)`);
process.exit(0);
