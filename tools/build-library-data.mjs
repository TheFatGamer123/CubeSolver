// Generates the CFOP Algorithm Library data modules:
//   src/features/algorithms/data/{f2l,oll,pll}.js
//
// Case identity, groups and recognition cues still come from the solver's
// reference data (src/algs/data.js), while the algorithms shown in the library
// come from the speedsolving-first curation in tools/curation/*.mjs.
//
// Every curated algorithm (recommended and alternatives) is validated against
// the canonical case state before anything is written. PLL/F2L must leave the
// cube solved, OLL must leave F2L intact and the last layer oriented. Pre/post
// AUF turns are tolerated for PLL and OLL because an AUF never changes case
// identity (the library's 3D viewer starts from the inverse of the displayed
// algorithm itself, so every displayed line ends solved).
//
// Usage: node tools/build-library-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Cube, parseAlg, invertAlg, centersReturnHome, CORNER_DEFS, EDGE_DEFS, FACE_ORDER, CORNER_FACELETS, EDGE_FACELETS,
} from '../src/core/cubeState.js';
import { OLL_CASES, PLL_CASES, F2L_SIGNATURES } from '../src/algs/data.js';
import { F2L_CURATION } from './curation/f2l.mjs';
import { OLL_CURATION } from './curation/oll.mjs';
import { PLL_CURATION } from './curation/pll.mjs';
import { OLL_NICKNAMES } from '../src/features/algorithms/ollNicknames.js';
import { classifyF2LEO, transformAlgDetailed } from '../src/features/algorithms/f2lTools.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src', 'features', 'algorithms', 'data');

const SOLVED_FACELETS = FACE_ORDER.map((f) => f.repeat(9)).join('');
const AUF = ['', 'U', "U'", 'U2'];

const OLL_GROUP_ORDER = [
  'Cross (OCLL)', 'Dot', 'Line', 'L-Shape', 'T-Shape', 'C-Shape', 'W-Shape', 'P-Shape',
  'Awkward', 'Square', 'Lightning', 'Fish', 'Knight Move', 'Corners Oriented',
];
const OLL_GROUP_MAP = {
  OCLL: 'Cross (OCLL)',
  'Dot Case': 'Dot',
  'Line Shapes': 'Line',
  'L Shapes': 'L-Shape',
  'T Shapes': 'T-Shape',
  'C Shapes': 'C-Shape',
  'W Shapes': 'W-Shape',
  'P Shapes': 'P-Shape',
  'Awkward Shapes': 'Awkward',
  'Square Shapes': 'Square',
  'Lightning Shapes': 'Lightning',
  'Fish Shapes': 'Fish',
  'Knight Move Shapes': 'Knight Move',
  'All Corners Oriented': 'Corners Oriented',
};
const OLL_GROUP_CUES = {
  'Cross (OCLL)': 'All four top edges are oriented; only corners need turning.',
  Dot: 'No top edges are oriented — only the centre dot shows.',
  Line: 'Two opposite top edges are oriented, forming a line across the top.',
  'L-Shape': 'Two adjacent top edges are oriented, forming an L shape.',
  'T-Shape': 'Oriented yellow stickers form a T shape.',
  'C-Shape': 'Yellow stickers form a C shape, open toward one side.',
  'W-Shape': 'Yellow stickers form a W shape — two corners and two edges are oriented.',
  'P-Shape': 'A 2×2 block plus a side sticker forms a P shape.',
  Awkward: 'No clean block or bar — the awkward shapes often start with a wide move or F trigger.',
  Square: 'A 2×2 block of oriented yellow stickers sits on one side.',
  Lightning: 'A zig-zag lightning bolt of yellow runs across the top.',
  Fish: 'One corner is oriented and the yellow stickers form a fish shape.',
  'Knight Move': 'Yellow stickers form a knight-move pattern — two diagonal pairs.',
  'Corners Oriented': 'All four corners are oriented; only the edges need work.',
};

const PLL_GROUP_ORDER = ['Edges Only', 'Adjacent Swap', 'Diagonal Swap', 'G-Perms'];
const PLL_GROUP_CUES = {
  'Edges Only': 'Corners are already solved; only the edges cycle or swap.',
  'Adjacent Swap': 'Two adjacent corners are swapped — look for matching side-colour bars.',
  'Diagonal Swap': 'Two diagonal corners are swapped — check the side sticker bars.',
  'G-Perms': 'Three corners cycle while one pair of edges swaps — the G-perm family.',
};

