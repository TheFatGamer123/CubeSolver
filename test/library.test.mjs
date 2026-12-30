// Library data + helper checks:
//  - catalogue shape (119 cases, groups, curated metadata on every algorithm)
//  - every algorithm solves its own inverse (follow-along always ends solved)
//  - every curated algorithm solves the canonical reference case (AUF tolerant)
//  - static SVG icons: OLL with side strips, F2L with blacked-out non-pair stickers
//  - search, progress sanitising and case-state helpers
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Cube, parseAlg, invertAlg, invertMove, centersReturnHome, FACE_ORDER, FACE_START, CORNER_FACELETS, EDGE_FACELETS,
  ALL_MOVES, ROTATION_MOVES,
} from '../src/core/cubeState.js';
import { OLL_CASES, PLL_CASES, F2L_SIGNATURES } from '../src/algs/data.js';
import {
  LIBRARY_STAGES, LIBRARY_TOTAL_CASES, caseAlgorithms, primaryAlgorithm,
  caseMatchesQuery, compactQuery, normalizeQuery, caseLabel,
} from '../src/features/algorithms/data/index.js';
import { OLL_NICKNAMES, ollNickname } from '../src/features/algorithms/ollNicknames.js';
import { PLL_CUES, pllCue } from '../src/features/algorithms/pllCues.js';
import { libraryLookup, caseDisplay, renderCaseModal } from '../src/app/library.js';
import {
  buildAlgorithmStates, caseStartCube, f2lTargetFacelets, f2lFaceletRoles, pllSideStrips,
  F2L_TARGET_CUBIE_KEYS, F2L_SLOTS, f2lSlotCubieKeys, f2lSlotPieces, f2lSlotSolved,
  f2lTargetFaceletsForSlot, f2lFaceletRolesForSlot,
  LIBRARY_COLORS, LIBRARY_COLOR_NAMES, PLL_CANONICAL_STATES, canonicalPllCube, pllArrows,
  PLL_POINTS, PLL_GRID_POINTS, pllGridPoint,
} from '../src/features/algorithms/caseState.js';
import {
  F2L_SLOT_INFO, F2L_SLOT_SYMMETRY, EO_PILL_TEXT, normalizeSlot, resolveSymmetry,
  transformMoveDetailed, transformMove, transformAlgDetailed, transformAlg, transformAlgForSlotDetailed,
  transformAlgForSlot, isOuterBMove, algContainsB, resolveSlotAlg,
  orientationFromCube, classifyF2LEO, f2lEOForAlg, canonicalFrEO,
  analyzeMoveSequence, isRotationlessAlg, eoPillText, extractSetupRotations, liveF2LEO, liveEoPillState,
} from '../src/features/algorithms/f2lTools.js';
import {
  CaseSvgIcon, clearCaseIconCache, pllOverlayModel, PLL_LEGEND_ROWS, pllLegendSwatch,
} from '../src/components/CaseSvgIcon.js';
import { CaseCard } from '../src/components/CaseCard.js';
import { escapeHtml } from '../src/features/algorithms/util.js';
import { sanitizeLibraryProgress, emptyLibraryProgress } from '../src/core/storage.js';

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}

const SOLVED = FACE_ORDER.map((f) => f.repeat(9)).join('');
const AUF = ['', 'U', "U'", 'U2'];

// ------------------------------------------------------------------ catalogue
eq(LIBRARY_TOTAL_CASES, 119, 'total cases');
const stageByKey = Object.fromEntries(LIBRARY_STAGES.map((s) => [s.key, s]));
eq(Object.keys(stageByKey), ['f2l', 'oll', 'pll'], 'stage keys');
eq(stageByKey.f2l.cases.length, 41, 'F2L count');
eq(stageByKey.oll.cases.length, 57, 'OLL count');
eq(stageByKey.pll.cases.length, 21, 'PLL count');

eq(stageByKey.f2l.groups.map((g) => g.label), ['Basic Inserts', 'Same Color Top', 'Opposite Color Top', 'Trapped Corner', 'Trapped Edge'], 'F2L group order');
eq(stageByKey.oll.groups.map((g) => g.label), [
  'Cross (OCLL)', 'Dot', 'Line', 'L-Shape', 'T-Shape', 'C-Shape', 'W-Shape', 'P-Shape',
  'Awkward', 'Square', 'Lightning', 'Fish', 'Knight Move', 'Corners Oriented',
], 'OLL group order');
eq(stageByKey.pll.groups.map((g) => g.label), ['Edges Only', 'Adjacent Swap', 'Diagonal Swap', 'G-Perms'], 'PLL group order');

const f2lCounts = Object.fromEntries(stageByKey.f2l.groups.map((g) => [g.label, stageByKey.f2l.cases.filter((c) => c.group === g.label).length]));
eq(f2lCounts, { 'Basic Inserts': 4, 'Same Color Top': 6, 'Opposite Color Top': 14, 'Trapped Corner': 10, 'Trapped Edge': 7 }, 'F2L group counts');
const ollCounts = Object.fromEntries(stageByKey.oll.groups.map((g) => [g.label, stageByKey.oll.cases.filter((c) => c.group === g.label).length]));
eq(ollCounts, {
  'Cross (OCLL)': 7, Dot: 8, Line: 4, 'L-Shape': 6, 'T-Shape': 2, 'C-Shape': 2, 'W-Shape': 2,
  'P-Shape': 4, Awkward: 4, Square: 2, Lightning: 6, Fish: 4, 'Knight Move': 4, 'Corners Oriented': 2,
}, 'OLL group counts');
const pllCounts = Object.fromEntries(stageByKey.pll.groups.map((g) => [g.label, stageByKey.pll.cases.filter((c) => c.group === g.label).length]));
eq(pllCounts, { 'Edges Only': 4, 'Adjacent Swap': 8, 'Diagonal Swap': 5, 'G-Perms': 4 }, 'PLL group counts');

// Ids and numbers.
for (const stage of LIBRARY_STAGES) {
  const ids = new Set();
  for (const item of stage.cases) {
    ok(typeof item.id === 'string' && item.id.length > 0, `${stage.key} id`);
    ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    ok(typeof item.name === 'string' && item.name.length > 0, `${item.id} name`);
    ok(stage.groups.some((g) => g.label === item.group), `${item.id} group exists`);
    ok(typeof item.subgroup === 'string' && item.subgroup.length > 0, `${item.id} subgroup`);
    ok(typeof item.recognition === 'string' && item.recognition.length > 0, `${item.id} recognition`);
    ok(item.diagram && typeof item.diagram.type === 'string', `${item.id} diagram`);
    ok(Array.isArray(item.algs) && item.algs.length >= 1, `${item.id} algs`);
  }
}
eq(stageByKey.f2l.cases.map((c) => c.number), Array.from({ length: 41 }, (_, i) => i + 1), 'F2L numbering');
eq(stageByKey.oll.cases.map((c) => c.number), Array.from({ length: 57 }, (_, i) => i + 1), 'OLL numbering');
eq(stageByKey.pll.cases.map((c) => c.id), PLL_CASES.map((c) => c.id), 'PLL ids');

// Algorithms: metadata, ordering, triggers.
let totalAlgs = 0;
let algsWithTriggers = 0;
let altCount = 0;
for (const stage of LIBRARY_STAGES) {
  for (const item of stage.cases) {
    const tokensSeen = new Set();
    const list = caseAlgorithms(item);
    eq(list.length, item.algs.length, `${item.id} caseAlgorithms length`);
    item.algs.forEach((alg, index) => {
      totalAlgs++;
      const where = `${item.id} alg ${index}`;
      const tokens = parseAlg(alg.moves);
      ok(tokens.length > 0, `${where} parses`);
      const key = tokens.join(' ');
      ok(!tokensSeen.has(key), `${where} duplicate alg in case`);
      tokensSeen.add(key);
      eq(alg.moveCount, tokens.length, `${where} moveCount`);
      ok(Number.isInteger(alg.difficulty) && alg.difficulty >= 1 && alg.difficulty <= 5, `${where} difficulty 1-5`);
      ok(typeof alg.fingertricks === 'string' && alg.fingertricks.trim().length >= 12, `${where} fingertricks`);
      ok(Array.isArray(alg.pros) && alg.pros.length >= 1 && alg.pros.every((s) => typeof s === 'string' && s.trim()), `${where} pros`);
      ok(Array.isArray(alg.cons) && alg.cons.length >= 1 && alg.cons.every((s) => typeof s === 'string' && s.trim()), `${where} cons`);
      ok(Array.isArray(alg.triggers) && alg.triggers.every((s) => typeof s === 'string' && s.trim()), `${where} triggers array`);
      if (alg.triggers.length) algsWithTriggers++;
      if (index === 0) {
        eq(alg.recommended, true, `${where} recommended flag`);
        eq(alg.weight, 1000, `${where} recommended weight`);
        ok(!alg.label, `${where} recommended has no alt label`);
        eq(primaryAlgorithm(item).moves, alg.moves, `${item.id} primaryAlgorithm`);
      } else {
        altCount++;
        eq(alg.recommended, false, `${where} alt flag`);
        eq(alg.weight, 500 - (index - 1), `${where} alt weight`);
        ok(typeof alg.label === 'string' && alg.label.trim().length > 0, `${where} alt label`);
      }
      // Every algorithm starts from its own inverse and must end solved.
      const states = buildAlgorithmStates(alg.moves);
      eq(states.moves.length, tokens.length, `${where} state move count`);
      eq(states.states.length, tokens.length + 1, `${where} state count`);
      eq(states.states[0], states.startCube.toFacelets().join(''), `${where} first state matches start cube`);
      eq(states.states[states.states.length - 1], SOLVED, `${where} ends solved`);
      eq(states.solved, true, `${where} solved flag`);
    });
  }
}
eq(totalAlgs, 174, 'total curated algs');
eq(altCount, 55, 'total alternatives');
ok(algsWithTriggers >= 170, `triggers detected on most algorithms (${algsWithTriggers}/${totalAlgs})`);

// ------------------------------------------------------------------ correctness vs canonical reference cases
function f2lIntact(c) {
  for (let p = 4; p < 8; p++) if (c.cp[p] !== p || c.co[p] !== 0) return false;
  for (let p = 4; p < 12; p++) if (c.ep[p] !== p || c.eo[p] !== 0) return false;
  return true;
}
function llOriented(c) {
  for (let p = 0; p < 4; p++) {
    if (c.cp[p] > 3 || c.co[p] !== 0) return false;
    if (c.ep[p] > 3 || c.eo[p] !== 0) return false;
  }
  return true;
}
function topYellow(c) {
  const fl = c.toFacelets();
  for (let i = 0; i < 9; i++) if (fl[i] !== 'U') return false;
  return true;
}
function referenceStart(stageKey, id) {
  if (stageKey === 'f2l') {
    const n = Number(id.replace(/^F2L\s+/, ''));
    const c = F2L_SIGNATURES.find((x) => x.id === n);
    return new Cube().applyAlg(invertAlg(parseAlg(c.exampleNorm)));
  }
  const list = stageKey === 'oll' ? OLL_CASES : PLL_CASES;
  const c = list.find((x) => x.id === id);
  const best = [...c.algs].sort((a, b) => b.weight - a.weight)[0];
  return new Cube().applyAlg(invertAlg(parseAlg(best.moves)));
}
function solvesReference(stageKey, id, moves) {
  const start = referenceStart(stageKey, id);
  const alg = parseAlg(moves);
  const solvedAfter = (cube) => {
    if (stageKey === 'oll') return f2lIntact(cube) && llOriented(cube) && topYellow(cube);
    return cube.toFacelets().join('') === SOLVED;
  };
  if (stageKey === 'f2l') return solvedAfter(start.clone().applyAlg(alg));
  for (const pre of AUF) {
    for (const post of AUF) {
      const cube = start.clone();
      if (pre) cube.applyAlg(parseAlg(pre));
      cube.applyAlg(alg);
      if (post) cube.applyAlg(parseAlg(post));
      if (solvedAfter(cube)) return true;
    }
  }
  return false;
}
for (const stage of LIBRARY_STAGES) {
  for (const item of stage.cases) {
    for (const alg of item.algs) {
      ok(solvesReference(stage.key, item.id, alg.moves), `${item.id} alg "${alg.moves}" solves reference case`);
      ok(centersReturnHome(parseAlg(alg.moves)), `${item.id} alg "${alg.moves}" has no net cube rotation`);
    }
  }
}
// Custom-algorithm guard: whole-cube rotations must cancel out.
ok(!centersReturnHome(parseAlg("x R U R' U'")), 'net rotation detected on custom alg');
ok(!centersReturnHome(parseAlg('x')), 'single rotation detected');
ok(!centersReturnHome(parseAlg('M2')), 'single slice detected');
ok(centersReturnHome(parseAlg("x R U R' U' x'")), 'cancelled rotation accepted');
ok(centersReturnHome(parseAlg("R U R' U'")), 'plain custom alg accepted');

// ------------------------------------------------------------------ F2L target helpers
for (const item of stageByKey.f2l.cases) {
  const start = caseStartCube(item);
  ok(start, `${item.id} start cube`);
  const target = f2lTargetFacelets(start);
  eq(target.size, 5, `${item.id} target sticker set size (3 corner + 2 edge)`);
  const roles = f2lFaceletRoles(start);
  eq(roles.filter((r) => r === 'pair').length, 5, `${item.id} pair roles`);
  const crossStickers = roles.filter((r) => r === 'base').length;
  ok(crossStickers >= 6, `${item.id} centers + cross visible`);
  eq(roles.filter((r) => r === 'hidden').length, 54 - 5 - crossStickers, `${item.id} hidden roles`);
  // Target stickers belong to the DFR corner piece (4) and FR edge piece (8).
  for (const idx of target) {
    const cp = start.cp.findIndex((piece, p) => CORNER_FACELETS[p].includes(idx) && piece === 4);
    const ep = start.ep.findIndex((piece, p) => EDGE_FACELETS[p].includes(idx) && piece === 8);
    ok(cp >= 0 || ep >= 0, `${item.id} target sticker owned by pair`);
  }
  // The follow-along blackout keys must be exactly those two pieces (c4 + e8),
  // not the yellow URF corner c0.
  eq(F2L_TARGET_CUBIE_KEYS, ['c4', 'e8'], `${item.id} F2L target cubie keys`);
  for (const key of F2L_TARGET_CUBIE_KEYS) {
    const isCorner = key[0] === 'c';
    const piece = Number(key.slice(1));
    const homeFacelets = isCorner
      ? CORNER_FACELETS[start.cp.indexOf(piece)]
      : EDGE_FACELETS[start.ep.indexOf(piece)];
    ok(homeFacelets.length && homeFacelets.every((idx) => roles[idx] === 'pair'), `${item.id} ${key} stickers are pair role`);
  }
  const end = buildAlgorithmStates(primaryAlgorithm(item).moves).endCube;
  ok(end.cp[4] === 4 && end.ep[8] === 8, `${item.id} solved by inserting c4 + e8 into FR slot`);
}

