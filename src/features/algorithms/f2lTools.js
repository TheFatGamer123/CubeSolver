// Pure-JS F2L helpers: edge orientation, mirror/slot move transforms, and
// per-slot algorithm resolution.
//
// Everything here works from the real cubie state in core/cubeState.js. EO is
// always evaluated against the active holding orientation (the colours of the
// F/B and U/D centre caps), never against hardcoded green/blue assumptions.
import {
  Cube, parseAlg, invertAlg, FACE_ORDER, EDGE_DEFS, edgeColorsAt,
} from '../../core/cubeState.js';

export const F2L_SLOTS = ['FR', 'FL', 'BR', 'BL'];

// Slot geometry in the engine's Kociemba-compatible indexing:
//   corners 4 DFR, 5 DLF, 6 DBL, 7 DRB
//   edges   8 FR,  9 FL, 10 BL, 11 BR
// `keys` match CubeViewport3D highlight ids (c<home corner>, e<home edge>).
export const F2L_SLOT_INFO = {
  FR: { corner: 4, edge: 8, keys: ['c4', 'e8'], symmetry: null },
  FL: { corner: 5, edge: 9, keys: ['c5', 'e9'], symmetry: 'M_LR' },
  BR: { corner: 7, edge: 11, keys: ['c7', 'e11'], symmetry: 'M_FB' },
  BL: { corner: 6, edge: 10, keys: ['c6', 'e10'], symmetry: 'y2' },
};

export const F2L_SLOT_SYMMETRY = {
  FR: null,
  FL: 'M_LR',
  BR: 'M_FB',
  BL: 'y2',
};

// Move maps: base -> [newBase, invertDirection].
// Half turns (suffix 2) map to newBase + '2'; direction is irrelevant.
// Derived from the exact geometric symmetries so wide, slice and whole-cube
// rotation tokens stay valid notation in the transformed line.
const MOVE_MAPS = {
  // Left-right mirror (x -> -x): maps the FR slot onto FL.
  M_LR: {
    U: ['U', 1], D: ['D', 1], R: ['L', 1], L: ['R', 1], F: ['F', 1], B: ['B', 1],
    u: ['u', 1], d: ['d', 1], r: ['l', 1], l: ['r', 1], f: ['f', 1], b: ['b', 1],
    M: ['M', 0], E: ['E', 1], S: ['S', 1],
    x: ['x', 0], y: ['y', 1], z: ['z', 1],
  },
  // Front-back mirror (z -> -z): maps the FR slot onto BR.
  M_FB: {
    U: ['U', 1], D: ['D', 1], R: ['R', 1], L: ['L', 1], F: ['B', 1], B: ['F', 1],
    u: ['u', 1], d: ['d', 1], r: ['r', 1], l: ['l', 1], f: ['b', 1], b: ['f', 1],
    M: ['M', 1], E: ['E', 1], S: ['S', 0],
    x: ['x', 1], y: ['y', 1], z: ['z', 0],
  },
  // Half-turn about the U/D axis: maps the FR slot onto BL.
  y2: {
    U: ['U', 0], D: ['D', 0], R: ['L', 0], L: ['R', 0], F: ['B', 0], B: ['F', 0],
    u: ['u', 0], d: ['d', 0], r: ['l', 0], l: ['r', 0], f: ['b', 0], b: ['f', 0],
    M: ['M', 1], E: ['E', 0], S: ['S', 1],
    x: ['x', 1], y: ['y', 0], z: ['z', 1],
  },
  // Diagonal mirror across the plane x = z (F <-> R): keeps FR fixed and
  // pairs F2L cases with their mirror twins.
  diag: {
    U: ['U', 1], D: ['D', 1], R: ['F', 1], L: ['B', 1], F: ['R', 1], B: ['L', 1],
    u: ['u', 1], d: ['d', 1], r: ['f', 1], l: ['b', 1], f: ['r', 1], b: ['l', 1],
    M: ['S', 0], E: ['E', 1], S: ['M', 0],
    x: ['z', 1], y: ['y', 1], z: ['x', 1],
  },
};

const SYMMETRY_ALIASES = {
  m_lr: 'M_LR', lr: 'M_LR', mlr: 'M_LR', leftright: 'M_LR', 'left-right': 'M_LR',
  m_fb: 'M_FB', fb: 'M_FB', mfb: 'M_FB', frontback: 'M_FB', 'front-back': 'M_FB',
  y2: 'y2', y180: 'y2', rotate180: 'y2',
  diag: 'diag', diagonal: 'diag', m_diag: 'diag', mdiag: 'diag', 'f<->r': 'diag',
};