const F2L_GROUP_ORDER = ['Basic Inserts', 'Same Color Top', 'Opposite Color Top', 'Trapped Corner', 'Trapped Edge'];
const F2L_GROUP_CUES = {
  'Basic Inserts': 'Both pieces are in the U layer. Pair them with one short trigger and drop them into the front-right slot.',
  'Same Color Top': 'Both pieces are in the U layer with the same color facing up. Pair them first, then insert.',
  'Opposite Color Top': 'Both pieces are in the U layer with opposite colors facing up. Separate, re-pair, then insert.',
  'Trapped Corner': 'The corner is trapped in the front-right slot. Pull it out while keeping the cross intact.',
  'Trapped Edge': 'The edge is trapped in the front-right slot. Free it, pair with the corner, then insert.',
};

const js = (value) => JSON.stringify(value);

// ---------------------------------------------------------------------------
// Canonical reference states + validation
// ---------------------------------------------------------------------------

function canonicalStart(stage, id) {
  let moves;
  if (stage === 'f2l') {
    const n = Number(String(id).replace(/^F2L\s+/i, ''));
    const entry = F2L_SIGNATURES.find((x) => x.id === n);
    if (!entry) throw new Error(`Unknown F2L reference case ${id}`);
    moves = entry.exampleNorm;
  } else {
    const list = stage === 'oll' ? OLL_CASES : PLL_CASES;
    const entry = list.find((x) => x.id === id);
    if (!entry) throw new Error(`Unknown ${stage.toUpperCase()} reference case ${id}`);
    const best = [...entry.algs].sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0))[0];
    if (!best) throw new Error(`${id} has no reference algorithm`);
    moves = best.moves;
  }
  return new Cube().applyAlg(invertAlg(parseAlg(moves)));
}

function f2lIntact(cube) {
  for (let p = 4; p < 8; p++) if (cube.cp[p] !== p || cube.co[p] !== 0) return false;
  for (let p = 4; p < 12; p++) if (cube.ep[p] !== p || cube.eo[p] !== 0) return false;
  return true;
}

function llOriented(cube) {
  for (let p = 0; p < 4; p++) {
    if (cube.cp[p] > 3 || cube.co[p] !== 0) return false;
    if (cube.ep[p] > 3 || cube.eo[p] !== 0) return false;
  }
  return true;
}

function topYellow(cube) {
  const fl = cube.toFacelets();
  for (let i = 0; i < 9; i++) if (fl[i] !== 'U') return false;
  return true;
}

function solvedAfter(stage, cube) {
  if (stage === 'oll') return f2lIntact(cube) && llOriented(cube) && topYellow(cube);
  return cube.toFacelets().join('') === SOLVED_FACELETS;
}

/**
 * Check one algorithm against the canonical case state. Returns
 * { ok, exact, pre, post } where pre/post are the AUF turns needed for OLL/PLL.
 */
function validateAgainstCase(stage, id, moves, start) {
  let alg;
  try {
    alg = parseAlg(moves);
  } catch (err) {
    return { ok: false, err: `parse error: ${err.message}` };
  }
  if (!alg.length) return { ok: false, err: 'empty algorithm' };
  if (stage === 'f2l') {
    const cube = start.clone().applyAlg(alg);
    return solvedAfter('f2l', cube)
      ? { ok: true, exact: true, pre: '', post: '' }
      : { ok: false, err: 'does not solve the reference F2L case' };
  }
  for (const pre of AUF) {
    for (const post of AUF) {
      const cube = start.clone();
      if (pre) cube.applyAlg(parseAlg(pre));
      cube.applyAlg(alg);
      if (post) cube.applyAlg(parseAlg(post));
      if (solvedAfter(stage, cube)) {
        return { ok: true, exact: !pre && !post, pre, post };
      }
    }
  }
  return { ok: false, err: 'does not solve the reference case (even with AUF)' };
}

// ---------------------------------------------------------------------------
// Trigger detection
// ---------------------------------------------------------------------------