// ------------------------------------------------------------------ F2L mastery helpers
{
  const f2lCases = stageByKey.f2l.cases;
  const SLOT_PIECES = {
    FR: { corner: 4, edge: 8 }, FL: { corner: 5, edge: 9 },
    BR: { corner: 7, edge: 11 }, BL: { corner: 6, edge: 10 },
  };

  // Slot helpers resolve the home corner/edge pair and target facelets for all four slots.
  eq(F2L_SLOTS, ['FR', 'FL', 'BR', 'BL'], 'F2L slots order');
  for (const slot of F2L_SLOTS) {
    eq(f2lSlotPieces(slot), { slot, ...SLOT_PIECES[slot] }, `${slot} slot pieces`);
    eq(f2lSlotCubieKeys(slot), [`c${SLOT_PIECES[slot].corner}`, `e${SLOT_PIECES[slot].edge}`], `${slot} slot cubie keys`);
    eq(normalizeSlot(slot.toLowerCase()), slot, `${slot} normalize case-insensitive`);
  }
  eq(normalizeSlot('XX'), null, 'unknown slot normalizes to null');
  for (const item of f2lCases) {
    for (const slot of F2L_SLOTS) {
      const base = primaryAlgorithm(item).moves;
      const resolved = slot === 'FR' ? { moves: parseAlg(base), alg: base } : resolveSlotAlg(item, slot, base);
      const start = new Cube().applyAlg(invertAlg(resolved.moves));
      const target = f2lTargetFaceletsForSlot(start, slot);
      const roles = f2lFaceletRolesForSlot(start, slot);
      eq(target.size, 5, `${item.id} ${slot} target facelets`);
      eq(roles.filter((role) => role === 'pair').length, 5, `${item.id} ${slot} pair roles`);
      ok(!f2lSlotSolved(start, slot), `${item.id} ${slot} starts unsolved`);
      ok(f2lSlotSolved(new Cube(), slot), `${slot} solved in solved cube`);
    }
    eq(f2lTargetFacelets(caseStartCube(item)).size, 5, `${item.id} FR target helper unchanged`);
    eq(f2lFaceletRoles(caseStartCube(item)).filter((role) => role === 'pair').length, 5, `${item.id} FR role helper unchanged`);
  }

  // EO rules: U, D and E layers across several holding orientations with
  // different active front/back centre colours. eo=0 versus eo=1 flips every
  // F2L edge; the expected good polarity depends on the active colour frame.
  const positions = [1, 5, 8, 10]; // UF (U), DF (D), FR (E), BL (E)
  const orientationCases = [
    { name: 'default', rotation: '', pieces: [8, 9, 10, 11], goodEo: 0, orient: { up: 'U', down: 'D', front: 'F', back: 'B' } },
    { name: 'y', rotation: 'y', pieces: [8, 9, 10, 11], goodEo: 1, orient: { up: 'U', down: 'D', front: 'R', back: 'L' } },
    { name: "y'", rotation: "y'", pieces: [8, 9, 10, 11], goodEo: 1, orient: { up: 'U', down: 'D', front: 'L', back: 'R' } },
    { name: 'x', rotation: 'x', pieces: [0, 2, 4, 6], goodEo: 0, orient: { up: 'F', down: 'B', front: 'D', back: 'U' } },
    { name: 'z', rotation: 'z', pieces: [1, 3, 5, 7], goodEo: 1, orient: { up: 'L', down: 'R', front: 'F', back: 'B' } },
  ];
  const makeEdgeState = (cfg, eoValue, overrides = null) => {
    const cube = new Cube();
    if (cfg.rotation) cube.applyAlg(parseAlg(cfg.rotation));
    const dummy = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((piece) => !cfg.pieces.includes(piece));
    cube.ep = Uint8Array.from(Array(12).fill(dummy));
    cube.eo = new Uint8Array(12).fill(0);
    positions.forEach((pos, i) => {
      cube.ep[pos] = cfg.pieces[i];
      cube.eo[pos] = overrides ? overrides[i] : eoValue;
    });
    return cube;
  };
  for (const cfg of orientationCases) {
    for (const eoValue of [0, 1]) {
      const cube = makeEdgeState(cfg, eoValue);
      const expectedGood = eoValue === cfg.goodEo;
      eq(orientationFromCube(cube), cfg.orient, `${cfg.name} active orientation colours`);
      const result = classifyF2LEO(cube);
      eq(result.orientation, cfg.orient, `${cfg.name} classifier orientation`);
      eq(result.edges.map((edge) => edge.layer), ['U', 'D', 'E', 'E'], `${cfg.name} eo=${eoValue} layers`);
      eq(result.edges.map((edge) => edge.piece), cfg.pieces, `${cfg.name} eo=${eoValue} F2L edge pieces`);
      eq(result.edges.map((edge) => edge.good), [expectedGood, expectedGood, expectedGood, expectedGood], `${cfg.name} eo=${eoValue} per-edge good`);
      eq(result.eo, expectedGood ? 'good' : 'bad', `${cfg.name} eo=${eoValue} verdict`);
      eq(result.goodCount, expectedGood ? 4 : 0, `${cfg.name} eo=${eoValue} good count`);
      eq(result.badCount, expectedGood ? 0 : 4, `${cfg.name} eo=${eoValue} bad count`);
    }
    // Individual mixed good/bad edges in the same state.
    const mixed = makeEdgeState(cfg, 0, [cfg.goodEo, 1 - cfg.goodEo, cfg.goodEo, 1 - cfg.goodEo]);
    const mixedResult = classifyF2LEO(mixed);
    eq(mixedResult.edges.map((edge) => edge.good), [true, false, true, false], `${cfg.name} mixed edge good flags`);
    eq(mixedResult.eo, 'bad', `${cfg.name} mixed verdict`);
    ok(mixedResult.goodCount === 2 && mixedResult.badCount === 2, `${cfg.name} mixed counts`);
  }
  // Explicit orientation override is honoured instead of the cube's centres.
  {
    const defaultCfg = orientationCases[0];
    const cube = makeEdgeState(defaultCfg, 0);
    eq(classifyF2LEO(cube).eo, 'good', 'default centres are good');
    eq(classifyF2LEO(cube, { front: 'R', back: 'L' }).eo, 'bad', 'explicit front/back override changes EO');
    eq(classifyF2LEO(cube, { front: 'R', back: 'L' }).edges.filter((edge) => edge.good).length, 0, 'override flips all F2L edges');
  }

  // EO is invariant under any <R, U, L, D> sequence on every F2L case state.
  const ruldSequences = [
    'R', 'U', "L'", 'D2', "R U R' U'", "L D L' D' R2 U2",
    "D' L2 U' R U R' L D", "R2 U2 R U' L2 D L' D2",
  ];
  let ruldChecks = 0;
  for (const item of f2lCases) {
    const start = buildAlgorithmStates(primaryAlgorithm(item).moves).startCube;
    const base = classifyF2LEO(start);
    for (const seq of ruldSequences) {
      const moved = classifyF2LEO(start.clone().applyAlg(parseAlg(seq)));
      eq(moved.eo, base.eo, `${item.id} EO invariant under ${seq}`);
      eq(moved.goodCount, base.goodCount, `${item.id} good count invariant under ${seq}`);
      eq(moved.badCount, base.badCount, `${item.id} bad count invariant under ${seq}`);
      eq(moved.edges.length, 4, `${item.id} still four F2L edges after ${seq}`);
      ruldChecks++;
    }
  }
  eq(ruldChecks, 41 * ruldSequences.length, 'RULD invariance covered every F2L case');

  // y / y' flips every U/D-layer F2L edge's EO and preserves E-layer EO.
  const scrambleStates = [
    "R U F2 D L' B R2 F' D2 L U2 B'",
    "F R U' B2 L D' R2 U F' D L2",
    "U R2 F D' L2 B U' R' F2 D B2",
    "L' F2 D R' U2 B L2 D' F R U'",
  ].map((seq) => ({ seq, cube: new Cube().applyAlg(parseAlg(seq)) }));
  let sawU = false;
  let sawD = false;
  let sawE = false;
  const checkYFlip = (cube, label) => {
    const before = classifyF2LEO(cube);
    for (const rotation of ['y', "y'"]) {
      const rotatedCube = cube.clone().applyAlg(parseAlg(rotation));
      const after = classifyF2LEO(rotatedCube);
      const beforeByPiece = new Map(before.edges.map((edge) => [edge.piece, edge]));
      eq(after.edges.length, 4, `${label} ${rotation} keeps four F2L edges`);
      for (const edge of after.edges) {
        const previous = beforeByPiece.get(edge.piece);
        ok(previous, `${label} ${rotation} piece ${edge.piece} tracked`);
        eq(edge.layer, previous.layer, `${label} ${rotation} piece ${edge.piece} layer unchanged`);
        if (edge.layer === 'E') eq(edge.good, previous.good, `${label} ${rotation} E edge preserved`);
        else ok(edge.good !== previous.good, `${label} ${rotation} U/D edge flipped`);
      }
      ok(after.orientation.front !== before.orientation.front && after.orientation.back !== before.orientation.back, `${label} ${rotation} changes active front/back colours`);
    }
  };
  for (const item of f2lCases) {
    const start = buildAlgorithmStates(primaryAlgorithm(item).moves).startCube;
    checkYFlip(start, item.id);
  }
  for (const sample of scrambleStates) {
    const layerSet = new Set(classifyF2LEO(sample.cube).edges.map((edge) => edge.layer));
    if (layerSet.has('U')) sawU = true;
    if (layerSet.has('D')) sawD = true;
    if (layerSet.has('E')) sawE = true;
    checkYFlip(sample.cube, `sample ${sample.seq}`);
  }
  ok(sawU && sawD && sawE, 'y/y flip checks cover U, D and E layers');

  // Move-sequence rotationless helper and setup/live EO pill helpers.
  ok(isRotationlessAlg("R U R' U' L D L' D'"), '<R,U,L,D> sequence is rotationless');
  ok(isRotationlessAlg("r U r' U' M2"), 'wide R/L and M slices count as rotationless');
  ok(!isRotationlessAlg("F R U R' U' F'"), 'F move is not rotationless');
  ok(!isRotationlessAlg("B L U L' B'"), 'B move is not rotationless');
  ok(!isRotationlessAlg("R U R' U' y L' U' L"), 'y rotation is not rotationless');
  ok(!isRotationlessAlg(''), 'empty sequence is not rotationless');
  const mixedSeq = analyzeMoveSequence("R U F y r M'");
  eq(mixedSeq.rotationless, false, 'mixed sequence rotationless false');
  ok(mixedSeq.usesFB && mixedSeq.usesRotation && mixedSeq.usesY && mixedSeq.usesWide && mixedSeq.usesSlice, 'sequence analysis flags move families');
  eq(analyzeMoveSequence('R U L D').strictRULD, true, 'strict RULD helper');
  eq(analyzeMoveSequence("r U r'").strictRULD, false, 'wide move not strict RULD');
  eq(analyzeMoveSequence('F').usesFB, true, 'F flagged as FB family');
  eq(extractSetupRotations("y' U R' U R U' R' U' R"), ["y'"], 'leading setup rotation extracted');
  eq(extractSetupRotations("x y R U"), ['x', 'y'], 'multiple leading rotations extracted');
  eq(extractSetupRotations("U R U' R'"), [], 'no setup rotation returns empty');
  eq(eoPillText('good'), EO_PILL_TEXT.good, 'good pill text helper');
  eq(eoPillText('bad'), EO_PILL_TEXT.bad, 'bad pill text helper');
  eq(EO_PILL_TEXT, { good: 'Good EO · rotationless', bad: 'Bad EO · rotate or F/B' }, 'pill strings exact');
  {
    const item13 = f2lCases.find((c) => c.id === 'F2L 13');
    const start = buildAlgorithmStates(primaryAlgorithm(item13).moves).startCube;
    eq(classifyF2LEO(start).eo, 'bad', 'F2L 13 start canonical bad EO');
    eq(liveF2LEO(start, ['y']).eo, 'good', 'F2L 13 y setup makes EO good');
    eq(liveF2LEO(start, ["y'"]).eo, 'good', 'F2L 13 y-prime setup makes EO good');
    eq(liveF2LEO(start, ['y', "y'"]).eo, 'bad', 'F2L 13 y y-prime setup returns bad EO');
    const pill = liveEoPillState(start, ['y']);
    eq(pill.eo, 'good', 'liveEoPillState verdict');
    eq(pill.text, EO_PILL_TEXT.good, 'liveEoPillState good label');
    eq(liveEoPillState(start, []).text, EO_PILL_TEXT.bad, 'liveEoPillState canonical bad label');
  }

  // Explicit move-map contracts for all four symmetries.
  const moveMapChecks = [
    ['M_LR', {
      R: "L'", "R'": 'L', R2: 'L2', L: "R'", "L'": 'R', L2: 'R2',
      U: "U'", "U'": 'U', D: "D'", F: "F'", B: "B'", y: "y'",
      r: "l'", "r'": 'l', r2: 'l2', l: "r'", f: "f'", b: "b'",
      M: 'M', "M'": "M'", Rw: "l'", "Rw'": 'l', "Rw2": 'l2',
    }],
    ['M_FB', {
      F: "B'", "F'": 'B', F2: 'B2', B: "F'", "B'": 'F', B2: 'F2',
      R: "R'", "R'": 'R', L: "L'", U: "U'", D: "D'", y: "y'",
      r: "r'", "r'": 'r', l: "l'", l2: 'l2', M: "M'", "M'": 'M',
    }],
    ['y2', {
      R: 'L', "R'": "L'", R2: 'L2', L: 'R', "L'": "R'", F: 'B', "F'": "B'", F2: 'B2',
      U: 'U', D: 'D', y: 'y', r: 'l', "r'": "l'", f: 'b', "f'": "b'", M: "M'", "M'": 'M',
    }],
    ['diag', {
      R: "F'", "R'": 'F', R2: 'F2', F: "R'", "F'": 'R', L: "B'", "L'": 'B', L2: 'B2',
      B: "L'", "B'": 'L', U: "U'", D: "D'", y: "y'", r: "f'", "r'": 'f',
    }],
  ];
  for (const [symmetry, cases] of moveMapChecks) {
    for (const [token, expected] of Object.entries(cases)) {
      const result = transformMoveDetailed(token, symmetry);
      ok(result.ok, `${symmetry} ${token} supported`);
      eq(result.move, expected, `${symmetry} maps ${token}`);
      eq(transformMove(token, symmetry), expected, `${symmetry} transformMove ${token}`);
    }
  }
  for (const token of ['R', "R'", 'R2', 'r', "r'", 'M', "M'", 'x', "y'", 'Rw', "Rw'"]) {
    eq(transformMoveDetailed(token, 'identity').move, token.startsWith('Rw') ? token.replace('Rw', 'r') : token, `identity preserves ${token}`);
  }
  eq(resolveSymmetry('m_lr').key, 'M_LR', 'symmetry alias resolves');
  eq(resolveSymmetry('unknown').valid, false, 'unknown symmetry invalid');
  eq(transformAlgForSlot('R U', 'FL'), "L' U'", 'slot transform FR->FL basic');
  eq(transformAlgForSlot('R U', 'BR'), "R' U'", 'slot transform FR->BR basic');
  eq(transformAlgForSlot('R U', 'BL'), 'L U', 'slot transform FR->BL basic');
  eq(transformAlgForSlot('R U', 'FR'), 'R U', 'slot transform FR identity');
  {
    const transformed = transformAlgForSlotDetailed("Rw U M' y r' x", 'FL');
    ok(transformed.ok, 'whole-line wide/slice/rotation transform succeeds');
    eq(transformed.alg, "l' U' M' y' l x", 'whole-line wide/slice/rotation transform result');
    parseAlg(transformed.alg); // must be valid notation
    const bad = transformAlgDetailed('R Foo U', 'M_LR');
    eq(bad.ok, false, 'unsupported token marks result not ok');
    eq(bad.skipped, ['Foo'], 'unsupported token is skipped and listed');
    eq(bad.alg, "L' U'", 'valid tokens still transform around skipped token');
    parseAlg(bad.alg);
    eq(transformMoveDetailed('Foo', 'M_LR').reason, 'unsupported-token', 'unsupported token reason');
    eq(transformMove('Foo', 'M_LR'), null, 'transformMove returns null for unsupported token');
    eq(transformMoveDetailed('R', 'bogus').reason, 'unknown-symmetry', 'unknown symmetry reason');
    const badSlot = transformAlgForSlotDetailed('R U', 'XX');
    eq(badSlot.ok, false, 'unknown slot returns not ok');
    eq(badSlot.alg, '', 'unknown slot emits no invalid notation');
  }
  ok(algContainsB("U B U'"), 'algContainsB detects B');
  ok(algContainsB("R B' U"), 'algContainsB detects B prime');
  ok(algContainsB('R B2 U'), 'algContainsB detects B2');
  ok(!algContainsB("r U r' R U R'"), 'algContainsB ignores wide r');
  ok(!algContainsB("R U R' U'"), 'algContainsB false without B');
  ok(isOuterBMove("B'") && !isOuterBMove('b') && !isOuterBMove('Bw'), 'outer B check');

  // Canonical EO metadata matches the simulator state for every case; mirror
  // closure, exact pair/self counts, and the expected good/bad split.
  const f2lById = new Map(f2lCases.map((item) => [item.id, item]));
  const goodIds = [];
  const badIds = [];
  const mirrorPairs = new Set();
  const selfSymmetric = [];
  for (const item of f2lCases) {
    const primary = primaryAlgorithm(item).moves;
    const start = new Cube().applyAlg(invertAlg(parseAlg(primary)));
    const expected = classifyF2LEO(start).eo;
    eq(item.eo, expected, `${item.id} canonical eo matches simulator`);
    eq(f2lEOForAlg(primary).eo, expected, `${item.id} f2lEOForAlg matches simulator`);
    eq(canonicalFrEO(primary), expected, `${item.id} canonicalFrEO matches simulator`);
    eq(caseStartCube(item).toFacelets().join(''), start.toFacelets().join(''), `${item.id} caseStartCube matches inverse`);
    if (expected === 'good') goodIds.push(item.id); else badIds.push(item.id);
    ok(item.slotAlgs && typeof item.slotAlgs === 'object' && !Array.isArray(item.slotAlgs), `${item.id} slotAlgs hook object`);
    ok(typeof item.mirrorOf === 'string' && f2lById.has(item.mirrorOf), `${item.id} mirrorOf points to an F2L case`);
    const mate = f2lById.get(item.mirrorOf);
    eq(mate.mirrorOf, item.id, `${item.id} mirrorOf is involutive`);
    if (mate.id === item.id) selfSymmetric.push(item.id);
    else mirrorPairs.add([item.id, mate.id].sort().join('|'));
  }
  eq(goodIds, [
    'F2L 1', 'F2L 4', 'F2L 5', 'F2L 7', 'F2L 10', 'F2L 12', 'F2L 14', 'F2L 15', 'F2L 17', 'F2L 19',
    'F2L 21', 'F2L 23', 'F2L 25', 'F2L 27', 'F2L 30', 'F2L 32', 'F2L 33', 'F2L 34', 'F2L 38', 'F2L 39',
  ], '20 good EO F2L cases');
  eq(badIds, [
    'F2L 2', 'F2L 3', 'F2L 6', 'F2L 8', 'F2L 9', 'F2L 11', 'F2L 13', 'F2L 16', 'F2L 18', 'F2L 20',
    'F2L 22', 'F2L 24', 'F2L 26', 'F2L 28', 'F2L 29', 'F2L 31', 'F2L 35', 'F2L 36', 'F2L 37', 'F2L 40', 'F2L 41',
  ], '21 bad EO F2L cases');
  eq(goodIds.length + badIds.length, 41, 'EO split covers all F2L cases');
  eq(mirrorPairs.size, 19, 'exactly 19 mirror pairs');
  eq(selfSymmetric, ['F2L 31', 'F2L 32', 'F2L 37'], 'exactly three self-symmetric cases');
  eq(mirrorPairs.size * 2 + selfSymmetric.length, 41, 'mirror groups cover all 41 cases');
  ok(mirrorPairs.has(['F2L 1', 'F2L 2'].sort().join('|')) && mirrorPairs.has(['F2L 40', 'F2L 41'].sort().join('|')), 'mirror pair samples present');

  // All 41 x 3 auto-generated FL/BR/BL algorithms solve the intended slot from
  // the inverse state without disturbing the cross or the other three slots.
  let generatedSlotCount = 0;
  const bFlaggedBySlot = { FL: [], BR: [], BL: [] };
  for (const item of f2lCases) {
    const base = primaryAlgorithm(item).moves;
    for (const slot of ['FL', 'BR', 'BL']) {
      const resolved = resolveSlotAlg(item, slot, base);
      ok(resolved.ok, `${item.id} ${slot} auto transform ok`);
      eq(resolved.source, 'transform', `${item.id} ${slot} transform source`);
      eq(resolved.symmetry, F2L_SLOT_SYMMETRY[slot], `${item.id} ${slot} symmetry`);
      eq(resolved.alg, transformAlgForSlot(base, slot), `${item.id} ${slot} matches transformAlgForSlot`);
      eq(resolved.skipped, [], `${item.id} ${slot} no skipped tokens`);
      parseAlg(resolved.alg);
      const start = new Cube().applyAlg(invertAlg(resolved.moves));
      for (let edgePos = 4; edgePos <= 7; edgePos++) {
        ok(start.ep[edgePos] === edgePos && start.eo[edgePos] === 0, `${item.id} ${slot} inverse state keeps cross edge ${edgePos}`);
      }
      for (const otherSlot of F2L_SLOTS) {
        if (otherSlot === slot) continue;
        ok(f2lSlotSolved(start, otherSlot), `${item.id} ${slot} inverse state keeps ${otherSlot} solved`);
      }
      ok(!f2lSlotSolved(start, slot), `${item.id} ${slot} inverse state leaves target slot unsolved`);
      const end = start.clone().applyAlg(resolved.moves);
      eq(end.toFacelets().join(''), SOLVED, `${item.id} ${slot} valid auto-mirrored alg ends solved`);
      const key = `${slot}:${item.id}`;
      ok(start.cp[SLOT_PIECES[slot].corner] !== SLOT_PIECES[slot].corner || start.co[SLOT_PIECES[slot].corner] !== 0
        || start.ep[SLOT_PIECES[slot].edge] !== SLOT_PIECES[slot].edge || start.eo[SLOT_PIECES[slot].edge] !== 0, `${key} target slot state is genuinely scrambled`);
      eq(resolved.containsB, algContainsB(resolved.alg), `${item.id} ${slot} containsB flag`);
      eq(resolved.bMoveFlag, Boolean(resolved.autoMirrored && resolved.ok && resolved.containsB), `${item.id} ${slot} bMoveFlag rule`);
      if (resolved.bMoveFlag) bFlaggedBySlot[slot].push(item.id);
      generatedSlotCount++;
    }
  }
  eq(generatedSlotCount, 123, 'all 41x3 auto-mirrored slot algorithms checked');
  const expectedBIds = ['F2L 2', 'F2L 3', 'F2L 9', 'F2L 11', 'F2L 13', 'F2L 16', 'F2L 18', 'F2L 20', 'F2L 24', 'F2L 25', 'F2L 26', 'F2L 28', 'F2L 29', 'F2L 31', 'F2L 35', 'F2L 36', 'F2L 37'];
  eq(bFlaggedBySlot.FL, [], 'no FL auto-mirrors contain outer B moves');
  eq(bFlaggedBySlot.BR, expectedBIds, 'BR auto-mirrors containing B moves flagged');
  eq(bFlaggedBySlot.BL, expectedBIds, 'BL auto-mirrors containing B moves flagged');

  // slotAlgs override precedence when populated, with graceful fallback.
  {
    const baseItem = f2lCases[0];
    const base = primaryAlgorithm(baseItem).moves;
    const item = { ...baseItem, slotAlgs: { FL: "L U L'", BR: '   ', BL: 'R U R2' } };
    const fl = resolveSlotAlg(item, 'FL', base);
    eq(fl.source, 'override', 'slotAlgs override wins for FL');
    eq(fl.alg, "L U L'", 'slotAlgs override notation used');
    eq(fl.autoMirrored, false, 'override is not auto-mirrored');
    eq(fl.bMoveFlag, false, 'override not flagged as mirror B move');
    eq(fl.containsB, false, 'override containsB computed from override');
    const br = resolveSlotAlg(item, 'BR', base);
    eq(br.source, 'transform', 'blank override falls back to transform');
    eq(br.alg, transformAlgForSlot(base, 'BR'), 'blank override falls back to verified transform');
    const bl = resolveSlotAlg(item, 'BL', base);
    eq(bl.source, 'override', 'valid BL override wins');
    eq(bl.alg, 'R U R2', 'BL override notation used');
    const fr = resolveSlotAlg(item, 'FR', base);
    eq(fr.source, 'original', 'FR uses original base line');
    eq(fr.alg, base, 'FR original notation unchanged');
    const invalid = resolveSlotAlg({ slotAlgs: { FL: 'NotAMove' } }, 'FL', base);
    eq(invalid.source, 'transform', 'unparseable override falls back to transform');
    eq(invalid.alg, transformAlgForSlot(base, 'FL'), 'fallback notation is the verified transform');
    const withB = resolveSlotAlg({ slotAlgs: { FL: "B U L'" } }, 'FL', base);
    eq(withB.containsB, true, 'override containsB detects B');
    eq(withB.source, 'override', 'override with B still wins');
  }
}

