// Verifies the display-frame z2 conjugation used for white-cross solves:
//  - every move label maps to the move actually seen after the z2 whole-cube roll
//  - positions, slots and note/summary text are translated consistently
//  - yellow-cross plans are left untouched
import {
  ALL_MOVES, ROTATION_MOVES, MOVES_BY_NAME, Cube, parseAlg,
} from '../src/cube/engine.js';
import {
  displayAlgText, displayFaceCode, displayMove, displayMoveList, displaySlot,
  displayText, normalizeUsEnglish, usesZ2Display,
} from '../src/app/display.js';

let checks = 0;
function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
  checks++;
}

const allMoves = [...ALL_MOVES, ...ROTATION_MOVES];
const baseAlg = parseAlg("R U F' L2 D B' R2 U'");
const base = new Cube().applyAlg(baseAlg);
const face = (cube) => ({ cp: Array.from(cube.cp), co: Array.from(cube.co), ep: Array.from(cube.ep), eo: Array.from(cube.eo) });
const stateKey = (cube) => JSON.stringify(face(cube));
const centersKey = (names) => {
  let dest = [0, 1, 2, 3, 4, 5];
  for (const name of names) {
    const m = MOVES_BY_NAME.get(name);
    dest = dest.map((d) => m.centerDest[d]);
  }
  return dest.join(',');
};

const moveByFingerprint = new Map();
for (const m of allMoves) {
  const c = base.clone().applyMove(m.name);
  const key = `${stateKey(c)}|${centersKey([m.name])}`;
  if (moveByFingerprint.has(key)) throw new Error(`duplicate move transform for ${m.name}`);
  moveByFingerprint.set(key, m.name);
}
for (const m of allMoves) {
  const c = base.clone().applyAlg(['z2', m.name, 'z2']);
  const key = `${stateKey(c)}|${centersKey(['z2', m.name, 'z2'])}`;
  const expected = moveByFingerprint.get(key);
  if (!expected) throw new Error(`no conjugated move found for ${m.name}`);
  eq(displayMove(m.name, 'white'), expected, `z2 move label ${m.name}`);
  eq(displayMove(m.name, 'yellow'), m.name, `yellow move label ${m.name}`);
  checks++;
}

eq(usesZ2Display('white'), true, 'white uses z2');
eq(usesZ2Display('yellow'), false, 'yellow does not use z2');
eq(displayFaceCode('DLF', 'white'), 'URF', 'corner position z2');
eq(displayFaceCode('DRB', 'white'), 'ULB', 'corner position z2 DRB');
eq(displayFaceCode('DF', 'white'), 'UF', 'edge position z2 DF');
eq(displayFaceCode('DB', 'white'), 'UB', 'edge position z2 DB');
eq(displayFaceCode('DL', 'white'), 'UR', 'edge position z2 DL');
eq(displayFaceCode('DR', 'white'), 'UL', 'edge position z2 DR');
eq(displaySlot('BR', 'white'), 'BL', 'slot BR z2');
eq(displaySlot('FL', 'white'), 'FR', 'slot FL z2');
eq(displaySlot('BL', 'white'), 'BR', 'slot BL z2');
eq(displaySlot('FR', 'white'), 'FL', 'slot FR z2');
eq(displaySlot('BR', 'yellow'), 'BR', 'yellow slot unchanged');
eq(displayMoveList(["D'", 'R2', 'd'], 'white').join(' '), "U' L2 u", 'display move list');
eq(displayAlgText("D' R2 d R' D R' D' R d' R2 y R' D R", 'white'),
  "U' L2 u L' U L' U' L u' L2 y' L' U L", 'PLL Ga z2 algorithm');
eq(displayAlgText("D' R2 d R' D R' D' R d' R2 y R' D R", 'yellow'),
  "D' R2 d R' D R' D' R d' R2 y R' D R", 'PLL Ga yellow algorithm unchanged');

// White-cross Trainer sample: holding yellow top / green front, the raw
// scramble and solution both read in the rolled z2 display frame.
const sampleScramble = "U F R U2 F2 U' L' D R'";
const sampleSolution = "F R' U' R U' R";
eq(displayAlgText(sampleScramble, 'white'), "D F L D2 F2 D' R' U L'", 'sample white cross scramble z2');
eq(displayAlgText(sampleSolution, 'white'), "F L' D' L D' L", 'sample white cross solution z2');
eq(displayAlgText(sampleScramble, 'yellow'), sampleScramble, 'sample scramble yellow unchanged');
eq(displayAlgText(sampleSolution, 'yellow'), sampleSolution, 'sample solution yellow unchanged');