const TOKEN_RE = /^([UDLRFBudlrfbMESxyz])(['2]?)$/;
const WIDE_TOKEN_RE = /^([UDLRFB])w(['2]?)$/;
const IDENTITY_SYMMETRIES = new Set(['', 'identity', 'none', 'id', 'fr']);

/** Resolve a symmetry name to its canonical key; valid false for unknown names. */
export function resolveSymmetry(symmetry) {
  if (symmetry == null) return { valid: true, key: null };
  const raw = String(symmetry).trim().toLowerCase();
  if (IDENTITY_SYMMETRIES.has(raw)) return { valid: true, key: null };
  const key = SYMMETRY_ALIASES[raw];
  if (key) return { valid: true, key };
  return { valid: false, key: null };
}

export function normalizeSlot(slot) {
  const key = String(slot ?? 'FR').trim().toUpperCase();
  return F2L_SLOT_INFO[key] ? key : null;
}

function splitLooseTokens(source) {
  return String(source ?? '')
    .replace(/[(),[\]]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function safeTokens(input) {
  if (Array.isArray(input)) return input.map((token) => String(token).trim()).filter(Boolean);
  const raw = String(input ?? '').trim();
  if (!raw) return [];
  try {
    return parseAlg(raw);
  } catch (err) {
    return splitLooseTokens(raw);
  }
}

/**
 * Transform one move token under a symmetry. Returns a structured result so
 * unsupported tokens are flagged and skipped rather than emitted raw.
 */
export function transformMoveDetailed(move, symmetry) {
  const original = String(move ?? '').trim();
  const wide = WIDE_TOKEN_RE.exec(original);
  // Normalise standard wide notation (Rw, Rw', Rw2) to the engine's lower-case
  // wide token before applying the map so output is always canonical notation.
  const token = wide ? `${wide[1].toLowerCase()}${wide[2]}` : original;
  const sym = resolveSymmetry(symmetry);
  if (!sym.valid) return { ok: false, move: null, token: original, reason: 'unknown-symmetry' };
  const match = TOKEN_RE.exec(token);
  if (!match) return { ok: false, move: null, token: original, reason: 'unsupported-token' };
  if (!sym.key) return { ok: true, move: token, token: original };
  const [, base, suffix] = match;
  const rule = MOVE_MAPS[sym.key][base];
  if (!rule) return { ok: false, move: null, token, reason: 'unsupported-token' };
  const [newBase, invert] = rule;
  if (suffix === '2') return { ok: true, move: `${newBase}2`, token: original };
  const flipped = (suffix === "'") !== Boolean(invert);
  return { ok: true, move: flipped ? `${newBase}'` : newBase, token: original };
}

/** Transform one move token or return null when unsupported. */
export function transformMove(move, symmetry) {
  const result = transformMoveDetailed(move, symmetry);
  return result.ok ? result.move : null;
}

/**
 * Transform a whole algorithm. Unsupported tokens are skipped and listed in
 * `skipped`; `ok` is true only when every token transformed. The output is
 * always built from known-valid move tokens.
 */
export function transformAlgDetailed(input, symmetry) {
  const sym = resolveSymmetry(symmetry);
  const tokens = safeTokens(input);
  if (!sym.valid) {
    return {
      ok: false, moves: [], alg: '', skipped: tokens.slice(), symmetry: null,
      error: `Unknown symmetry: ${symmetry}`,
    };
  }
  const moves = [];
  const skipped = [];
  for (const token of tokens) {
    const result = transformMoveDetailed(token, symmetry);
    if (result.ok && result.move) moves.push(result.move);
    else skipped.push(token);
  }
  return {
    ok: skipped.length === 0,
    moves,
    alg: moves.join(' '),
    skipped,
    symmetry: sym.key,
  };
}

/** Convenience wrapper returning only the transformed notation string. */
export function transformAlg(input, symmetry) {
  return transformAlgDetailed(input, symmetry).alg;
}

/** Transform an algorithm for a target F2L slot (FR is the identity). */
export function transformAlgForSlotDetailed(input, slot) {
  const normalized = normalizeSlot(slot);
  if (!normalized) {
    const tokens = safeTokens(input);
    return {
      ok: false, moves: [], alg: '', skipped: tokens, symmetry: null,
      slot: String(slot ?? ''), error: `Unknown F2L slot: ${slot}`,
    };
  }
  const symmetry = F2L_SLOT_SYMMETRY[normalized];
  const result = transformAlgDetailed(input, symmetry);
  return { ...result, slot: normalized, symmetry };
}

export function transformAlgForSlot(input, slot) {
  return transformAlgForSlotDetailed(input, slot).alg;
}

export function isOuterBMove(move) {
  return /^B(?:['2])?$/.test(String(move ?? '').trim());
}

/** True when an algorithm contains an outer B, B' or B2 move. */
export function algContainsB(input) {
  const tokens = safeTokens(input);
  return tokens.some(isOuterBMove);
}

/**
 * Resolve the algorithm for a case in a given slot:
 *   1. `item.slotAlgs[slot]` override when populated and parseable,
 *   2. otherwise the verified mirror/slot transform of `baseMoves`.
 * Returns the notation plus flags for B moves and whether it was auto-mirrored.
 */
export function resolveSlotAlg(item, slot, baseMoves) {
  const normalized = normalizeSlot(slot);
  if (!normalized) {
    const tokens = safeTokens(baseMoves);
    return {
      ok: false, slot: String(slot ?? ''), source: 'invalid-slot', symmetry: null,
      moves: [], alg: '', skipped: tokens, containsB: false, autoMirrored: false,
      bMoveFlag: false, error: `Unknown F2L slot: ${slot}`,
    };
  }
  const symmetry = F2L_SLOT_SYMMETRY[normalized];
  const overrides = item && item.slotAlgs && typeof item.slotAlgs === 'object' ? item.slotAlgs : null;
  const overrideRaw = overrides ? overrides[normalized] : null;
  if (typeof overrideRaw === 'string' && overrideRaw.trim()) {
    let parsed = null;
    try {
      const candidate = parseAlg(overrideRaw.trim());
      if (candidate.length) parsed = candidate;
    } catch (err) {
      parsed = null;
    }
    if (parsed) {
      return {
        ok: true,
        slot: normalized,
        source: 'override',
        symmetry,
        moves: parsed,
        alg: parsed.join(' '),
        skipped: [],
        containsB: parsed.some(isOuterBMove),
        autoMirrored: false,
        bMoveFlag: false,
      };
    }
  }
  const detailed = transformAlgForSlotDetailed(baseMoves, normalized);
  const containsB = detailed.moves.some(isOuterBMove);
  const autoMirrored = Boolean(symmetry);
  return {
    ...detailed,
    slot: normalized,
    source: autoMirrored ? 'transform' : 'original',
    containsB,
    autoMirrored,
    bMoveFlag: Boolean(autoMirrored && detailed.ok && containsB),
  };
}

// ---------------------------------------------------------------------------
// F2L edge orientation
// ---------------------------------------------------------------------------

/** Active holding orientation from the centre caps currently on each side. */
export function orientationFromCube(cube) {
  const colorOn = (spatialFace) => FACE_ORDER[cube.centers[FACE_ORDER.indexOf(spatialFace)]];
  return {
    up: colorOn('U'),
    down: colorOn('D'),
    front: colorOn('F'),
    back: colorOn('B'),
  };
}

/**
 * Classify the four F2L edges relative to the active holding orientation.
 *
 * F2L edges are edges holding one front/back colour and one left/right colour.
 *  - In the U or D layer: front/back colour facing U/D is `good`
 *    (solvable in <R,U,L,D> without rotating); facing a side is `bad`.
 *  - In the E (middle) layer: front/back colour facing F/B is `good`;
 *    facing L/R is `bad`.
 *
 * @param {Cube} cube
 * @param {{up?: string, down?: string, front?: string, back?: string}} [orientation]
 */
export function classifyF2LEO(cube, orientation = null) {
  if (!cube || !cube.ep || !cube.eo) throw new Error('classifyF2LEO needs a Cube state.');
  const derived = orientationFromCube(cube);
  const o = orientation
    ? {
      up: orientation.up ?? derived.up,
      down: orientation.down ?? derived.down,
      front: orientation.front ?? derived.front,
      back: orientation.back ?? derived.back,
    }
    : derived;
  const fbColors = new Set([o.front, o.back]);
  const udColors = new Set([o.up, o.down]);
  const lrColors = new Set(FACE_ORDER.filter((color) => !fbColors.has(color) && !udColors.has(color)));

  const edges = [];
  for (let position = 0; position < 12; position++) {
    const def = EDGE_DEFS[position];
    // edgeColorsAt returns the colour on each spatial face of the position.
    const colors = edgeColorsAt(cube.ep[position], position, cube.eo[position]);
    const fbIdx = colors.findIndex((color) => fbColors.has(color));
    const lrIdx = colors.findIndex((color) => lrColors.has(color));
    if (fbIdx < 0 || lrIdx < 0) continue; // not one of the four F2L edges
    const y = def.pos[1];
    const layer = y > 0 ? 'U' : (y < 0 ? 'D' : 'E');
    const face = def.faces[fbIdx];
    const good = layer === 'E'
      ? (face === 'F' || face === 'B')
      : (face === 'U' || face === 'D');
    edges.push({
      position,
      piece: cube.ep[position],
      layer,
      face,
      fbColor: colors[fbIdx],
      lrColor: colors[lrIdx],
      colors,
      good,
    });
  }
  const badCount = edges.reduce((count, edge) => count + (edge.good ? 0 : 1), 0);
  const goodCount = edges.length - badCount;
  const eo = badCount === 0 ? 'good' : 'bad';
  return { eo, good: eo === 'good', goodCount, badCount, edges, orientation: o };
}

/** Classify the inverse-start state of an algorithm at its active orientation. */
export function f2lEOForAlg(movesInput) {
  const moves = Array.isArray(movesInput) ? movesInput.slice() : parseAlg(movesInput);
  const startCube = new Cube().applyAlg(invertAlg(moves));
  return classifyF2LEO(startCube);
}

/** Canonical FR EO string (`good`/`bad`) for an algorithm's inverse state. */
export function canonicalFrEO(movesInput) {
  return f2lEOForAlg(movesInput).eo;
}

// ---------------------------------------------------------------------------
// Move-sequence rotationless helper
// ---------------------------------------------------------------------------
const FB_BASES = new Set(['F', 'B', 'f', 'b']);
const ROTATION_BASES = new Set(['x', 'y', 'z']);
const SLICE_BASES = new Set(['M', 'E', 'S']);
const WIDE_BASES = new Set(['u', 'd', 'l', 'r', 'f', 'b']);
// Rotationless F2L lines keep the cube's orientation fixed: outer R/U/L/D,
// their wide R/L/U/D forms and M slices (used by the curated rotationless
// lines) are allowed; F/B layers and whole-cube rotations are not.
const ROTATIONLESS_BASES = new Set(['U', 'D', 'L', 'R', 'u', 'd', 'l', 'r', 'M']);
const STRICT_RULD_BASES = new Set(['U', 'D', 'L', 'R']);

function baseOf(token) {
  const text = String(token ?? '').trim();
  return text ? text[0] : '';
}

/**
 * Inspect a move sequence for rotationless execution.
 * `rotationless` is false once F/B (including wide f/b) or whole-cube
 * rotations x/y/z (including y) are used.
 */
export function analyzeMoveSequence(movesInput) {
  const tokens = safeTokens(movesInput);
  let usesFB = false;
  let usesRotation = false;
  let usesY = false;
  let usesSlice = false;
  let usesWide = false;
  let usesStrictRULD = tokens.length > 0;
  let rotationless = tokens.length > 0;
  for (const token of tokens) {
    const base = baseOf(token);
    if (FB_BASES.has(base)) usesFB = true;
    if (ROTATION_BASES.has(base)) usesRotation = true;
    if (base === 'y') usesY = true;
    if (SLICE_BASES.has(base)) usesSlice = true;
    if (WIDE_BASES.has(base)) usesWide = true;
    if (!ROTATIONLESS_BASES.has(base)) rotationless = false;
    if (!STRICT_RULD_BASES.has(base)) usesStrictRULD = false;
  }
  return {
    moves: tokens,
    rotationless,
    usesFB,
    usesRotation,
    usesY,
    usesSlice,
    usesWide,
    strictRULD: usesStrictRULD,
  };
}

export function isRotationlessAlg(movesInput) {
  return analyzeMoveSequence(movesInput).rotationless;
}

// ---------------------------------------------------------------------------
// Live EO pill
// ---------------------------------------------------------------------------
export const EO_PILL_TEXT = {
  good: 'Good EO · rotationless',
  bad: 'Bad EO · rotate or F/B',
};

export function eoPillText(eo) {
  return eo === 'good' ? EO_PILL_TEXT.good : EO_PILL_TEXT.bad;
}

/**
 * Leading whole-cube setup rotations from a case's reference example (for
 * example "y' U R' ..." -> ["y'"]). These describe the active holding angle
 * used by that reference line.
 */
export function extractSetupRotations(source) {
  const raw = typeof source === 'string'
    ? source
    : String(source?.setup ?? source?.originalExample ?? '');
  if (!raw.trim()) return [];
  let tokens;
  try {
    tokens = parseAlg(raw);
  } catch (err) {
    return [];
  }
  const out = [];
  for (const token of tokens) {
    const base = token[0];
    if (base === 'x' || base === 'y' || base === 'z') out.push(token);
    else break;
  }
  return out;
}

/**
 * Live EO for a start cube with optional setup rotations applied first.
 * The orientation is always read from the resulting cube's centre caps, so
 * setup rotations update the result instead of keeping a stale canonical eo.
 */
export function liveF2LEO(startCube, setupMoves = []) {
  const cube = startCube.clone();
  const setup = Array.isArray(setupMoves)
    ? setupMoves.slice()
    : (String(setupMoves ?? '').trim() ? parseAlg(setupMoves) : []);
  if (setup.length) cube.applyAlg(setup);
  const result = classifyF2LEO(cube);
  return { ...result, setupMoves: setup };
}

/** Live EO plus the pill label for the current case/slot start state. */
export function liveEoPillState(startCube, setupMoves = []) {
  const result = liveF2LEO(startCube, setupMoves);
  return { ...result, text: eoPillText(result.eo) };
}