// ------------------------------------------------------------------ icons (static SVG)
clearCaseIconCache();
const yellow = (svg) => (svg.match(/fill="#F4CB1B"/g) || []).length;
const ollTopCount = (cube) => cube.toFacelets().slice(0, 9).filter((c) => c === 'U').length;
for (const item of stageByKey.oll.cases) {
  const svg = CaseSvgIcon('oll', item);
  ok(svg.startsWith('<svg') && svg.includes('case-svg-oll'), `${item.id} OLL svg`);
  ok(!svg.includes('<canvas'), `${item.id} no canvas`);
  const start = caseStartCube(item);
  const facelets = start.toFacelets();
  const strips = pllSideStrips(facelets);
  const sideYellow = [...strips.top, ...strips.right, ...strips.bottom, ...strips.left].filter((c) => c === 'U').length;
  eq(yellow(svg), ollTopCount(start) + sideYellow, `${item.id} icon yellow count includes side stickers`);
  // 9 top cells + 12 side strip cells + 1 backing rect = 22 rects.
  eq((svg.match(/<rect /g) || []).length, 22, `${item.id} icon cell count`);
}
for (const item of stageByKey.pll.cases) {
  // Default mode is Blocks: side stickers + derived outlines, no arrows.
  const svg = CaseSvgIcon('pll', item);
  ok(svg.startsWith('<svg') && svg.includes('case-svg-pll'), `${item.id} PLL svg`);
  ok(svg.includes('data-pll-mode="blocks"'), `${item.id} PLL defaults to blocks mode`);
  ok(!svg.includes('pll-arrows'), `${item.id} blocks mode has no arrows`);
  ok(!svg.includes('<marker '), `${item.id} blocks mode has no arrow marker`);
  ok(svg.includes('pll-side-strip'), `${item.id} side stickers rendered`);
  eq((svg.match(/class="pll-side-strip"/g) || []).length, 12, `${item.id} 12 outer side strips`);
  ok(svg.includes('class="pll-top-cell is-muted"'), `${item.id} top cells muted in blocks mode`);
  ok(svg.includes('stroke-width="0.9"'), `${item.id} crisp top cell border`);
  ok(!svg.includes('#3ECF8E'), `${item.id} PLL icon uses no mint`);
  // Thickened side strips: outer edge 13, inner ~19.4 / 76.6.
  const strip = svg.match(/<rect class="pll-side-strip"[^>]*x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
  ok(strip, `${item.id} strip rect present`);
  const dims = strip.slice(1).map(Number);
  ok(dims[0] >= 12.9 && dims[1] >= 12.9, `${item.id} strip starts at outer edge`);
  ok(Math.abs(dims[2] - 6.4) < 0.01 || Math.abs(dims[3] - 6.4) < 0.01, `${item.id} strip thickened to 6.4`);
  // Every PLL except E has at least one block or headlight pair; E has none.
  if (item.id === 'E') {
    ok(!svg.includes('class="pll-blocks"') && !svg.includes('class="pll-headlights"'), 'E has no block or headlight overlay');
  } else {
    ok(svg.includes('class="pll-blocks"') || svg.includes('class="pll-headlights"'), `${item.id} overlay cues rendered`);
  }

  // Arrows mode keeps the classic bright cells + crisp charcoal arrows.
  const arrowsSvg = CaseSvgIcon('pll', item, { pllMode: 'arrows' });
  ok(arrowsSvg.includes('data-pll-mode="arrows"'), `${item.id} arrows mode attr`);
  ok(arrowsSvg.includes('pll-arrows'), `${item.id} arrows rendered`);
  ok(!arrowsSvg.includes('class="pll-blocks"') && !arrowsSvg.includes('class="pll-headlights"'), `${item.id} arrows mode has no block outlines`);
  ok(!arrowsSvg.includes('pll-top-cell is-muted'), `${item.id} arrows mode keeps full-strength top cells`);
  eq((arrowsSvg.match(/<marker /g) || []).length, 1, `${item.id} single arrow marker`);
  ok(arrowsSvg.includes('orient="auto-start-reverse"'), `${item.id} marker flips for double heads`);
  ok(arrowsSvg.includes('markerUnits="userSpaceOnUse"'), `${item.id} marker scales with viewBox`);
  ok(arrowsSvg.includes('refX="10"'), `${item.id} marker tip aligns with path end`);
  ok(arrowsSvg.includes('fill="#111315"'), `${item.id} charcoal arrowheads`);
  ok(arrowsSvg.includes('stroke="#111315"'), `${item.id} charcoal arrow shafts`);
  ok(arrowsSvg.includes('stroke-linecap="round"'), `${item.id} rounded arrow strokes`);

  // Both mode: derived outlines + thinner, 55%-opacity arrows.
  const bothSvg = CaseSvgIcon('pll', item, { pllMode: 'both' });
  ok(bothSvg.includes('data-pll-mode="both"'), `${item.id} both mode attr`);
  ok(bothSvg.includes('pll-arrows is-soft'), `${item.id} both mode soft arrows group`);
  ok(bothSvg.includes('opacity="0.55"'), `${item.id} both mode arrow opacity`);
  ok(bothSvg.includes('stroke-width="1.5"'), `${item.id} both mode thinner arrow stroke`);
  ok(bothSvg.includes('class="pll-blocks"') || bothSvg.includes('class="pll-headlights"') || item.id === 'E', `${item.id} both mode keeps overlays`);
  ok(bothSvg.includes('pll-top-cell is-muted'), `${item.id} both mode keeps muted top cells`);
  eq(arrowsSvg, CaseSvgIcon('pll', item, { pllMode: 'arrows' }), `${item.id} arrows svg cached`);
  eq(bothSvg, CaseSvgIcon('pll', item, { pllMode: 'both' }), `${item.id} both svg cached`);
}

// ------------------------------------------------------------------ PLL diagrams (Western yellow-top palette)
eq(LIBRARY_COLORS.U, '#f4cb1b', 'U yellow');
eq(LIBRARY_COLORS.D, '#e9ecef', 'D white');
eq(LIBRARY_COLORS.F, '#1f50c4', 'F blue (yellow-top Western scheme)');
eq(LIBRARY_COLORS.B, '#1a9e4f', 'B green (yellow-top Western scheme)');
eq(LIBRARY_COLORS.R, '#d22328', 'R red');
eq(LIBRARY_COLORS.L, '#e5801b', 'L orange');
eq(LIBRARY_COLOR_NAMES.F, 'blue', 'F named blue');
eq(LIBRARY_COLOR_NAMES.B, 'green', 'B named green');

eq(Object.keys(PLL_CANONICAL_STATES).sort(), stageByKey.pll.cases.map((c) => c.id).sort(), 'canonical state for every PLL');
eq(PLL_POINTS.corner[0], [67, 67], 'URF center');
eq(PLL_POINTS.corner[2], [29, 29], 'ULB center');
eq(PLL_POINTS.edge[3], [48, 29], 'UB center');
eq(PLL_GRID_POINTS[1][1], [48, 48], 'grid center');
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
  eq(pllGridPoint([c, r]), [29 + c * 19, 29 + r * 19], `grid point ${c},${r}`);
}

