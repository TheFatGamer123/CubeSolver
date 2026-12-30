// Display-frame orientation for the 3D viewer and the notation shown around it.
//
// Solver plans are stored in the internal U=white / D=yellow frame. Yellow-cross
// plans already match the viewer (white on top, green in front), so their text
// is shown unchanged. White-cross plans are drawn with the whole cube turned
// 180 degrees around the front-back axis (z2): yellow on top, green in front
// and orange on the right - the standard speedcubing orientation used by OLL /
// PLL diagrams. A solver move m then looks like z2 m z2 on screen, so move
// labels, positions, slots and notes are conjugated by z2 for display while
// the solver's moves, states and highlights stay untouched.

const Z2_FACE = Object.freeze({
  U: 'D', D: 'U',
  R: 'L', L: 'R',
  F: 'F', B: 'B',
});

// Move index of z2 * m * z2 for every move the solver can emit.
const Z2_MOVE = Object.freeze({
  U: 'D', U2: 'D2', "U'": "D'",
  R: 'L', R2: 'L2', "R'": "L'",
  F: 'F', F2: 'F2', "F'": "F'",
  D: 'U', D2: 'U2', "D'": "U'",
  L: 'R', L2: 'R2', "L'": "R'",
  B: 'B', B2: 'B2', "B'": "B'",
  u: 'd', u2: 'd2', "u'": "d'",
  r: 'l', r2: 'l2', "r'": "l'",
  f: 'f', f2: 'f2', "f'": "f'",
  d: 'u', d2: 'u2', "d'": "u'",
  l: 'r', l2: 'r2', "l'": "r'",
  b: 'b', b2: 'b2', "b'": "b'",
  M: "M'", M2: 'M2', "M'": 'M',
  E: "E'", E2: 'E2', "E'": 'E',
  S: 'S', S2: 'S2', "S'": "S'",
  x: "x'", x2: 'x2', "x'": 'x',
  y: "y'", y2: 'y2', "y'": 'y',
  z: 'z', z2: 'z2', "z'": "z'",
});

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Solver output and seeded copy occasionally use British spellings; the UI
// standardizes to American English (colour → color, centre → center) while
// preserving the original capitalization.
const US_SPELLING = Object.freeze({
  colour: 'color',
  colours: 'colors',
  coloured: 'colored',
  colouring: 'coloring',
  centre: 'center',
  centres: 'centers',
  centred: 'centered',
  centring: 'centering',
});
export function normalizeUsEnglish(text) {
  return String(text ?? '').replace(
    /\b(?:coloured|colouring|colours?|centred|centring|centres?)\b/gi,
    (word) => {
      const dst = US_SPELLING[word.toLowerCase()] || word;
      if (word === word.toUpperCase()) return dst.toUpperCase();
      if (word[0] === word[0].toUpperCase()) return dst[0].toUpperCase() + dst.slice(1);
      return dst;
    },
  );
}
const MOVE_RE = new RegExp(
  `(?<![A-Za-z0-9'])(${Object.keys(Z2_MOVE)
    .sort((a, b) => b.length - a.length)
    .map(escapeRe)
    .join('|')})(?![A-Za-z0-9'])`,
  'g',
);

export function usesZ2Display(crossColor) {
  return crossColor === 'white';
}

export function displayMove(move, crossColor) {
  if (!usesZ2Display(crossColor)) return move;
  return Z2_MOVE[move] ?? move;
}

export function displayMoveList(moves, crossColor) {
  const arr = Array.isArray(moves) ? moves : [];
  return usesZ2Display(crossColor) ? arr.map((m) => displayMove(m, crossColor)) : arr.slice();
}

export function displayAlgText(alg, crossColor) {
  const arr = Array.isArray(alg) ? alg : String(alg ?? '').trim().split(/\s+/).filter(Boolean);
  return displayMoveList(arr, crossColor).join(' ');
}

export function displayFaceCode(code, crossColor) {
  const text = String(code ?? '');
  if (!usesZ2Display(crossColor)) return text;
  return text.replace(/[URFDLB]/g, (ch) => Z2_FACE[ch] || ch);
}

export function displaySlot(slot, crossColor) {
  return displayFaceCode(slot, crossColor);
}

/** Translate solver-frame notation in a description/summary/note for display. */
export function displayText(text, crossColor) {
  const raw = normalizeUsEnglish(text);
  if (!usesZ2Display(crossColor) || !raw) return raw;
  let out = raw;

  // Piece movement descriptions: "corner white-blue-red DLF -> DRB",
  // "edge blue-red DL -> DR", "white-red edge DF -> DB".
  out = out.replace(
    /\b(corner|edge)\s+((?:[a-z][a-z-]*\s+)?)([URFDLB]{2,3})\s*(->|→)\s*([URFDLB]{2,3})\b/g,
    (_, kind, piece, from, arrow, to) =>
      `${kind} ${piece}${displayFaceCode(from, crossColor)} ${arrow} ${displayFaceCode(to, crossColor)}`,
  );

  // F2L summary start positions and Cross+1 pair landing positions
  // ("Corner at DFR · edge at DF", "Corner starts at DLF", "edge at DL").
  out = out.replace(
    /\b(Corner starts at|corner starts at|Corner at|corner at|Edge starts at|edge starts at|Edge at|edge at)\s+([URFDLB]{2,3})\b/g,
    (_, lead, code) => `${lead} ${displayFaceCode(code, crossColor)}`,
  );

  // Slot references: "into the BR (RB) slot", "into the FR slot",
  // "temporarily displaces the solved BR pair".
  out = out.replace(
    /\bthe ([URFDLB]{2})(?=\s*(?:\([URFDLB]{2}\))?\s+slot\b)/g,
    (_, code) => `the ${displayFaceCode(code, crossColor)}`,
  );
  out = out.replace(
    /\(([URFDLB]{2})\)(?=\s*slot\b)/g,
    (_, code) => `(${displayFaceCode(code, crossColor)})`,
  );
  out = out.replace(
    /\bsolved ([URFDLB]{2})(?=\s+pair\b)/g,
    (_, code) => `solved ${displayFaceCode(code, crossColor)}`,
  );

  // Move names in notes/summaries ("D' — AUF...", "D': cost", leading move
  // names and face letters such as "on the U (white center) face").
  out = out.replace(MOVE_RE, (token) => Z2_MOVE[token]);
  return out;
}