const textCases = [
  [
    'Build the white cross on the U (white center) face in 5 moves (cost 7.9). Planned during the 15-second inspection, so no recognition time is added. Ends with all four white edges solved around the white center.',
    'Build the white cross on the D (white center) face in 5 moves (cost 7.9). Planned during the 15-second inspection, so no recognition time is added. Ends with all four white edges solved around the white center.',
    'cross summary',
  ],
  [
    'D2 (D2: cost 1.25 (base 1.25)) — cross distance 5 -> 4 (closer to solved). white-red edge DF -> DB; white-green edge DR -> DL',
    'U2 (U2: cost 1.25 (base 1.25)) — cross distance 5 -> 4 (closer to solved). white-red edge UF -> UB; white-green edge UL -> UR',
    'cross note',
  ],
  [
    'Solve the white-blue-red corner + blue-red edge pair into the BR (RB) slot. Case: F2L 1 — Free Pairs. Corner starts at DLF (orientation 2), edge at DL (orientation 0).',
    'Solve the white-blue-red corner + blue-red edge pair into the BL (LB) slot. Case: F2L 1 — Free Pairs. Corner starts at URF (orientation 2), edge at UR (orientation 0).',
    'F2L summary',
  ],
  [
    'D2 (D2: cost 1.30 (base 1.25, grip transition +0.05)) — corner white-blue-red DLF -> DRB (ori 2); edge blue-red DL -> DR (ori 0); pair distance 2 -> 1 (closer to solved).',
    'U2 (U2: cost 1.30 (base 1.25, grip transition +0.05)) — corner white-blue-red URF -> ULB (ori 2); edge blue-red UR -> UL (ori 0); pair distance 2 -> 1 (closer to solved).',
    'F2L note positions',
  ],
  [
    "R' (R': cost 0.93 (base 1.00, grip transition +0.05, fingertrick flow -0.12) [smooth trigger]) — corner white-blue-red DRB -> UBR (ori 0); edge blue-red DR -> BR (ori 0); INSERTS the pair into the BR slot — pair solved.",
    "L' (L': cost 0.93 (base 1.00, grip transition +0.05, fingertrick flow -0.12) [smooth trigger]) — corner white-blue-red ULB -> DBL (ori 0); edge blue-red UL -> BL (ori 0); INSERTS the pair into the BL slot — pair solved.",
    'F2L insert note',
  ],
  [
    'temporarily displaces the solved BR pair; it is restored before this step ends',
    'temporarily displaces the solved BL pair; it is restored before this step ends',
    'F2L displaced pair note',
  ],
  [
    'Corner at DFR · edge at DF',
    'Corner at UFL · edge at UF',
    'pair landing positions',
  ],
  [
    'Corner at DRB · edge at BL',
    'Corner at ULB · edge at BR',
    'pair landing positions 2',
  ],
  [
    'Paired in the FR slot',
    'Paired in the FL slot',
    'paired landing slot',
  ],
  [
    'Corner + edge together in the BL slot (twisted)',
    'Corner + edge together in the BR slot (twisted)',
    'twisted landing slot',
  ],
  [
    "D' — AUF: turn the last layer so its pattern matches the stored algorithm. D': cost 1.05 (base 1.00, grip transition +0.05).",
    "U' — AUF: turn the last layer so its pattern matches the stored algorithm. U': cost 1.05 (base 1.00, grip transition +0.05).",
    'LL AUF note',
  ],
  [
    'l\' — OLL 8 algorithm, move 1 of 7. l\': cost 1.75 (base 1.50, grip transition +0.25) [wide turn: moves two layers].',
    'r\' — OLL 8 algorithm, move 1 of 7. r\': cost 1.75 (base 1.50, grip transition +0.25) [wide turn: moves two layers].',
    'OLL note wide r/l swap',
  ],
  [
    'PLL Ga algorithm, move 2 of 14. R2: cost 1.50 (base 1.45, grip transition +0.05).',
    'PLL Ga algorithm, move 2 of 14. L2: cost 1.50 (base 1.45, grip transition +0.05).',
    'PLL R2 note maps to L2',
  ],
  [
    'Case: F2L 20 — Disconnected Pairs. OLL 28 algorithm, move 1 of 8. r: cost 2.05.',
    'Case: F2L 20 — Disconnected Pairs. OLL 28 algorithm, move 1 of 8. l: cost 2.05.',
    'case names and r->l swap',
  ],
];
for (const [input, expected, label] of textCases) {
  eq(displayText(input, 'white'), expected, `${label} (z2)`);
  eq(displayText(input, 'yellow'), input, `${label} (yellow unchanged)`);
  eq(displayText(displayText(input, 'white'), 'white'), input, `${label} (z2 round-trip)`);
}

// American English normalization (applied to display copy and solver notes).
eq(normalizeUsEnglish('colour centre colours centres coloured centred colouring centring'),
  'color center colors centers colored centered coloring centering', 'US spellings');
eq(normalizeUsEnglish('Colour centres'), 'Color centers', 'US spellings keep capitalization');
eq(normalizeUsEnglish('COLOUR CENTRE'), 'COLOR CENTER', 'US spellings keep all caps');
eq(normalizeUsEnglish('color center, stickerless (colored plastic)'), 'color center, stickerless (colored plastic)',
  'US spellings leave US text unchanged');
eq(normalizeUsEnglish(''), '', 'US spellings handle empty text');
eq(displayText('Cross builds for the white centre; colour-swatch chips.', 'yellow'),
  'Cross builds for the white center; color-swatch chips.', 'displayText normalizes US spellings for yellow');
eq(displayText('OLL 21 colour preview on the white centre.', 'white'),
  'OLL 21 color preview on the white center.', 'displayText normalizes US spellings before z2');

console.log(`display orientation checks: ${checks} ok`);