// Expected canonical arrow signatures (standard Cubology orientation).
const EXPECTED_PLL_ARROWS = {
  Aa: 'C0>2 C2>3 C3>0',
  Ab: 'C0>3 C2>0 C3>2',
  E: 'C0<>3 C1<>2',
  F: 'C1<>2 E1<>3',
  Ga: 'C0<>3 E0>2 E1>0 E2>3 E3>1',
  Gb: 'C0<>3 E0>1 E1>3 E2>0 E3>2',
  Gc: 'C0<>3 E0>2 E1>3 E2>1 E3>0',
  Gd: 'C0<>3 E0>3 E1>2 E2>0 E3>1',
  H: 'E0<>2 E1<>3',
  Ja: 'C0<>1 E0<>1',
  Jb: 'C0<>3 E0<>1',
  Na: 'C1<>3 E0<>2',
  Nb: 'C0<>2 E0<>2',
  Ra: 'C1<>2 E0<>1',
  Rb: 'C2<>3 E0<>1',
  T: 'C0<>3 E0<>2',
  Ua: 'E0>3 E2>0 E3>2',
  Ub: 'E0>2 E2>3 E3>0',
  V: 'C0<>2 E0<>3',
  Y: 'C0<>2 E2<>3',
  Z: 'E0<>1 E2<>3',
};
const ARROW_COUNTS = {
  Aa: 3, Ab: 3, E: 2, F: 2, Ga: 5, Gb: 5, Gc: 5, Gd: 5, H: 2, Ja: 2, Jb: 2, Na: 2,
  Nb: 2, Ra: 2, Rb: 2, T: 2, Ua: 3, Ub: 3, V: 2, Y: 2, Z: 2,
};
const POS_BY_GRID = {
  corner: { '2,2': 0, '0,2': 1, '0,0': 2, '2,0': 3 },
  edge: { '2,1': 0, '1,2': 1, '0,1': 2, '1,0': 3 },
};
const GRID_BY_POS = {
  corner: { 0: [2, 2], 1: [0, 2], 2: [0, 0], 3: [2, 0] },
  edge: { 0: [2, 1], 1: [1, 2], 2: [0, 1], 3: [1, 0] },
};
const POS_STRIPS = {
  corner: [
    { right: 2, bottom: 2 }, // 0 URF
    { bottom: 0, left: 2 }, // 1 UFL
    { left: 0, top: 0 }, // 2 ULB
    { top: 2, right: 0 }, // 3 UBR
  ],
  edge: [
    { right: 1 }, // 0 UR
    { bottom: 1 }, // 1 UF
    { left: 1 }, // 2 UL
    { top: 1 }, // 3 UB
  ],
};
const SOLVED_SIDE_CODE = { top: 'B', right: 'R', bottom: 'F', left: 'L' };
function arrowSignature(arrows) {
  return arrows.map((a) => {
    const i = POS_BY_GRID[a.kind][a.from.join(',')];
    const j = POS_BY_GRID[a.kind][a.to.join(',')];
    const pre = a.kind === 'corner' ? 'C' : 'E';
    ok(i >= 0 && j >= 0, `arrow grid coords valid (${a.kind} ${a.from} -> ${a.to})`);
    if (a.both) return `${pre}${Math.min(i, j)}<>${Math.max(i, j)}`;
    return `${pre}${i}>${j}`;
  }).sort().join(' ');
}
function stripCodes(strips, pos, kind) {
  return Object.entries(POS_STRIPS[kind][pos]).map(([side, idx]) => strips[side][idx]);
}
const AUF_MOVES = ['', 'U', 'U2', "U'"];
for (const item of stageByKey.pll.cases) {
  const cube = canonicalPllCube(item);
  ok(cube, `${item.id} canonical cube`);
  // Top layer only, orientation untouched.
  eq(Array.from(cube.cp).slice(4), [4, 5, 6, 7], `${item.id} canonical corners below solved`);
  eq(Array.from(cube.ep).slice(4), [4, 5, 6, 7, 8, 9, 10, 11], `${item.id} canonical edges below solved`);
  ok(Array.from(cube.co).every((v) => v === 0) && Array.from(cube.eo).every((v) => v === 0), `${item.id} canonical orientation solved`);
  const fl = cube.toFacelets();
  ok(fl.slice(0, 9).every((c) => c === 'U'), `${item.id} canonical U face all yellow`);
  const arrows = pllArrows(cube);
  eq(arrows.length, ARROW_COUNTS[item.id], `${item.id} merged arrow count`);
  eq(arrowSignature(arrows), EXPECTED_PLL_ARROWS[item.id], `${item.id} canonical arrow pattern`);
  // No duplicate/overlapping arrow definitions.
  const keys = arrows.map((a) => `${a.kind}:${a.from.join(',')}>${a.to.join(',')}:${a.both ? 'both' : 'one'}`);
  eq(new Set(keys).size, keys.length, `${item.id} no duplicate arrows`);
  // Arrows strictly match side-strip sticker colours around the yellow face:
  // the stickers at each arrow's source belong to the piece that solves to the
  // arrow's destination, so they match the destination's home side colours.
  const strips = pllSideStrips(fl);
  for (const arrow of arrows) {
    const srcPos = POS_BY_GRID[arrow.kind][arrow.from.join(',')];
    const dstPos = POS_BY_GRID[arrow.kind][arrow.to.join(',')];
    const srcCodes = stripCodes(strips, srcPos, arrow.kind).slice().sort();
    const dstHomeFaces = Object.keys(POS_STRIPS[arrow.kind][dstPos]).sort();
    const dstCodes = dstHomeFaces.map((side) => SOLVED_SIDE_CODE[side]).sort();
    eq(srcCodes, dstCodes, `${item.id} ${arrow.kind} arrow ${arrow.from}->${arrow.to} matches strip colours`);
  }
  // The primary algorithm (allow an AUF before/after) solves the canonical state.
  const alg = parseAlg(primaryAlgorithm(item).moves);
  let solvedByPrimary = false;
  for (const pre of AUF_MOVES) {
    for (const post of AUF_MOVES) {
      const c = cube.clone();
      if (pre) c.applyAlg(parseAlg(pre));
      c.applyAlg(alg);
      if (post) c.applyAlg(parseAlg(post));
      if (c.toFacelets().join('') === SOLVED) solvedByPrimary = true;
    }
  }
  ok(solvedByPrimary, `${item.id} canonical state matches primary algorithm`);
  // SVG icon audit: one shaft per arrow, same count as the data, unique paths.
  const svg = CaseSvgIcon('pll', item, { pllMode: 'arrows' });
  const shaftPaths = [...svg.matchAll(/<path d="([^"]+)" class="pll-arrow" data-kind="([^"]+)" data-from="([^"]+)" data-to="([^"]+)" data-both="([^"]+)"[^>]*\/>/g)];
  eq(shaftPaths.length, arrows.length, `${item.id} icon renders merged arrows`);
  eq(new Set(shaftPaths.map((m) => m[1])).size, shaftPaths.length, `${item.id} icon arrow paths are unique`);
  shaftPaths.forEach((m, idx) => {
    const arrow = arrows[idx];
    const isStraight = m[1].includes(' L ');
    // Edge 2-swaps are straight double-headed lines; corner 2-swaps are
    // double-headed arcs; cycle arrows are single-headed arcs.
    const expectStraight = arrow.both && arrow.kind === 'edge';
    ok(isStraight === expectStraight, `${item.id} arrow ${idx} straight only for edge swaps`);
    eq(m[2], arrow.kind, `${item.id} arrow ${idx} kind attr`);
    eq(m[3], arrow.from.join(','), `${item.id} arrow ${idx} from attr`);
    eq(m[4], arrow.to.join(','), `${item.id} arrow ${idx} to attr`);
    eq(m[5], arrow.both ? 'true' : 'false', `${item.id} arrow ${idx} both attr`);
    if (arrow.both) {
      ok(m[0].includes('marker-start=') && m[0].includes('marker-end='), `${item.id} double arrow ${idx} uses both markers`);
    } else {
      ok(!m[0].includes('marker-start=') && m[0].includes('marker-end='), `${item.id} cycle arrow ${idx} has one head`);
    }
    if (!isStraight) {
      ok(m[1].includes(' Q '), `${item.id} arrow ${idx} is a curved arc`);
      const q = m[1].match(/Q ([\d.]+) ([\d.]+)/);
      ok(q && Number.isFinite(Number(q[1])) && Number.isFinite(Number(q[2])), `${item.id} arrow ${idx} control point`);
    }
  });
  // Double corner arrows bow away from the centre / to the left like the
  // reference diagrams, never just running through the middle of the face.
  const iconArrows = (itemId, kind) => {
    const it = stageByKey.pll.cases.find((c) => c.id === itemId);
    const svg2 = CaseSvgIcon('pll', it, { pllMode: 'arrows' });
    return [...svg2.matchAll(/<path d="M ([\d.-]+) ([\d.-]+) Q ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)" class="pll-arrow" data-kind="([^"]+)" data-from="([^"]+)" data-to="([^"]+)" data-both="([^"]+)"/g)]
      .filter((mm) => mm[7] === kind);
  };
  if (item.id === 'T') {
    const [corner] = iconArrows('T', 'corner');
    // Right-column corner swap bows outward (control x > 67).
    ok(corner && Number(corner[3]) > 67, 'T corner arrow bows outward to the right');
    ok(!iconArrows('T', 'edge').length, 'T edge arrow stays straight');
  }
  if (item.id === 'E') {
    const corners = iconArrows('E', 'corner');
    eq(corners.length, 2, 'E has two corner arcs');
    const left = corners.find((mm) => Number(mm[1]) < 48);
    const right = corners.find((mm) => Number(mm[1]) > 48);
    ok(left && Number(left[3]) < 29, 'E left corner arrow bows outward to the left');
    ok(right && Number(right[3]) > 67, 'E right corner arrow bows outward to the right');
  }
  if (item.id === 'H') {
    ok(iconArrows('H', 'edge').length === 0, 'H edge swaps stay straight');
  }
  if (item.id === 'Y') {
    ok(iconArrows('Y', 'corner').length === 1, 'Y diagonal corner swap is a curved arc');
  }
}

// Z-Perm exact diagram: corners solved, UB<->UL and UF<->UR, two short parallel
// diagonal double-headed edge arrows in the top-left and bottom-right corners.
{
  const zItem = stageByKey.pll.cases.find((c) => c.id === 'Z');
  const zCube = canonicalPllCube(zItem);
  eq(Array.from(zCube.cp), [0, 1, 2, 3, 4, 5, 6, 7], 'Z corners solved');
  eq(Array.from(zCube.ep).slice(0, 4), [1, 0, 3, 2], 'Z edges ep=1032');
  const zStrips = pllSideStrips(zCube.toFacelets());
  const hex = (codes) => codes.map((c) => LIBRARY_COLORS[c]);
  const GREEN = '#1a9e4f'; const ORANGE = '#e5801b'; const RED = '#d22328'; const BLUE = '#1f50c4';
  eq(hex(zStrips.top), [GREEN, ORANGE, GREEN], 'Z top strip green/orange/green');
  eq(hex(zStrips.right), [RED, BLUE, RED], 'Z right strip red/blue/red');
  eq(hex(zStrips.bottom), [BLUE, RED, BLUE], 'Z bottom strip blue/red/blue');
  eq(hex(zStrips.left), [ORANGE, GREEN, ORANGE], 'Z left strip orange/green/orange');
  eq(pllArrows(zCube), [
    { kind: 'edge', from: [2, 1], to: [1, 2], both: true },
    { kind: 'edge', from: [0, 1], to: [1, 0], both: true },
  ], 'Z arrows: UF<->UR and UB<->UL grid pairs');
  const zSvg = CaseSvgIcon('pll', zItem, { pllMode: 'arrows' });
  const zPaths = [...zSvg.matchAll(/<path d="([^"]+)" class="pll-arrow" [^>]*>/g)];
  eq(zPaths.length, 2, 'Z icon has exactly two arrows');
  ok(zPaths.every((m) => m[1].includes(' L ') && !m[1].includes(' Q ')), 'Z arrows are straight double-headed lines');
  ok(zPaths.every((m) => m[0].includes('marker-start=') && m[0].includes('marker-end=')), 'Z arrows have heads on both ends');
  const segs = zPaths.map((m) => m[1].match(/M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+)/).slice(1).map(Number));
  const slopes = segs.map(([x1, y1, x2, y2]) => (y2 - y1) / (x2 - x1));
  ok(Math.abs(Math.abs(slopes[0]) - 1) < 0.02 && Math.abs(Math.abs(slopes[1]) - 1) < 0.02, 'Z arrows are parallel diagonal lines');
  ok(segs.every(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1) > 15 && Math.hypot(x2 - x1, y2 - y1) < 24), 'Z arrows are short');
  const mids = segs.map(([x1, y1, x2, y2]) => [(x1 + x2) / 2, (y1 + y2) / 2]);
  ok(mids.filter(([mx, my]) => mx < 48 && my < 48).length === 1, 'Z has one arrow in the top-left quadrant');
  ok(mids.filter(([mx, my]) => mx > 48 && my > 48).length === 1, 'Z has one arrow in the bottom-right quadrant');
  // Nothing crosses the centre sticker [1,1] (cell x,y 39..57) or points into
  // the corner stickers: each endpoint sits in one of the two swapped edge cells.
  const inCell = (x, y, col, row) => x >= 29 + col * 19 - 9 && x <= 29 + col * 19 + 9 && y >= 29 + row * 19 - 9 && y <= 29 + row * 19 + 9;
  const Z_PAIRS = [[[2, 1], [1, 2]], [[0, 1], [1, 0]]];
  segs.forEach(([x1, y1, x2, y2]) => {
    const match = Z_PAIRS.find(([a, b]) => (inCell(x1, y1, ...a) && inCell(x2, y2, ...b)) || (inCell(x1, y1, ...b) && inCell(x2, y2, ...a)));
    ok(Boolean(match), 'Z arrow endpoints stay inside the swapped edge stickers');
    ok(!(inCell(x1, y1, 1, 1) || inCell(x2, y2, 1, 1)), 'Z arrow does not touch the centre sticker');
  });
  ok(!zSvg.includes('#3ECF8E') && zSvg.includes('orient="auto-start-reverse"'), 'Z arrows use charcoal auto-reversing markers');
  // Strip fills in the rendered SVG.
  for (const color of [GREEN, ORANGE, RED, BLUE]) ok(zSvg.includes(`fill="${color}"`), `Z svg strip colour ${color}`);
  // Default blocks mode for Z: two corner blocks + four headlights, no arrows.
  const zBlocksSvg = CaseSvgIcon('pll', zItem);
  ok(!zBlocksSvg.includes('pll-arrows'), 'Z blocks mode has no arrows');
  eq((zBlocksSvg.match(/class="pll-headlight"/g) || []).length, 4, 'Z has four headlight pairs');
  eq((zBlocksSvg.match(/class="pll-block"/g) || []).length, 0, 'Z has no blocks');
}

