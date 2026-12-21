// Curated speedsolving-first OLL algorithms for the CFOP Algorithm Library.
// Every entry is validated by tools/build-library-data.mjs against the case's
// canonical reference state (up to AUF — pre/post U turns are allowed because
// they never change case identity; the library's 3D viewer derives its start
// state from the inverse of the displayed algorithm itself).
//
// Fields per algorithm:
//   moves        algorithm string (engine notation: wide moves r/u/f, slices M/E/S, rotations x/y/z allowed when net rotation is zero)
//   difficulty   1 Easy · 2 Approachable · 3 Intermediate · 4 Advanced · 5 Expert
//   fingertricks concrete hand/finger plan for two-handed speedcubing
//   pros / cons  notable speedcubing trade-offs
//   extraTriggers recurring trigger names not auto-detected by the builder

export const OLL_CURATION = {
  'OLL 1': {
    rec: {
      moves: "R U2 R2 F R F' U2 R' F R F'",
      difficulty: 4,
      fingertricks: "R with a right-hand U2 double flick, R2 (right-hand double flick), F R F' with left-index F, second U2 double flick, then R' F R F' to finish. Every F flick stays on the left index.",
      pros: ["Two sledgehammer-style F R F' chunks split by U2 double flicks", "Classic dot OLL — no rotations, wide moves or slices", "Symmetric rhythm makes the eleven moves easy to chunk"],
      cons: ["Two U2 double flicks and four F flicks punish slow left-index work", "Dot cases have few landmarks, so recognition is the hard part"],
    },
  },
  'OLL 2': {
    rec: {
      moves: "F R U R' U' F' f R U R' U' f'",
      difficulty: 3,
      fingertricks: "Left-index F, R U R' U' (sexy move), left-index F', then wide f, a second R U R' U' (sexy move), and wide f' to finish.",
      pros: ["Two identical F R U R' U' F' / f R U R' U' f' trigger blocks", "First dot OLL most cubers learn — very intuitive", "No rotations or slices"],
      cons: ["Four F-layer moves including two wide f turns", "Repeated left-hand work makes it slower than R/U dot algs"],
    },
    alts: [
      {
        label: "D-move alternative",
        moves: "R U' R2 D' r U r' D R2 U R'",
        difficulty: 4,
        extraTriggers: ["D-layer flicks"],
        fingertricks: "R U' R2, left-ring D', wide r U r', left-ring D, R2 U R'. The D moves and one wide r pair replace the four F moves.",
        pros: ["Avoids wide f double turns", "Only one wide r pair instead of a second F trigger block"],
        cons: ["Two left-ring D flicks and two R2 turns make it less forgiving", "Less familiar structure than the standard double-F trigger"],
      },
    ],
  },
  'OLL 3': {
    rec: {
      moves: "f R U R' U' f' U' F R U R' U' F'",
      difficulty: 3,
      fingertricks: "Wide f, R U R' U' (sexy move), wide f', left-index U', left-index F, second R U R' U' (sexy move), left-index F'.",
      pros: ["Same double-trigger recipe as OLL 2 with a U' shift", "Learn OLL 2, 3 and 4 together — only the middle turn changes", "No rotations or slices"],
      cons: ["Two sexy moves and four F/f moves make it flick-heavy", "Easy to mix up with OLL 2 unless you check the dot pattern first"],
    },
    alts: [
      {
        label: "R/F only (no wide moves)",
        moves: "R' F2 R2 U2 R' F R U2 R2 F2 R",
        difficulty: 4,
        extraTriggers: ["F2 double flick"],
        fingertricks: "R' F2 R2, right-hand U2 double flick, R' F R, second U2 double flick, then R2 F2 R. Every F move is a left-index flick.",
        pros: ["No wide moves — pure R/F turns", "Two repeated R' F2 R2 ... U2 blocks make it rhythmic"],
        cons: ["F2 double flicks are awkward to keep clean", "Four U2/F2 power moves raise lockup risk"],
      },
    ],
  },
  'OLL 4': {
    rec: {
      moves: "f R U R' U' f' U F R U R' U' F'",
      difficulty: 3,
      fingertricks: "Wide f, R U R' U' (sexy move), wide f', right-index U, left-index F, second R U R' U' (sexy move), left-index F'.",
      pros: ["Twin of OLL 3 using a plain U and F instead of U' and F", "OLL 2, 3 and 4 share one recipe — ideal to learn as a set", "No rotations or slices"],
      cons: ["Four F/f moves plus two sexy moves slow raw TPS", "Dot recognition across OLL 1–4 takes practice"],
    },
    alts: [
      {
        label: "No wide moves",
        moves: "F U R U' R' F' U' F R U R' U' F'",
        difficulty: 3,
        fingertricks: "Left-index F, U, R U' R', left-index F', left-index U', then F R U R' U' F' with left-index flicks.",
        pros: ["No wide moves — plain F triggers instead of f and f'", "Uses the familiar F R U R' U' F' shell twice"],
        cons: ["Two moves longer than the wide-f line", "Still four F flicks, so speed depends on a well-trained left index"],
      },
    ],
  },
  'OLL 5': {
    rec: {
      moves: "l' U2 L U L' U l",
      difficulty: 2,
      fingertricks: "Left-hand wide l', right-hand U2 double flick, L U L' with the right hand, right-index U, then wide l to finish.",
      pros: ["Only seven moves and rotationless", "Mirror twin of OLL 6 — learn one and the other is five minutes of practice", "Pure U/L motion with one simple rhythm"],
      cons: ["Wide l moves need left-hand support while the right hand does the rest", "The U2 double flick right after l' is the one transition to drill"],
    },
    alts: [
      {
        label: "Right-hand mirror",
        moves: "r' U2 R U R' U r",
        difficulty: 2,
        fingertricks: "Right-hand wide r', left-hand U2 double flick, R U R', left-index U, then wide r to finish.",
        pros: ["Mirror version for cubers who prefer right-hand wide r", "Same seven-move rhythm as the main line"],
        cons: ["Wide r and left-hand U2 swap which hand leads, so it is a separate motor pattern"],
      },
    ],
  },
  'OLL 6': {
    rec: {
      moves: "r U2 R' U' R U' r'",
      difficulty: 2,
      fingertricks: "Right-hand wide r, left-hand U2 double flick, R' U' R with left-index U' flicks, and wide r' to close.",
      pros: ["Seven moves, rotationless, built around one U2 double flick", "Twin of OLL 5 — only the U directions differ", "Fast for a square-shape case once wide r is comfortable"],
      cons: ["Wide r at both ends needs clean left-hand index support", "Left-hand U2 double flick is the main coordination hurdle"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l U2 L' U' L U' l'",
        difficulty: 2,
        fingertricks: "Left-hand wide l, right-hand U2 double flick, L' U' L with the left hand, then wide l' to finish.",
        pros: ["Left-hand-led mirror for cubers who prefer wide l", "Exactly mirrors the main line"],
        cons: ["Swaps the leading hand, so it is a separate motor pattern from OLL 5"],
      },
    ],
  },
  'OLL 7': {
    rec: {
      moves: "r U R' U R U2 r'",
      difficulty: 2,
      fingertricks: "Right-hand wide r, right-hand R' with right-index U, R U R, right-hand U2 double flick, and wide r' to finish.",
      pros: ["Seven moves, fast and rotationless", "A wide-r Sune — easy to remember once Sune is automatic", "Very popular speed OLL for the lightning shape"],
      cons: ["Wide r at both ends needs clean left-hand index support", "Easy to confuse with OLL 8 — check the U direction and corner layout"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l U L' U L U2 l'",
        difficulty: 2,
        fingertricks: "Left-hand wide l, L' U L with left-index U, left-hand U2 double flick, and wide l' to close.",
        pros: ["Mirror of the main line for left-hand-dominant cubers", "Same seven-move structure"],
        cons: ["Swaps the leading hand, so it is a separate motor pattern"],
      },
    ],
  },
  'OLL 8': {
    rec: {
      moves: "l' U' L U' L' U2 l",
      difficulty: 3,
      fingertricks: "Left-hand wide l', left-index U', L U' L' with the left hand, left-hand U2 double flick, and wide l to close.",
      pros: ["Mirror of OLL 7 — same rhythm with U' and the left hand leading", "Rotationless and only seven moves"],
      cons: ["Left-hand-led U2 double flick is harder for right-hand-dominant cubers", "Wide l' and l at both ends need careful thumb placement"],
    },
    alts: [
      {
        label: "Right-hand mirror",
        moves: "r' U' R U' R' U2 r",
        difficulty: 3,
        fingertricks: "Right-hand wide r', left-index U', R U' R', left-hand U2 double flick, then wide r to finish.",
        pros: ["Uses the right hand as the lead, matching OLL 7 habits", "Same seven-move rhythm as the main line"],
        cons: ["Still mixes right-hand wide r with a left-hand U2 double flick"],
      },
    ],
  },
  'OLL 9': {
    rec: {
      moves: "R U R' U' R' F R2 U R' U' F'",
      difficulty: 3,
      fingertricks: "R U R' U' (sexy move), R' with a left-index F, right-hand R2 double flick, U R' U', and left-index F' to finish.",
      pros: ["Starts with a free sexy move", "Only two F flicks and one R2 between R/U flow", "Fish-shape OLL with a natural right-hand rhythm"],
      cons: ["The middle R' F R2 U R' U' F' breaks the R/U flow twice", "Easy to confuse with OLL 10 from the top — check which corner is oriented"],
    },
  },
  'OLL 10': {
    rec: {
      moves: "R U R' U R' F R F' R U2 R'",
      difficulty: 3,
      fingertricks: "R U R' U, sledgehammer (R' F R F'), then R U2 R' with a right-hand U2 double flick to finish.",
      pros: ["Contains a free sledgehammer in the middle", "Ends with a simple R U2 R' — very fast once chunked", "No rotations or wide moves"],
      cons: ["The R U R' U R' start can rush into the sledgehammer", "The final U2 double flick can lock up on a loose cube"],
    },
  },
  'OLL 11': {
    rec: {
      moves: "r' R2 U R' U R U2 R' U M'",
      difficulty: 4,
      fingertricks: "Wide r' then R2 (right-hand double flick), U R' U R, right-hand U2 double flick, R' U, and M' with the left ring finger to finish.",
      pros: ["Rotationless wide-r and slice mix avoids a full cube rotation", "Fast for cubers comfortable with M'", "Uses the same U R' U R U2 R' flow as a Sune"],
      cons: ["Wide r' and M' stack two slice techniques in one alg", "R2 and U2 double flicks plus a wide move make lockups more likely"],
    },
    alts: [
      {
        label: "Wide-r sledgehammer alternative",
        moves: "r U R' U R' F R F' R U2 r'",
        difficulty: 4,
        extraTriggers: ["Sledgehammer"],
        fingertricks: "Wide r, U R' U, sledgehammer (R' F R F') with left-index F, R, right-hand U2 double flick, and wide r' to close.",
        pros: ["No M-slice — R/U/F with wide r at both ends", "Reuses the sledgehammer trigger"],
        cons: ["Two wide r moves plus a sledgehammer is still coordination-heavy", "Feels slower than the main line for slice-trained cubers"],
      },
    ],
  },
  'OLL 12': {
    rec: {
      moves: "r R2 U' R U' R' U2 R U' r' R",
      difficulty: 4,
      fingertricks: "Wide r then R2 (right-hand double flick), U' R U' R', right-hand U2 double flick, R U', wide r' and R to finish.",
      pros: ["One of the fastest lines for this lightning case once learned", "No rotations or F moves — R/U plus wide r at the ends", "Shares its U' R U' R' U2 rhythm with OLL 11"],
      cons: ["Eleven moves with a wide r opening and an r' R close that must line up", "U2 double flick plus two U' flicks leave little slack"],
    },
  },
  'OLL 13': {
    rec: {
      moves: "F U R U2 R' U' R U R' F'",
      difficulty: 3,
      fingertricks: "Left-index F, U, R U2 R' (right-hand U2 double flick), U' R U R', and left-index F' to finish.",
      pros: ["Bracketed by F and F' with a clean R U2 R' / U' R U R' middle", "Rotationless and only ten moves", "Fits right-hand R/U habits nicely"],
      cons: ["Starts and ends with left-index F flicks", "The U2 double flick right after F needs a beat of practice"],
    },
    alts: [
      {
        label: "No U2 double flick",
        moves: "F U R U' R2 F' R U R U' R'",
        difficulty: 3,
        extraTriggers: ["R2 double flick"],
        fingertricks: "F U R U' R2 (right-hand R2 double flick), F', then R U R U' R' in R/U.",
        pros: ["Avoids U2 double flicks", "F/R-only with a simple R U R U' R' ending"],
        cons: ["The R2 F' transition in the middle is tricky", "Slightly less flow than the main line"],
      },
    ],
  },
  'OLL 14': {
    rec: {
      moves: "R' F R U R' F' R F U' F'",
      difficulty: 3,
      fingertricks: "R' F R U R' F' R alternating right-hand R with left-index F, then F U' F' to close. Every F and F' stays on the left index.",
      pros: ["Ten moves, no rotations or wide moves", "Repeats the R' F R motif, making it easy to chunk", "Natural for anyone who knows T-perm-style F flicks"],
      cons: ["Four F flicks in ten moves — heavy left-index load", "The U' right before the last F' is easy to rush"],
    },
  },
  'OLL 15': {
    rec: {
      moves: "r' U' r R' U' R U r' U r",
      difficulty: 4,
      fingertricks: "Wide r' with left-index U', wide r, then R' U' R U, and wide r' U r with the right hand doing R while the left ring carries the slice.",
      pros: ["Rotationless wide-r solution for a case that tempts a cube rotation", "Only r, R and U moves", "Pairs naturally with OLL 16 — same r/r' shells"],
      cons: ["Five wide r moves demand constant left-ring coordination", "U' and U alternation inside wide moves makes the rhythm tricky"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l' U' l L' U' L U l' U l",
        difficulty: 4,
        fingertricks: "Wide l' with left-index U', wide l, then L' U' L U, and wide l' U l to finish.",
        pros: ["Left-hand mirror of the main line", "Same ten-move rhythm with wide l instead of wide r"],
        cons: ["Wide l plus L moves is unusual for right-hand-dominant cubers", "Five wide l moves keep the left hand busy throughout"],
      },
    ],
  },
  'OLL 16': {
    rec: {
      moves: "r U r' R U R' U' r U' r'",
      difficulty: 4,
      fingertricks: "Wide r, U, wide r', R U R' U', then wide r U' r' to finish. Keep the left ring on the slice for all four wide r turns.",
      pros: ["Mirror of OLL 15 — same r/r' structure with the right hand leading", "No rotations and only R/U/wide-r moves", "The R U R' U' middle is a free reverse-sexy pattern"],
      cons: ["Four wide r moves plus R U R' U' is a lot of hand coordination", "Easy to let the wide r' drift into a full rotation"],
    },
  },
  'OLL 17': {
    rec: {
      moves: "R U R' U R' F R F' U2 R' F R F'",
      difficulty: 4,
      fingertricks: "R U R' U, sledgehammer (R' F R F'), right-hand U2 double flick, then a second sledgehammer (R' F R F') to finish.",
      pros: ["Two sledgehammers around a single U2 double flick", "No rotations or wide moves — classic dot OLL", "Sledgehammer rhythm is easy to lock in"],
      cons: ["Two sledgehammers mean four F flicks and a U2 — lockup risk", "Dot recognition between OLL 17 and OLL 18 takes practice"],
    },
    alts: [
      {
        label: "F/R + wide-r and M' alternative",
        moves: "F R' F' R2 r' U R U' R' U' M'",
        difficulty: 4,
        extraTriggers: ["R2 double flick", "M-slice"],
        fingertricks: "F R' F', right-hand R2 double flick, wide r', U R U' R', U', and an M' left-ring flick to finish.",
        pros: ["Starts with an F R' F' trigger instead of two sledgehammers", "A wide r' + M' pair replaces the second F-heavy block"],
        cons: ["Wide r' and M' in the same alg need slice training", "R2 double flick followed by wide r' is an awkward hand shift"],
      },
    ],
  },
  'OLL 18': {
    rec: {
      moves: "R U2 R2 F R F' U2 M' U R U' r'",
      difficulty: 4,
      fingertricks: "R with a U2 double flick, R2 F R F' (sledgehammer), second U2 double flick, M' left-ring flick, U R U', and wide r' to finish.",
      pros: ["Contains a sledgehammer and two U2 double flicks", "One of the faster dot OLLs once the M'/wide-r finish is trained"],
      cons: ["M' into wide r' at the end requires knowing how the slice flows", "Two U2 double flicks plus R2 and F moves invite lockups"],
    },
    alts: [
      {
        label: "Wide-r alternative",
        moves: "r U R' U R U2 r2 U' R U' R' U2 r",
        difficulty: 4,
        extraTriggers: ["Wide r2"],
        fingertricks: "Wide r, U R' U R, right-hand U2 double flick, wide r2, U' R U' R', another U2 double flick, and wide r to close.",
        pros: ["No M-slice turns — all R/U with wide r", "Reuses the wide-r Sune-like opening from OLL 7"],
        cons: ["Two U2 double flicks and a wide r2 make it long and coordination-heavy", "Wide r, r2 and r at three points demand constant left-hand help"],
      },
    ],
  },
  'OLL 19': {
    rec: {
      moves: "r' R U R U R' U' r R2 F R F'",
      difficulty: 4,
      fingertricks: "Wide r', then R U R U R' U', wide r, then R2 F R F' (R2 double flick plus sledgehammer). The r'/r pair cancels the slice mid-alg.",
      pros: ["Turns a notorious dot case into a wide-r shell plus a sledgehammer ending", "No rotations or F moves until the final sledgehammer"],
      cons: ["Wide r' then R and wide r near the middle needs careful slice control", "R2 F R F' after wide r is easy to fumble"],
    },
    alts: [
      {
        label: "S-slice alternative",
        moves: "S' R U R' S U' R' F R F'",
        difficulty: 4,
        extraTriggers: ["S-slice"],
        fingertricks: "S' with the left ring, R U R', S with the left ring, U' R' F R F' (sledgehammer).",
        pros: ["Short and clever — S and S' act like a slice sledgehammer setup", "Only R/U/F/S moves, no wide moves"],
        cons: ["S-slice algs are rare and need dedicated practice", "S' then S around R U R' can easily misalign the E layer"],
      },
    ],
  },
  'OLL 20': {
    rec: {
      moves: "M U R U R' U' M2 U R U' r'",
      difficulty: 4,
      fingertricks: "Left-ring M, U, R U R' U', left-ring M2 double push, U R U', and wide r' to finish. Every slice turn stays in the left ring finger.",
      pros: ["The famous OLL 20 — very fast for slice-trained cubers", "M-slice moves replace rotations and keep the cube in one grip"],
      cons: ["Two M-slice moves and a trailing wide r' demand solid slice control", "Wide r' at the end is easy to flub after the R/U flow"],
    },
    alts: [
      {
        label: "Yiheng wide-r line",
        moves: "r U R' U' M2 U R U' R' U' M'",
        difficulty: 3,
        extraTriggers: ["M2 double push"],
        fingertricks: "Wide r, U R' U', left-ring M2 double push, U R U' R', and a final left-ring U' M' to finish.",
        pros: ["Starts with r U R' U', a familiar trigger", "Only wide r at the start and M' at the end — minimal slice work", "Top-solver execution of OLL 20"],
        cons: ["The mid-alg M2 double push must stay tight between U' and U", "The trailing U' M' hand-off needs practice"],
      },
    ],
  },
  'OLL 21': {
    rec: {
      moves: "R U2 R' U' R U R' U' R U' R'",
      difficulty: 2,
      fingertricks: "R with a U2 double flick, R' U', R U R' U' (sexy move), then R U' R' with right-index U' flicks. One continuous right-hand flow.",
      pros: ["Eleven moves with a single U2 double flick and a sexy move inside", "Pure R/U — no rotations, wide moves or F flicks", "Very popular OCLL alg with easy rhythm"],
      cons: ["Two U' flicks on either side of the sexy move can blur together", "Slightly longer than Sune but still very fast"],
    },
    alts: [
      {
        label: "U2 at the end",
        moves: "R U R' U R U' R' U R U2 R'",
        difficulty: 2,
        fingertricks: "R U R', R U' R', R U R, right-hand U2 double flick, R' — a rolling R U R' pattern that saves the U2 for the last four moves.",
        pros: ["Easy to remember as three R U R' style inserts then U2 R'", "No U2 double flick until the very end"],
        cons: ["Four separate U and U' flicks in a row can lose rhythm", "The final R U2 R' can overshoot at top speed"],
      },
    ],
  },
  'OLL 22': {
    rec: {
      moves: "R U2 R2 U' R2 U' R2 U2 R",
      difficulty: 3,
      fingertricks: "R with a U2 double flick, R2 U' R2 U' R2 (all right-hand R2 double flicks with left-index U'), then U2 double flick and R to finish.",
      pros: ["Only R/U — the classic double-Sune-style OCLL", "Three R2 U' groups form an easy-to-memorise rhythm", "Very fast for cubers with strong R2 double flicks"],
      cons: ["Four R2/U2 power moves make lockups the main risk", "Not kind to tight cubes — wants a loose, well-lubed cube"],
    },
  },
  'OLL 23': {
    rec: {
      moves: "R2 D' R U2 R' D R U2 R",
      difficulty: 3,
      extraTriggers: ["D-layer flicks"],
      fingertricks: "Right-hand R2 double flick, left-ring D', R with a U2 double flick, R', D, R and a second U2 double flick before the final R. Both D moves are left-ring flicks.",
      pros: ["Two identical D'-wrapped U2 chunks — very easy to memorise", "Only nine moves, no rotations or F moves", "Reuses the same trigger twice"],
      cons: ["Two U2 double flicks and two D flicks need left-ring precision", "R2 at the very start can lock up on tight cubes"],
    },
    alts: [
      {
        label: "Mirror D direction",
        moves: "R2 D R' U2 R D' R' U2 R'",
        difficulty: 3,
        extraTriggers: ["D-layer flicks"],
        fingertricks: "Right-hand R2 double flick, left-ring D, R' with a U2 double flick, R, D', R' with a second U2 double flick, and a final R'.",
        pros: ["Mirror D direction gives an AUF-friendly start without turning the cube", "Exact same rhythm as the main line"],
        cons: ["Only worth learning for the extra start option — the muscle memory is nearly identical"],
      },
    ],
  },
  'OLL 24': {
    rec: {
      moves: "r U R' U' r' F R F'",
      difficulty: 3,
      fingertricks: "Wide r, U R' U' (right-index U flicks), wide r', then F R F' with left-index F and F' flicks to finish.",
      pros: ["Only eight moves and rotationless", "Wide r / wide r' pair replaces a longer setup without rotating", "Shares the F R F' ending with OLL 25"],
      cons: ["Wide r and F flicks in the same alg need both hands alert", "Easy to confuse with OLL 25 — check which corner sticker faces up"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l' U' L U l F' L' F",
        difficulty: 3,
        fingertricks: "Wide l' with left-index U', L U, wide l, then F' L' F with left-hand L and left-index F flicks.",
        pros: ["Mirror line for cubers who prefer wide l", "Same eight-move shape"],
        cons: ["Uses left-hand L alongside wide l and F flicks", "Swaps the leading hand from the main line"],
      },
    ],
  },
  'OLL 25': {
    rec: {
      moves: "F' r U R' U' r' F R",
      difficulty: 3,
      fingertricks: "Left-index F', wide r, U R' U', wide r', left-index F, then R to finish. The wide r / r' pair is the only tricky hand shift.",
      pros: ["Only eight moves and rotationless", "F' r U R' U' r' wraps a familiar U R' U' phrase in F moves", "Pairs naturally with OLL 24"],
      cons: ["Wide r and r' with left-index F and F' demand both hands cooperate", "Easy to confuse with OLL 24 — check the corner orientation"],
    },
    alts: [
      {
        label: "F-first alternative",
        moves: "F R' F' r U R U' r'",
        difficulty: 3,
        fingertricks: "Left-index F, R' F', wide r, U R U', wide r' to finish.",
        pros: ["Starts with a clean F R' F' trigger", "Different entry point if the F' r opening feels awkward"],
        cons: ["Still two wide r moves and two F flicks", "Feels slightly choppier than the main line"],
      },
    ],
  },
  'OLL 26': {
    rec: {
      moves: "R' U' R U' R' U2 R",
      difficulty: 1,
      fingertricks: "R' U' R, left-index U', R' with a right-hand U2 double flick, R to finish. Left-index U' flicks plus one right-hand U2 double flick.",
      pros: ["Seven moves — one of the first OLL algs cubers learn", "Pure R/U and rotationless", "Shares muscle memory with Sune"],
      cons: ["The U' U' U2 rhythm can blur at speed", "Easy to misread Anti-Sune as Sune before checking the corner stickers"],
    },
    alts: [
      {
        label: "Right-hand Anti-Sune",
        moves: "R U2 R' U' R U' R'",
        difficulty: 1,
        fingertricks: "R with a U2 double flick, R' U', R U' R' with left-index U' flicks.",
        pros: ["The classic Anti-Sune wording — same length and feel as Sune", "Pure right-hand R/U flow"],
        cons: ["Left-index U' flicks are the only awkward part", "Pick one of the two Anti-Sune lines and drill it — mixing them hurts consistency"],
      },
    ],
  },
  'OLL 27': {
    rec: {
      moves: "R U R' U R U2 R'",
      difficulty: 1,
      fingertricks: "R U R' U (right-index U), R, right-hand U2 double flick, R' to finish. The Sune rhythm: U, U, U2.",
      pros: ["The Sune — the most recognisable OLL algorithm", "Seven moves, pure R/U, zero regrips", "Recurs across OLL, COLL and 2-look last layer"],
      cons: ["The U2 double flick at the end is the only timing point", "Easy to confuse with Anti-Sune — check the corner sticker"],
    },
    alts: [
      {
        label: "Left-hand Sune",
        moves: "R' U2 R U R' U R",
        difficulty: 1,
        fingertricks: "R' with a right-hand U2 double flick, R U R' U R with right-index U flicks.",
        pros: ["Mirror Sune for cubers who prefer starting with R' U2", "Same seven moves and pure R/U"],
        cons: ["Starting with U2 is less familiar than the classic Sune opening", "Pick one and stay consistent"],
      },
    ],
  },
  'OLL 28': {
    rec: {
      moves: "r U R' U' r' R U R U' R'",
      difficulty: 3,
      fingertricks: "Wide r, U R' U', wide r', then R U R U' R' with right-index U flicks. The wide r / r' pair grabs the edge without rotating.",
      pros: ["Classic edge-only OLL — corners stay oriented throughout", "Uses the same wide r / U R' U' / wide r' shell as OLL 24", "No rotations or F moves"],
      cons: ["Wide r and r' plus the trailing R U R U' R' takes coordination", "Easy to confuse with OLL 57 — check whether the edges are already oriented"],
    },
  },
  'OLL 29': {
    rec: {
      moves: "R U R' U' R U' R' F' U' F R U R'",
      difficulty: 4,
      fingertricks: "R U R' U', R U' R', then left-index F' U' F, and R U R' to finish. Right-hand R/U chunks alternate with one left-hand F' U' F insert.",
      pros: ["Rotationless and built from R U R' U' plus F' U' F triggers", "Only one F pair — most of the work is right-hand R/U"],
      cons: ["Thirteen moves with an F' U' F insert in the middle", "The trailing R U R' can feel tacked on until the rhythm clicks"],
    },
    alts: [
      {
        label: "Wide-r/D alternative",
        moves: "r2 D' r U r' D r2 U' r' U' r",
        difficulty: 4,
        extraTriggers: ["D-layer flicks", "Wide r2"],
        fingertricks: "Wide r2, left-ring D', wide r U r', left-ring D, wide r2, U' r' U' r to finish.",
        pros: ["All wide-r and D moves — no F flicks", "Repeats the r2 D' r ... D r2 frame twice"],
        cons: ["Wide r2 and r turns throughout plus two D flicks is coordination-heavy", "Higher lockup risk on tight cubes"],
      },
    ],
  },
  'OLL 30': {
    rec: {
      moves: "F U R U2 R' U' R U2 R' U' F'",
      difficulty: 4,
      fingertricks: "Left-index F, U, R U2 R' (right-hand U2 double flick), U' R U2 R' (second U2 double flick), U', and left-index F' to finish.",
      pros: ["Bracketed by F and F' with two matching R U2 R' chunks", "Rotationless and eleven moves", "Bookends make the start and end easy to feel"],
      cons: ["Two U2 double flicks inside a single F shell", "The middle U' and trailing U' can blur together at speed"],
    },
    alts: [
      {
        label: "F/R alternative",
        moves: "F R' F R2 U' R' U' R U R' F2",
        difficulty: 4,
        extraTriggers: ["F2 double flick", "R2 double flick"],
        fingertricks: "F R' F, R2 U' R' U' R U R', then left-hand F2 to finish.",
        pros: ["Starts with F R' F and finishes with F2 instead of F'", "One line without any U2 double flicks"],
        cons: ["F2 at the end is an awkward double flick", "R2/F2 power moves raise lockup risk"],
      },
    ],
  },
  'OLL 31': {
    rec: {
      moves: "R' U' F U R U' R' F' R",
      difficulty: 3,
      fingertricks: "R' U', left-index F, U, R U' R', left-index F', R to finish. The F and F' bracket a single R U' R' chunk.",
      pros: ["Nine moves, rotationless and pure R/U/F", "Starts and ends with R' ... R bookends, making it easy to feel", "Only two F flicks"],
      cons: ["F U R U' R' F' in the middle interrupts the R/U flow", "P-shape recognition needs a quick check of the side bar"],
    },
  },
  'OLL 32': {
    rec: {
      moves: "S R U R' U' R' F R f'",
      difficulty: 4,
      fingertricks: "S with the left ring finger, R U R' U' (sexy move), R' F (left index), R, and wide f' to finish. The S and wide f' replace a cube rotation.",
      pros: ["S and wide f' frame the alg without rotating the cube", "One sexy move in the middle makes it easy to remember", "Very fast for slice-trained cubers"],
      cons: ["S-slice and wide f' at the two ends demand accurate left-hand work", "S moves can misalign the E layer if not cleanly executed"],
    },
    alts: [
      {
        label: "No-slice alternative",
        moves: "R U B' U' R' U R B R'",
        difficulty: 4,
        fingertricks: "R U B' (left-hand B' push), U' R' U R, left-hand B, R' to finish. The B and B' pair replaces the S and wide f' turns.",
        pros: ["No slice or wide moves — starts with a plain R U and ends with R'", "Great if your S-slice flick is unreliable"],
        cons: ["Back-face B and B' moves are awkward to reach at speed", "Feels less fluid than the S-slice line"],
      },
    ],
  },
  'OLL 33': {
    rec: {
      moves: "R U R' U' R' F R F'",
      difficulty: 2,
      fingertricks: "R U R' U' (sexy move), then R' F R F' (sledgehammer) with left-index F and F' flicks.",
      pros: ["Eight moves built from two staples: sexy move plus sledgehammer", "Pure R/U/F with no rotations or wide moves", "One of the most useful and common OLL algs"],
      cons: ["The F and F' flicks sit right after the sexy move, so the hand-off must be smooth", "Easy to confuse with OLL 45 — check the corner orientation"],
    },
  },
  'OLL 34': {
    rec: {
      moves: "R U R2 U' R' F R U R U' F'",
      difficulty: 3,
      fingertricks: "R U, right-hand R2 double flick, U' R', left-index F, R U R U', and left-index F' to finish.",
      pros: ["Mostly R/U with only two F flicks", "The R2 U' R' chunk breaks up the R U R U' ending nicely", "No rotations or wide moves"],
      cons: ["The R2 double flick mid-alg can cause a lockup", "The R U R U' F' tail is easy to rush"],
    },
    alts: [
      {
        label: "Wide-f and slice alternative",
        moves: "f R f' U' r' U' R U M'",
        difficulty: 4,
        extraTriggers: ["M-slice"],
        fingertricks: "Wide f, R, wide f', left-index U', wide r', U', R U, and an M' left-ring flick to finish.",
        pros: ["Short nine-move alternative with wide f, wide r and M'", "Uses wide moves instead of a long R/U tail"],
        cons: ["Wide f, wide r' and M' stack three slice-style moves", "Harder to keep the cube steady than the main line"],
      },
    ],
  },
  'OLL 35': {
    rec: {
      moves: "R U2 R2 F R F' R U2 R'",
      difficulty: 3,
      fingertricks: "R with a U2 double flick, R2 (right-hand double flick), F R F' (left-index F), R, second U2 double flick, R' to finish.",
      pros: ["Repeats the R U2 R2 F R F' / R U2 R' structure", "Only R/U/F with two U2 double flicks", "No rotations or wide moves"],
      cons: ["Two U2 double flicks plus F R F' make lockups possible on loose cubes", "Easy to mix up with OLL 37 — check the fish tail direction"],
    },
  },
  'OLL 36': {
    rec: {
      moves: "L' U' L U' L' U L U L F' L' F",
      difficulty: 4,
      fingertricks: "Left-hand L' U' L U' L' U L U, then L F' L' F with the left hand doing L and the left index flicking F' and F.",
      pros: ["Left-hand W-shape alg with two clean halves", "Only L/U/F moves, no rotations or wide moves", "The L F' L' F finish is a familiar left-hand sledgehammer-style trigger"],
      cons: ["L-move heavy — slow if your left hand is not as trained as the right", "Four L and L' moves before the F pair can drift out of alignment"],
    },
  },
  'OLL 37': {
    rec: {
      moves: "F R U' R' U' R U R' F'",
      difficulty: 2,
      fingertricks: "Left-index F, R U' R' U' R U R', left-index F' to close. F and F' bookend a reverse-sexy-style R/U run.",
      pros: ["Only nine moves — one of the shortest OLLs", "F ... F' bookends make it easy to spot and feel", "No rotations, slices or wide moves"],
      cons: ["Starts and ends with left-index F flicks", "Easy to confuse with OLL 35 — check the fish tail direction"],
    },
    alts: [
      {
        label: "Short F/R alternative",
        moves: "F R' F' R U R U' R'",
        difficulty: 2,
        extraTriggers: ["Hedge"],
        fingertricks: "Left-index F, R', F', R (the hedge trigger), then U R U' R' to finish.",
        pros: ["Eight moves, one fewer than the main line, opening with an F R' F' R hedge block", "Ends with a clean U R U' R' insert"],
        cons: ["Two F flicks still needed", "Feels slightly less familiar than the main F ... F' line"],
      },
    ],
  },
  'OLL 38': {
    rec: {
      moves: "R U R' U R U' R' U' R' F R F'",
      difficulty: 3,
      fingertricks: "R U R', R U' R', left-index U', then R' F R F' (sledgehammer) to finish. The opening is a free reverse-sexy phrase.",
      pros: ["Built from R U R' / R U' R' chunks plus a closing sledgehammer", "Pure R/U/F, no rotations or wide moves", "Feels like a longer OLL 33 — easy to remember once you know 33"],
      cons: ["Twelve moves with a U' transition before the sledgehammer", "Easy to start the sledgehammer too early and drop the U'"],
    },
  },
  'OLL 39': {
    rec: {
      moves: "L F' L' U' L U F U' L'",
      difficulty: 3,
      fingertricks: "Left-hand L, left-index F', L', left-index U', L U, left-index F, U' L' to finish. Every L move is left-hand; F and F' are left-index flicks.",
      pros: ["Only nine moves with no rotations or wide moves", "Uses the L F' L' / L U F U' L' shape that mirrors R-hand algs", "Very fast once left-hand L turns are natural"],
      cons: ["Left-hand L plus F flicks is a lot of left-hand work", "Hard to reach top TPS if you are strongly right-hand dominant"],
    },
    alts: [
      {
        label: "R/F alternative",
        moves: "R U R' F' U' F U R U2 R'",
        difficulty: 3,
        extraTriggers: ["U2 double flick"],
        fingertricks: "R U R' (right hand), then left-index F' U' F, U, R, right-hand U2 double flick, R' to close.",
        pros: ["Stays in the right hand for R/U", "Only two F flicks, both left-index"],
        cons: ["The U2 double flick near the end makes the tail slightly awkward", "Feels less compact than the left-hand L line"],
      },
    ],
  },
  'OLL 40': {
    rec: {
      moves: "R' F R U R' U' F' U R",
      difficulty: 3,
      fingertricks: "R' with left-index F, R U R' U', left-index F', right-index U, R to finish.",
      pros: ["Nine moves, rotationless and pure R/U/F", "Starts with R' F R and ends with F' U R — symmetric-feeling bookends", "Only two F flicks"],
      cons: ["The F' U R ending can feel like an extra step", "Easy to drop the second U before F' at speed"],
    },
  },
  'OLL 41': {
    rec: {
      moves: "R U R' U R U2 R' F R U R' U' F'",
      difficulty: 3,
      fingertricks: "Sune first (R U R' U R U2 R' with a right-hand U2 double flick), then F R U R' U' F' with a left-index F and F' shell.",
      pros: ["Literally Sune plus F R U R' U' F' — no new memorisation", "Both halves are algs you already know from OLL 27 and F2L", "Pure R/U/F with no rotations or wide moves"],
      cons: ["Thirteen moves combining two separate triggers", "The hand-off into the F shell can break Sune momentum"],
    },
  },
  'OLL 42': {
    rec: {
      moves: "R' U' R U' R' U2 R F R U R' U' F'",
      difficulty: 3,
      fingertricks: "Anti-Sune first (R' U' R U' R' U2 R with a right-hand U2 double flick), then F R U R' U' F' with left-index F and F' flicks.",
      pros: ["Anti-Sune plus F R U R' U' F' — two familiar blocks glued together", "Same structure as OLL 41 with the Anti-Sune half", "No rotations or wide moves"],
      cons: ["Thirteen moves with an awkward R' U2 R hand-off into F", "Easy to blur the two U' flicks at the start"],
    },
    alts: [
      {
        label: "Double sledge alternative",
        moves: "R' F R F' R' F R F' R U R' U' R U R'",
        difficulty: 4,
        fingertricks: "Two sledgehammers (R' F R F' twice), then R U R' U' (sexy move) and R U R' to finish.",
        pros: ["Two sledgehammers plus a sexy move — triggers you already own", "Avoids U2 double flicks entirely"],
        cons: ["Four F flicks and a mid-alg rhythm change", "Longer than the Anti-Sune plus F-shell recipe"],
      },
    ],
  },
  'OLL 43': {
    rec: {
      moves: "R' U' F' U F R",
      difficulty: 2,
      fingertricks: "R' U', then left-index F', right-index U, left-index F, and R to close. Just six moves.",
      pros: ["Six moves — one of the shortest OLL algs", "Symmetric R' ... R bookends around F' U F", "No rotations or wide moves"],
      cons: ["F' U F with left-index flicks interrupts the R/U flow", "Short enough that a sloppy F' U F costs a big percentage of the time"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "F' U' L' U L F",
        difficulty: 2,
        fingertricks: "Left-index F', left-index U', L' U L with the left hand, left-index F to close.",
        pros: ["Mirror line for cubers who prefer L and left-hand work", "Same six-move count"],
        cons: ["Left-hand L moves plus F flicks are awkward for right-hand-dominant cubers"],
      },
    ],
  },
  'OLL 44': {
    rec: {
      moves: "F U R U' R' F'",
      difficulty: 1,
      fingertricks: "Left-index F, right-index U, R U' R', left-index F' to finish. The classic F U R U' R' F' trigger in six moves.",
      pros: ["Six moves, the classic F U R U' R' F' trigger", "No rotations or wide moves", "Fast and easy to recognise as the P-shape with the bar"],
      cons: ["Two left-index F flicks bookend the alg", "Easy to confuse with OLL 45 — check the corner sticker orientation"],
    },
    alts: [
      {
        label: "Wide-f alternative",
        moves: "f R U R' U' f'",
        difficulty: 1,
        fingertricks: "Wide f, R U R' U' (sexy move), wide f' — the wide-move version of the same six-move trigger.",
        pros: ["Same six moves in one smooth wrist motion", "Uses a sexy move in the middle — very rhythmic"],
        cons: ["Two wide f turns need left-hand support", "Slightly harder to keep the top layer steady than plain F moves"],
      },
    ],
  },
  'OLL 45': {
    rec: {
      moves: "F R U R' U' F'",
      difficulty: 1,
      fingertricks: "Left-index F, R U R' U' (sexy move), left-index F' to finish. Six moves total.",
      pros: ["Six moves and the simplest OLL shell: F (sexy move) F'", "No rotations or wide moves", "Automatically fast once the sexy move is fluent"],
      cons: ["Two left-index F flicks bookend the sexy move", "The most common mistake is forgetting the final F' prime"],
    },
    alts: [
      {
        label: "Mirror alternative",
        moves: "R' F' U' F U R",
        difficulty: 1,
        fingertricks: "R' and left-index F', then left-index U' and F, right-index U, and R to finish.",
        pros: ["No wide moves and a different entry point from the main line", "Ends with a simple U R — comfortable for right-hand cubers"],
        cons: ["Three F-layer moves in a row (F' U' F) are less intuitive than the F (sexy) F' shell", "Still six moves with the same pinch points"],
      },
    ],
  },
  'OLL 46': {
    rec: {
      moves: "R' U' R' F R F' U R",
      difficulty: 3,
      fingertricks: "R' U', R' F R F' (sledgehammer with left-index F and F'), U, R to finish. R' ... R bookends around the sledgehammer.",
      pros: ["Only eight moves, built around a single sledgehammer", "Pure R/U/F, no rotations or wide moves", "The R' U' R' opening is quick to recognise"],
      cons: ["The sledgehammer in the middle must land cleanly or the final U R drifts", "Easy to mistake for OLL 34 — check the C-shape bar direction"],
    },
  },
  'OLL 47': {
    rec: {
      moves: "R' U' R' F R F' R' F R F' U R",
      difficulty: 4,
      fingertricks: "R' U', then two sledgehammers in a row (R' F R F' twice), U, R to finish.",
      pros: ["Two identical sledgehammers make the twelve moves easy to chunk", "Pure R/U/F with no rotations or wide moves", "Shares its sledgehammer chain with OLL 46"],
      cons: ["Four F flicks in two back-to-back sledgehammers — lockup risk", "Easy to lose count of which sledgehammer you are on"],
    },
    alts: [
      {
        label: "F R' F' R alternative",
        moves: "F R' F' R U2 R U' R' U R U2 R'",
        difficulty: 4,
        extraTriggers: ["U2 double flick"],
        fingertricks: "Left-index F, R' F' R, right-hand U2 double flick, R U' R' U R, second right-hand U2 double flick, and R' to close. Only the opening F and F' leave the right hand.",
        pros: ["Two U2 double flicks give the middle a fast, rhythmic flow", "F R' F' R opening is a familiar trigger", "Top-solver favourite — replaces the two back-to-back sledgehammers with fast U2 double flicks"],
        cons: ["Two left-index F flick pairs open the algorithm", "Two U2 double flicks raise lockup risk on tighter cubes"],
      },
    ],
  },
  'OLL 48': {
    rec: {
      moves: "F R U R' U' R U R' U' F'",
      difficulty: 2,
      fingertricks: "Left-index F, R U R' U' (sexy move), R U R' U' (second sexy move), left-index F' to finish.",
      pros: ["F shell around two sexy moves — trivially easy to learn", "Ten moves, pure R/U/F, no rotations or wide moves", "Great gateway into the F R U R' U' F' family"],
      cons: ["Two consecutive sexy moves can blur into one if you lose count", "Two left-index F flicks bookend the matching inner triggers"],
    },
  },
  'OLL 49': {
    rec: {
      moves: "r U' r2 U r2 U r2 U' r",
      difficulty: 4,
      extraTriggers: ["Wide r2"],
      fingertricks: "Wide r, left-index U', wide r2, U, wide r2, U, wide r2, U', wide r to finish. All wide r and r2 moves stay on the right hand with left-ring support.",
      pros: ["A wide-r-only alg with no rotations or F moves", "Repeating r2 U blocks make the rhythm easy to lock in"],
      cons: ["Three wide r2 moves and two wide r turns — extreme slice coordination", "High lockup risk; needs a loose cube and precise left-ring help"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l U' l2 U l2 U l2 U' l",
        difficulty: 4,
        extraTriggers: ["Wide l2"],
        fingertricks: "Wide l, left-index U', wide l2, U, wide l2, U, wide l2, U', wide l to finish.",
        pros: ["Mirror line using wide l moves", "Same repeating l2 U rhythm as the main line"],
        cons: ["Five wide l moves demand strong left-hand wrist control"],
      },
    ],
  },
  'OLL 50': {
    rec: {
      moves: "r' U r2 U' r2 U' r2 U r'",
      difficulty: 4,
      extraTriggers: ["Wide r2"],
      fingertricks: "Wide r', U, wide r2, U', wide r2, U', wide r2, U, wide r' to finish. All wide r and r2 turns stay in the right hand with left-ring help.",
      pros: ["Exact mirror of OLL 49 with the reverse U directions", "No rotations or F moves"],
      cons: ["Three wide r2 moves and two wide r' turns are hard to keep clean", "Lockup risk is high on tight cubes"],
    },
    alts: [
      {
        label: "Left-hand mirror",
        moves: "l' U l2 U' l2 U' l2 U l'",
        difficulty: 4,
        extraTriggers: ["Wide l2"],
        fingertricks: "Wide l', U, wide l2, U', wide l2, U', wide l2, U, wide l' to finish.",
        pros: ["Mirror line using wide l moves", "Same repeating l2 U' rhythm as the main line"],
        cons: ["Five wide l moves demand strong left-hand wrist control"],
      },
    ],
  },
  'OLL 51': {
    rec: {
      moves: "F U R U' R' U R U' R' F'",
      difficulty: 2,
      fingertricks: "Left-index F, U, R U' R', U, R U' R', left-index F' to finish. Two R U' R' inserts inside an F shell.",
      pros: ["F shell around two R U' R' inserts — easy to remember", "Ten moves, pure R/U/F and no rotations", "Smooth right-hand flow between the two inserts"],
      cons: ["Two left-index F flicks bracket the alg", "Two R U' R' chunks are easy to miscount at speed"],
    },
    alts: [
      {
        label: "Wide-f alternative",
        moves: "f R U R' U' R U R' U' f'",
        difficulty: 2,
        fingertricks: "Wide f, R U R' U' (sexy move), second R U R' U' (sexy move), wide f' to finish.",
        pros: ["Two sexy moves instead of two R U' R' inserts", "Wide f turns feel like a single wrist flick"],
        cons: ["Wide f moves need left-hand support", "Feels similar to the main line — pick one and stick with it"],
      },
    ],
  },
  'OLL 52': {
    rec: {
      moves: "R U R' U R U' B U' B' R'",
      difficulty: 3,
      fingertricks: "R U R' U, R U', then B U' B' with left-hand B pushes, and R' to finish. The B and B' pair grabs the back edge without rotating.",
      pros: ["Only ten moves with a single B and B' pair", "Starts with R U R' U R U' — a familiar R/U phrase", "No rotations or wide moves"],
      cons: ["B and B' are uncommon moves that need dedicated practice", "Easy to misalign the back layer when B is rushed"],
    },
    alts: [
      {
        label: "R/F alternative",
        moves: "R' F' U' F U' R U R' U R",
        difficulty: 3,
        fingertricks: "R' with left-index F', left-index U', left-index F, U', R U R' U R to finish.",
        pros: ["Replaces B and B' with F and F' — more standard for right-hand cubers", "No rotations or wide moves"],
        cons: ["Three F-layer flicks early in the alg", "U' flicks alternate with F, which can blur at speed"],
      },
    ],
  },
  'OLL 53': {
    rec: {
      moves: "r' U' R U' R' U R U' R' U2 r",
      difficulty: 4,
      fingertricks: "Wide r', U', R U', R', U R U' R', right-hand U2 double flick, wide r to finish.",
      pros: ["Wide r and r' bookends around a pure R/U middle", "The R U' R' U R U' R' core is a familiar reverse-sexy pattern"],
      cons: ["Eleven moves with four U' flicks in a row — easy to lose rhythm", "Wide r' opening and wide r closing need left-hand support"],
    },
    alts: [
      {
        label: "Reversed-order variant",
        moves: "r' U2 R U R' U' R U R' U r",
        difficulty: 4,
        extraTriggers: ["U2 double flick"],
        fingertricks: "Wide r', right-hand U2 double flick, R U R' U' R U R' U, wide r to close.",
        pros: ["Starts with the U2 double flick instead of ending with it", "Two clean R U R' chunks inside the r' ... r shell"],
        cons: ["Still eleven moves with wide r bookends", "The trailing R U R' U before wide r is easy to rush"],
      },
    ],
  },
  'OLL 54': {
    rec: {
      moves: "r U R' U R U' R' U R U2 r'",
      difficulty: 4,
      fingertricks: "Wide r, then R' U R U' R' U R with right-index U flicks, right-hand U2 double flick, wide r' to finish.",
      pros: ["Mirror of OLL 53 with the U directions flipped", "Pure R/U between the wide r bookends", "Once the R' U R U' R' U R phrase clicks it is very fast"],
      cons: ["Five right-index U flicks in a row can blur together", "Wide r and r' bookends need left-hand support"],
    },
    alts: [
      {
        label: "Reversed-order variant",
        moves: "r U2 R' U' R U R' U' R U' r'",
        difficulty: 4,
        extraTriggers: ["U2 double flick"],
        fingertricks: "Wide r, left-hand U2 double flick, R' U' R U R' U' R U', wide r' to finish.",
        pros: ["Starts with the U2 double flick instead of ending with it", "Two clean R' U' R chunks inside the r ... r' shell"],
        cons: ["Still eleven moves with wide r bookends", "Four consecutive U-layer turns require steady left-index rhythm"],
      },
    ],
  },
  'OLL 55': {
    rec: {
      moves: "R' F R U R U' R2 F' R2 U' R' U R U R'",
      difficulty: 5,
      extraTriggers: ["R2 double flick", "Long trigger chain"],
      fingertricks: "R' F R U R U' R2 (right-hand double flick), F' (left index), R2 U' R' U R U R' — two R2 turns split by a single F'.",
      pros: ["Only two F-layer flicks across fifteen moves", "Chunkable as R' F R U R U' R2 + F' + R2 U' R' U R U R'"],
      cons: ["Fifteen moves with two R2 double flicks", "Easy to lose count of U and U' through the long R/U tail"],
    },
    alts: [
      {
        label: "Compact R/F alternative",
        moves: "R U2 R2 U' R U' R' U2 F R F'",
        difficulty: 4,
        fingertricks: "R with a U2 double flick, R2 (right-hand double flick), U' R U' R', second U2 double flick, then F R F' to finish.",
        pros: ["Eleven moves versus fifteen — much shorter", "Repeats the R U2 R2 ... U2 shape from OLL 18 and 35"],
        cons: ["Two U2 double flicks plus R2 and F R F' make it lockup-prone", "The U' R U' R' middle is easy to rush"],
      },
    ],
  },
  'OLL 56': {
    rec: {
      moves: "r U r' U R U' R' U R U' R' r U' r'",
      difficulty: 4,
      fingertricks: "Wide r U r', then two R U' R' chunks with right-index U', then wide r U' r' to close. Wide r pairs wrap the double-U' middle.",
      pros: ["Symmetric wide r and r' wrappers around two R U' R' chunks", "Repeats the same R U' R' phrase twice — easy to memorise"],
      cons: ["Four wide r moves plus four U' flicks is a lot of coordination", "Easy to drift out of alignment in the wide r' U' r' tail"],
    },
    alts: [
      {
        label: "Two-part trigger alternative",
        moves: "F R U R' U' F' r U R' U' r' F R F'",
        difficulty: 4,
        extraTriggers: ["OLL 45 shell"],
        fingertricks: "F R U R' U' F' (OLL 45 shell with left-index F and F'), then wide r U R' U' wide r' F R F' to finish.",
        pros: ["Starts with OLL 45, which most cubers already know", "Two familiar trigger blocks glued together"],
        cons: ["Fourteen moves — the same length as the main line", "Two left-index F shells plus wide r turns is heavy on both hands"],
      },
    ],
  },
  'OLL 57': {
    rec: {
      moves: "R U R' U' M' U R U' r'",
      difficulty: 3,
      fingertricks: "R U R' U' (sexy move), left-ring M', U R U', wide r' to finish. The M' and wide r' pair flips the edge pair without rotating.",
      pros: ["Recognisable pattern: corners oriented, two adjacent edges flipped", "Starts with a free sexy move", "Only nine moves"],
      cons: ["M' and wide r' both need slice control", "Easy to confuse with OLL 28 — check whether the corners are oriented"],
    },
  },
};