const NAMED_TRIGGERS = [
  { name: 'Sexy move', seq: ['R', 'U', "R'", "U'"] },
  { name: 'Reverse sexy', seq: ['R', "U'", "R'", 'U'] },
  { name: 'Left sexy', seq: ["L'", "U'", 'L', 'U'] },
  { name: 'Left reverse sexy', seq: ["L'", 'U', 'L', "U'"] },
  { name: 'Sledgehammer', seq: ["R'", 'F', 'R', "F'"] },
  { name: 'Hedge', seq: ['F', "R'", "F'", 'R'] },
  { name: 'Left sledgehammer', seq: ['L', "F'", "L'", 'F'] },
  { name: 'Sune', seq: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"] },
  { name: 'Anti-Sune', seq: ['R', 'U2', "R'", "U'", 'R', "U'", "R'"] },
  { name: 'Anti-Sune', seq: ["R'", "U'", 'R', "U'", "R'", 'U2', 'R'] },
  { name: "F' U' F insert", seq: ["F'", "U'", 'F'] },
  { name: "F' U F insert", seq: ["F'", 'U', 'F'] },
  { name: 'F (sexy) F\'', seq: ['F', 'R', 'U', "R'", "U'", "F'"] },
  { name: 'f (sexy) f\'', seq: ['f', 'R', 'U', "R'", "U'", "f'"] },
];
// Short R/U triggers only surface when no more specific named trigger matched.
const FALLBACK_TRIGGERS = [
  { name: "R U R' insert", seq: ['R', 'U', "R'"] },
  { name: "R U' R' insert", seq: ['R', "U'", "R'"] },
  { name: "L' U' L insert", seq: ["L'", "U'", 'L'] },
  { name: "L' U L insert", seq: ["L'", 'U', 'L'] },
];

function splitMove(token) {
  if (token.endsWith("'")) return { base: token.slice(0, -1), suffix: "'" };
  if (token.endsWith('2')) return { base: token.slice(0, -1), suffix: '2' };
  return { base: token, suffix: '' };
}

function matchSequence(tokens, seq) {
  for (let i = 0; i + seq.length <= tokens.length; i++) {
    let hit = true;
    for (let j = 0; j < seq.length; j++) {
      if (tokens[i + j] !== seq[j]) { hit = false; break; }
    }
    if (hit) return i;
  }
  return -1;
}

function containsCyclic(tokens, seq) {
  if (seq.length > tokens.length) return false;
  for (let rot = 0; rot < seq.length; rot++) {
    const rotated = seq.slice(rot).concat(seq.slice(0, rot));
    if (matchSequence(tokens, rotated) >= 0) return true;
  }
  return false;
}

function detectTriggers(stage, moves, extraTriggers) {
  const tokens = parseAlg(moves);
  const extras = (Array.isArray(extraTriggers) ? extraTriggers : [])
    .map((t) => String(t).trim()).filter(Boolean);
  const coveredByExtra = (name) => {
    const lower = name.toLowerCase();
    return extras.some((e) => {
      const el = e.toLowerCase();
      return el === lower || el.startsWith(lower);
    });
  };

  const out = [];
  const push = (name) => {
    if (!out.some((t) => t.toLowerCase() === name.toLowerCase())) out.push(name);
  };

  // Named triggers: any cyclic rotation counts, so `U R U' R'` still reads as
  // reverse sexy when it starts mid-trigger.
  for (const def of NAMED_TRIGGERS) {
    if (containsCyclic(tokens, def.seq) && !coveredByExtra(def.name)) push(def.name);
  }

  const parts = tokens.map((t) => ({ token: t, ...splitMove(t) }));
  const hasBase = (base) => parts.some((p) => p.base === base);

  for (const [base, label] of [['M', 'M-slice'], ['E', 'E-slice'], ['S', 'S-slice']]) {
    if (hasBase(base) && !coveredByExtra(label)) push(label);
  }
  for (const [base, label] of [['r', 'Wide r'], ['l', 'Wide l'], ['u', 'Wide u'], ['f', 'Wide f'], ['d', 'Wide d'], ['b', 'Wide b']]) {
    if (hasBase(base) && !coveredByExtra(label)) push(label);
  }
  for (const [base, label] of [['x', 'x rotation'], ['y', 'y rotation'], ['z', 'z rotation']]) {
    if (hasBase(base) && !coveredByExtra(label)) push(label);
  }
  for (const base of ['U', 'R', 'D']) {
    const label = `${base}2 double flick`;
    if (hasBase(base) && parts.some((p) => p.base === base && p.suffix === '2') && !coveredByExtra(label)) push(label);
  }
  if (!out.length) {
    for (const def of FALLBACK_TRIGGERS) {
      if (matchSequence(tokens, def.seq) >= 0 && !coveredByExtra(def.name)) {
        push(def.name);
        break;
      }
    }
  }
  for (const e of extras) push(e);
  return out;
}

// ---------------------------------------------------------------------------
// Curation merging
// ---------------------------------------------------------------------------

function buildCuratedAlgs(stage, id, curationEntry, start) {
  if (!curationEntry || !curationEntry.rec) {
    throw new Error(`${stage.toUpperCase()} ${id}: missing curation entry`);
  }
  const raw = [
    { tag: 'recommended', recommended: true, weight: 1000, data: curationEntry.rec },
    ...(curationEntry.alts || []).map((data, i) => ({
      tag: `alternative ${i + 1}`, recommended: false, weight: 500 - i, data,
    })),
  ];
  return raw.map(({ tag, recommended, weight, data }) => {
    const where = `${stage.toUpperCase()} ${id} [${tag}]`;
    const moves = String(data.moves || '').trim();
    if (!moves) throw new Error(`${where}: missing moves`);
    const check = validateAgainstCase(stage, id, moves, start);
    if (!check.ok) throw new Error(`${where}: ${check.err} — "${moves}"`);
    const parsed = parseAlg(moves);
    const roundTrip = new Cube().applyAlg(invertAlg(parsed));
    roundTrip.applyAlg(parsed);
    // centersReturnHome catches net whole-cube rotations (x/y/z, wide and slice
    // turns that leave the center caps rotated), which the piece round-trip
    // alone cannot see because it always cancels out.
    if (!centersReturnHome(parsed) || roundTrip.toFacelets().join('') !== SOLVED_FACELETS) {
      throw new Error(`${where}: does not end solved from its own inverse (net rotation?) — "${moves}"`);
    }

    const problems = [];
    if (!(Number.isInteger(data.difficulty) && data.difficulty >= 1 && data.difficulty <= 5)) problems.push('difficulty must be an integer 1-5');
    if (typeof data.fingertricks !== 'string' || !data.fingertricks.trim()) problems.push('missing fingertricks');
    for (const field of ['pros', 'cons']) {
      if (!Array.isArray(data[field]) || !data[field].length || data[field].some((s) => typeof s !== 'string' || !s.trim())) {
        problems.push(`missing/invalid ${field}`);
      }
    }
    if (!recommended && (typeof data.label !== 'string' || !data.label.trim())) problems.push('missing label');
    if (data.extraTriggers !== undefined && (!Array.isArray(data.extraTriggers) || data.extraTriggers.some((s) => typeof s !== 'string' || !s.trim()))) {
      problems.push('invalid extraTriggers');
    }
    if (data.note !== undefined && typeof data.note !== 'string') problems.push('invalid note');
    if (problems.length) throw new Error(`${where}: ${problems.join('; ')}`);

    const entry = {
      moves,
      weight,
      recommended,
      label: recommended ? '' : data.label.trim(),
      moveCount: parseAlg(moves).length,
      difficulty: data.difficulty,
      fingertricks: data.fingertricks.trim(),
      triggers: detectTriggers(stage, moves, data.extraTriggers),
      pros: data.pros.map((s) => s.trim()),
      cons: data.cons.map((s) => s.trim()),
    };
    if (data.note && data.note.trim()) entry.note = data.note.trim();
    return entry;
  });
}

function checkCurationCoverage(stage, referenceIds, curation) {
  const curIds = Object.keys(curation);
  const refSet = new Set(referenceIds);
  const curSet = new Set(curIds);
  const missing = referenceIds.filter((id) => !curSet.has(id));
  const extra = curIds.filter((id) => !refSet.has(id));
  if (missing.length) throw new Error(`${stage.toUpperCase()}: curation is missing ${missing.join(', ')}`);
  if (extra.length) throw new Error(`${stage.toUpperCase()}: curation has unknown case(s) ${extra.join(', ')}`);
}

// ---------------------------------------------------------------------------
// Stage builders
// ---------------------------------------------------------------------------

function sourceGroupOfOll(id) {
  const n = Number(String(id).replace(/^OLL\s+/i, ''));
  const table = {
    'Dot Case': [1, 2, 3, 4, 17, 18, 19, 20],
    'Square Shapes': [5, 6],
    'Lightning Shapes': [7, 8, 11, 12, 39, 40],
    'Fish Shapes': [9, 10, 35, 37],
    'Knight Move Shapes': [13, 14, 15, 16],
    OCLL: [21, 22, 23, 24, 25, 26, 27],
    'All Corners Oriented': [28, 57],
    'Awkward Shapes': [29, 30, 41, 42],
    'P Shapes': [31, 32, 43, 44],
    'T Shapes': [33, 45],
    'C Shapes': [34, 46],
    'W Shapes': [36, 38],
    'L Shapes': [47, 48, 49, 50, 53, 54],
    'Line Shapes': [51, 52, 55, 56],
  };
  for (const [group, nums] of Object.entries(table)) if (nums.includes(n)) return group;
  throw new Error(`No source group for ${id}`);
}

function buildOll() {
  checkCurationCoverage('oll', OLL_CASES.map((c) => c.id), OLL_CURATION);
  const cases = OLL_CASES.map((c) => {
    const n = Number(c.id.replace(/^OLL\s+/i, ''));
    const srcGroup = sourceGroupOfOll(c.id);
    const group = OLL_GROUP_MAP[srcGroup];
    if (!group) throw new Error(`Unmapped OLL group "${srcGroup}" for ${c.id}`);
    const nickname = OLL_NICKNAMES[n];
    if (!nickname) throw new Error(`Missing OLL nickname for ${c.id}`);
    let recognition = OLL_GROUP_CUES[group];
    if (c.id === 'OLL 28') recognition = 'All four corners are oriented; only the edges need flipping.';
    if (c.id === 'OLL 57') recognition = 'The last layer is already fully oriented (solved OLL).';
    const start = canonicalStart('oll', c.id);
    return {
      id: c.id,
      number: n,
      name: c.id,
      nickname,
      group,
      subgroup: srcGroup,
      recognition,
      algs: buildCuratedAlgs('oll', c.id, OLL_CURATION[c.id], start),
      diagram: { type: 'oll', view: 'top' },
    };
  }).sort((a, b) => a.number - b.number);
  const groups = OLL_GROUP_ORDER.map((label) => ({ label, cue: OLL_GROUP_CUES[label] }));
  return { groups, cases };
}

const PLL_SOURCE_GROUPS = {
  EPLL: ['h', 'ua', 'ub', 'z'],
  'Adj Swap': ['aa', 'ab', 'f', 'ga', 'gb', 'gc', 'gd', 'ja', 'jb', 'ra', 'rb', 't'],
  'Opp Swap': ['e', 'na', 'nb', 'v', 'y'],
};

function pllSourceGroup(id) {
  const key = String(id).toLowerCase();
  for (const [group, ids] of Object.entries(PLL_SOURCE_GROUPS)) if (ids.includes(key)) return group;
  throw new Error(`No source group for PLL ${id}`);
}

function pllGroupOf(c) {
  const src = pllSourceGroup(c.id);
  if (src === 'EPLL') return 'Edges Only';
  if (src === 'Opp Swap') return 'Diagonal Swap';
  if (/^G[a-d]$/i.test(c.id)) return 'G-Perms';
  return 'Adjacent Swap';
}

function pllRecognition(c, group) {
  if (c.id === 'H') return 'All four corners are solved; opposite edges swap in pairs (H-perm).';
  if (c.id === 'Z') return 'All four corners are solved; adjacent edges swap in pairs (Z-perm).';
  if (c.id === 'Ua' || c.id === 'Ub') return 'All four corners are solved; three edges cycle around the top.';
  return PLL_GROUP_CUES[group];
}

function buildPll() {
  checkCurationCoverage('pll', PLL_CASES.map((c) => c.id), PLL_CURATION);
  const cases = PLL_CASES.map((c) => {
    const group = pllGroupOf(c);
    const src = pllSourceGroup(c.id);
    const start = canonicalStart('pll', c.id);
    return {
      id: c.id,
      name: `${c.id}-Perm`,
      group,
      subgroup: src === 'EPLL' ? 'EPLL' : (src === 'Opp Swap' ? 'Diagonal Swap' : 'Adjacent Swap'),
      recognition: pllRecognition(c, group),
      algs: buildCuratedAlgs('pll', c.id, PLL_CURATION[c.id], start),
      diagram: { type: 'pll', view: 'top', arrows: true },
    };
  });
  const groups = PLL_GROUP_ORDER.map((label) => ({ label, cue: PLL_GROUP_CUES[label] }));
  return { groups, cases };
}

// F2L target slot is the standard front-right pair: home corner DFR (4) and
// home edge FR (8), using the ordinary solved cube as the reference frame.
function inspectF2L(c) {
  const moves = parseAlg(c.exampleNorm);
  const start = new Cube().applyAlg(invertAlg(moves));
  const cornerPos = start.cp.indexOf(4);
  const cornerOri = start.co[cornerPos];
  const edgePos = start.ep.indexOf(8);
  const edgeOri = start.eo[edgePos];
  const cornerInU = cornerPos < 4;
  const edgeInU = edgePos < 4;
  const cornerSolved = cornerPos === 4 && cornerOri === 0;
  const edgeSolved = edgePos === 8 && edgeOri === 0;
  let group;
  if (cornerInU && edgeInU) {
    if (c.group === 'Free Pairs' || moves.length <= 5) group = 'Basic Inserts';
    else {
      const fl = start.toFacelets();
      const cIdx = CORNER_FACELETS[cornerPos][CORNER_DEFS[cornerPos].faces.indexOf('U')];
      const eIdx = EDGE_FACELETS[edgePos][EDGE_DEFS[edgePos].faces.indexOf('U')];
      group = fl[cIdx] === fl[eIdx] ? 'Same Color Top' : 'Opposite Color Top';
    }
  } else if (!cornerInU && (!cornerSolved || edgeInU)) {
    // Corner stuck in the slot (twisted, wrong slot, or already solved while
    // the edge is still in the U layer).
    group = 'Trapped Corner';
  } else {
    // Edge stuck in the slot, including the flipped-edge case where the
    // corner is already solved.
    group = 'Trapped Edge';
  }
  let recognition = F2L_GROUP_CUES[group];
  if (group === 'Trapped Corner' && cornerSolved) {
    recognition = 'The corner is already solved in the front-right slot. Set up the edge and insert the pair with a short trigger.';
  } else if (group === 'Trapped Edge' && edgeSolved) {
    recognition = 'The edge is already solved in the front-right slot. Set up the corner and insert it without disturbing the edge.';
  }
  return { group, recognition, cornerSolved, edgeSolved, moves, start };
}

function targetPairSignature(cube) {
  const cornerPos = cube.cp.indexOf(4); // home DFR corner
  const edgePos = cube.ep.indexOf(8); // home FR edge
  return `${cornerPos}:${cube.co[cornerPos]}:${edgePos}:${cube.eo[edgePos]}`;
}

// Pair every F2L case with the case obtained by mirroring its primary line
// across the FR diagonal (F <-> R). Target-pair configurations are compared
// modulo AUF, because U turns only relabel the free last-layer pieces.
function f2lMirrorMap(cases) {
  const starts = new Map();
  for (const c of cases) {
    const moves = parseAlg(c.algs[0].moves);
    starts.set(c.id, { moves, start: new Cube().applyAlg(invertAlg(moves)) });
  }
  const bySignature = new Map();
  for (const [id, { start }] of starts) {
    for (const auf of AUF) {
      const cube = auf ? start.clone().applyAlg(parseAlg(auf)) : start;
      const signature = targetPairSignature(cube);
      const list = bySignature.get(signature) || [];
      if (!list.includes(id)) list.push(id);
      bySignature.set(signature, list);
    }
  }
  const mirrorOf = new Map();
  for (const c of cases) {
    const { moves } = starts.get(c.id);
    const diag = transformAlgDetailed(moves, 'diag');
    if (!diag.ok) throw new Error(`f2l: ${c.id} diagonal mirror skipped ${diag.skipped.join(' ')}`);
    const mirrorStart = new Cube().applyAlg(invertAlg(parseAlg(diag.alg)));
    const candidates = [...new Set(bySignature.get(targetPairSignature(mirrorStart)) || [])];
    if (candidates.length !== 1) {
      throw new Error(`f2l: ${c.id} diagonal mirror matched ${candidates.length} cases (${candidates.join(', ')})`);
    }
    mirrorOf.set(c.id, candidates[0]);
  }
  return mirrorOf;
}

function buildF2l() {
  const ids = F2L_SIGNATURES.map((c) => `F2L ${c.id}`);
  checkCurationCoverage('f2l', ids, F2L_CURATION);
  const cases = F2L_SIGNATURES.map((c) => {
    const id = `F2L ${c.id}`;
    const info = inspectF2L(c);
    return {
      id,
      number: c.id,
      name: id,
      group: info.group,
      subgroup: c.group,
      recognition: info.recognition,
      algs: buildCuratedAlgs('f2l', id, F2L_CURATION[id], info.start),
      originalExample: c.example,
      signature: c.sig,
      diagram: { type: 'f2l', view: 'isometric' },
    };
  }).sort((a, b) => a.number - b.number);
  const mirrorOf = f2lMirrorMap(cases);
  for (const c of cases) {
    const moves = parseAlg(c.algs[0].moves);
    const start = new Cube().applyAlg(invertAlg(moves));
    c.mirrorOf = mirrorOf.get(c.id);
    c.eo = classifyF2LEO(start).eo;
    c.slotAlgs = {};
  }
  const groups = F2L_GROUP_ORDER.map((label) => ({ label, cue: F2L_GROUP_CUES[label] }));
  return { groups, cases };
}

// ---------------------------------------------------------------------------
// Emit
// ---------------------------------------------------------------------------

function emit(stage, { groups, cases }) {
  const file = path.join(outDir, `${stage}.js`);
  const text = `// Generated by tools/build-library-data.mjs — do not edit by hand.\n` +
    `// ${stage.toUpperCase()} cases for the CFOP Algorithm Library, with curated\n` +
    `// speedsolving-first algorithms and execution metadata.\n\n` +
    `export const ${stage.toUpperCase()}_GROUPS = ${js(groups)};\n\n` +
    `export const ${stage.toUpperCase()}_CASES = ${js(cases)};\n`;
  fs.writeFileSync(file, text, 'utf8');
  const algCount = cases.reduce((n, c) => n + c.algs.length, 0);
  console.log(`${path.relative(root, file)}: ${cases.length} cases, ${algCount} algorithms, ${groups.length} groups`);
  return { groups, cases };
}

fs.mkdirSync(outDir, { recursive: true });
const f2l = emit('f2l', buildF2l());
const oll = emit('oll', buildOll());
const pll = emit('pll', buildPll());

for (const [stage, data] of [['f2l', f2l], ['oll', oll], ['pll', pll]]) {
  const byId = new Map(data.cases.map((c) => [c.id, c]));
  for (const c of data.cases) {
    const g = data.groups.find((x) => x.label === c.group);
    if (!g) throw new Error(`${stage}: unknown group ${c.group}`);
    if (!c.algs.length) throw new Error(`${stage}: ${c.id} has no algorithms`);
    if (!c.algs[0].recommended || c.algs[0].weight !== 1000) throw new Error(`${stage}: ${c.id} recommended algorithm is not first`);
    if (byId.size !== data.cases.length) throw new Error(`${stage}: duplicate case ids`);
  }
}
const counts = (data, order) => Object.fromEntries(order.map((g) => [g, data.cases.filter((c) => c.group === g).length]));
console.log('F2L group counts:', JSON.stringify(counts(f2l, F2L_GROUP_ORDER)));
console.log('OLL group counts:', JSON.stringify(counts(oll, OLL_GROUP_ORDER)));
console.log('PLL group counts:', JSON.stringify(counts(pll, PLL_GROUP_ORDER)));