// ------------------------------------------------------------- PLL overlay model
{
  const ORIGIN = 20;
  const PITCH = 19;
  const CELL = 18;
  const FACE_END = 76;
  const CENTER_CELL = '1,1';
  const rectCells = (r) => {
    const cells = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const x1 = ORIGIN + col * PITCH;
        const y1 = ORIGIN + row * PITCH;
        if (Math.min(r.x2, x1 + CELL) - Math.max(r.x1, x1) > 0.01
          && Math.min(r.y2, y1 + CELL) - Math.max(r.y1, y1) > 0.01) {
          cells.push(`${row},${col}`);
        }
      }
    }
    return cells;
  };
  const blockIds = [];
  const mergedIds = [];
  for (const item of stageByKey.pll.cases) {
    const strips = pllSideStrips(canonicalPllCube(item).toFacelets());
    const model = pllOverlayModel(strips);
    // Headlights strictly match 0===2 && 0!==1 on each outer side.
    const expectedHeads = [];
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const c = strips[side];
      if (c[0] === c[2] && c[0] !== c[1]) expectedHeads.push({ side, code: c[0] });
    }
    eq(model.headlights, expectedHeads, `${item.id} headlights derived from side stickers`);
    ok(model.blocks.length + model.headlights.length > 0 || item.id === 'E',
      `${item.id} has at least one block/pair or headlights`);
    const seenCells = new Map();
    model.blocks.forEach((block, blockIndex) => {
      if (block.runs.length > 1) {
        if (block.kind === 'block') blockIds.push(item.id);
        else mergedIds.push(item.id);
      }
      const isBlock = block.kind === 'block';
      ok(block.rects.length === (isBlock ? 1 : block.runs.length), `${item.id} block rect count matches its runs`);
      if (isBlock) {
        ok(block.runs.length === 2 && block.runs.every((r) => r.len === 2), `${item.id} 2x2 block joins two corner pairs`);
      } else if (block.runs.length > 1) {
        eq(block.kind, 'merged', `${item.id} L-shaped merged kind`);
      } else {
        eq(block.kind, block.runs[0].len === 3 ? 'bar' : 'pair', `${item.id} single-run kind`);
      }
      // Every outline rectangle is built from whole top-face cells only (side
      // strips excluded), so pairs stay slim 2x1 rectangles and bars 3x1.
      for (const r of block.rects) {
        ok(r.x1 >= ORIGIN && r.y1 >= ORIGIN && r.x2 <= FACE_END && r.y2 <= FACE_END,
          `${item.id} ${block.kind} rect stays on the top face`);
        ok((r.x1 - ORIGIN) % PITCH === 0 && (r.y1 - ORIGIN) % PITCH === 0, `${item.id} ${block.kind} rect starts on a face cell`);
        ok((r.x2 - CELL - ORIGIN) % PITCH === 0 && (r.y2 - CELL - ORIGIN) % PITCH === 0, `${item.id} ${block.kind} rect ends on a face cell`);
        ok(r.x2 - r.x1 >= CELL - 0.01 && r.y2 - r.y1 >= CELL - 0.01, `${item.id} ${block.kind} rect covers at least one cell`);
        const cells = rectCells(r);
        const cols = new Set(cells.map((c) => Number(c.split(',')[1]))).size;
        const rows = new Set(cells.map((c) => Number(c.split(',')[0]))).size;
        eq(cells.length, rows * cols, `${item.id} ${block.kind} rect is a solid cell rectangle`);
        ok(rows === 1 || cols === 1 || (rows === 2 && cols === 2), `${item.id} ${block.kind} rect is one cell deep or a 2x2 block`);
        for (const cell of cells) {
          if (seenCells.has(cell)) {
            eq(seenCells.get(cell), blockIndex, `${item.id} blocks do not overlap on cell ${cell}`);
          } else {
            seenCells.set(cell, blockIndex);
          }
        }
      }
      if (isBlock) {
        const r = block.rects[0];
        eq([r.x2 - r.x1, r.y2 - r.y1], [37, 37], `${item.id} 2x2 block is a four-cell square`);
      } else {
        block.runs.forEach((run, i) => {
          const r = block.rects[i];
          const vertical = run.side === 'left' || run.side === 'right';
          const depth = vertical ? r.x2 - r.x1 : r.y2 - r.y1;
          const along = vertical ? r.y2 - r.y1 : r.x2 - r.x1;
          eq(depth, CELL, `${item.id} ${run.side} outline is exactly one cell deep`);
          eq(along, run.len === 2 ? 37 : 56, `${item.id} ${run.side} outline spans ${run.len} cells along its edge`);
        });
      }
    });
    // The centre cell is reserved for the genuine 2x2 corner blocks; no pair,
    // bar or merged L block ever crosses it.
    if (['Aa', 'Ab', 'V'].includes(item.id)) {
      ok(seenCells.has(CENTER_CELL), `${item.id} 2x2 block fills the inner corner cell including the centre`);
    } else {
      ok(!seenCells.has(CENTER_CELL), `${item.id} blocks never cross the centre cell`);
    }
    // SVG overlays match the derived model counts and render top-face-only
    // closed outlines with crisp dashed headlight lines.
    const svg = CaseSvgIcon('pll', item);
    eq((svg.match(/class="pll-block"/g) || []).length, model.blocks.length, `${item.id} block count in svg`);
    eq((svg.match(/class="pll-headlight"/g) || []).length, model.headlights.length, `${item.id} headlight count in svg`);
    const paths = [...svg.matchAll(/<path class="pll-block-outline" d="([^"]+)"/g)];
    ok(paths.length === model.blocks.length && paths.every((m) => m[1].startsWith('M ') && m[1].endsWith(' Z')), `${item.id} block outlines are closed paths`);
    ok(svg.includes('class="pll-block-casing"') || model.blocks.length === 0, `${item.id} block casing`);
    eq((svg.match(/<rect class="pll-headlight/g) || []).length, 0, `${item.id} headlights are not chunky rect capsules`);
    eq((svg.match(/<circle/g) || []).length, 0, `${item.id} headlights have no dot circles`);
    eq((svg.match(/class="pll-headlight-casing"/g) || []).length, model.headlights.length, `${item.id} one thin casing line per headlight`);
    eq((svg.match(/class="pll-headlight-line"/g) || []).length, model.headlights.length, `${item.id} one thin dashed line per headlight`);
    ok(!svg.includes('pll-headlight-bracket') && !svg.includes('pll-headlight-dot'), `${item.id} old beaded headlight markup removed`);
    ok(!svg.includes('stroke-dasharray="2.4 2.6"'), `${item.id} old chunky headlight dash removed`);
    for (const hm of svg.matchAll(/<line class="pll-headlight-line" ([^>]+)\/>/g)) {
      ok(hm[1].includes('stroke-width="1.5"'), `${item.id} headlight line is thin (1.5px)`);
      ok(/stroke-dasharray="[\d.]+ [\d.]+"/.test(hm[1]), `${item.id} headlight line is dashed`);
    }
    for (const head of model.headlights) {
      const group = svg.match(new RegExp(`<g class="pll-headlight" data-side="${head.side}" data-code="${head.code}">([\\s\\S]*?)</g>`));
      ok(group, `${item.id} ${head.side} headlight group rendered once`);
      ok(group[1].includes('stroke-dasharray="3 2.6"') && group[1].includes('stroke-width="1.5"'),
        `${item.id} ${head.side} headlight uses a crisp thin dashed line`);
      const line = group[1].match(/<line class="pll-headlight-line" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/);
      ok(line, `${item.id} ${head.side} headlight line has geometry`);
      const [x1, y1, x2, y2] = line.slice(1).map(Number);
      const horizontal = head.side === 'top' || head.side === 'bottom';
      ok(horizontal ? y1 === y2 && x1 === 20 && x2 === 76 : x1 === x2 && y1 === 20 && y2 === 76, `${item.id} ${head.side} headlight line tracks its edge`);
      eq(horizontal ? y1 : x1, { top: 13, bottom: 83, left: 13, right: 83 }[head.side], `${item.id} ${head.side} headlight line hugs the side strip edge`);
    }
  }
  eq([...new Set(blockIds)].sort(), ['Aa', 'Ab', 'V'], 'Aa/Ab/V are the only 2x2 corner blocks');
  eq([...new Set(mergedIds)].sort(), ['Ja', 'Jb'], 'only Ja/Jb keep an L-shaped merged outline');
  // Ja/Jb merge the 3x1 bar and its attached 2x1 pair into one continuous
  // six-corner L outline: no interior seam or divider where the two meet.
  for (const [id, expectedPath] of [
    ['Ja', 'M 21.6 21.6 L 74.4 21.6 L 74.4 36.4 L 36.4 36.4 L 36.4 55.4 L 21.6 55.4 L 21.6 21.6 Z'],
    ['Jb', 'M 21.6 21.6 L 55.4 21.6 L 55.4 36.4 L 36.4 36.4 L 36.4 74.4 L 21.6 74.4 L 21.6 21.6 Z'],
  ]) {
    const item = stageByKey.pll.cases.find((c) => c.id === id);
    const model = pllOverlayModel(pllSideStrips(canonicalPllCube(item).toFacelets()));
    const merged = model.blocks.filter((b) => b.kind === 'merged');
    eq(merged.length, 1, `${id} has one merged L block`);
    eq(merged[0].rects.length, 2, `${id} merged L joins a bar rect and a pair rect`);
    const svg = CaseSvgIcon('pll', item);
    const groups = [...svg.matchAll(/<g class="pll-block" data-kind="([^"]+)" data-sides="([^"]+)" data-lens="([^"]+)">([\s\S]*?)<\/g>/g)];
    const group = groups.find((g) => g[1] === 'merged');
    ok(group, `${id} renders the merged L block`);
    const ds = [...group[4].matchAll(/<path class="pll-block-(?:casing|outline)" d="([^"]+)"/g)].map((m) => m[1]);
    eq(ds.length, 2, `${id} merged L draws one casing path + one outline path`);
    eq(ds[0], expectedPath, `${id} merged casing is one continuous six-corner L`);
    eq(ds[1], expectedPath, `${id} merged outline is one continuous six-corner L`);
    eq((ds[1].match(/ L /g) || []).length, 6, `${id} merged outline has six corners and no internal divider`);
    // The shared corner cell's inner edges (x=36.4 between y 21.6-36.4 and
    // y=36.4 between x 21.6-36.4) never appear as outline segments.
    ok(!ds[1].includes('L 36.4 21.6') && !ds[1].includes('36.4 36.4 L 21.6 36.4'), `${id} merged outline leaves the bar/pair overlap seamless`);
  }
  for (const blockId of ['Aa', 'Ab', 'V']) {
    const item = stageByKey.pll.cases.find((c) => c.id === blockId);
    const svg = CaseSvgIcon('pll', item);
    ok(svg.includes('data-kind="block"'), `${blockId} renders a 2x2 block`);
    const d = svg.match(/<path class="pll-block-outline" d="([^"]+)"/)[1];
    eq((d.match(/ L /g) || []).length, 4, `${blockId} 2x2 outline is a clean four-corner square (no L notch)`);
    eq(d, 'M 21.6 40.6 L 55.4 40.6 L 55.4 74.4 L 21.6 74.4 L 21.6 40.6 Z', `${blockId} 2x2 block spans the front-left four cells`);
  }
  // Rb's left pair is the same slim 2x1 shape as Ra's top pair, rotated.
  const raItem = stageByKey.pll.cases.find((c) => c.id === 'Ra');
  const rbItem = stageByKey.pll.cases.find((c) => c.id === 'Rb');
  const raRect = pllOverlayModel(pllSideStrips(canonicalPllCube(raItem).toFacelets())).blocks[0].rects[0];
  const rbRect = pllOverlayModel(pllSideStrips(canonicalPllCube(rbItem).toFacelets())).blocks[0].rects[0];
  eq([raRect.x2 - raRect.x1, raRect.y2 - raRect.y1], [37, 18], 'Ra top pair is a slim 2x1 horizontal rectangle');
  eq([rbRect.x2 - rbRect.x1, rbRect.y2 - rbRect.y1], [18, 37], 'Rb left pair is a slim 2x1 vertical rectangle, not a 2x2 square');
  // Ga-Gd and Rb are single slim corner pairs, never bars or 2x2 blocks.
  for (const id of ['Ga', 'Gb', 'Gc', 'Gd', 'Rb']) {
    const item = stageByKey.pll.cases.find((c) => c.id === id);
    const model = pllOverlayModel(pllSideStrips(canonicalPllCube(item).toFacelets()));
    eq(model.blocks.length, 1, `${id} has one pair`);
    eq(model.blocks[0].kind, 'pair', `${id} is a pair`);
    const r = model.blocks[0].rects[0];
    const w = r.x2 - r.x1;
    const h = r.y2 - r.y1;
    ok((w === 37 && h === 18) || (w === 18 && h === 37), `${id} pair is a slim 2x1 rectangle`);
  }
  // Na and Nb share the same four corner pairs but wind in opposite directions.
  const naBlocks = pllOverlayModel(pllSideStrips(canonicalPllCube(stageByKey.pll.cases.find((c) => c.id === 'Na')).toFacelets())).blocks;
  const nbBlocks = pllOverlayModel(pllSideStrips(canonicalPllCube(stageByKey.pll.cases.find((c) => c.id === 'Nb')).toFacelets())).blocks;
  eq(naBlocks.map((b) => `${b.runs[0].side}:${b.runs[0].start}`), ['top:0', 'right:0', 'bottom:1', 'left:1'], 'Na pairs start clockwise from each corner');
  eq(nbBlocks.map((b) => `${b.runs[0].side}:${b.runs[0].start}`), ['top:1', 'right:1', 'bottom:0', 'left:0'], 'Nb pairs start counter-clockwise from each corner');
}

// --------------------------------------------------- PLL palette + mode caching
{
  const h = stageByKey.pll.cases.find((c) => c.id === 'H');
  clearCaseIconCache();
  const def = CaseSvgIcon('pll', h);
  const customPalette = { U: '#112233', D: '#445566', F: '#778899', B: '#aabbcc', L: '#ddeeff', R: '#123123' };
  const custom = CaseSvgIcon('pll', h, { palette: customPalette });
  ok(custom !== def, 'palette is part of the PLL cache key');
  ok(custom.includes(`fill="${customPalette.F}"`), 'PLL side stickers use custom palette');
  ok(!custom.includes('fill="#1f50c4"'), 'default palette colours replaced by custom palette');
  // Muted top cell is a mix of palette U, not the raw U fill.
  ok(!custom.includes(`fill="${customPalette.U}"`), 'muted top cells use a matte mix of palette U');
  eq(custom, CaseSvgIcon('pll', h, { palette: { ...customPalette } }), 'same palette signature cache hit');
  const arrows = CaseSvgIcon('pll', h, { pllMode: 'arrows', palette: customPalette });
  ok(arrows.includes('fill="#111315"'), 'arrowheads remain charcoal with custom palette');
  ok(arrows.includes(`fill="${customPalette.F}"`), 'arrows mode side stickers use custom palette');
  ok(!arrows.includes('pll-top-cell is-muted'), 'arrows mode bright top cells');
  // Non-PLL cache keys ignore PLL options.
  const oll = stageByKey.oll.cases[0];
  eq(CaseSvgIcon('oll', oll, { pllMode: 'arrows', palette: customPalette }), CaseSvgIcon('oll', oll), 'OLL icon unaffected by PLL options');
}

