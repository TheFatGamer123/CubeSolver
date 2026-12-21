// GENERATED FILE - do not edit by hand. Rebuild with tools/build-algs.mjs.
//
// Algorithm data sources:
//   - reco.nz (https://reco.nz/algs/oll, https://reco.nz/algs/pll): top-solver
//     OLL/PLL algorithm usage counts. Credits to reco.nz and the reconstructed solves.
//   - Cubology (https://cubology.app/3x3/cfop/oll/, /pll/, /f2l/): canonical case
//     numbering, F2L case names/groups and reference algorithms. Data used under
//     Cubology attribution terms (https://cubology.app/attribution.md).
//
// OLL algs are center-preserving (no net whole-cube rotation).
// PLL algs have center-preserving `moves`; `freeTail` = number of trailing
// rotation moves that only cancel the net whole-cube rotation of the raw alg
// (bookkeeping for our fixed frame, not physical extra regrips).
//
// Case labels were re-derived from the state each algorithm actually solves:
// OLL = orientation pattern, PLL = LL permutation state (all 284 non-solved).

export const ALG_ATTRIBUTION = {
  recoNz: { name: "reco.nz", url: "https://reco.nz/" },
  cubology: { name: "Cubology", url: "https://cubology.app/3x3/cfop/f2l/" },
};

