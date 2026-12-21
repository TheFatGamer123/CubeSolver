// Library data + helper checks:
//  - catalogue shape (119 cases, groups, curated metadata on every algorithm)
//  - every algorithm solves its own inverse (follow-along always ends solved)
//  - every curated algorithm solves the canonical reference case (AUF tolerant)
//  - static SVG icons: OLL with side strips, F2L with blacked-out non-pair stickers
//  - search, progress sanitising and case-state helpers
import assert from 'node:assert/strict';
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
import { libraryLookup, caseDisplay, renderCaseModal } from '../src/app/library.js';
import {
  buildAlgorithmStates, caseStartCube, f2lTargetFacelets, f2lFaceletRoles, pllSideStrips,
  F2L_TARGET_CUBIE_KEYS,
  LIBRARY_COLORS, LIBRARY_COLOR_NAMES, PLL_CANONICAL_STATES, canonicalPllCube, pllArrows,
  PLL_POINTS, PLL_GRID_POINTS, pllGridPoint,
} from '../src/features/algorithms/caseState.js';
import { CaseSvgIcon, clearCaseIconCache } from '../src/components/CaseSvgIcon.js';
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
  const svg = CaseSvgIcon('pll', item);
  ok(svg.startsWith('<svg') && svg.includes('case-svg-pll'), `${item.id} PLL svg`);
  ok(svg.includes('pll-arrows'), `${item.id} arrows rendered`);
  ok(!svg.includes('#3ECF8E'), `${item.id} PLL icon uses dark charcoal arrows, not mint`);
  eq((svg.match(/<marker /g) || []).length, 1, `${item.id} single arrow marker`);
  ok(svg.includes('orient="auto-start-reverse"'), `${item.id} marker flips for double heads`);
  ok(svg.includes('markerUnits="userSpaceOnUse"'), `${item.id} marker scales with viewBox`);
  ok(svg.includes('refX="10"'), `${item.id} marker tip aligns with path end`);
  ok(svg.includes('fill="#111315"'), `${item.id} charcoal arrowheads`);
  ok(svg.includes('stroke="#111315"'), `${item.id} charcoal arrow shafts`);
  ok(svg.includes('stroke-linecap="round"'), `${item.id} rounded arrow strokes`);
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
  const svg = CaseSvgIcon('pll', item);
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
    const svg2 = CaseSvgIcon('pll', it);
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
  const zSvg = CaseSvgIcon('pll', zItem);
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
console.log(`library tests passed (${checks} checks)`);
