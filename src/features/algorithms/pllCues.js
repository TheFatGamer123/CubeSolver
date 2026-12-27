// Short recognition cues for the 21 PLL cases, keyed by case id. Written to
// match each case's stored canonical diagram orientation (back/top strip,
// right strip, front/bottom strip, left strip). Kept out of the generated
// library data so tools/build-library-data.mjs never overwrites them.
export const PLL_CUES = {
  Aa: 'Front-left 2×2 block, headlights back',
  Ab: 'Front-left 2×2 block, headlights right',
  E: 'No bars, no headlights',
  F: 'Right-side bar, no headlights',
  Ga: 'Left headlights, front-right pair',
  Gb: 'Left headlights, upper-right pair',
  Gc: 'Left headlights, back-right pair',
  Gd: 'Left headlights, lower-right pair',
  H: 'Four headlights, opposite edge colors',
  Ja: 'Back bar with back-left L block',
  Jb: 'Left bar with back-left L block',
  Na: 'Four pairs, clockwise windmill',
  Nb: 'Four pairs, counter-clockwise windmill',
  Ra: 'Right headlights, back-right pair',
  Rb: 'Front headlights, left-front pair',
  T: 'Left headlights, two left-side pairs',
  Ua: 'Front bar, edges cycle counter-clockwise',
  Ub: 'Front bar, edges cycle clockwise',
  V: 'Front-left 2×2 block, no headlights',
  Y: 'Right and front pairs, no headlights',
  Z: 'Four headlights, adjacent edge colors',
};

/** Cue for a PLL id like "Aa" or "Aa-Perm"; '' when unknown. */
export function pllCue(value) {
  const key = String(value ?? '').trim().replace(/[-\s]?perm$/i, '');
  if (PLL_CUES[key]) return PLL_CUES[key];
  const match = Object.keys(PLL_CUES).find((id) => id.toLowerCase() === key.toLowerCase());
  return match ? PLL_CUES[match] : '';
}