export const OLL_CASES = [
 {
  "id": "OLL 1",
  "name": "OLL 1",
  "algs": [
   {
    "moves": "R U2 R2 F R F' U2 R' F R F'",
    "weight": 14
   },
   {
    "moves": "R U' R2 D' r U' r' D R2 U R'",
    "weight": 1
   },
   {
    "moves": "U R U2 R2 F R F' U2 R' F R F'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 2",
  "name": "OLL 2",
  "algs": [
   {
    "moves": "F R U R' U' F' f R U R' U' f'",
    "weight": 10
   },
   {
    "moves": "F R U R' U' S R U R' U' f'",
    "weight": 7
   },
   {
    "moves": "R U' R2 D' r U r' D R2 U R'",
    "weight": 6
   },
   {
    "moves": "F R U R' U' f F' R U R' U' f'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 3",
  "name": "OLL 3",
  "algs": [
   {
    "moves": "f R U R' U' f' U' F R U R' U' F'",
    "weight": 18
   },
   {
    "moves": "L' l U l' U2 l U L' U L M'",
    "weight": 2
   },
   {
    "moves": "R' F2 R2 U2 R' F R U2 R2 F2 R",
    "weight": 2
   },
   {
    "moves": "L' l U R' F2 R U L' U L r R'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 4",
  "name": "OLL 4",
  "algs": [
   {
    "moves": "f R U R' U' f' U F R U R' U' F'",
    "weight": 6
   },
   {
    "moves": "F U R U' R' F' U' F R U R' U' F'",
    "weight": 2
   },
   {
    "moves": "M' R' U' R U' r' U2 r U' M",
    "weight": 2
   }
  ]
 },
 {
  "id": "OLL 5",
  "name": "OLL 5",
  "algs": [
   {
    "moves": "l' U2 L U L' U l",
    "weight": 84
   },
   {
    "moves": "r' U2 R U R' U r",
    "weight": 56
   },
   {
    "moves": "U' r' U2 R U R' U r",
    "weight": 6
   },
   {
    "moves": "R' F2 r U r' F R",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 6",
  "name": "OLL 6",
  "algs": [
   {
    "moves": "r U2 R' U' R U' r'",
    "weight": 139
   },
   {
    "moves": "U' r U2 R' U' R U' r'",
    "weight": 11
   },
   {
    "moves": "U r U2 R' U' R U' r'",
    "weight": 4
   },
   {
    "moves": "l U2 L' U' L U' l'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 7",
  "name": "OLL 7",
  "algs": [
   {
    "moves": "r U R' U R U2 r'",
    "weight": 172
   },
   {
    "moves": "U r U R' U R U2 r'",
    "weight": 12
   },
   {
    "moves": "U' r U R' U R U2 r'",
    "weight": 9
   },
   {
    "moves": "l U L' U L U2 l'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 8",
  "name": "OLL 8",
  "algs": [
   {
    "moves": "l' U' L U' L' U2 l",
    "weight": 88
   },
   {
    "moves": "r' U' R U' R' U2 r",
    "weight": 49
   },
   {
    "moves": "R' F' r U' r' F2 R",
    "weight": 16
   },
   {
    "moves": "U' l' U' L U' L' U2 l",
    "weight": 9
   },
   {
    "moves": "U l' U' L U' L' U2 l",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 9",
  "name": "OLL 9",
  "algs": [
   {
    "moves": "R U R' U' R' F R2 U R' U' F'",
    "weight": 151
   },
   {
    "moves": "U2 R U R' U' R' F R2 U R' U' F'",
    "weight": 16
   },
   {
    "moves": "U R U R' U' R' F R2 U R' U' F'",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 10",
  "name": "OLL 10",
  "algs": [
   {
    "moves": "R U R' U R' F R F' R U2 R'",
    "weight": 59
   },
   {
    "moves": "U' R U R' U R' F R F' R U2 R'",
    "weight": 7
   },
   {
    "moves": "U R U R' U R' F R F' R U2 R'",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 11",
  "name": "OLL 11",
  "algs": [
   {
    "moves": "r' R2 U R' U R U2 R' U M'",
    "weight": 88
   },
   {
    "moves": "U r' R2 U R' U R U2 R' U M'",
    "weight": 10
   },
   {
    "moves": "r U R' U R' F R F' R U2 r'",
    "weight": 8
   },
   {
    "moves": "U' r' R2 U R' U R U2 R' U M'",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 12",
  "name": "OLL 12",
  "algs": [
   {
    "moves": "r R2 U' R U' R' U2 R U' r' R",
    "weight": 42
   },
   {
    "moves": "R' M' U' R U' R' U2 R U' r' R",
    "weight": 7
   },
   {
    "moves": "M' R' U' R U' R' U2 R U' r' R",
    "weight": 6
   },
   {
    "moves": "R' M' U' R U' R' U2 R U' R r'",
    "weight": 6
   },
   {
    "moves": "r R2 U' R U' R' U2 R U' R r'",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 13",
  "name": "OLL 13",
  "algs": [
   {
    "moves": "F U R U2 R' U' R U R' F'",
    "weight": 30
   },
   {
    "moves": "F U R U' R2 F' R U R U' R'",
    "weight": 14
   },
   {
    "moves": "r U' r' U' r U r' F' U F",
    "weight": 14
   },
   {
    "moves": "l U' R' F' R U R' U' F U x",
    "weight": 3
   }
  ]
 },
 {
  "id": "OLL 14",
  "name": "OLL 14",
  "algs": [
   {
    "moves": "R' F R U R' F' R F U' F'",
    "weight": 67
   },
   {
    "moves": "U' R' F R U R' F' R F U' F'",
    "weight": 8
   },
   {
    "moves": "U2 R' F R U R' F' R F U' F'",
    "weight": 4
   },
   {
    "moves": "l' U l U l' U' l F U' F'",
    "weight": 3
   }
  ]
 },
 {
  "id": "OLL 15",
  "name": "OLL 15",
  "algs": [
   {
    "moves": "r' U' r R' U' R U r' U r",
    "weight": 44
   },
   {
    "moves": "l' U' l L' U' L U l' U l",
    "weight": 25
   },
   {
    "moves": "r' U' M' U' R U r' U r",
    "weight": 13
   },
   {
    "moves": "R' F' R r' F' r U R' F R",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 16",
  "name": "OLL 16",
  "algs": [
   {
    "moves": "r U r' R U R' U' r U' r'",
    "weight": 105
   },
   {
    "moves": "U' r U r' R U R' U' r U' r'",
    "weight": 7
   },
   {
    "moves": "U r U r' R U R' U' r U' r'",
    "weight": 4
   },
   {
    "moves": "l U M' U L' U' l U' l'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 17",
  "name": "OLL 17",
  "algs": [
   {
    "moves": "R U R' U R' F R F' U2 R' F R F'",
    "weight": 17
   },
   {
    "moves": "F R' F' R2 r' U R U' R' U' M'",
    "weight": 4
   },
   {
    "moves": "R U R' U l' U R U' B2 R' U R U' x'",
    "weight": 2
   },
   {
    "moves": "R U R' U l' U R U' x' U2 l' U R U' x'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 18",
  "name": "OLL 18",
  "algs": [
   {
    "moves": "R U2 R2 F R F' U2 M' U R U' r'",
    "weight": 11
   },
   {
    "moves": "r U R' U R U2 r2 U' R U' R' U2 r",
    "weight": 9
   },
   {
    "moves": "R y R U R' d R' U2 R' F R F'",
    "weight": 2
   },
   {
    "moves": "R U2 R' l' U R U' x' U2 M' U R U' r'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 19",
  "name": "OLL 19",
  "algs": [
   {
    "moves": "r' R U R U R' U' r R2 F R F'",
    "weight": 16
   },
   {
    "moves": "R' U2 F R U R' U' F2 U2 F R",
    "weight": 6
   },
   {
    "moves": "M U R U R' U' r R2 F R F'",
    "weight": 3
   },
   {
    "moves": "S' R U R' S U' R' F R F'",
    "weight": 2
   },
   {
    "moves": "M U R U R' U' r l' R' U R U' x'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 20",
  "name": "OLL 20",
  "algs": [
   {
    "moves": "M U R U R' U' M2 U R U' r'",
    "weight": 1
   },
   {
    "moves": "l' U' L U L2 l2 U' L' U L U M'",
    "weight": 1
   },
   {
    "moves": "r' R U R U R' U' M2 U R U' r'",
    "weight": 1
   },
   {
    "moves": "r' R U R U R' U' R' M' r U R U' r'",
    "weight": 1
   },
   {
    "moves": "r' R U R U R' U' r2 R2 U R U' r'",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 21",
  "name": "OLL 21",
  "algs": [
   {
    "moves": "R U2 R' U' R U R' U' R U' R'",
    "weight": 24
   },
   {
    "moves": "R U R' U R U' R' U R U2 R'",
    "weight": 22
   },
   {
    "moves": "R U R' U R U L' U R' U' L",
    "weight": 14
   },
   {
    "moves": "F R U' R' U R U2 R' U' R U R' U' F'",
    "weight": 6
   }
  ]
 },
 {
  "id": "OLL 22",
  "name": "OLL 22",
  "algs": [
   {
    "moves": "R U2 R2 U' R2 U' R2 U2 R",
    "weight": 83
   },
   {
    "moves": "U2 R U2 R2 U' R2 U' R2 U2 R",
    "weight": 8
   },
   {
    "moves": "R U R' U' R' F R2 U R' U' R U R' U' F'",
    "weight": 6
   },
   {
    "moves": "U R U2 R2 U' R2 U' R2 U2 R",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 23",
  "name": "OLL 23",
  "algs": [
   {
    "moves": "R2 D' R U2 R' D R U2 R",
    "weight": 39
   },
   {
    "moves": "R2 D R' U2 R D' R' U2 R'",
    "weight": 38
   },
   {
    "moves": "F R U' R' U R U R' U R U' R' F'",
    "weight": 12
   },
   {
    "moves": "R' U' R U' R' U2 R2 U R' U R U2 R'",
    "weight": 7
   },
   {
    "moves": "R U R' U R U2 R2 U' R U' R' U2 R",
    "weight": 6
   }
  ]
 },
 {
  "id": "OLL 24",
  "name": "OLL 24",
  "algs": [
   {
    "moves": "r U R' U' r' F R F'",
    "weight": 79
   },
   {
    "moves": "l' U' L U l F' L' F",
    "weight": 24
   },
   {
    "moves": "R' F' r U R U' r' F",
    "weight": 13
   },
   {
    "moves": "U' r U R' U' r' F R F'",
    "weight": 9
   },
   {
    "moves": "l' U' L U R U' r' F",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 25",
  "name": "OLL 25",
  "algs": [
   {
    "moves": "F' r U R' U' r' F R",
    "weight": 59
   },
   {
    "moves": "F R' F' r U R U' r'",
    "weight": 28
   },
   {
    "moves": "R U2 R D R' U2 R D' R2",
    "weight": 14
   },
   {
    "moves": "R' U2 R' D' R U2 R' D R2",
    "weight": 10
   },
   {
    "moves": "l' U R D' R' U' R D x'",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 26",
  "name": "OLL 26",
  "algs": [
   {
    "moves": "R' U' R U' R' U2 R",
    "weight": 140
   },
   {
    "moves": "R U2 R' U' R U' R'",
    "weight": 88
   },
   {
    "moves": "L' U' L U' L' U2 L",
    "weight": 39
   },
   {
    "moves": "U R' U' R U' R' U2 R",
    "weight": 9
   }
  ]
 },
 {
  "id": "OLL 27",
  "name": "OLL 27",
  "algs": [
   {
    "moves": "R U R' U R U2 R'",
    "weight": 236
   },
   {
    "moves": "R' U2 R U R' U R",
    "weight": 27
   },
   {
    "moves": "U R U R' U R U2 R'",
    "weight": 19
   },
   {
    "moves": "U' R U R' U R U2 R'",
    "weight": 14
   }
  ]
 },
 {
  "id": "OLL 28",
  "name": "OLL 28",
  "algs": [
   {
    "moves": "r U R' U' r' R U R U' R'",
    "weight": 118
   },
   {
    "moves": "U r U R' U' r' R U R U' R'",
    "weight": 12
   },
   {
    "moves": "U' r U R' U' r' R U R U' R'",
    "weight": 10
   },
   {
    "moves": "r U R' U' M U R U' R'",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 29",
  "name": "OLL 29",
  "algs": [
   {
    "moves": "R U R' U' R U' R' F' U' F R U R'",
    "weight": 50
   },
   {
    "moves": "r2 D' r U r' D r2 U' r' U' r",
    "weight": 21
   },
   {
    "moves": "U' R U R' U' R U' R' F' U' F R U R'",
    "weight": 8
   },
   {
    "moves": "U R U R' U' R U' R' F' U' F R U R'",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 30",
  "name": "OLL 30",
  "algs": [
   {
    "moves": "F U R U2 R' U' R U2 R' U' F'",
    "weight": 29
   },
   {
    "moves": "F R' F R2 U' R' U' R U R' F2",
    "weight": 17
   },
   {
    "moves": "r' D' r U' r' D r2 U' r' U r U r'",
    "weight": 17
   },
   {
    "moves": "R U R' U R U' R' F' U' F U R U2 R'",
    "weight": 6
   }
  ]
 },
 {
  "id": "OLL 31",
  "name": "OLL 31",
  "algs": [
   {
    "moves": "R' U' F U R U' R' F' R",
    "weight": 119
   },
   {
    "moves": "U' R' U' F U R U' R' F' R",
    "weight": 13
   },
   {
    "moves": "U2 R' U' F U R U' R' F' R",
    "weight": 7
   },
   {
    "moves": "U R' U' F U R U' R' F' R",
    "weight": 7
   },
   {
    "moves": "R' U' F U R U' l' U' l",
    "weight": 3
   }
  ]
 },
 {
  "id": "OLL 32",
  "name": "OLL 32",
  "algs": [
   {
    "moves": "S R U R' U' R' F R f'",
    "weight": 36
   },
   {
    "moves": "R U B' U' R' U R B R'",
    "weight": 25
   },
   {
    "moves": "L U F' U' L' U L F L'",
    "weight": 16
   },
   {
    "moves": "U' S R U R' U' R' F R f'",
    "weight": 9
   },
   {
    "moves": "U S R U R' U' R' F R f'",
    "weight": 9
   }
  ]
 },
 {
  "id": "OLL 33",
  "name": "OLL 33",
  "algs": [
   {
    "moves": "R U R' U' R' F R F'",
    "weight": 154
   },
   {
    "moves": "U' R U R' U' R' F R F'",
    "weight": 11
   },
   {
    "moves": "U R U R' U' R' F R F'",
    "weight": 10
   },
   {
    "moves": "U2 R U R' U' R' F R F'",
    "weight": 7
   },
   {
    "moves": "L' U' L U L F' L' F",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 34",
  "name": "OLL 34",
  "algs": [
   {
    "moves": "R U R2 U' R' F R U R U' F'",
    "weight": 14
   },
   {
    "moves": "f R f' U' r' U' R U M'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 35",
  "name": "OLL 35",
  "algs": [
   {
    "moves": "R U2 R2 F R F' R U2 R'",
    "weight": 94
   },
   {
    "moves": "U R U2 R2 F R F' R U2 R'",
    "weight": 8
   },
   {
    "moves": "U' R U2 R2 F R F' R U2 R'",
    "weight": 6
   }
  ]
 },
 {
  "id": "OLL 36",
  "name": "OLL 36",
  "algs": [
   {
    "moves": "L' U' L U' L' U L U L F' L' F",
    "weight": 55
   },
   {
    "moves": "U' L' U' L U' L' U L U L F' L' F",
    "weight": 10
   },
   {
    "moves": "L' U' L U' L' U L U r U' r' F",
    "weight": 9
   },
   {
    "moves": "R U R' F' R U R' U' R' F R U' R' F R F'",
    "weight": 8
   },
   {
    "moves": "U2 L' U' L U' L' U L U L F' L' F",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 37",
  "name": "OLL 37",
  "algs": [
   {
    "moves": "F R U' R' U' R U R' F'",
    "weight": 124
   },
   {
    "moves": "F R' F' R U R U' R'",
    "weight": 44
   },
   {
    "moves": "U' F R' F' R U R U' R'",
    "weight": 9
   },
   {
    "moves": "U2 F R' F' R U R U' R'",
    "weight": 6
   },
   {
    "moves": "U F R' F' R U R U' R'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 38",
  "name": "OLL 38",
  "algs": [
   {
    "moves": "R U R' U R U' R' U' R' F R F'",
    "weight": 145
   },
   {
    "moves": "U R U R' U R U' R' U' R' F R F'",
    "weight": 11
   },
   {
    "moves": "U2 R U R' U R U' R' U' R' F R F'",
    "weight": 8
   },
   {
    "moves": "U' R U R' U R U' R' U' R' F R F'",
    "weight": 4
   },
   {
    "moves": "L U L' U L U' r' F' L' U L U' x",
    "weight": 1
   }
  ]
 },
 {
  "id": "OLL 39",
  "name": "OLL 39",
  "algs": [
   {
    "moves": "L F' L' U' L U F U' L'",
    "weight": 46
   },
   {
    "moves": "R U R' F' U' F U R U2 R'",
    "weight": 29
   },
   {
    "moves": "r U' r' U' L U F U' L'",
    "weight": 8
   },
   {
    "moves": "f' r U r' U' r' F r S",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 40",
  "name": "OLL 40",
  "algs": [
   {
    "moves": "R' F R U R' U' F' U R",
    "weight": 117
   },
   {
    "moves": "U' R' F R U R' U' F' U R",
    "weight": 7
   },
   {
    "moves": "U R' F R U R' U' F' U R",
    "weight": 4
   },
   {
    "moves": "U2 R' F R U R' U' F' U R",
    "weight": 3
   }
  ]
 },
 {
  "id": "OLL 41",
  "name": "OLL 41",
  "algs": [
   {
    "moves": "R U R' U R U2 R' F R U R' U' F'",
    "weight": 108
   },
   {
    "moves": "U R U R' U R U2 R' F R U R' U' F'",
    "weight": 10
   },
   {
    "moves": "U2 R U R' U R U2 R' F R U R' U' F'",
    "weight": 7
   },
   {
    "moves": "U' R U R' U R U2 R' F R U R' U' F'",
    "weight": 6
   }
  ]
 },
 {
  "id": "OLL 42",
  "name": "OLL 42",
  "algs": [
   {
    "moves": "R' U' R U' R' U2 R F R U R' U' F'",
    "weight": 58
   },
   {
    "moves": "R' F R F' R' F R F' R U R' U' R U R'",
    "weight": 12
   },
   {
    "moves": "R' U' R U' R' U2 R U R' F' U' F U R",
    "weight": 12
   },
   {
    "moves": "F R' F' R U2 R' U' R2 U' R2 U2 R",
    "weight": 5
   },
   {
    "moves": "R' U2 R U R' U R U F R U R' U' F'",
    "weight": 5
   }
  ]
 },
 {
  "id": "OLL 43",
  "name": "OLL 43",
  "algs": [
   {
    "moves": "R' U' F' U F R",
    "weight": 159
   },
   {
    "moves": "U R' U' F' U F R",
    "weight": 14
   },
   {
    "moves": "F' U' L' U L F",
    "weight": 13
   },
   {
    "moves": "U' R' U' F' U F R",
    "weight": 8
   }
  ]
 },
 {
  "id": "OLL 44",
  "name": "OLL 44",
  "algs": [
   {
    "moves": "F U R U' R' F'",
    "weight": 159
   },
   {
    "moves": "f R U R' U' f'",
    "weight": 34
   },
   {
    "moves": "U' F U R U' R' F'",
    "weight": 8
   },
   {
    "moves": "U F U R U' R' F'",
    "weight": 8
   },
   {
    "moves": "U2 F U R U' R' F'",
    "weight": 3
   }
  ]
 },
 {
  "id": "OLL 45",
  "name": "OLL 45",
  "algs": [
   {
    "moves": "U' F R U R' U' F'",
    "weight": 11
   },
   {
    "moves": "R' F' U' F U R",
    "weight": 10
   },
   {
    "moves": "U2 F R U R' U' F'",
    "weight": 8
   },
   {
    "moves": "U F R U R' U' F'",
    "weight": 7
   },
   {
    "moves": "F R U R' U' F'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 46",
  "name": "OLL 46",
  "algs": [
   {
    "moves": "R' U' R' F R F' U R",
    "weight": 119
   },
   {
    "moves": "U R' U' R' F R F' U R",
    "weight": 13
   },
   {
    "moves": "U' R' U' R' F R F' U R",
    "weight": 8
   },
   {
    "moves": "U2 R' U' R' F R F' U R",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 47",
  "name": "OLL 47",
  "algs": [
   {
    "moves": "R' U' R' F R F' R' F R F' U R",
    "weight": 21
   },
   {
    "moves": "F' L' U' L U L' U' L U F",
    "weight": 16
   },
   {
    "moves": "F R' F' R U2 R U' R' U R U2 R'",
    "weight": 16
   },
   {
    "moves": "R' F' U' F U F' U' F U R",
    "weight": 16
   }
  ]
 },
 {
  "id": "OLL 48",
  "name": "OLL 48",
  "algs": [
   {
    "moves": "F R U R' U' R U R' U' F'",
    "weight": 112
   },
   {
    "moves": "U' F R U R' U' R U R' U' F'",
    "weight": 11
   },
   {
    "moves": "U F R U R' U' R U R' U' F'",
    "weight": 10
   },
   {
    "moves": "R' U' F' U F R2 U2 R' U' R U' R'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 49",
  "name": "OLL 49",
  "algs": [
   {
    "moves": "r U' r2 U r2 U r2 U' r",
    "weight": 84
   },
   {
    "moves": "l U' l2 U l2 U l2 U' l",
    "weight": 12
   },
   {
    "moves": "U2 r U' r2 U r2 U r2 U' r",
    "weight": 3
   },
   {
    "moves": "R B' R2 F R2 B R2 F' R",
    "weight": 2
   }
  ]
 },
 {
  "id": "OLL 50",
  "name": "OLL 50",
  "algs": [
   {
    "moves": "r' U r2 U' r2 U' r2 U r'",
    "weight": 48
   },
   {
    "moves": "l' U l2 U' l2 U' l2 U l'",
    "weight": 28
   },
   {
    "moves": "R U2 R' U' R U' R' F R U R' U' F'",
    "weight": 9
   },
   {
    "moves": "R' F R2 B' R2 F' R2 B R'",
    "weight": 7
   }
  ]
 },
 {
  "id": "OLL 51",
  "name": "OLL 51",
  "algs": [
   {
    "moves": "F U R U' R' U R U' R' F'",
    "weight": 54
   },
   {
    "moves": "f R U R' U' R U R' U' f'",
    "weight": 18
   },
   {
    "moves": "R' U' R' F R F' R U' R' U2 R",
    "weight": 8
   }
  ]
 },
 {
  "id": "OLL 52",
  "name": "OLL 52",
  "algs": [
   {
    "moves": "R U R' U R U' B U' B' R'",
    "weight": 27
   },
   {
    "moves": "R' F' U' F U' R U R' U R",
    "weight": 13
   }
  ]
 },
 {
  "id": "OLL 53",
  "name": "OLL 53",
  "algs": [
   {
    "moves": "l' U' L U' L' U L U' L' U2 l",
    "weight": 31
   },
   {
    "moves": "r' U' R U' R' U R U' R' U2 r",
    "weight": 31
   },
   {
    "moves": "r' U2 R U R' U' R U R' U r",
    "weight": 28
   },
   {
    "moves": "R' F' r U' r' F r U' r' F2 R",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 54",
  "name": "OLL 54",
  "algs": [
   {
    "moves": "r U R' U R U' R' U R U2 r'",
    "weight": 48
   },
   {
    "moves": "r U2 R' U' R U R' U' R U' r'",
    "weight": 44
   },
   {
    "moves": "U r U2 R' U' R U R' U' R U' r'",
    "weight": 4
   },
   {
    "moves": "U r U R' U R U' R' U R U2 r'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 55",
  "name": "OLL 55",
  "algs": [
   {
    "moves": "R' F R U R U' R2 F' R2 U' R' U R U R'",
    "weight": 24
   },
   {
    "moves": "R' F U R U' R2 F' R2 U R' U' R",
    "weight": 6
   },
   {
    "moves": "r U2 R' U' r' R2 U R' U' r U' r'",
    "weight": 3
   },
   {
    "moves": "R U2 R2 U' R U' R' U2 F R F'",
    "weight": 2
   }
  ]
 },
 {
  "id": "OLL 56",
  "name": "OLL 56",
  "algs": [
   {
    "moves": "r U r' U R U' R' U R U' R' r U' r'",
    "weight": 11
   },
   {
    "moves": "F R U R' U' F' r U R' U' r' F R F'",
    "weight": 6
   },
   {
    "moves": "F R U R' U' R F' r U R' U' r'",
    "weight": 4
   }
  ]
 },
 {
  "id": "OLL 57",
  "name": "OLL 57",
  "algs": [
   {
    "moves": "R U R' U' M' U R U' r'",
    "weight": 20
   },
   {
    "moves": "R U R' U' r R' U R U' r'",
    "weight": 19
   },
   {
    "moves": "U' R U R' U' M' U R U' r'",
    "weight": 5
   },
   {
    "moves": "U R U R' U' M' U R U' r'",
    "weight": 5
   },
   {
    "moves": "L' U' L U M' U' L' U l",
    "weight": 2
   }
  ]
 }
];

export const PLL_CASES = [
 {
  "id": "Aa",
  "name": "Aa",
  "algs": [
   {
    "moves": "x R' U R' D2 R U' R' D2 R2 x'",
    "weight": 216,
    "freeTail": 1
   },
   {
    "moves": "x' R2 D2 R' U' R D2 R' U R' x",
    "weight": 36,
    "freeTail": 1
   },
   {
    "moves": "l' U R' D2 R U' R' D2 R l",
    "weight": 18
   },
   {
    "moves": "x R' U R' D2 R U' R' D2 R l",
    "weight": 11
   },
   {
    "moves": "R' D' R U' R' D R U' R' D' R U2 R' D R",
    "weight": 7
   }
  ]
 },
 {
  "id": "Ab",
  "name": "Ab",
  "algs": [
   {
    "moves": "x R2 D2 R U R' D2 R U' R x'",
    "weight": 168,
    "freeTail": 1
   },
   {
    "moves": "x' R U' R D2 R' U R D2 R2 x",
    "weight": 45,
    "freeTail": 1
   },
   {
    "moves": "x R2 D2 R U R' D2 R U' l",
    "weight": 20
   },
   {
    "moves": "x R2 D2 R U R' D2 R U' R B x'",
    "weight": 14,
    "freeTail": 1
   },
   {
    "moves": "x L U' L D2 L' U L D2 L2 x'",
    "weight": 10,
    "freeTail": 1
   }
  ]
 },
 {
  "id": "E",
  "name": "E",
  "algs": [
   {
    "moves": "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
    "weight": 105,
    "freeTail": 1
   },
   {
    "moves": "R' U' R' D' R U' R' D R U R' D' R U R' D R2",
    "weight": 20
   },
   {
    "moves": "x' R U' R' D R U R' D' R U R' D R U' R' D' F2 x",
    "weight": 4,
    "freeTail": 1
   },
   {
    "moves": "l U' R' D R U R' D' R U R' D R U' R' D' F' x",
    "weight": 3,
    "freeTail": 1
   }
  ]
 },
 {
  "id": "F",
  "name": "F",
  "algs": [
   {
    "moves": "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    "weight": 267
   },
   {
    "moves": "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R U2",
    "weight": 6
   },
   {
    "moves": "U' R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R U'",
    "weight": 6
   },
   {
    "moves": "U' R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    "weight": 5
   }
  ]
 },
 {
  "id": "Ga",
  "name": "Ga",
  "algs": [
   {
    "moves": "R2 U R' U R' U' R U' R2 D U' R' U R D'",
    "weight": 209
   },
   {
    "moves": "R2 u R' U R' U' R u' R2 y' R' U R y",
    "weight": 41,
    "freeTail": 1
   },
   {
    "moves": "D' R2 U R' U R' U' R U' R2 D U' R' U R",
    "weight": 12
   },
   {
    "moves": "R2 u R' U R' U' R u' R2 F' U F",
    "weight": 6
   }
  ]
 },
 {
  "id": "Gb",
  "name": "Gb",
  "algs": [
   {
    "moves": "F' U' F R2 u R' U R U' R u' R2",
    "weight": 101
   },
   {
    "moves": "R' U' R D' U R2 U R' U R U' R U' R2 D",
    "weight": 79
   },
   {
    "moves": "R' d' F R2 u R' U R U' R u' R2 y'",
    "weight": 48,
    "freeTail": 1
   },
   {
    "moves": "R' U' R y R2 u R' U R U' R u' R2 y'",
    "weight": 20,
    "freeTail": 1
   },
   {
    "moves": "F' U' F R2 u R' U R U' R u' R' l' x'",
    "weight": 5,
    "freeTail": 1
   }
  ]
 },
 {
  "id": "Gc",
  "name": "Gc",
  "algs": [
   {
    "moves": "R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
    "weight": 117
   },
   {
    "moves": "R2 U' R U' R U R' U R2 D' U R U' R' D",
    "weight": 76
   },
   {
    "moves": "R2 u' R U' R U R' u R2 y R U' R' y'",
    "weight": 16,
    "freeTail": 1
   },
   {
    "moves": "U' R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
    "weight": 5
   },
   {
    "moves": "U R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
    "weight": 5
   }
  ]
 },
 {
  "id": "Gd",
  "name": "Gd",
  "algs": [
   {
    "moves": "R U R' D U' R2 U' R U' R' U R' U R2 D'",
    "weight": 200
   },
   {
    "moves": "D' R U R' D U' R2 U' R U' R' U R' U R2",
    "weight": 47
   },
   {
    "moves": "R U R' y' R2 u' R U' R' U R' u R2 y",
    "weight": 44,
    "freeTail": 1
   },
   {
    "moves": "D' R U R' U' D R2 U' R U' R' U R' U R2 U",
    "weight": 4
   },
   {
    "moves": "R U R' U' D R2 U' R U' R' U R' U R2 D'",
    "weight": 4
   }
  ]
 },
 {
  "id": "H",
  "name": "H",
  "algs": [
   {
    "moves": "M2 U M2 U2 M2 U M2",
    "weight": 70
   },
   {
    "moves": "M2 U' M2 U2 M2 U' M2",
    "weight": 45
   },
   {
    "moves": "M2 U2 M2 U M2 U2 M2",
    "weight": 9
   },
   {
    "moves": "M2 U' M2 U2 M2 U' M2 U2",
    "weight": 4
   }
  ]
 },
 {
  "id": "Ja",
  "name": "Ja",
  "algs": [
   {
    "moves": "R' U L' U2 R U' R' U2 R L",
    "weight": 148
   },
   {
    "moves": "L' U' L F L' U' L U L F' L2 U L",
    "weight": 45
   },
   {
    "moves": "L' U R' U2 L U' L' U2 L R",
    "weight": 15
   },
   {
    "moves": "x R2 F R F' R U2 r' U r U2 x'",
    "weight": 14
   }
  ]
 },
 {
  "id": "Jb",
  "name": "Jb",
  "algs": [
   {
    "moves": "R U R' F' R U R' U' R' F R2 U' R'",
    "weight": 400
   },
   {
    "moves": "U' R U R' F' R U R' U' R' F R2 U' R'",
    "weight": 9
   },
   {
    "moves": "U R U R' F' R U R' U' R' F R2 U' R' U'",
    "weight": 8
   },
   {
    "moves": "R U R2 F' R U R U' R' F R U' R'",
    "weight": 7
   }
  ]
 },
 {
  "id": "Na",
  "name": "Na",
  "algs": [
   {
    "moves": "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    "weight": 72
   },
   {
    "moves": "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R' U'",
    "weight": 3
   },
   {
    "moves": "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R' U2",
    "weight": 2
   },
   {
    "moves": "U2 R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    "weight": 2
   },
   {
    "moves": "U R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    "weight": 2
   }
  ]
 },
 {
  "id": "Nb",
  "name": "Nb",
  "algs": [
   {
    "moves": "R' U R U' R' F' U' F R U R' F R' F' R U' R",
    "weight": 21
   },
   {
    "moves": "R' U R U' R' F' U' F R U R' U' R U' f R f'",
    "weight": 9
   },
   {
    "moves": "r' D' F r U' r' F' D r2 U r' U' r' F r F'",
    "weight": 9
   },
   {
    "moves": "R' U R' F R F' R U' R' F' U F R U R' U' R",
    "weight": 4
   },
   {
    "moves": "R' U L' U2 R U' R' L U L' U2 R U' r x'",
    "weight": 3,
    "freeTail": 1
   }
  ]
 },
 {
  "id": "Ra",
  "name": "Ra",
  "algs": [
   {
    "moves": "R U' R' U' R U R D R' U' R D' R' U2 R'",
    "weight": 200
   },
   {
    "moves": "R U R' F' R U2 R' U2 R' F R U R U2 R'",
    "weight": 36
   },
   {
    "moves": "R U' R' U' R U R' U R' D' R U' R' D R2 U R'",
    "weight": 22
   },
   {
    "moves": "R U' R2 D' R U R' D R U' R U' R' U R U R'",
    "weight": 18
   },
   {
    "moves": "L U2 L' U2 L F' L' U' L U L F L2",
    "weight": 8
   }
  ]
 },
 {
  "id": "Rb",
  "name": "Rb",
  "algs": [
   {
    "moves": "R' U2 R U2 R' F R U R' U' R' F' R2",
    "weight": 161
   },
   {
    "moves": "R' U2 R' D' R U' R' D R U R U' R' U' R",
    "weight": 116
   },
   {
    "moves": "R2 F R U R U' R' F' R U2 R' U2 R",
    "weight": 7
   },
   {
    "moves": "y' U' R' U2 R U2 R' F R U R' U' R' F' R2 y",
    "weight": 4,
    "freeTail": 1
   }
  ]
 },
 {
  "id": "T",
  "name": "T",
  "algs": [
   {
    "moves": "R U R' U' R' F R2 U' R' U' R U R' F'",
    "weight": 367
   },
   {
    "moves": "R U R' U' R' F R2 U' R' U F' L' U L",
    "weight": 23
   },
   {
    "moves": "U' R U R' U' R' F R2 U' R' U' R U R' F'",
    "weight": 12
   },
   {
    "moves": "U R U R' U' R' F R2 U' R' U' R U R' F' U'",
    "weight": 9
   }
  ]
 },
 {
  "id": "Ua",
  "name": "Ua",
  "algs": [
   {
    "moves": "R U R' U R' U' R2 U' R' U R' U R",
    "weight": 182
   },
   {
    "moves": "R U' R U R U R U' R' U' R2",
    "weight": 149
   },
   {
    "moves": "R2 U' R' U' R U R U R U' R",
    "weight": 63
   },
   {
    "moves": "M2 U M U2 M' U M2",
    "weight": 58
   },
   {
    "moves": "M2 U M' U2 M U M2",
    "weight": 15
   }
  ]
 },
 {
  "id": "Ub",
  "name": "Ub",
  "algs": [
   {
    "moves": "R' U R' U' R' U' R' U R U R2",
    "weight": 98
   },
   {
    "moves": "R2 U R U R' U' R' U' R' U R'",
    "weight": 88
   },
   {
    "moves": "M2 U' M U2 M' U' M2",
    "weight": 52
   }
  ]
 },
 {
  "id": "V",
  "name": "V",
  "algs": [
   {
    "moves": "R' U R' d' R' F' R2 U' R' U R' F R F y'",
    "weight": 111,
    "freeTail": 1
   },
   {
    "moves": "R' U R' U' R D' R' D R' D' U R2 U' R2 D R2",
    "weight": 51
   },
   {
    "moves": "R U' R U R' D R D' R U' D R2 U R2 D' R2 U'",
    "weight": 5
   },
   {
    "moves": "U' R' U R' U' R D' R' D R' U D' R2 U' R2 D R2 U'",
    "weight": 5
   }
  ]
 },
 {
  "id": "Y",
  "name": "Y",
  "algs": [
   {
    "moves": "F R U' R' U' R U R' F' R U R' U' R' F R F'",
    "weight": 277
   },
   {
    "moves": "F R U' R' U' R U R' F' R U R' U' R' F R F' U",
    "weight": 6
   },
   {
    "moves": "U' F R U' R' U' R U R' F' R U R' U' R' F R F' U",
    "weight": 6
   },
   {
    "moves": "F R' F R2 U' R' U' R U R' F' R U R' U' F'",
    "weight": 5
   }
  ]
 },
 {
  "id": "Z",
  "name": "Z",
  "algs": [
   {
    "moves": "M2 U M2 U M' U2 M2 U2 M'",
    "weight": 33
   },
   {
    "moves": "R' U' R U' R U R U' R' U R U R2 U' R'",
    "weight": 33
   },
   {
    "moves": "M' U' M2 U' M2 U' M' U2 M2",
    "weight": 20
   },
   {
    "moves": "M' U M2 U M2 U M' U2 M2",
    "weight": 18
   },
   {
    "moves": "M2 U' M2 U' M' U2 M2 U2 M'",
    "weight": 12
   }
  ]
 }
];

export const F2L_SIGNATURES = [
 {
  "sig": "0,2,0,0",
  "id": 1,
  "name": "F2L 1",
  "group": "Free Pairs",
  "example": "U R U' R'",
  "exampleNorm": "U R U' R'"
 },
 {
  "sig": "0,1,1,1",
  "id": 2,
  "name": "F2L 2",
  "group": "Free Pairs",
  "example": "F R' F' R",
  "exampleNorm": "F R' F' R"
 },
 {
  "sig": "0,2,2,1",
  "id": 3,
  "name": "F2L 3",
  "group": "Free Pairs",
  "example": "F' U' F",
  "exampleNorm": "F' U' F"
 },
 {
  "sig": "0,1,3,0",
  "id": 4,
  "name": "F2L 4",
  "group": "Free Pairs",
  "example": "R U R'",
  "exampleNorm": "R U R'"
 },
 {
  "sig": "0,2,3,0",
  "id": 5,
  "name": "F2L 5",
  "group": "Disconnected Pairs",
  "example": "U' R U R' U2 R U' R'",
  "exampleNorm": "U' R U R' U2 R U' R'"
 },
 {
  "sig": "0,1,2,1",
  "id": 6,
  "name": "F2L 6",
  "group": "Disconnected Pairs",
  "example": "U' r U' R' U R U r'",
  "exampleNorm": "U' r U' R' U R U r'"
 },
 {
  "sig": "0,2,2,0",
  "id": 7,
  "name": "F2L 7",
  "group": "Disconnected Pairs",
  "example": "U' R U2 R' U' R U2 R'",
  "exampleNorm": "U' R U2 R' U' R U2 R'"
 },
 {
  "sig": "0,1,3,1",
  "id": 8,
  "name": "F2L 8",
  "group": "Disconnected Pairs",
  "example": "r' U2 R2 U R2 U r",
  "exampleNorm": "r' U2 R2 U R2 U r"
 },
 {
  "sig": "0,2,3,1",
  "id": 9,
  "name": "F2L 9",
  "group": "Disconnected Pairs",
  "example": "U' R U' R' U F' U' F",
  "exampleNorm": "U' R U' R' U F' U' F"
 },
 {
  "sig": "0,1,2,0",
  "id": 10,
  "name": "F2L 10",
  "group": "Disconnected Pairs",
  "example": "U' R U R' U R U R'",
  "exampleNorm": "U' R U R' U R U R'"
 },
 {
  "sig": "0,2,0,1",
  "id": 11,
  "name": "F2L 11",
  "group": "Connected Pairs",
  "example": "U' R U2 R' U F' U' F",
  "exampleNorm": "U' R U2 R' U F' U' F"
 },
 {
  "sig": "0,1,1,0",
  "id": 12,
  "name": "F2L 12",
  "group": "Connected Pairs",
  "example": "R U' R' U R U' R' U2 R U' R'",
  "exampleNorm": "R U' R' U R U' R' U2 R U' R'"
 },
 {
  "sig": "0,2,1,1",
  "id": 13,
  "name": "F2L 13",
  "group": "Connected Pairs",
  "example": "y' U R' U R U' R' U' R",
  "exampleNorm": "y' U R' U R U' R' U' R y"
 },
 {
  "sig": "0,1,0,0",
  "id": 14,
  "name": "F2L 14",
  "group": "Connected Pairs",
  "example": "U' R U' R' U R U R'",
  "exampleNorm": "U' R U' R' U R U R'"
 },
 {
  "sig": "0,2,1,0",
  "id": 15,
  "name": "F2L 15",
  "group": "Connected Pairs",
  "example": "M U r U' r' U' M'",
  "exampleNorm": "M U r U' r' U' M'"
 },
 {
  "sig": "0,1,0,1",
  "id": 16,
  "name": "F2L 16",
  "group": "Connected Pairs",
  "example": "R U' R' U2 F' U' F",
  "exampleNorm": "R U' R' U2 F' U' F"
 },
 {
  "sig": "0,0,0,0",
  "id": 17,
  "name": "F2L 17",
  "group": "Connected Pairs",
  "example": "R U2 R' U' R U R'",
  "exampleNorm": "R U2 R' U' R U R'"
 },
 {
  "sig": "0,0,1,1",
  "id": 18,
  "name": "F2L 18",
  "group": "Connected Pairs",
  "example": "y' R' U2 R U R' U' R",
  "exampleNorm": "y' R' U2 R U R' U' R y"
 },
 {
  "sig": "0,0,3,0",
  "id": 19,
  "name": "F2L 19",
  "group": "Disconnected Pairs",
  "example": "U R U2 R' U R U' R'",
  "exampleNorm": "U R U2 R' U R U' R'"
 },
 {
  "sig": "0,0,2,1",
  "id": 20,
  "name": "F2L 20",
  "group": "Disconnected Pairs",
  "example": "y' U' R' U2 R U' R' U R",
  "exampleNorm": "y' U' R' U2 R U' R' U R y"
 },
 {
  "sig": "0,0,2,0",
  "id": 21,
  "name": "F2L 21",
  "group": "Disconnected Pairs",
  "example": "U2 R U R' U R U' R'",
  "exampleNorm": "U2 R U R' U R U' R'"
 },
 {
  "sig": "0,0,3,1",
  "id": 22,
  "name": "F2L 22",
  "group": "Disconnected Pairs",
  "example": "r U' r' U2 r U r'",
  "exampleNorm": "r U' r' U2 r U r'"
 },
 {
  "sig": "0,0,1,0",
  "id": 23,
  "name": "F2L 23",
  "group": "Connected Pairs",
  "example": "U R U' R' U' R U' R' U R U' R'",
  "exampleNorm": "U R U' R' U' R U' R' U R U' R'"
 },
 {
  "sig": "0,0,0,1",
  "id": 24,
  "name": "F2L 24",
  "group": "Connected Pairs",
  "example": "F U R U' R' F' R U' R'",
  "exampleNorm": "F U R U' R' F' R U' R'"
 },
 {
  "sig": "4,0,0,0",
  "id": 25,
  "name": "F2L 25",
  "group": "Corner In Slot",
  "example": "U' R' F R F' R U R'",
  "exampleNorm": "U' R' F R F' R U R'"
 },
 {
  "sig": "4,0,1,1",
  "id": 26,
  "name": "F2L 26",
  "group": "Corner In Slot",
  "example": "U R U' R' F R' F' R",
  "exampleNorm": "U R U' R' F R' F' R"
 },
 {
  "sig": "4,1,0,0",
  "id": 27,
  "name": "F2L 27",
  "group": "Corner In Slot",
  "example": "R U' R' U R U' R'",
  "exampleNorm": "R U' R' U R U' R'"
 },
 {
  "sig": "4,2,1,1",
  "id": 28,
  "name": "F2L 28",
  "group": "Corner In Slot",
  "example": "R U R' U' F R' F' R",
  "exampleNorm": "R U R' U' F R' F' R"
 },
 {
  "sig": "4,1,1,1",
  "id": 29,
  "name": "F2L 29",
  "group": "Corner In Slot",
  "example": "R' F R F' U R U' R'",
  "exampleNorm": "R' F R F' U R U' R'"
 },
 {
  "sig": "4,2,0,0",
  "id": 30,
  "name": "F2L 30",
  "group": "Corner In Slot",
  "example": "R U R' U' R U R'",
  "exampleNorm": "R U R' U' R U R'"
 },
 {
  "sig": "0,0,8,1",
  "id": 31,
  "name": "F2L 31",
  "group": "Edge In Slot",
  "example": "U' R' F R F' R U' R'",
  "exampleNorm": "U' R' F R F' R U' R'"
 },
 {
  "sig": "0,0,8,0",
  "id": 32,
  "name": "F2L 32",
  "group": "Edge In Slot",
  "example": "U R U' R' U R U' R' U R U' R'",
  "exampleNorm": "U R U' R' U R U' R' U R U' R'"
 },
 {
  "sig": "0,2,8,0",
  "id": 33,
  "name": "F2L 33",
  "group": "Edge In Slot",
  "example": "U' R U' R' U2 R U' R'",
  "exampleNorm": "U' R U' R' U2 R U' R'"
 },
 {
  "sig": "0,1,8,0",
  "id": 34,
  "name": "F2L 34",
  "group": "Edge In Slot",
  "example": "U R U R' U2 R U R'",
  "exampleNorm": "U R U R' U2 R U R'"
 },
 {
  "sig": "0,2,8,1",
  "id": 35,
  "name": "F2L 35",
  "group": "Edge In Slot",
  "example": "U' R U R' U F' U' F",
  "exampleNorm": "U' R U R' U F' U' F"
 },
 {
  "sig": "0,1,8,1",
  "id": 36,
  "name": "F2L 36",
  "group": "Edge In Slot",
  "example": "U F' U' F U' R U R'",
  "exampleNorm": "U F' U' F U' R U R'"
 },
 {
  "sig": "4,0,8,1",
  "id": 37,
  "name": "F2L 37",
  "group": "Pieces In Slot",
  "example": "R2 U2 F R2 F' U2 R' U R'",
  "exampleNorm": "R2 U2 F R2 F' U2 R' U R'"
 },
 {
  "sig": "4,1,8,0",
  "id": 38,
  "name": "F2L 38",
  "group": "Pieces In Slot",
  "example": "R U' R' U' R U R' U2 R U' R'",
  "exampleNorm": "R U' R' U' R U R' U2 R U' R'"
 },
 {
  "sig": "4,2,8,0",
  "id": 39,
  "name": "F2L 39",
  "group": "Pieces In Slot",
  "example": "R U' R' U R U2 R' U R U' R'",
  "exampleNorm": "R U' R' U R U2 R' U R U' R'"
 },
 {
  "sig": "4,1,8,1",
  "id": 40,
  "name": "F2L 40",
  "group": "Pieces In Slot",
  "example": "r U' r' U2 r U r' R U R'",
  "exampleNorm": "r U' r' U2 r U r' R U R'"
 },
 {
  "sig": "4,2,8,1",
  "id": 41,
  "name": "F2L 41",
  "group": "Pieces In Slot",
  "example": "R U' R' r U' r' U2 r U r'",
  "exampleNorm": "R U' R' r U' r' U2 r U r'"
 }
];