// ------------------------------------------------------------- PLL recognition cues
{
  eq(Object.keys(PLL_CUES).sort(), stageByKey.pll.cases.map((c) => c.id).sort(), 'cue for every PLL case');
  for (const [id, cue] of Object.entries(PLL_CUES)) {
    const words = cue.trim().split(/\s+/).length;
    ok(words >= 3 && words <= 6, `${id} cue is 3-6 words (${words})`);
  }
  eq(PLL_CUES.E, 'No bars, no headlights', 'E cue is trimmed');
  eq(PLL_CUES.Ga, 'Left headlights, front-right pair', 'Ga cue names front-right pair');
  eq(PLL_CUES.Gb, 'Left headlights, upper-right pair', 'Gb cue names upper-right pair');
  eq(PLL_CUES.Gc, 'Left headlights, back-right pair', 'Gc cue names back-right pair');
  eq(PLL_CUES.Gd, 'Left headlights, lower-right pair', 'Gd cue names lower-right pair');
  eq(PLL_CUES.Na, 'Four pairs, clockwise windmill', 'Na cue describes clockwise windmill');
  eq(PLL_CUES.Nb, 'Four pairs, counter-clockwise windmill', 'Nb cue describes counter-clockwise windmill');
  eq(PLL_CUES.Aa, 'Front-left 2×2 block, headlights back', 'Aa cue names the 2×2 block and back headlights');
  eq(PLL_CUES.Ab, 'Front-left 2×2 block, headlights right', 'Ab cue names the 2×2 block and right headlights');
  eq(PLL_CUES.V, 'Front-left 2×2 block, no headlights', 'V cue names the 2×2 block with no headlights');
  eq(PLL_CUES.Ua, 'Front bar, edges cycle counter-clockwise', 'Ua cue names the counter-clockwise edge cycle');
  eq(PLL_CUES.Ub, 'Front bar, edges cycle clockwise', 'Ub cue names the clockwise edge cycle');
  for (const id of ['Ua', 'Ub']) {
    ok(PLL_CUES[id].includes('edges cycle'), `${id} cue says edges cycle, not headlights cycle`);
    ok(!/headlights cycle/i.test(PLL_CUES[id]), `${id} cue does not claim only headlights cycle`);
  }
  eq(new Set(Object.values(PLL_CUES)).size, Object.keys(PLL_CUES).length, 'every PLL cue is distinct');
  eq(new Set([PLL_CUES.Ga, PLL_CUES.Gb, PLL_CUES.Gc, PLL_CUES.Gd]).size, 4, 'Ga-Gd cues are all distinct');
  ok([PLL_CUES.Ga, PLL_CUES.Gb, PLL_CUES.Gc, PLL_CUES.Gd].every((cue) => !/right edge/i.test(cue)), 'Ga-Gd cues never share a generic right-edge wording');
  for (const id of ['Aa', 'Ab', 'V']) {
    ok(PLL_CUES[id].includes('2×2 block'), `${id} cue uses 2×2 block wording`);
    ok(!PLL_CUES[id].includes('L block'), `${id} cue no longer says L block`);
    const item = stageByKey.pll.cases.find((c) => c.id === id);
    const model = pllOverlayModel(pllSideStrips(canonicalPllCube(item).toFacelets()));
    eq(model.blocks.length, 1, `${id} has one merged corner block`);
    eq(model.blocks[0].kind, 'block', `${id} corner block is a true 2x2`);
    const r = model.blocks[0].rects[0];
    eq([r.x1, r.y1, r.x2, r.y2], [20, 39, 57, 76], `${id} 2x2 block sits in the front-left corner cells`);
    const headSides = model.headlights.map((h) => h.side);
    const expectedHeads = id === 'Aa' ? 'back' : id === 'Ab' ? 'right' : 'no';
    ok(PLL_CUES[id].includes(id === 'V' ? 'no headlights' : `headlights ${expectedHeads}`), `${id} cue headlights match the derived ${headSides.join(',') || 'none'} sides`);
  }
  // Ga-Gd all share left headlights; each names a different pair position
  // derived from the canonical side runs.
  for (const [id, cueWord, side, start] of [
    ['Ga', 'front-right', 'bottom', 1],
    ['Gb', 'upper-right', 'right', 0],
    ['Gc', 'back-right', 'top', 1],
    ['Gd', 'lower-right', 'right', 1],
  ]) {
    const item = stageByKey.pll.cases.find((c) => c.id === id);
    const model = pllOverlayModel(pllSideStrips(canonicalPllCube(item).toFacelets()));
    eq(model.headlights.map((h) => h.side), ['left'], `${id} has left headlights`);
    eq(model.blocks.length, 1, `${id} has one pair block`);
    eq(model.blocks[0].runs[0].side, side, `${id} pair is on the ${side} side`);
    eq(model.blocks[0].runs[0].start, start, `${id} pair starts at ${start}`);
    ok(PLL_CUES[id].includes(cueWord), `${id} cue names the ${cueWord} pair`);
  }
  ok(!/right edge/i.test([PLL_CUES.Gb, PLL_CUES.Gd].join(' ')), 'Gb/Gd cues do not overlap on a generic right edge');
  // Ua/Ub share the front bar and three-side headlights; only the edge-cycle
  // direction separates them. Verify each cue against the canonical arrows.
  for (const [id, expectedWord] of [['Ua', 'counter-clockwise'], ['Ub', 'clockwise']]) {
    const item = stageByKey.pll.cases.find((c) => c.id === id);
    const cube = canonicalPllCube(item);
    const model = pllOverlayModel(pllSideStrips(cube.toFacelets()));
    eq(model.blocks.map((b) => `${b.kind}:${b.runs[0].side}:${b.runs[0].start}:${b.runs[0].len}`), ['bar:bottom:0:3'], `${id} has a front bar`);
    eq(model.headlights.map((h) => h.side).sort(), ['left', 'right', 'top'], `${id} has headlights on three sides`);
    const edges = pllArrows(cube).filter((a) => a.kind === 'edge');
    const next = new Map(edges.map((a) => [a.from.join(','), a.to.join(',')]));
    const cycle = [];
    let cur = '2,1';
    for (let i = 0; i < 3; i++) {
      ok(next.has(cur), `${id} edge cycle continues from ${cur}`);
      cycle.push(cur);
      cur = next.get(cur);
    }
    eq(cur, '2,1', `${id} edge arrows form a 3-cycle`);
    const turn = cycle.reduce((sum, key, i) => {
      const [x1, y1] = key.split(',').map(Number);
      const [x2, y2] = cycle[(i + 1) % 3].split(',').map(Number);
      return sum + (x1 * y2 - x2 * y1);
    }, 0);
    // Screen coordinates have y down: a negative shoelace sum turns counter-clockwise.
    eq(turn < 0 ? 'counter-clockwise' : 'clockwise', expectedWord, `${id} canonical edge cycle turns ${expectedWord}`);
    ok(PLL_CUES[id].includes(expectedWord), `${id} cue matches the canonical edge cycle`);
  }
  ok(PLL_CUES.Ua !== PLL_CUES.Ub, 'Ua and Ub cues are distinct');
  ok(!/counter-clockwise/.test(PLL_CUES.Ub), 'Ub cue is not counter-clockwise');
  eq(pllCue('Aa'), PLL_CUES.Aa, 'pllCue id');
  eq(pllCue('Aa-Perm'), PLL_CUES.Aa, 'pllCue label form');
  eq(pllCue(' aa '), PLL_CUES.Aa, 'pllCue case/trim tolerant');
  eq(pllCue('T-Perm'), PLL_CUES.T, 'pllCue T-Perm');
  eq(pllCue('nope'), '', 'pllCue unknown');
  eq(pllCue(null), '', 'pllCue null');
  const tCard = CaseCard('pll', stageByKey.pll.cases.find((c) => c.id === 'T'));
  ok(tCard.includes(`<span class="case-card-cue">${escapeHtml(PLL_CUES.T)}</span>`), 'PLL card renders cue');
  ok(!CaseCard('oll', stageByKey.oll.cases[0]).includes('case-card-cue'), 'OLL card has no cue');
  ok(!CaseCard('f2l', stageByKey.f2l.cases[0]).includes('case-card-cue'), 'F2L card has no cue');
  const bothCard = CaseCard('pll', stageByKey.pll.cases.find((c) => c.id === 'T'), { pllMode: 'both', palette: { F: '#000001' } });
  ok(bothCard.includes('data-pll-mode="both"') && bothCard.includes('fill="#000001"'), 'CaseCard forwards PLL mode and palette');
  const defCard = CaseCard('pll', stageByKey.pll.cases.find((c) => c.id === 'T'));
  ok(defCard.includes('data-pll-mode="blocks"'), 'CaseCard PLL defaults to blocks');
}
for (const item of stageByKey.f2l.cases) {
  const svg = CaseSvgIcon('f2l', item);
  ok(svg.startsWith('<svg') && svg.includes('case-svg-f2l'), `${item.id} F2L svg`);
  const pair = (svg.match(/f2l-pair-sticker/g) || []).length;
  const hidden = (svg.match(/f2l-hidden-sticker/g) || []).length;
  const base = (svg.match(/f2l-base-sticker/g) || []).length;
  ok(pair >= 1 && pair <= 5, `${item.id} pair stickers visible (${pair})`);
  ok(pair + base + hidden === 27, `${item.id} every F2L icon sticker is either pair/base/hidden (${pair}+${base}+${hidden})`);
  ok((svg.match(/<polygon points=/g) || []).length === 30, `${item.id} 27 sticker quads + 3 face outlines`);
  eq(svg, CaseSvgIcon('f2l', item), `${item.id} icon cached`);
}
// The two T-shape OLL cases must differ visually on the side strips.
{
  const o33 = CaseSvgIcon('oll', stageByKey.oll.cases.find((c) => c.id === 'OLL 33'));
  const o45 = CaseSvgIcon('oll', stageByKey.oll.cases.find((c) => c.id === 'OLL 45'));
  ok(o33 !== o45, 'T-shape OLL icons differ');
  const stripCells = (svg) => {
    const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="([^"]+)"/g)];
    return rects.filter((m) => Number(m[5]) === 1.8).map((m) => m[6]);
  };
  const s33 = stripCells(o33);
  const s45 = stripCells(o45);
  eq(s33.length, 12, 'OLL 33 has 12 side strip cells');
  eq(s45.length, 12, 'OLL 45 has 12 side strip cells');
  ok(s33.join() !== s45.join(), 'T-shape side strips differ');
}

// CaseCard includes tooltip with algorithm + metadata.
{
  const oll33 = stageByKey.oll.cases.find((c) => c.id === 'OLL 33');
  const html = CaseCard('oll', oll33, { learned: true });
  ok(html.includes('is-learned'), 'learned card class');
  ok(html.includes('case-card-dot'), 'learned dot');
  ok(html.includes(escapeHtml(oll33.algs[0].moves)), 'tooltip has primary algorithm');
  ok(html.includes(`${oll33.algs[0].moveCount} moves`), 'tooltip has move count');
  ok(html.includes('T-Shape'), 'aria has group');
}

// ------------------------------------------------------------------ OLL nicknames
{
  const ollCases = stageByKey.oll.cases;
  ok(ollCases.every((c) => typeof c.nickname === 'string' && c.nickname.trim().length > 0), 'every OLL case has a nickname');
  eq(new Set(ollCases.map((c) => c.nickname)).size, 57, '57 distinct OLL nicknames');
  const nickById = Object.fromEntries(ollCases.map((c) => [c.id, c.nickname]));
  eq(nickById['OLL 26'], 'Anti-Sune', 'OLL 26 nickname');
  eq(nickById['OLL 27'], 'Sune', 'OLL 27 nickname');
  eq(nickById['OLL 21'], 'Double Sune', 'OLL 21 nickname');
  eq(nickById['OLL 22'], 'Pi', 'OLL 22 nickname');
  eq(nickById['OLL 23'], 'Headlights', 'OLL 23 nickname');
  eq(nickById['OLL 24'], 'Chameleon', 'OLL 24 nickname');
  eq(nickById['OLL 25'], 'Bowtie', 'OLL 25 nickname');
  eq(nickById['OLL 20'], 'Checkerboard', 'OLL 20 nickname');
  eq(nickById['OLL 28'], 'Stealth', 'OLL 28 nickname');
  eq(nickById['OLL 45'], 'T', 'OLL 45 nickname');
  eq(nickById['OLL 44'], 'P', 'OLL 44 nickname');
  eq(nickById['OLL 43'], 'Anti-P', 'OLL 43 nickname');
  eq(nickById['OLL 57'], 'Mummy', 'OLL 57 nickname');
  eq(Object.keys(OLL_NICKNAMES).length, 57, 'nickname table covers 57 OLL cases');
  eq(ollNickname(27), 'Sune', 'ollNickname(number)');
  eq(ollNickname('OLL 26'), 'Anti-Sune', 'ollNickname("OLL 26")');
  eq(ollNickname(' oll 21 '), 'Double Sune', 'ollNickname is case/space tolerant');
  eq(ollNickname(0), '', 'ollNickname unknown -> empty');
  eq(ollNickname('OLL 999'), '', 'ollNickname out of range -> empty');
  ok(stageByKey.f2l.cases.every((c) => !('nickname' in c)), 'F2L cases have no nickname');
  ok(stageByKey.pll.cases.every((c) => !('nickname' in c)), 'PLL cases have no nickname');

  // Labels
  eq(caseLabel(ollCases.find((c) => c.id === 'OLL 27')), 'OLL 27 / Sune', 'caseLabel OLL 27');
  eq(caseLabel(ollCases.find((c) => c.id === 'OLL 30')), 'OLL 30 / Anti-Spotted Chameleon', 'caseLabel long nickname');
  eq(caseLabel(stageByKey.f2l.cases[0]), 'F2L 1', 'caseLabel F2L unchanged');
  eq(caseLabel(stageByKey.pll.cases.find((c) => c.id === 'H')), 'H-Perm', 'caseLabel PLL unchanged');

  // Search by nickname (including compact form without hyphen/space). Search also
  // covers algorithm triggers, so OLL 41 (trigger "Sune") and OLL 42 (trigger
  // "Anti-Sune") legitimately match those queries too.
  const matchingOll = (q) => ollCases.filter((c) => caseMatchesQuery(c, q)).map((c) => c.id);
  for (const c of ollCases) ok(caseMatchesQuery(c, c.nickname), `search finds ${c.id} by its nickname ${c.nickname}`);
  eq(matchingOll('sune'), ['OLL 21', 'OLL 26', 'OLL 27', 'OLL 41', 'OLL 42'], 'search "sune" finds Sune names plus Sune-trigger cases 41/42');
  eq(matchingOll('antisune'), ['OLL 26', 'OLL 42'], 'search "antisune" finds OLL 26 + Anti-Sune-trigger OLL 42');
  eq(matchingOll('anti-sune'), ['OLL 26', 'OLL 42'], 'search "anti-sune" finds OLL 26 + Anti-Sune-trigger OLL 42');
  eq(matchingOll('mummy'), ['OLL 57'], 'search "mummy" finds OLL 57');
  eq(matchingOll('tying shoelaces'), ['OLL 33'], 'search "tying shoelaces" finds OLL 33');
  eq(matchingOll('doublesune'), ['OLL 21'], 'search "doublesune" finds OLL 21');
  ok(!matchingOll('sune').includes('OLL 1'), 'search "sune" excludes unrelated OLL 1');
  for (const c of ollCases) ok(caseMatchesQuery(c, c.nickname), `search finds ${c.id} by its nickname ${c.nickname}`);
  eq(matchingOll('checkerboard'), ['OLL 20'], 'search "checkerboard" finds OLL 20');
  eq(matchingOll('bowtie'), ['OLL 25'], 'search "bowtie" finds OLL 25');

  // Card subtitle + tooltip + aria.
  const o27 = ollCases.find((c) => c.id === 'OLL 27');
  const o27Html = CaseCard('oll', o27);
  ok(o27Html.includes('class="case-card-nick">Sune</span>'), 'OLL card shows nickname subtitle');
  ok(o27Html.includes('>OLL 27</span>'), 'OLL card keeps case number title');
  ok(o27Html.includes('data-tooltip="OLL 27 / Sune — '), 'OLL card tooltip uses number / nickname');
  ok(o27Html.includes('aria-label="OLL 27 / Sune, '), 'OLL card aria uses number / nickname');
  const hCard = CaseCard('pll', stageByKey.pll.cases.find((c) => c.id === 'H'));
  ok(!hCard.includes('case-card-nick'), 'PLL card has no nickname subtitle');
  ok(hCard.includes('data-tooltip="H-Perm — '), 'PLL card tooltip unchanged');
  ok(!CaseCard('f2l', stageByKey.f2l.cases[0]).includes('case-card-nick'), 'F2L card has no nickname subtitle');

  // Solver chips + modal labels.
  const o27Stage = { type: 'oll', caseId: 'OLL 27', caseName: 'OLL 27 (orientation case)', moves: o27.algs[0].moves };
  eq(caseDisplay(o27Stage).text, 'OLL 27 / Sune', 'solver stage chip uses number / nickname');
  const o26Stage = { type: 'oll', caseId: 'OLL 26', caseName: 'OLL 26 (anti-sune)', moves: '' };
  eq(caseDisplay(o26Stage).text, 'OLL 26 / Anti-Sune', 'solver stage chip for OLL 26');
  const o3Stage = { type: 'oll', caseId: 'OLL 3', caseName: 'OLL 3 (Anti-Nazi)', moves: '' };
  eq(caseDisplay(o3Stage).text, 'OLL 3 / Anti-Mouse', 'curated nickname overrides legacy name');
  eq(libraryLookup(o27Stage).nickname, 'Sune', 'libraryLookup exposes curated nickname');
  ok(renderCaseModal(o27Stage).includes('>OLL 27 — Sune</h2>'), 'OLL modal title includes nickname');
  ok(renderCaseModal(o27Stage).includes('Speedsolving Wiki</a>'), 'OLL modal credits nickname source');
  const pllStage = { type: 'pll', caseId: 'H', label: 'H-Perm', caseName: '', moves: '' };
  ok(!renderCaseModal(pllStage).includes('Speedsolving'), 'PLL modal does not credit OLL nicknames');
}

