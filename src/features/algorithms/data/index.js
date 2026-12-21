// CFOP Algorithm Library catalogue: F2L, OLL and PLL cases grouped for
// browsing, plus the helpers the library view and 3D follow-along share.
import { F2L_GROUPS, F2L_CASES } from './f2l.js';
import { OLL_GROUPS, OLL_CASES } from './oll.js';
import { PLL_GROUPS, PLL_CASES } from './pll.js';
import { parseAlg } from '../../../core/cubeState.js';

export { F2L_GROUPS, F2L_CASES, OLL_GROUPS, OLL_CASES, PLL_GROUPS, PLL_CASES };

export const LIBRARY_STAGES = [
  {
    key: 'f2l',
    label: 'F2L',
    title: 'First Two Layers',
    subtitle: 'Pair corners and edges, then drop them into their slots.',
    groups: F2L_GROUPS,
    cases: F2L_CASES,
  },
  {
    key: 'oll',
    label: 'OLL',
    title: 'Orientation of the Last Layer',
    subtitle: 'Make every last-layer sticker face up.',
    groups: OLL_GROUPS,
    cases: OLL_CASES,
  },
  {
    key: 'pll',
    label: 'PLL',
    title: 'Permutation of the Last Layer',
    subtitle: 'Move every last-layer piece home without disturbing orientation.',
    groups: PLL_GROUPS,
    cases: PLL_CASES,
  },
];

export const LIBRARY_STAGE_BY_KEY = Object.fromEntries(LIBRARY_STAGES.map((s) => [s.key, s]));

export const LIBRARY_TOTAL_CASES = LIBRARY_STAGES.reduce((sum, s) => sum + s.cases.length, 0);

export const ALG_LIBRARY_SOURCE = {
  recoNz: { name: 'reco.nz', url: 'https://reco.nz/' },
  cubology: { name: 'Cubology', url: 'https://cubology.app/3x3/cfop/f2l/' },
};

export const DIFFICULTY_LABELS = ['Easy', 'Approachable', 'Intermediate', 'Advanced', 'Expert'];

function countMoves(moves) {
  try {
    return parseAlg(moves).length;
  } catch (err) {
    return 0;
  }
}

/**
 * Algorithms for a case: recommended line first, then any curated
 * alternatives, then user-saved custom lines. Every entry carries execution
 * metadata (move count, difficulty, fingertricks, triggers, pros/cons).
 */
export function caseAlgorithms(item, customMoves = []) {
  const base = (item.algs || [])
    .map((a, index) => {
      const moves = String(a.moves || '').trim();
      const difficulty = Math.max(1, Math.min(5, Math.round(Number(a.difficulty) || 3)));
      return {
        moves,
        weight: Number(a.weight) || 0,
        label: a.label || '',
        recommended: a.recommended === true || index === 0,
        moveCount: Number.isFinite(Number(a.moveCount)) && Number(a.moveCount) > 0 ? Number(a.moveCount) : countMoves(moves),
        difficulty,
        difficultyLabel: DIFFICULTY_LABELS[difficulty - 1],
        fingertricks: String(a.fingertricks || ''),
        triggers: Array.isArray(a.triggers) ? a.triggers.map(String) : [],
        pros: Array.isArray(a.pros) ? a.pros.map(String) : [],
        cons: Array.isArray(a.cons) ? a.cons.map(String) : [],
        note: String(a.note || ''),
        custom: false,
      };
    })
    .filter((a) => a.moves);
  const customs = (customMoves || [])
    .map((moves) => String(moves || '').trim())
    .filter(Boolean)
    .map((moves, i) => ({
      moves,
      weight: 0,
      label: `Custom ${i + 1}`,
      recommended: false,
      moveCount: countMoves(moves),
      difficulty: 0,
      difficultyLabel: 'Custom',
      fingertricks: '',
      triggers: [],
      pros: [],
      cons: [],
      note: '',
      custom: true,
    }));
  return [...base, ...customs];
}

export function primaryAlgorithm(item, customMoves = []) {
  const list = caseAlgorithms(item, customMoves);
  return list[0] || { moves: '', weight: 0, label: '', custom: false };
}

/** Display label for a case, e.g. "OLL 27 / Sune" when it has a nickname. */
export function caseLabel(item) {
  const name = String(item?.name ?? item?.id ?? '');
  const nickname = String(item?.nickname ?? '').trim();
  return nickname ? `${name} / ${nickname}` : name;
}

/** Compact normalized text for search across names, numbers and algorithms. */
export function searchTextForCase(item, customMoves = []) {
  const parts = [item.id, item.name, item.nickname || '', item.group, item.subgroup, String(item.number ?? '')];
  for (const alg of caseAlgorithms(item, customMoves)) {
    parts.push(alg.moves, alg.triggers.join(' '), alg.note);
  }
  return parts.join(' ').toLowerCase();
}

export function normalizeQuery(value) {
  return String(value ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function compactQuery(value) {
  return normalizeQuery(value).replace(/[^a-z0-9]/g, '');
}

export function caseMatchesQuery(item, query, customMoves = []) {
  const q = normalizeQuery(query);
  if (!q) return true;
  const cq = compactQuery(q);
  const haystack = searchTextForCase(item, customMoves);
  if (haystack.includes(q)) return true;
  const compactHay = haystack.replace(/[^a-z0-9]/g, '');
  return Boolean(cq) && compactHay.includes(cq);
}
