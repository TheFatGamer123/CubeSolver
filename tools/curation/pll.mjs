// Curated speedsolving-first PLL algorithms for the CFOP Algorithm Library.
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

export const PLL_CURATION = {
  Aa: {
    rec: {
      moves: "x R' U R' D2 R U' R' D2 R2 x'",
      difficulty: 3,
      extraTriggers: ['D2 double flick'],
      fingertricks: "Rotate x so the D layer faces you: right-hand R', left index U, R', left-ring D2 double flick, R, U', R', second D2 double flick, R2, then rotate x' back.",
      pros: ['Two clean R\' U R\' / R U\' R\' chunks split by D2 double flicks', 'The x rotation replaces awkward L/B moves — fast once the grip feels natural', 'Excellent TPS potential for a very common corner-swap case'],
      cons: ['Needs an x rotation at the start and x\' at the end', 'D2 double flicks can lock up on a loose cube'],
    },
    alts: [
      {
        label: "Yiheng x' line",
        moves: "x' R2 D2 R' U' R D2 R' U R' x",
        difficulty: 3,
        extraTriggers: ['D2 double flick'],
        fingertricks: "Rotate x' so the D layer faces you, right-hand R2, left-ring D2 double flick, R' U' R using a right-index U', second D2 double flick, R' U R', then rotate x back.",
        pros: ["Shares the D2 double-flick rhythm with the main Aa line", 'Popular top-solver alternative to the x-line execution', 'Uses only R/U/D moves in the rotated frame'],
        cons: ["Needs an x' rotation at the start and x at the end", "The R' U' R chunk interrupts the R/D2 cadence in the middle"],
      },
    ],
  },
  Ab: {
    rec: {
      moves: "x R2 D2 R U R' D2 R U' R x'",
      difficulty: 3,
      extraTriggers: ['D2 double flick'],
      fingertricks: "Rotate x, right-hand R2, left-ring D2 double flick, then R U R' with the right index, a second D2 double flick, R U' R, and rotate x' back.",
      pros: ['Shares its x-rotation and D2 rhythm with Aa, so learning both is cheap', 'Two R U R\' style chunks keep the right hand busy'],
      cons: ['Two D2 double flicks and an x / x\' pair are the main hurdles', 'The final R needs a clean finish right before rotating x\' back'],
    },
    alts: [
      {
        label: "Yiheng x' line",
        moves: "x' R U' R D2 R' U R D2 R2 x",
        difficulty: 3,
        extraTriggers: ['D2 double flick'],
        fingertricks: "Rotate x' so the D layer faces you, right-hand R, left-index U', R, left-ring D2 double flick, R' U R, second D2 double flick, R2, then rotate x back.",
        pros: ["Pairs naturally with the Aa x' alternative and the main Ab line", "Popular top-solver alternative to the x-line execution", 'Uses only R/U/D moves in the rotated frame'],
        cons: ["Two D2 double flicks and an x' / x rotation pair are the main hurdles", "Keeping the U' and plain U straight around the D2s takes practice"],
      },
    ],
  },
  E: {
    rec: {
      moves: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
      difficulty: 4,
      fingertricks: "Rotate x' so the D layer faces you, then alternate R U' R' with left-ring D and R U R' with D' four times, rotating x back at the end. Keep the left ring finger parked on the D layer.",
      pros: ['One repeated R U R\' / R U\' R\' pattern wrapped in D flicks', 'No wide moves or slices — pure R/U/D after the x\' rotation'],
      cons: ['Eighteen moves with rotations at both ends', 'Four separate D-layer flicks must line up or the alg drags'],
    },
    alts: [
      {
        label: 'Rotationless RUD',
        moves: "R' U' R' D' R U' R' D R U R' D' R U R' D R2",
        difficulty: 5,
        extraTriggers: ['D-layer flicks'],
        fingertricks: "Start R' U' R' with left-ring D', then alternate R U' R' D, R U R' D' and R U R' D, closing with R2. No rotation, but every D is a left-ring flick.",
        pros: ['No cube rotation at all', 'Same R/U/D structure as the main E perm, just written in the fixed frame'],
        cons: ['Seventeen moves and very D-flick heavy', 'Easy to lose track of which D is prime and which is plain'],
      },
    ],
  },
  F: {
    rec: {
      moves: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
      difficulty: 4,
      extraTriggers: ['R2 double flick', 'Long trigger chain'],
      fingertricks: "R' U' F' to start (left-index F'), then R U R' U' R' F with left-index F, right-hand R2 double flick, U' R' U' R U R' U R to finish.",
      pros: ['Only two F moves — the rest is right-hand R/U flow', 'Chunks naturally as R\' U\' F\' + R U R\' U\' R\' F + R2 U\' R\' + U\' R U R\' U R', 'No rotations, wide moves or slices'],
      cons: ['Eighteen moves is one of the longest PLLs', 'The R2 in the middle needs a right-hand double flick to stay smooth'],
    },
  },
  Ga: {
    rec: {
      moves: "R2 U R' U R' U' R U' R2 D U' R' U R D'",
      difficulty: 4,
      extraTriggers: ['D-layer flicks'],
      fingertricks: "Right-hand R2, then R' U R' U' R U' R2 with right-index U flicks, left-ring D, U' R' U R, and left-ring D' to finish.",
      pros: ['Pure R/U plus two D moves — no rotations or wide moves', 'Second half (D U\' R\' U R D\') is a clean shape shared across the G perms'],
      cons: ['R2 at both ends and a D/U\' hand-off can cause hesitation', 'G-perm recognition is the real challenge — execution is four-move chunks'],
    },
  },
  Gb: {
    rec: {
      moves: "R' U' R D' U R2 U R' U R U' R U' R2 D",
      difficulty: 4,
      extraTriggers: ['D-layer flicks'],
      fingertricks: "R' U' R, left-ring D' and right-index U, right-hand R2 double flick, then U R' U R U' R U' R2 with right-index U/U' flicks, and left-ring D to finish.",
      pros: ['Fifteen moves with no wide moves or rotations — pure R/U/D', "Clean R' U' R opening and the familiar R2/D finish shared with the G family", 'Dominant top-level choice over the wide-u line'],
      cons: ["Fifteen moves with a D'/U hand-off between the first R' U' R and R2", "Repeated U' flicks in the middle are easy to rush or miscount"],
    },
    alts: [
      {
        label: 'Wide-u alternative',
        moves: "F' U' F R2 u R' U R U' R u' R2",
        difficulty: 4,
        fingertricks: "Left-index F' U' F, right-hand R2, wide u (left index pushes the U layer), R' U R U' R, then wide u' and R2. The wide u moves replace a whole-cube rotation.",
        pros: ['Twelve moves with wide u turns instead of D flicks', 'Wide u turns replace rotations with a single fast push', "Starts with F' U' F, a trigger you already know"],
        cons: ['Two wide u moves demand left-hand index/ring coordination', "The F' U' F opening can feel slow on a tight cube"],
      },
    ],
  },
  Gc: {
    rec: {
      moves: "R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
      difficulty: 4,
      extraTriggers: ['U2 double flick'],
      fingertricks: "R2 F2 with the right hand, then R U2 R U2 R' F using right-hand U2 double flicks, followed by R U R' U' R' F R2 with left-index F.",
      pros: ['No D moves or rotations — pure R/U/F with two U2 double flicks', 'R2 F2 opening is easy to spot and enter', 'Preferred by top solvers over the RUD alternative'],
      cons: ['Three F moves bring the left hand into awkward positions', 'Lots of R2/F2 power moves mean higher lockup risk'],
    },
    alts: [
      {
        label: 'RUD alternative',
        moves: "R2 U' R U' R U R' U R2 D' U R U' R' D",
        difficulty: 4,
        extraTriggers: ['D-layer flicks'],
        fingertricks: "Right-hand R2, then U' R U' R U R' U R2 with repeated right-index U flicks, left-ring D', U R U' R', and D to close.",
        pros: ["R/U/D only with no rotations — Max Park's signature Gc solution", "Reuses the D' U R U' R' D block that appears across the G family"],
        cons: ["R2 and D' line up twice, where lockups usually happen", 'The three-move D block at the end needs steady left-ring control'],
      },
    ],
  },
  Gd: {
    rec: {
      moves: "R U R' D U' R2 U' R U' R' U R' U R2 D'",
      difficulty: 4,
      extraTriggers: ['D-layer flicks'],
      fingertricks: "R U R' into left-ring D and right-index U', right-hand R2 double flick, U' R U' R' U R', second R2 double flick, and D' to finish. Keep the left ring finger parked on the D layer between the two D moves.",
      pros: ['No rotations or wide moves — pure R/U/D like the rest of the G family', "D U' early sets up a clean R2 U' R U' R' U R' rhythm", 'Most-used Gd execution at the top level'],
      cons: ["The D/R2/D' interruptions break the R/U flow twice", "Easy to misread the U' R U' R' U R' run at speed"],
    },
    alts: [
      {
        label: "Leading D' alternative",
        moves: "D' R U R' D U' R2 U' R U' R' U R' U R2",
        difficulty: 4,
        extraTriggers: ['D-layer flicks'],
        fingertricks: "Left-ring D' to start, then R U R', D U', right-hand R2 double flick, U' R U' R' U R', and a final R2 double flick to close.",
        pros: ['Switches the D pair to the ends of the same R/U/D algorithm — a top-solver favourite', 'No rotations, wide moves or F moves', 'Handy second trigger entry for the same Gd case'],
        cons: ["Opens with a left-ring D' before the right hand gets moving", 'Fifteen moves — same length as the main line, just reordered'],
      },
    ],
  },
  H: {
    rec: {
      moves: "M2 U M2 U2 M2 U M2",
      difficulty: 2,
      extraTriggers: ['M2 double push'],
      fingertricks: "Left-ring M2 double push, right-index U, M2, right-hand U2 double flick, M2, U, M2. Every M move stays in the left hand; every U move stays on the right index.",
      pros: ['Only seven moves with two alternating motions', 'Very low risk — drill the rhythm and it hits top TPS', 'Unmistakable recognition: corners solved, opposite edges swapped in pairs'],
      cons: ['M2 double pushes need a light, well-lubed cube to stay clean', 'Useless if you have not trained slice turns'],
    },
    alts: [
      {
        label: 'Mirror U direction',
        moves: "M2 U' M2 U2 M2 U' M2",
        difficulty: 2,
        extraTriggers: ['M2 double push'],
        fingertricks: "Same M2 cadence as the main H perm but with left-index U' for the single moves; the middle U2 stays a right-hand double flick.",
        pros: ['Gives a second AUF option without turning the cube', 'Identical M2 rhythm to the main line'],
        cons: ['Only worth learning for the AUF flexibility — the muscle memory is otherwise the same'],
      },
    ],
  },
  Ja: {
    rec: {
      moves: "R' U L' U2 R U' R' U2 R L",
      difficulty: 4,
      fingertricks: "Right-hand R', left-index U, left-hand L', right-hand U2 double flick, R U' R', second U2 double flick, then R L with both hands to finish.",
      pros: ['Only ten moves — one of the shortest PLLs', 'No rotations, wide moves or slices', 'Short enough to rebuild speed on every solve'],
      cons: ['Mixes R moves with a single L\'/L, which is unusual for right-hand-dominant cubers', 'Two U2 double flicks with a hand exchange in the middle take practice'],
    },
    alts: [
      {
        label: 'Left-hand L/F line',
        moves: "L' U' L F L' U' L U L F' L2 U L",
        difficulty: 4,
        extraTriggers: ['L/F trigger chain'],
        fingertricks: "Left-hand L' with a left-index U', L, right-index F, then L' U' L U L, right-index F', and L2 U L to finish. The left hand carries every L turn while the right index flicks F and F'.",
        pros: ['Popular top-solver Ja alternative with no rotations or wide moves', 'Pure L/U/F execution', 'A true alternative line to the main R/L algorithm'],
        cons: ['L moves are left-hand heavy, which is slower for right-hand-dominant cubers', "The L' U' L F opening needs a clean left-hand L/F hand-off"],
      },
    ],
  },
  Jb: {
    rec: {
      moves: "R U R' F' R U R' U' R' F R2 U' R'",
      difficulty: 3,
      extraTriggers: ['R2 double flick'],
      fingertricks: "R U R' into left-index F', then R U R' U' R' F (both F moves are left-index flicks), right-hand R2 double flick, U' R' to finish.",
      pros: ['Built from two R U R\' chunks around a leading F\' and trailing F', 'F\' fits a classic right-hand grip with a left-index flick', 'Very fast once memorised — many cubers average sub-1 with it'],
      cons: ['Two left-index F flicks break up the R/U rhythm', 'The R2 U\' R\' ending needs a clean right-hand double flick'],
    },
  },
  Na: {
    rec: {
      moves: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
      difficulty: 5,
      extraTriggers: ['R2 double flick', 'U2 double flick', 'Long trigger chain'],
      fingertricks: "Two R U R' inserts, U, R U R' then left-index F', R U R' U' R' F, right-hand R2 U' R' with a U2 double flick, and a closing R U' R'. Long but almost all R/U.",
      pros: ['Mostly R/U with just two left-index F flicks', 'The repeating R U R\' cell makes a 21-move alg easier to remember than it looks', 'No rotations, slices or wide moves'],
      cons: ['Twenty-one moves — the longest standard PLL', 'Several U2 double flicks and a mid-alg regrip invite lockups', 'Hard to keep top speed through the whole line'],
      note: 'Check the headlight orientation carefully — Na and Nb share a similar silhouette.',
    },
  },
  Nb: {
    rec: {
      moves: "R' U R U' R' F' U' F R U R' F R' F' R U' R",
      difficulty: 4,
      extraTriggers: ['Left-index F chain'],
      fingertricks: "R' U R U' R' into left-index F', U', left-hand F', then R U R', left-index F, R', left-index F', R U' R. Every F move is a left-index flick from the same grip.",
      pros: ['Seventeen moves but very rhythmic with alternating F and R chunks', 'Stays in R/U/F with no rotations or slices', 'Shares the R\' U R U\' R\' opening with other PLLs'],
      cons: ['Five F-layer flicks make left-index stamina a factor', 'Easy to confuse with Na during recognition — practise the bar side'],
    },
    alts: [
      {
        label: 'Wide-r / D-move alternative',
        moves: "r' D' F r U' r' F' D r2 U r' U' r' F r F'",
        difficulty: 4,
        extraTriggers: ['Wide r2'],
        fingertricks: "Wide r' and D' start, then left-index F with right-hand r, U', r', F', D, wide r2, U r' U', and r' F r F' to finish. Wide r keeps the right face in a clean grip.",
        pros: ['Popular wide-move line that avoids long R\' U R strings', 'Pairs natural r/F/D hand positions for fast execution'],
        cons: ['Five wide r moves plus D and F moves require trained left-hand ring/index work', 'Higher lockup risk than the R/U/F main line on tight cubes'],
      },
    ],
  },
  Ra: {
    rec: {
      moves: "R U' R' U' R U R D R' U' R D' R' U2 R'",
      difficulty: 4,
      extraTriggers: ['D-layer flicks', 'U2 double flick'],
      fingertricks: "R U' R', left-index U', R U R, left-ring D, R' U' R, D', R' U2 R' closing with a right-hand U2 double flick.",
      pros: ['Pure R/U/D after the first move — no rotations or F moves', 'Repeats the R U\' R\' / R U R\' riff twice around the two D flicks', 'Consistent hand position throughout'],
      cons: ['Two D flicks interrupt the R/U flow', 'Strings of U\' flicks and a final U2 can blur together at speed'],
    },
    alts: [
      {
        label: 'F-based (no D)',
        moves: "R U R' F' R U2 R' U2 R' F R U R U2 R'",
        difficulty: 4,
        extraTriggers: ['U2 double flick'],
        fingertricks: "R U R' into left-index F', R U2 R' with a right-hand U2 double flick, U2 R' with a left-hand double flick, left-index F, R U R, and U2 R' to finish.",
        pros: ['No D moves — all R/U with two F flicks', 'Great for cubers whose left-ring D flick is unreliable'],
        cons: ['Three U2 double flicks demand stamina', 'Two F flicks split the R/U flow awkwardly'],
      },
    ],
  },
  Rb: {
    rec: {
      moves: "R' U2 R U2 R' F R U R' U' R' F' R2",
      difficulty: 4,
      extraTriggers: ['U2 double flick', 'R2 double flick'],
      fingertricks: "R' with a right-hand U2 double flick, R with another U2 double flick, R', left-index F, then R U R' U' R' F' (left-index flick), and a right-hand R2 double flick to finish.",
      pros: ['Two early U2 double flicks build instant speed', 'Only R/U/F moves with no rotations', 'Clean R\' U2 R U2 opening shared with other PLLs'],
      cons: ['Three double flicks create lockup risk', 'The mid-alg F R U R\' U\' R\' F\' needs a smooth left-index flick'],
    },
    alts: [
      {
        label: 'RUD alternative',
        moves: "R' U2 R' D' R U' R' D R U R U' R' U' R",
        difficulty: 4,
        extraTriggers: ['D-layer flicks', 'U2 double flick'],
        fingertricks: "R' U2 R' (right-hand U2 double flick), left-ring D', R U' R', D, then R U R U' R' U' R closing in R/U.",
        pros: ['No F moves — all R/U plus two left-ring D flicks', 'Different trigger family from the main line if F flicks feel awkward'],
        cons: ['Longer at fifteen moves', 'Two D flicks in the middle break up the R/U flow'],
      },
    ],
  },
  T: {
    rec: {
      moves: "R U R' U' R' F R2 U' R' U' R U R' F'",
      difficulty: 3,
      extraTriggers: ['R2 double flick'],
      fingertricks: "Start with a sexy move (R U R' U'), then R' F, right-hand R2 double flick, U' R' U' R U R', and a left-index F' to finish.",
      pros: ['Opens with a free sexy move, so the start is automatic', 'Two clean halves: sexy move + F block + R2 U\' R\' U\' R U R\' F\'', 'Very fast once the R2 rhythm is trained'],
      cons: ['Two left-index F flicks need to fit the grip', 'Easy to overshoot the R2 U\' R\' U\' R U R\' run'],
    },
  },
  Ua: {
    rec: {
      moves: "R U R' U R' U' R2 U' R' U R' U R",
      difficulty: 3,
      extraTriggers: ['R2 double flick'],
      fingertricks: "R U R' U, then R' U' R2 (right-hand R2 double flick), U' R' U R' U R — all right-hand R/U with no slice moves.",
      pros: ['Pure two-generator R/U flow with no slice moves or rotations', 'Thirteen moves that let right-hand cubers hit very high TPS', 'Preferred by most top solvers over the M-slice classic'],
      cons: ['Thirteen moves versus seven with the M-slice line', "Chains of U/U' flicks make it easier to lose the rhythm"],
    },
    alts: [
      {
        label: 'M-slice classic',
        moves: "M2 U M U2 M' U M2",
        difficulty: 2,
        extraTriggers: ['M2 double push'],
        fingertricks: "M2 with a left-ring double push, right-index U, M (left ring), U2 right-hand double flick, M', U, and a final M2. Every M move stays in the left hand.",
        pros: ['Seven moves and a simple M/U alternating rhythm', 'The classic Ua alg — the M2/U cadence drills easily to high TPS', 'Shortest Ua option if you have trained M-slice turns'],
        cons: ['Slice moves rely on a light, well-lubed cube', 'Easy to confuse with Ub if you do not check the cycle direction'],
      },
    ],
  },
  Ub: {
    rec: {
      moves: "R' U R' U' R' U' R' U R U R2",
      difficulty: 3,
      extraTriggers: ['R2 double flick'],
      fingertricks: "R' U R', then U' R' U' R' U R U, and a final right-hand R2 double flick. Everything stays in R/U.",
      pros: ['Pure R/U execution with no slice moves or rotations', "Opens with the familiar R' U R' pattern shared with several PLLs", 'Preferred by most top solvers over the M-slice classic'],
      cons: ['Eleven moves versus seven with the M-slice line', "Repeated U' flicks can slow the middle of the alg"],
    },
    alts: [
      {
        label: 'M-slice classic',
        moves: "M2 U' M U2 M' U' M2",
        difficulty: 2,
        extraTriggers: ['M2 double push'],
        fingertricks: "M2 left-ring double push, left-index U', M with the left ring, right-hand U2 double flick, M', U', and M2 to close.",
        pros: ['Mirror twin of the Ua M-slice line — learn one and you almost know both', 'Seven moves, very fast once the slice rhythm is locked in', 'Shortest Ub option if you have trained M-slice turns'],
        cons: ['Slice turns need light tension and lube', "Left-index U' between M2 and M takes some getting used to"],
      },
    ],
  },
  V: {
    rec: {
      moves: "R' U R' d' R' F' R2 U' R' U R' F R F y'",
      difficulty: 4,
      extraTriggers: ['Wide d', 'R2 double flick'],
      fingertricks: "R' U R' d' (wide d' with the right hand lifting the D layer), R' F' with a left-index F', right-hand R2 double flick, U' R' U R', F R F with left-index F, and a y' rotation at the end to reset the cube.",
      pros: ['Starts with the familiar R\' U R\' opening and flows into wide d\' instead of a mid-alg rotation', 'No long D-block stretches — every chunk is short', 'The final y\' doubles as the natural reset rotation'],
      cons: ['Wide d\' plus F/F\' and an end rotation make it feel busy', 'Several quick direction changes in fifteen moves', 'R2 U\' R\' U R\' must stay tight or the cube locks'],
    },
    alts: [
      {
        label: 'Rotationless RUD',
        moves: "R' U R' U' R D' R' D R' U D' R2 U' R2 D R2",
        difficulty: 4,
        extraTriggers: ['D-layer flicks'],
        fingertricks: "R' U R' U' R, left-ring D', R' D, R' U, D', R2, U' R2, D R2 — all R/U/D with no rotation or wide move.",
        pros: ['No cube rotation, wide move or F move', 'Great for cubers who prefer pure R/U/D over wide d\''],
        cons: ['Sixteen moves and four R2 moves — high lockup risk', 'Two D flicks with U-direction shifts are easy to misremember'],
      },
    ],
  },
  Y: {
    rec: {
      moves: "F R U' R' U' R U R' F' R U R' U' R' F R F'",
      difficulty: 3,
      fingertricks: "Left-index F, R U' R' U' R U R', left-index F', then R U R' U' R' F R F' (sexy move ending in F R F').",
      pros: ['Built from familiar F R U\' R\' and R U R\' U\' chunks', 'The classic Y perm — no rotations or slices, pure R/U/F', 'Pairs naturally with T-perm and J-perm F-flick practice'],
      cons: ['Left-index F flicks start, middle and end the algorithm', 'Two F\' flicks can slow the pace if the left hand is not warmed up'],
    },
  },
  Z: {
    rec: {
      moves: "M2 U M2 U M' U2 M2 U2 M'",
      difficulty: 3,
      extraTriggers: ['M2 double push'],
      fingertricks: "Left-ring M2 double push, right-index U, M2, U, M', right-hand U2 double flick, M2, another U2 double flick, and M' to finish.",
      pros: ['Nine moves of alternating M2/M and U double flicks', 'Fast, showy algorithm — great once slices are trained'],
      cons: ['Four M/M2 moves and two U2 double flicks leave little margin for error', 'Slice-heavy algs lock up on tighter cubes'],
    },
    alts: [
      {
        label: 'R/U only (no slice)',
        moves: "R' U' R U' R U R U' R' U R U R2 U' R'",
        difficulty: 4,
        extraTriggers: ['R2 double flick'],
        fingertricks: "R' U' R U' R U R U' R' U R U R2 U' R' — a long reverse-sexy-style R/U stream ending with R2 U' R'.",
        pros: ['No slice moves — pure R/U', 'A solid option if your M-slice speed is inconsistent'],
        cons: ['Fifteen moves versus nine with the M-slice line', 'Lots of alternating U/U\' flicks make lockups likely'],
      },
    ],
  },
};