// ------------------------------------------------------------------ search + storage
{
  const oll36 = stageByKey.oll.cases.find((c) => c.id === 'OLL 36');
  ok(caseMatchesQuery(oll36, '36'), 'search by number');
  ok(caseMatchesQuery(oll36, 'OLL 36'), 'search by name');
  ok(caseMatchesQuery(oll36, oll36.algs[0].moves), 'search by algorithm');
  ok(caseMatchesQuery(oll36, oll36.algs[0].moves.replace(/\s+/g, '')), 'search ignores spaces');
  ok(!caseMatchesQuery(oll36, 'zzzz-no-match'), 'non-matching query');
  ok(caseMatchesQuery(oll36, 'W-Shape'), 'search by group');
  const plain = emptyLibraryProgress();
  eq(plain, {
    version: 2,
    learned: { f2l: [], oll: [], pll: [] },
    customAlgs: {},
    timerSessions: [],
  }, 'empty progress shape');

  const messy = sanitizeLibraryProgress({
    version: 99,
    learned: { f2l: ['F2L 1', 'F2L 1', '  F2L 2  ', 42, ''], oll: 'nope', pll: ['T'] },
    customAlgs: {
      'OLL 33': ['R U R\' U\' R\' F R F\'', 'R U R\' U\' R\' F R F\'', '', 'x'.repeat(500)],
      '': ['R U'],
      bad: 'not an array',
    },
    futureField: { keepCalm: true },
  });
  eq(messy.version, 2, 'sanitized schema version');
  eq(messy.learned.f2l, ['F2L 1', 'F2L 2', '42'], 'deduped + trimmed learned ids');
  eq(messy.learned.oll, [], 'non-array learned stage becomes empty');
  eq(messy.learned.pll, ['T'], 'pll learned kept');
  eq(messy.customAlgs['OLL 33'], ['R U R\' U\' R\' F R F\''], 'custom algs cleaned');
  ok(!('' in messy.customAlgs) && !('bad' in messy.customAlgs), 'invalid custom keys dropped');
  ok(!('futureField' in messy), 'unknown future fields ignored additively');
  const many = sanitizeLibraryProgress({ customAlgs: { 'OLL 1': Array.from({ length: 20 }, (_, i) => `R U${i}`) } });
  eq(many.customAlgs['OLL 1'].length, 8, 'custom algs capped at 8');
  eq(sanitizeLibraryProgress(null), emptyLibraryProgress(), 'garbage input -> empty progress');

  // Timer sessions are additive: old v1 files load without them, newer shapes
  // keep JSON-serialisable records and drop junk.
  const v1 = sanitizeLibraryProgress({ version: 1, learned: { f2l: ['F2L 1'], oll: [], pll: [] }, customAlgs: {} });
  eq(v1.version, 2, 'v1 progress lifts to current schema');
  eq(v1.learned.f2l, ['F2L 1'], 'v1 learned progress preserved');
  eq(v1.timerSessions, [], 'missing timerSessions becomes empty list');
  const sessions = sanitizeLibraryProgress({
    timerSessions: [
      { id: 's1', ms: 12345, scramble: 'R U', at: 1700000000000 },
      null,
      'junk',
      { id: 's2', bad: 10n },
    ],
  }).timerSessions;
  eq(sessions.length, 1, 'timer sessions keep valid objects only');
  eq(sessions[0], { id: 's1', ms: 12345, scramble: 'R U', at: 1700000000000 }, 'timer session round-trip');
  ok(sessions[0] !== undefined, 'timer session exists');
  const capped = sanitizeLibraryProgress({ timerSessions: Array.from({ length: 620 }, (_, i) => ({ id: `s${i}` })) }).timerSessions;
  eq(capped.length, 500, 'timer sessions capped at 500');
  eq(capped[0].id, 's120', 'timer sessions keep the newest 500');
}

// ------------------------------------------------------------------ move geometry + Aa-Perm follow-along
{
  const faceRows = (cube) => {
    const f = cube.toFacelets();
    const out = {};
    for (const face of FACE_ORDER) {
      out[face] = [0, 1, 2].map((r) => [0, 1, 2].map((c) => f[FACE_START[face] + r * 3 + c]).join(''));
    }
    return out;
  };
  const flat = (cube) => {
    const rows = faceRows(cube);
    return FACE_ORDER.map((face) => rows[face].join('/'));
  };
  const solvedFlat = ['UUU/UUU/UUU', 'RRR/RRR/RRR', 'FFF/FFF/FFF', 'DDD/DDD/DDD', 'LLL/LLL/LLL', 'BBB/BBB/BBB'];

  // Every face, wide, slice and rotation move has an exact inverse and order dividing 4.
  for (const m of [...ALL_MOVES, ...ROTATION_MOVES]) {
    const inv = invertMove(m.name);
    ok(new Cube().applyAlg([m.name, inv]).equals(new Cube()), `${m.name} followed by ${inv} returns solved`);
    ok(new Cube().applyAlg(inv).applyAlg(m.name).equals(new Cube()), `${inv} followed by ${m.name} returns solved`);
    ok(centersReturnHome([m.name, inv]), `${m.name} ${inv} centers return home`);
    ok(new Cube().applyAlg([m.name, m.name, m.name, m.name]).equals(new Cube()), `${m.name} x4 returns solved`);
    if (m.amount === 2) ok(new Cube().applyAlg([m.name, m.name]).equals(new Cube()), `${m.name} x2 returns solved`);
  }
  for (const [a, b] of [
    ['R', "R'"], ['L', "L'"], ['U', "U'"], ['D', "D'"], ['F', "F'"], ['B', "B'"],
    ['x', "x'"], ['y', "y'"], ['z', "z'"],
  ]) {
    ok(new Cube().applyAlg([a, b]).equals(new Cube()), `${a} + ${b} identity`);
    ok(centersReturnHome([a, b]), `${a} + ${b} centers home`);
  }

  // Wide/slice/rotation decompositions agree piece-for-piece and center-for-center.
  const sameAlg = (a, b) => ok(new Cube().applyAlg(a).equals(new Cube().applyAlg(b)), `${a} equals ${b}`);
  sameAlg("r", "R M'");
  sameAlg("l", 'L M');
  sameAlg("u", "U E'");
  sameAlg("d", 'D E');
  sameAlg("f", 'F S');
  sameAlg("b", "B S'");
  sameAlg("x", "R L' M'");
  sameAlg("y", "U D' E'");
  sameAlg("z", "F B' S");

  // Explicit R / R' direction: viewed from the right face, R is clockwise.
  //  - R pulls U right column -> B left column (c=0), F right -> U right, D right -> F right, B c=0 -> D right.
  //  - R' is the exact reverse, pulling U right column -> F right column (engine letters are home-face labels).
  eq(flat(new Cube().applyAlg('R')), [
    'UUF/UUF/UUF', 'RRR/RRR/RRR', 'FFD/FFD/FFD',
    'DDB/DDB/DDB', 'LLL/LLL/LLL', 'UBB/UBB/UBB',
  ], 'solved + R rows');
  eq(flat(new Cube().applyAlg("R'")), [
    'UUB/UUB/UUB', 'RRR/RRR/RRR', 'FFU/FFU/FFU',
    'DDF/DDF/DDF', 'LLL/LLL/LLL', 'DBB/DBB/DBB',
  ], "solved + R' rows");
  eq(flat(new Cube().applyAlg("x R'")), [
    'FFU/FFU/FFU', 'RRR/RRR/RRR', 'DDF/DDF/DDF',
    'BBD/BBD/BBD', 'LLL/LLL/LLL', 'BUU/BUU/BUU',
  ], "solved + x R' rows (R' acts on spatial R slice)");

  // Aa-Perm main line from its inverse (follow-along start) to solved.
  const AA = "x R' U R' D2 R U' R' D2 R2 x'";
  eq(parseAlg(AA), ['x', "R'", 'U', "R'", 'D2', 'R', "U'", "R'", 'D2', 'R2', "x'"], 'Aa-Perm tokenization');
  const start = new Cube().applyAlg(invertAlg(AA));
  const step = start.clone();
  const states = [flat(step)];
  const centers = [[...step.centers]];
  for (const mv of parseAlg(AA)) {
    step.applyMove(mv);
    states.push(flat(step));
    centers.push([...step.centers]);
  }
  const EXPECTED = {
    0: [
      'UUU/UUU/UUU', 'LRF/RRR/RRR', 'FFB/FFF/FFF',
      'DDD/DDD/DDD', 'BLL/LLL/LLL', 'RBR/BBB/BBB',
    ],
    1: [
      'FFB/FFF/FFF', 'RRL/RRR/RRF', 'DDD/DDD/DDD',
      'BBB/BBB/RBR', 'LLL/LLL/BLL', 'UUU/UUU/UUU',
    ],
    2: [
      'FFU/FFU/FFU', 'LRF/RRR/RRR', 'DDB/DDF/DDF',
      'BBD/BBD/RBD', 'LLL/LLL/BLL', 'RUU/BUU/BUU',
    ],
  };
  for (const [idx, rows] of Object.entries(EXPECTED)) eq(states[Number(idx)], rows, `Aa-Perm state ${idx} face rows`);
  eq(centers[1], [2, 1, 3, 5, 4, 0], 'Aa-Perm after x: centers [F,R,D,B,L,U] by spatial face');
  eq(states[11], solvedFlat, 'Aa-Perm move 11 returns fully solved');

  // State 2 after x R' slice colour checks in library colours (U yellow, D white, F blue, B green, R red, L orange).
  const col = (stateIdx, face, c) => {
    const rows = states[stateIdx][FACE_ORDER.indexOf(face)].split('/');
    return rows.map((r) => LIBRARY_COLOR_NAMES[r[c]]);
  };
  const rowBackToFront = (stateIdx, face, c) => {
    // U net rows run back-to-front top-to-bottom (row 0 is z=-1 back, row 2 is z=+1 front).
    const rows = states[stateIdx][FACE_ORDER.indexOf(face)].split('/');
    return rows.map((r) => LIBRARY_COLOR_NAMES[r[c]]);
  };
  // After x (Move 1): front is White, top is 8 Blue + 1 Green (back-right corner from start), back is Yellow.
  eq(states[1][FACE_ORDER.indexOf('F')], 'DDD/DDD/DDD', 'after x: F all white');
  eq(col(1, 'F', 0), ['white', 'white', 'white'], 'after x: F left column white');
  eq(col(1, 'D', 2), ['green', 'green', 'red'], 'after x: D right column front-to-back [green, green, red]');
  eq(states[1][FACE_ORDER.indexOf('U')].replaceAll('/', '').split('').filter((x) => x === 'F').length, 8, 'after x: U 8 blue stickers');
  eq(states[1][FACE_ORDER.indexOf('U')].replaceAll('/', '').split('').filter((x) => x === 'B').length, 1, 'after x: U 1 green corner sticker');
  // After x R' (Move 2): U right column back-to-front all Yellow; B R-slice column (c=0) top-to-bottom Red, Green, Green.
  eq(rowBackToFront(2, 'U', 2), ['yellow', 'yellow', 'yellow'], 'after x R\': U right column back-to-front all yellow');
  eq(col(2, 'B', 0), ['red', 'green', 'green'], 'after x R\': B R-slice column top-to-bottom [red, green, green]');
  eq(col(2, 'D', 2), ['white', 'white', 'white'], 'after x R\': D right column front-to-back all white');
  eq(col(2, 'F', 2), ['green', 'blue', 'blue'], "after x R': F right column top-to-bottom [green, blue, blue]");
  eq(col(2, 'F', 1), ['white', 'white', 'white'], "after x R': F middle column all white");
  eq(col(2, 'F', 0), ['white', 'white', 'white'], "after x R': F left column all white");
  // Why top-right on F is Green rather than Blue: the start state's URF position holds
  // the old ULB corner, whose B (green) sticker sits on F's top-right. x carries that
  // corner to UBR (green sticker on U's back-right), then R' turns U's right column
  // into F's right column top-to-bottom, keeping the green sticker at the top.
  ok(states[2][FACE_ORDER.indexOf('F')].replaceAll('/', '') === 'DDBDDFDDF', 'after x R\': F ring exact');

  // The viewer consumes buildAlgorithmStates(); its facelet strings must match the same states.
  const viewerStates = buildAlgorithmStates(AA);
  ok(viewerStates.solved, 'Aa-Perm viewer state 11 solved');
  eq(viewerStates.moves, parseAlg(AA), 'Aa-Perm viewer moves');
  eq(viewerStates.states.length, 12, 'Aa-Perm viewer has 12 states');
  eq(viewerStates.states[0], EXPECTED[0].join('').replaceAll('/', ''), 'viewer state 0');
  eq(viewerStates.states[1], EXPECTED[1].join('').replaceAll('/', ''), 'viewer state 1');
  eq(viewerStates.states[2], EXPECTED[2].join('').replaceAll('/', ''), 'viewer state 2');
  eq(viewerStates.states[11], FACE_ORDER.map((face) => face.repeat(9)).join(''), 'viewer state 11 solved facelets');
}

