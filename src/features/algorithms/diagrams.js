// Legacy compatibility shim: diagram helpers now live in caseState.js so the
// library palette, PLL canonical cubes and arrow geometry have one source of
// truth (yellow top, blue front, green back, red right, orange left).
export {
  LIBRARY_COLORS as LIBRARY_FACE_COLORS,
  LIBRARY_COLOR_NAMES,
  SOLVED_FACELETS,
  buildAlgorithmStates,
  caseStartCube,
  canonicalPllCube,
  PLL_CANONICAL_STATES,
  faceColorHex,
  pllArrows,
  PLL_POINTS,
  PLL_GRID_POINTS,
  pllSideStrips,
  f2lTargetFacelets,
} from './caseState.js';
