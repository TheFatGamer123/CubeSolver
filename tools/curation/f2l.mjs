// Curated speedsolving-first F2L algorithms for the CFOP Algorithm Library.
// Every entry is validated by tools/build-library-data.mjs against the case's
// canonical start state (the inverse of the reference case state).
//
// Fields per algorithm:
//   moves        algorithm string (engine notation: wide moves r/u/f, slices M/E/S allowed)
//   difficulty   1 Easy · 2 Approachable · 3 Intermediate · 4 Advanced · 5 Expert
//   fingertricks concrete hand/finger plan for two-handed speedcubing
//   pros / cons  notable speedcubing trade-offs
//   extraTriggers recurring trigger names not auto-detected by the builder

export const F2L_CURATION = {
  'F2L 1': {
    rec: {
      moves: "U R U' R'",
      difficulty: 1,
      extraTriggers: ["R U' R' insert"],
      fingertricks: "Right index U, right-hand R, left index U', right R'. One fluid four-move flow with no regrips.",
      pros: ['Fastest possible insert for this pair', 'Pure R/U trigger flow', 'Leaves the other three slots untouched'],
      cons: ['Requires the U setup at the front, so read the AUF before starting'],
    },
  },
  'F2L 2': {
    rec: {
      moves: "F R' F' R",
      difficulty: 2,
      fingertricks: "Left-hand F with the left thumb, right index R', left index F', right R. The classic hedge trigger.",
      pros: ['Four moves and zero regrips once the hedge is trained', 'Keeps the right-hand R/U slots free'],
      cons: ['F moves are slower to build speed on than R/U', 'Needs a small left-hand wrist adjustment'],
    },
  },
  'F2L 3': {
    rec: {
      moves: "F' U' F",
      difficulty: 1,
      fingertricks: "Left thumb F', left index U', left thumb/index F. Three moves, left hand dominant.",
      pros: ['Only three moves', 'No regrips or rotations'],
      cons: ['Left-hand F moves limit raw TPS compared with R/U inserts'],
    },
  },
  'F2L 4': {
    rec: {
      moves: "R U R'",
      difficulty: 1,
      fingertricks: "Right index U between right-hand R and R'. Three-move insert, zero setup.",
      pros: ['Only three moves', 'Pure right-hand R/U, the fastest insert type'],
      cons: ['None worth worrying about — this is as good as an insert gets'],
    },
  },
  'F2L 5': {
    rec: {
      moves: "U' R U R' U2 R U' R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left index U', right-hand R U R', then a right-hand U2 double flick into R U' R'. Keep the left index poised for U'.",
      pros: ['Two clean R U R\' / R U\' R\' inserts joined by one U2', 'Rotationless and regrip-free', 'U2 double flick makes the middle transition fast'],
      cons: ['Eight moves with a wide U2 timing window that can cause a slight lockup on cheap cubes'],
    },
  },
  'F2L 6': {
    rec: {
      moves: "U' r U' R' U R U r'",
      difficulty: 3,
      extraTriggers: ['Wide r insert'],
      fingertricks: "Start U' with the left index, do the r with the right hand while the left ring finger nudges M, then R' U R U and close with r' using the left hand.",
      pros: ['Rotationless: wide r replaces a full cube rotation and regrip', 'Eight moves for a flipped-edge case', 'Right-hand R/U core stays fast'],
      cons: ['Wide r moves take practice to keep smooth', 'Left-hand ring finger must stay free for the final r\''],
    },
  },
  'F2L 7': {
    rec: {
      moves: "U' R U2 R' U' R U2 R'",
      difficulty: 3,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left index U', right-hand R with a right-hand U2 double flick, R', left index U', then repeat R U2 R'.",
      pros: ['Two identical R U2 R\' chunks make it easy to memorise and speed up', 'Rotationless with no F moves or regrips'],
      cons: ['Two U2 double flicks in a row demand good right-hand rhythm', 'Eight moves if the first U2 comes out slow'],
    },
  },
  'F2L 8': {
    rec: {
      moves: "r' U2 R2 U R2 U r",
      difficulty: 3,
      extraTriggers: ['Wide r insert', 'R2 double flick'],
      fingertricks: "Left-hand r' opens the slot, right-hand U2 double flick, then R2 U R2 U with the right ring/middle fingers, closing with a right-hand r that the left index meets.",
      pros: ['Seven moves and rotationless using wide r instead of a rotation', 'R2 U R2 U is a fun, repeatable rhythm'],
      cons: ['R2 U R2 sequences are prone to lockups if the cube is loose', 'Wide r at the start and end needs coordinated left-hand support'],
    },
  },
  'F2L 9': {
    rec: {
      moves: "U' R U' R' U F' U' F",
      difficulty: 3,
      fingertricks: "Left index U', right-hand R U' R', right index U, then the left-hand F' U' F insert.",
      pros: ['Uses two familiar triggers, R U\' R\' and F\' U\' F', 'Rotationless with no regrip'],
      cons: ['Switching from right-hand R/U to left-hand F\' U\' F costs a little time', 'Eight moves'],
    },
  },
  'F2L 10': {
    rec: {
      moves: "U' R U R' U R U R'",
      difficulty: 2,
      fingertricks: "Left index U', then two chained R U R' inserts with the right hand. No regrips.",
      pros: ['One repeated R U R\' trigger twice — trivially easy to learn', 'Pure right-hand R/U and rotationless', 'Smooth continuous rhythm'],
      cons: ['Eight moves; slightly slower than a single-trigger case but very low risk'],
    },
  },
  'F2L 11': {
    rec: {
      moves: "U' R U2 R' U F' U' F",
      difficulty: 3,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left index U', right-hand R U2 R' with a right-hand U2 double flick, right index U, then the left-hand F' U' F insert.",
      pros: ['Reuses the R U2 R\' and F\' U\' F building blocks', 'Rotationless and regrip-free'],
      cons: ['Mixes right-hand R/U with left-hand F moves mid-alg', 'Eight moves with a U2 double flick to time correctly'],
    },
  },
  'F2L 12': {
    rec: {
      moves: "R U' R' U R U' R' U2 R U' R'",
      difficulty: 3,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Two R U' R' U reverse-sexy chunks, then a right-hand U2 double flick into R U' R'. Keep the same grip throughout.",
      pros: ['Built from an almost identical repeating chunk, so memorisation is easy', 'Rotationless, right-hand-only flow'],
      cons: ['Eleven moves is long for an F2L case', 'The final U2 insertion must stay smooth to avoid a lockup'],
    },
  },
  'F2L 13': {
    rec: {
      moves: "U F' U F U' F' U' F",
      difficulty: 3,
      fingertricks: "Right index U, then alternate left-hand F' U F and U' F' U' F chunks. The two F triggers carry the algorithm; the left index handles U'.",
      pros: ['Rotationless replacement for the old y-rotation line', 'Eight moves instead of ten when rotations count as moves', 'Uses the F\' U F trigger twice in mirrored rhythm'],
      cons: ['F-move heavy, so it rewards good left-hand technique', 'The initial U setup must be recognised as part of the case'],
    },
    alts: [],
  },
  'F2L 14': {
    rec: {
      moves: "U' R U' R' U R U R'",
      difficulty: 2,
      fingertricks: "Left index U', R U' R', right index U, then R U R'. Two simple right-hand inserts back to back.",
      pros: ['Easy to chunk as R U\' R\' + U + R U R\'', 'Rotationless, right-hand-only and regrip-free'],
      cons: ['Eight moves with a directional change in the U moves'],
    },
  },
  'F2L 15': {
    rec: {
      moves: "M U r U' r' U' M'",
      difficulty: 4,
      extraTriggers: ['M-slice', 'Wide r insert'],
      fingertricks: "Left ring finger flicks M, right index U, right-hand r, left index U', r', U', and the left ring finger closes M'. The whole middle-slice action stays in the left hand.",
      pros: ['Seven moves and rotationless despite looking like a rotation case', 'M moves replace a full cube rotation, keeping lookahead intact'],
      cons: ['M and wide r moves are unusual if you have not trained slices', 'The final M\' must land cleanly or the pair misaligns'],
    },
    alts: [],
  },
  'F2L 16': {
    rec: {
      moves: "R U' R' U2 F' U' F",
      difficulty: 3,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Right-hand R U' R', right-hand U2 double flick, then the left-hand F' U' F insert.",
      pros: ['Seven moves combining the R U\' R\' and F\' U\' F triggers you already know', 'Rotationless with a clean hand-off to the left F trigger'],
      cons: ['The U2 double flick hands over to the left hand, so the timing takes a little drilling'],
    },
  },
  'F2L 17': {
    rec: {
      moves: "R U2 R' U' R U R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Right-hand R with a U2 double flick, R', left index U', and R U R'. The classic Sune-shaped F2L flow.",
      pros: ['Seven moves, all R/U, zero regrips', 'Shares its rhythm with Sune and the OCLL algs'],
      cons: ['One U2 double flick is the only real timing point'],
    },
  },
  'F2L 18': {
    rec: {
      moves: "F' U2 F U F' U' F",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left-hand F', right-hand U2 double flick, left-hand F, right index U, then F' U' F from the left hand.",
      pros: ['Seven moves, rotationless and two moves shorter than the y-rotation reference', 'Reuses F\' U F-style triggers in a natural left-hand rhythm'],
      cons: ['Starts right after the F\' with a U2 double flick, which needs a beat of practice'],
    },
  },
  'F2L 19': {
    rec: {
      moves: "U R U2 R' U R U' R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Right-hand U, R U2 R' with a U2 double flick, then R U' R'. Everything stays in the right hand.",
      pros: ['Eight moves with a familiar R U2 R\' core', 'Pure right-hand R/U, rotationless and regrip-free'],
      cons: ['The U2 double flick is the only spot that can hesitate'],
    },
  },
  'F2L 20': {
    rec: {
      moves: "U' F' U2 F U' F' U F",
      difficulty: 3,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left index U', F' with the left hand, right-hand U2 double flick, F, left index U', then F' U F.",
      pros: ['Eight moves and rotationless — replaces the older y-rotation line', 'Mostly left-hand F triggers with a fast U2 double flick in the middle'],
      cons: ['F-move heavy; speed depends on a well-trained left hand', 'Two U\' flicks interrupt the left-hand flow'],
    },
  },
  'F2L 21': {
    rec: {
      moves: "U2 R U R' U R U' R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Start with a left-hand U2 double flick, then chain R U R' and U R U' R' with the right hand.",
      pros: ['Two easy R U R\' / R U\' R\' inserts with a clean setup', 'Rotationless and purely right-hand'],
      cons: ['The opening U2 double flick adds two moves, so total length is eight'],
    },
  },
  'F2L 22': {
    rec: {
      moves: "r U' r' U2 r U r'",
      difficulty: 3,
      extraTriggers: ['Wide r insert', 'U2 double flick'],
      fingertricks: "Right-hand r, left index U', r', right-hand U2 double flick, then r U r'. Wide r moves replace a rotation so the right hand stays on R.",
      pros: ['Seven moves and rotationless using wide r turns', 'Three r moves share the same wrist motion, making it surprisingly quick'],
      cons: ['Wide r requires the left ring finger to track the middle slice', 'The U2 double flick sits right in the middle of the r moves'],
    },
    alts: [
      {
        label: 'Left-hand 2-gen',
        moves: "L F' L' U2 L F L'",
        difficulty: 4,
        extraTriggers: ['U2 double flick'],
        fingertricks: "Left-hand L moves bracket a right-index F', followed by a U2 double flick and a mirror-image L F L' finish.",
        pros: ['Seven moves without any wide or slice moves', 'A natural option for left-hand-dominant cubers or anyone who dislikes wide r'],
        cons: ['Uses L and F together, which feels awkward for right-hand-dominant cubers', 'Higher lockup risk than the wide-r line'],
      },
    ],
  },
  'F2L 23': {
    rec: {
      moves: "U R U' R' U' R U' R' U R U' R'",
      difficulty: 4,
      fingertricks: "Three R U' R' chunks separated by U/U'/U, all in the right hand. Keep the thumb anchored on the front-right edge and let the left index deliver every U'.",
      pros: ['Optimal 12-move solution in R/U', 'The repeated R U\' R\' chunk makes it easy to recall under pressure'],
      cons: ['Twelve moves makes this one of the slowest F2L cases', 'Three U\' flicks test left-index stamina'],
    },
  },
  'F2L 24': {
    rec: {
      moves: "F U R U' R' F' R U' R'",
      difficulty: 3,
      fingertricks: "Left-hand F, right-hand U R U' R' (sexy flow), left-hand F', then R U' R' to insert.",
      pros: ['Nine moves built from F + sexy + F\' and a final R U\' R\' insert', 'Rotationless with a nice front-then-right handoff'],
      cons: ['The F R U R\' F\' chunk needs a regrip-free left hand to stay fast', 'Nine moves'],
    },
  },
  'F2L 25': {
    rec: {
      moves: "U' R' F R F' R U R'",
      difficulty: 3,
      fingertricks: "Left index U', then right-hand R' into a sledgehammer R' F R F' rhythm, finishing with R U R'. Keep the left hand ready for F and F'.",
      pros: ['Eight moves using the sledgehammer shape you already know', 'Rotationless and mostly right-hand R moves'],
      cons: ['Two F-face moves in the middle interrupt the R/U rhythm', 'Needs clean left-hand F/F\' execution'],
    },
  },
  'F2L 26': {
    rec: {
      moves: "U R U' R' F R' F' R",
      difficulty: 3,
      fingertricks: "Right-hand U R U' R', then left-hand F R' F' R (hedge) to finish. One handoff from right to left.",
      pros: ['Eight moves combining two well-known triggers', 'Rotationless with no wasted setup'],
      cons: ['The F R\' F\' R hedge at the end needs a left-hand F that many cubers neglect'],
    },
  },
  'F2L 27': {
    rec: {
      moves: "R U' R' U R U' R'",
      difficulty: 2,
      extraTriggers: ['Reverse sexy ×2'],
      fingertricks: "Two R U' R' chunks with a U between them, all right hand. Left index flicks both U' moves.",
      pros: ['Seven moves, pure right-hand R/U and rotationless', 'Simple two-chunk rhythm that is easy to build speed on'],
      cons: ['Two U\' flicks from the left index can get tired late in a solve'],
    },
  },
  'F2L 28': {
    rec: {
      moves: "R U R' U' F R' F' R",
      difficulty: 2,
      fingertricks: "Right-hand sexy move R U R' U', then left-hand hedge F R' F' R. Two triggers you already know stitched together.",
      pros: ['Eight moves from two familiar triggers (sexy + hedge)', 'Rotationless and easy to remember in one piece'],
      cons: ['Hands swap roles halfway through', 'Hedge speed depends on a solid left-hand F'],
    },
  },
  'F2L 29': {
    rec: {
      moves: "R' F R F' U R U' R'",
      difficulty: 3,
      fingertricks: "Sledgehammer R' F R F' first (right R\', left F, right R, left F\'), then right index U into R U' R'.",
      pros: ['Opens with the full sledgehammer trigger', 'Eight moves, rotationless and mostly right-hand'],
      cons: ['The sledgehammer-to-R U\' R\' handoff needs the left hand to reset quickly'],
    },
  },
  'F2L 30': {
    rec: {
      moves: "R U R' U' R U R'",
      difficulty: 2,
      fingertricks: "Right-hand R U R', left index U', then a clean R U R' insert. Seven moves, right hand only.",
      pros: ['Basically sexy move plus one extra R U R\' insert', 'Pure right-hand R/U and rotationless'],
      cons: ['None significant — one of the easiest trapped-corner cases'],
    },
  },
  'F2L 31': {
    rec: {
      moves: "U' R' F R F' R U' R'",
      difficulty: 3,
      fingertricks: "Left index U', sledgehammer R' F R F', then R U' R' with the left index again for the final U'.",
      pros: ['Eight moves: U\' + sledgehammer + insert', 'Extracts a flipped edge and reinserts the pair in one go, rotationless'],
      cons: ['The sledgehammer must stay tight to avoid the pair misaligning', 'Left index handles two U\' flicks around the F moves'],
    },
  },
  'F2L 32': {
    rec: {
      moves: "U R U' R' U R U' R' U R U' R'",
      difficulty: 3,
      fingertricks: "One trigger done three times: U R U' R' with a right-hand U and left-index U'. Keep a relaxed rhythm rather than rushing the first pair.",
      pros: ['Easiest 12-move solution to remember: the same four moves three times', 'Pure right-hand R/U and rotationless'],
      cons: ['Twelve moves is long for F2L', 'Doing the same trigger three times invites rushing and lockups'],
    },
  },
  'F2L 33': {
    rec: {
      moves: "U' R U' R' U2 R U' R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Left index U', R U' R', right-hand U2 double flick, then R U' R'. Same right-hand grip the whole way.",
      pros: ['Eight moves from two R U\' R\' inserts joined by a U2', 'Rotationless, pure right-hand R/U'],
      cons: ['The middle U2 double flick is the only timing point'],
    },
  },
  'F2L 34': {
    rec: {
      moves: "U R U R' U2 R U R'",
      difficulty: 2,
      extraTriggers: ['U2 double flick'],
      fingertricks: "Right-hand U, R U R', right-hand U2 double flick, then a second R U R' insert.",
      pros: ['One simple insert repeated twice around a U2', 'Pure right-hand R/U, rotationless and regrip-free'],
      cons: ['U2 double flick in the middle is the only spot that can hesitate'],
    },
  },
  'F2L 35': {
    rec: {
      moves: "U' R U R' U F' U' F",
      difficulty: 3,
      fingertricks: "Left index U', R U R', right index U, then the left-hand F' U' F insert.",
      pros: ['Eight moves combining R U R\' and F\' U\' F', 'Rotationless and low on regrips'],
      cons: ['Swapping from right-hand R/U to left-hand F\' U\' F costs a little tempo'],
    },
  },
  'F2L 36': {
    rec: {
      moves: "U F' U' F U' R U R'",
      difficulty: 3,
      fingertricks: "Right-hand U, left-hand F' U' F, left index U', then right-hand R U R'.",
      pros: ['Eight moves: front insert first, then right-hand insert', 'Rotationless and built from two familiar triggers'],
      cons: ['The handoff from the left F\' U\' F back to the right hand needs practice'],
    },
  },
  'F2L 37': {
    rec: {
      moves: "R2 U2 F R2 F' U2 R' U R'",
      difficulty: 4,
      extraTriggers: ['R2 double flick', 'U2 double flick'],
      fingertricks: "Right-hand R2, U2 double flick, left-hand F, right-hand R2, left-hand F', right-hand U2 double flick, then R' U R' with the left index on U.",
      pros: ['Nine moves to fix a flipped edge while the corner stays solved', 'Rotationless and uses only right-hand R plus two F moves'],
      cons: ['Two R2/U2 power moves plus F/F\' make lockups possible on loose cubes', 'Harder to keep the pair tracked than a simple extract-and-reinsert'],
    },
  },
  'F2L 38': {
    rec: {
      moves: "R U' R' U' R U R' U2 R U' R'",
      difficulty: 4,
      extraTriggers: ['U2 double flick'],
      fingertricks: "R U' R', left index U', R U R', right-hand U2 double flick, then R U' R' to drop the pair in.",
      pros: ['Eleven moves and optimal in R/U for this twisted corner plus solved edge', 'Extracts and reinserts the corner in one continuous right-hand flow'],
      cons: ['Eleven moves with two U\' flicks and a U2 double flick, so it is easy to lose rhythm'],
    },
  },
  'F2L 39': {
    rec: {
      moves: "R U' R' U R U2 R' U R U' R'",
      difficulty: 4,
      extraTriggers: ['U2 double flick'],
      fingertricks: "R U' R', right index U, R U2 R' with a U2 double flick, right index U, then R U' R' to finish.",
      pros: ['Eleven moves and optimal in R/U for the opposite corner twist', 'A nice R U2 R\' middle chunk breaks up the two outer pieces'],
      cons: ['Three separate U\'/U turns with a U2 double flick make the rhythm tricky', 'Longer than it needs to look at first glance'],
    },
  },
  'F2L 40': {
    rec: {
      moves: "r U' r' U2 r U r' R U R'",
      difficulty: 4,
      extraTriggers: ['Wide r insert', 'U2 double flick'],
      fingertricks: "Start with the wide-r 7-move extract: r U' r' U2 r U r'. Then finish with a right-hand R U R' insert. The left ring finger handles every wide r.",
      pros: ['Fixes the twisted corner and flipped edge in ten moves with zero rotations', 'First seven moves are exactly the standard wide-r trick, then a simple insert'],
      cons: ['Wide r takes coordination between the right hand and left ring finger', 'Two distinct phases mean two chances to lose the rhythm'],
    },
  },
  'F2L 41': {
    rec: {
      moves: "R U' R' r U' r' U2 r U r'",
      difficulty: 4,
      extraTriggers: ['Wide r insert', 'U2 double flick'],
      fingertricks: "Right-hand R U' R' first to knock the corner loose, then the wide-r finish: r U' r' U2 r U r'.",
      pros: ['Ten moves, rotationless, and reuses the wide-r extract from F2L 40', 'Optimal-style solution for one of the nastiest F2L states'],
      cons: ['Combines an R U\' R\' opening with a wide-r ending, so it takes real drilling', 'The U2 double flick in the middle of the r moves is the main lockup risk'],
    },
  },
};