// ------------------------------------------------------- PLL legend popover
{
  // Legend rows cover every PLL diagram cue in a fixed, compact order and
  // carry the short explanations + named examples users see in the popover.
  eq(PLL_LEGEND_ROWS.map((r) => r.kind), ['headlights', 'bar', 'pair', 'block', 'arrows'], 'legend rows cover all five PLL cues in order');
  eq(PLL_LEGEND_ROWS.map((r) => r.name), ['Headlights', 'Solved bar', 'Pair', 'Block', 'Piece cycle / swap'], 'legend row names');
  eq(PLL_LEGEND_ROWS.map((r) => r.tag), ['Dashed line', 'Solid 3×1 outline', 'Solid 2×1 outline', 'Solid 2×2 outline', 'Arrows'], 'legend symbol tags');
  const legendCopy = Object.fromEntries(PLL_LEGEND_ROWS.map((r) => [r.kind, r.copy]));
  ok(legendCopy.headlights.includes('Matching corners on a side, different middle edge') && legendCopy.headlights.includes('H, Z, G-Perms'), 'headlights row explains matching corners + examples H, Z, G-Perms');
  ok(legendCopy.bar.includes('Three matching stickers in a row') && legendCopy.bar.includes('F, Ua, Ub'), 'solved bar row explains three matching stickers + examples F, Ua, Ub');
  ok(legendCopy.pair.includes('Two adjacent matching stickers') && legendCopy.pair.includes('G-Perms, Ra, Rb, T'), 'pair row explains two adjacent stickers + examples G-Perms, Ra, Rb, T');
  ok(legendCopy.block.includes('Solved corner plus two adjacent edges') && legendCopy.block.includes('Aa, Ab, V'), 'block row explains corner + two edges + examples Aa, Ab, V');
  ok(legendCopy.arrows.includes('Both and Arrows modes'), 'arrows row notes it is shown in Both and Arrows modes');

  // Swatches reuse the exact card stroke/dash/arrow constants (verified
  // against real CaseSvgIcon output, not just duplicated literals).
  const hItem = stageByKey.pll.cases.find((c) => c.id === 'H');
  const aaItem = stageByKey.pll.cases.find((c) => c.id === 'Aa');
  const realBlocks = CaseSvgIcon('pll', hItem);
  const realAa = CaseSvgIcon('pll', aaItem);
  const realArrows = CaseSvgIcon('pll', hItem, { pllMode: 'arrows' });
  for (const [kind, cols, rows] of [['bar', 3, 1], ['pair', 2, 1], ['block', 2, 2]]) {
    const swatch = pllLegendSwatch(kind);
    ok(swatch.startsWith(`<svg class="pll-legend-swatch" data-legend-swatch="${kind}" data-cols="${cols}" data-rows="${rows}" viewBox="0 0 56 36"`), `${kind} swatch is a compact 56x36 legend svg`);
    ok(swatch.includes('aria-hidden="true" focusable="false"'), `${kind} swatch is decorative`);
    eq((swatch.match(/class="pll-legend-fill"/g) || []).length, 1, `${kind} swatch has one seamless muted-top fill`);
    ok(swatch.includes('fill="#2B3036"') && !swatch.includes('pll-legend-cell') && (swatch.match(/<rect /g) || []).length === 3 && !swatch.includes('<line ') && !swatch.includes('<path '), `${kind} swatch has no internal cell seams or divider lines — only seamless fill, casing and outer outline`);
    eq((swatch.match(/class="pll-legend-casing"/g) || []).length, 1, `${kind} swatch has one casing`);
    eq((swatch.match(/class="pll-legend-outline"/g) || []).length, 1, `${kind} swatch has one outline`);
    ok(swatch.includes('stroke="#0B0D10" stroke-opacity="0.82" stroke-width="3"'), `${kind} swatch casing matches card block casing`);
    ok(swatch.includes('stroke="#F4F7FB" stroke-width="1.6"'), `${kind} swatch outline matches card block outline`);
    ok(realAa.includes('stroke="#0B0D10" stroke-opacity="0.82" stroke-width="3"') && realAa.includes('stroke="#F4F7FB" stroke-width="1.6"'), `${kind} swatch constants equal the real icon block constants`);
  }
  const headSwatch = pllLegendSwatch('headlights');
  ok(headSwatch.includes('viewBox="0 0 56 36"') && headSwatch.includes('stroke-dasharray="3 2.6"'), 'headlight swatch uses the card dashed-line pattern');
  ok(headSwatch.includes('stroke="#0B0D10" stroke-opacity="0.72" stroke-width="3"'), 'headlight swatch casing matches card casing');
  ok(headSwatch.includes('stroke="#F4F7FB" stroke-width="1.5"') && headSwatch.includes('stroke-linecap="round"'), 'headlight swatch light line matches card width and round caps');
  ok(realBlocks.includes('stroke-dasharray="3 2.6"') && realBlocks.includes('stroke="#F4F7FB" stroke-width="1.5"'), 'headlight swatch constants equal real icon headlight constants');
  const arrowSwatch = pllLegendSwatch('arrows');
  ok(arrowSwatch.includes('viewBox="0 0 56 36"') && arrowSwatch.includes('markerWidth="7"') && arrowSwatch.includes('markerHeight="7"'), 'arrows swatch reuses the card arrowhead size');
  ok(arrowSwatch.includes('<path d="M0 1 L10 5 L0 9 Z" fill="#111315"/>') && realArrows.includes('<path d="M0 1 L10 5 L0 9 Z" fill="#111315"/>'), 'arrows swatch reuses the exact arrowhead shape and ink');
  ok(arrowSwatch.includes('stroke="#DCE3EA" stroke-opacity="0.85" stroke-width="4"') && realArrows.includes('stroke="#DCE3EA" stroke-opacity="0.85" stroke-width="4"'), 'arrows swatch halo matches the card halo');
  ok(arrowSwatch.includes('stroke="#111315" stroke-width="2.3"') && arrowSwatch.includes('marker-start="url(#pll-legend-arrowhead)"') && arrowSwatch.includes('marker-end="url(#pll-legend-arrowhead)"'), 'arrows swatch is a double-headed 2.3px charcoal arrow');
  ok(arrowSwatch.includes('fill="#f4cb1b"'), 'arrows swatch draws on bright default U sticker cells so the ink stays readable');
  eq(pllLegendSwatch('unknown'), '', 'unknown swatch kind renders nothing');

  // AlgorithmsView markup + dismissal wiring (read as source; the view needs a
  // browser DOM and CSS imports so it is not instantiated in Node tests).
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const algView = fs.readFileSync(path.join(rootDir, 'src', 'features', 'algorithms', 'AlgorithmsView.js'), 'utf8');
  const algCss = fs.readFileSync(path.join(rootDir, 'src', 'features', 'algorithms', 'algorithms.css'), 'utf8');
  ok(algView.includes("import { PLL_LEGEND_ROWS, pllLegendSwatch } from '../../components/CaseSvgIcon.js';"), 'AlgorithmsView renders legend swatches from CaseSvgIcon');
  ok(algView.includes('class="pll-modes" role="group" aria-label="PLL diagram style" data-pll-modes hidden') && algView.includes('class="pll-legend" data-pll-legend hidden'), 'legend wrapper sits beside .pll-modes and starts hidden');
  const modesAt = algView.indexOf('data-pll-modes hidden');
  const legendAt = algView.indexOf('data-pll-legend hidden');
  ok(modesAt > 0 && legendAt > modesAt && legendAt - modesAt < 900, 'legend trigger is placed directly after the Blocks/Both/Arrows toggle');
  ok(algView.includes('class="pll-legend-btn" type="button" data-pll-legend-btn aria-label="PLL symbol legend" aria-haspopup="dialog" aria-expanded="false" aria-controls="pll-legend-pop"'), 'legend trigger has accessible label, expanded state and popover reference');
  ok(algView.includes('class="pll-legend-pop" id="pll-legend-pop" data-pll-legend-pop role="dialog" aria-label="PLL symbol legend" hidden'), 'legend popover is a hidden labelled dialog');
  ok(algView.includes('<strong>PLL symbol legend</strong>') && algView.includes('<ul class="pll-legend-list">${legendRows}'), 'popover renders the legend heading and row list');
  ok(algView.includes('Front (<code>F</code>) is always at the bottom, matching the 3D preview. Outer strips show side sticker colors.'), 'legend footer explains front orientation and outer strip colours');
  ok(/this\.pllLegendEl\.hidden = !onPll;/.test(algView) && algView.includes('if (!onPll && this.legendOpen) this._toggleLegend(false);'), 'legend is visible on PLL only and closes on F2L/OLL');
  ok(/this\.pllLegendBtn\?\.addEventListener\('click',[\s\S]{0,120}this\._toggleLegend\(\);/.test(algView), 'clicking ? toggles the legend');
  ok(/this\.pllLegendPop\.hidden = !open;/.test(algView) && /this\.pllLegendBtn\.setAttribute\('aria-expanded', open \? 'true' : 'false'\)/.test(algView), 'toggle syncs popover hidden and aria-expanded');
  ok(algView.includes("document.addEventListener('pointerdown', this._onDocPointerDown, true)") && algView.includes("document.removeEventListener('pointerdown', this._onDocPointerDown, true)"), 'outside-click pointerdown listener is installed and removed');
  ok(/if \(this\.destroyed \|\| !this\.legendOpen\) return;[\s\S]{0,220}wrap\.contains\(e\.target\)[\s\S]{0,80}this\._toggleLegend\(false\);/.test(algView), 'pointerdown outside the legend wrapper closes it');
  ok(/if \(e\.key === 'Escape' && this\.legendOpen\) \{[\s\S]{0,220}e\.preventDefault\(\);[\s\S]{0,220}this\._toggleLegend\(false\);/.test(algView), 'Escape closes an open legend');
  ok(/setStage\(stage\) \{[\s\S]{0,160}this\._closeLegend\(\);/.test(algView), 'switching tabs closes the legend');
  ok(/openCase\(stage, id\) \{[\s\S]{0,300}this\._closeLegend\(\);/.test(algView), 'opening a follow-along case closes the legend');
  ok(/hide\(\) \{[\s\S]{0,140}this\._closeLegend\(\);/.test(algView), 'leaving the algorithms view closes the legend');
  ok(/pop\.style\.right = '0px';/.test(algView) && /rect\.left < margin/.test(algView) && /rect\.right > viewport - margin/.test(algView), 'popover right-aligns under the trigger and clamps inside the viewport');
  ok(/\.pll-legend\s*\{[^}]*position:\s*relative;/.test(algCss) && /\.pll-legend-pop\s*\{[^}]*position:\s*absolute;[^}]*right:\s*0;/.test(algCss), 'legend popover anchors beneath the ? button');
}

// ------------------------------------------------------- F2L Pass A UI contracts
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const algView = fs.readFileSync(path.join(rootDir, 'src', 'features', 'algorithms', 'AlgorithmsView.js'), 'utf8');
  const followView = fs.readFileSync(path.join(rootDir, 'src', 'components', 'FollowAlongView.js'), 'utf8');
  const cardView = fs.readFileSync(path.join(rootDir, 'src', 'components', 'CaseCard.js'), 'utf8');
  const algCss = fs.readFileSync(path.join(rootDir, 'src', 'features', 'algorithms', 'algorithms.css'), 'utf8');

  // Shared toolbar stays locked: tabs/search/filters/count remain together and
  // the F2L/PLL contextual rows sit directly beneath the toolbar divider.
  const toolbarAt = algView.indexOf('class="alg-toolbar"');
  const toolbarTabsAt = algView.indexOf('class="alg-tabs"', toolbarAt);
  const toolbarSearchAt = algView.indexOf('class="alg-search"', toolbarAt);
  const toolbarFiltersAt = algView.indexOf('class="alg-filters"', toolbarAt);
  const toolbarCountAt = algView.indexOf('data-count', toolbarAt);
  const f2lContextAt = algView.indexOf('data-f2l-context hidden');
  const pllContextAt = algView.indexOf('data-pll-context hidden');
  ok(toolbarAt > 0 && toolbarTabsAt > toolbarAt && toolbarSearchAt > toolbarTabsAt
    && toolbarFiltersAt > toolbarSearchAt && toolbarCountAt > toolbarFiltersAt
    && f2lContextAt > toolbarCountAt && pllContextAt > f2lContextAt, 'F2L/PLL contextual rows sit below the shared toolbar');
  ok(algView.includes('class="f2l-context" data-f2l-context hidden') && algView.includes('data-f2l-eo-modes') && algView.includes('data-f2l-layout-modes'), 'F2L contextual row wrapper and groups exist');
  ok(algView.includes('data-f2l-eo="all"') && algView.includes('data-f2l-eo="good"') && algView.includes('data-f2l-eo="bad"'), 'F2L EO filter buttons exist');
  ok(algView.includes('>All</button>') && algView.includes('>Good EO</button>') && algView.includes('>Bad EO</button>'), 'F2L EO button labels');
  ok(algView.includes('data-f2l-layout="stage"') && algView.includes('data-f2l-layout="mirror"') && algView.includes('>By stage</button>') && algView.includes('>Mirror pairs</button>'), 'F2L layout buttons exist');
  ok(/this\.f2lContextEl\.hidden = !onF2l;/.test(algView) && /this\.pllContextEl\.hidden = !onPll;/.test(algView), 'contextual rows show only on their stage');
  ok(/this\.f2lEO !== 'all' \|\| this\.f2lLayout === 'mirror'/.test(algView), 'collapse state respects F2L EO and mirror layout filters');
  ok(algView.includes("label: 'Mirror pairs'") && algView.includes("label: 'Self-symmetric'") && algView.includes('These three cases mirror onto themselves.'), 'Mirror pairs and Self-symmetric section markup');
  ok(algView.includes('data-mirror-pair=') && algView.includes('f2l-mirror-grid') && algView.includes('f2l-mirror-pair'), 'mirror pair grouping markup');
  ok(algView.includes('this.f2lEO = \'all\';') && algView.includes('this.f2lLayout = \'stage\';'), 'reset filters resets F2L controls');

  // Cards stay clean: icon + title + learned dot, no F2L EO/mirror additions.
  ok(!cardView.includes('case-card-reco'), 'CaseCard has no recommendation badge');
  for (const item of stageByKey.f2l.cases) {
    const html = CaseCard('f2l', item, { learned: true });
    ok(!html.includes('case-card-reco') && !html.includes('case-card-cue') && !html.includes('case-card-nick'), `${item.id} card has no added labels/cues`);
    ok(!/\bEO\b/i.test(html) && !/Mirror/i.test(html), `${item.id} card has no EO or mirror text`);
    eq((html.match(/class="case-card-title"/g) || []).length, 1, `${item.id} card keeps one title`);
    eq((html.match(/class="case-card-dot"/g) || []).length, 1, `${item.id} learned card keeps only the dot marker`);
  }

  // Case Detail F2L controls and OLL/PLL isolation.
  ok(followView.includes("let f2lControls = '';") && followView.includes('if (this.isF2L) {') && followView.includes('${f2lControls}'), 'F2L detail controls render only for F2L');
  ok(followView.includes('if (!this.isF2L || !alg) return null;') && followView.includes('resolveSlotAlg(this.item, this.f2lSlot, alg.moves)'), 'slot resolution is F2L-only');
  ok(followView.includes('data-f2l-controls') && followView.includes('data-f2l-slot="${slot}"') && followView.includes('data-f2l-setup="${value}"'), 'F2L slot switcher and setup controls exist');
  ok(followView.includes('data-f2l-eo-pill') && followView.includes('data-f2l-b-note hidden>Mirror contains B moves'), 'F2L EO pill and B-move note exist');
  ok(followView.includes('data-action="mirror-jump"') && followView.includes('data-mirror-case=') && followView.includes('data-f2l-self-chip') && followView.includes('Self-symmetric'), 'F2L mirror jump and self-symmetric chip exist');
  ok(followView.includes('Mirror: ${escapeHtml(caseLabel(this.f2lMirrorItem))}') && followView.includes("this.onOpenCase?.('f2l', targetId)"), 'mirror jump opens the paired F2L case');
  ok(followView.includes('this.activeAlgText = this.f2lResolved ? this.f2lResolved.alg') && /const text = this\.activeAlgText \|\| alg\.moves;/.test(followView), 'Copy and playback use the resolved slot algorithm');
  ok(followView.includes('const showFrCues = !nonFrSlot;') && followView.includes('${showFrCues && triggers.length ?') && followView.includes('${showFrCues && fingertricks ?'), 'FR-only trigger and fingertrick cues are hidden for non-FR slots');
  ok(followView.includes('FR-only fingertrick and trigger cues are hidden for the'), 'non-FR slots show the FR cue handling note');
  ok(followView.includes('liveEoPillState(startCube, this.f2lSetup)') && followView.includes('this.f2lBNote.hidden = !show;'), 'live EO pill and mirror B note stay synchronised');
  ok(followView.includes('current === value ? [] : [value]') && followView.includes('this.setF2lSetup('), 'y/y-prime setup buttons update the live EO pill');
  ok(followView.includes('this.f2lPairKeys = this.isF2L ? f2lSlotCubieKeys(this.f2lSlot) : null;') && followView.includes('this.f2lPairKeys = f2lSlotCubieKeys(next);'), 'slot switch updates the highlighted target pair');

  // CSS structure, responsive layout and theme tokens.
  for (const selector of ['.f2l-context', '.f2l-modes', '.f2l-mode-btn', '.f2l-mirror-grid', '.f2l-mirror-pair', '.f2l-controls', '.f2l-slot-switch', '.f2l-slot-btn', '.f2l-eo-pill.is-good', '.f2l-eo-pill.is-bad', '.f2l-b-note', '.f2l-mirror-jump', '.f2l-self-chip', '.f2l-fr-cue-note', '.f2l-setup-switch .f2l-slot-btn']) {
    ok(algCss.includes(selector), `F2L styles include ${selector}`);
  }
  ok(algCss.includes('grid-template-columns: repeat(auto-fill, minmax(282px, 302px));') && algCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr));'), 'mirror pair grid keeps cards around 146px wide');
  ok(algCss.includes('[data-bg-tone="light"] .f2l-context') && algCss.includes('.f2l-context[hidden],') && algCss.includes('.f2l-b-note[hidden] { display: none; }'), 'F2L row supports light-wallpaper tone and hidden state');
  ok(algCss.includes('.f2l-mirror-grid { grid-template-columns: minmax(0, 1fr); }') && algCss.includes('.f2l-mirror-pair { grid-template-columns: minmax(0, 1fr); }'), 'F2L mirror layout collapses responsively on narrow screens');
  ok(algCss.includes('color: var(--warn)') && algCss.includes('color: var(--accent);') && algCss.includes('background: var(--inset);'), 'F2L controls reuse theme tokens');
}
console.log(`library tests passed (${checks} checks)`);
