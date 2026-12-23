// Rare "throwback" scrambles: about 1 in 100 newly requested scrambles is
// instead a freshly generated old-school scramble using only plain face turns
// (no wide moves, slices or rotations). Nothing is reused from earlier solves;
// the throwback replaces that request's standard WCA scramble. Generated
// locally so it works even when the WCA scramble helper is unavailable. Pure
// helpers with an injected RNG keep the roll and move sequence deterministic
// in tests.

export const THROWBACK_RATE = 1 / 100; // about 1 in 100 generated scrambles
export const THROWBACK_LENGTH = 25;

const FACE_TURNS = ['U', 'D', 'R', 'L', 'F', 'B'];
const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
const SUFFIX = ['', '2', "'"];

function resolveRng(rng) {
  return typeof rng === 'function' ? rng : Math.random;
}

function nextUnit(rng) {
  const raw = Number(rng());
  if (!Number.isFinite(raw)) return 0;
  // Clamp to [0, 1) so a test stub returning 1 still picks a valid index.
  return Math.min(1 - Number.EPSILON, Math.max(0, raw));
}

/** True for roughly 1 in 100 rolls. Consumes exactly one RNG value. */
export function rollThrowback(rng = Math.random) {
  const value = Number(resolveRng(rng)());
  return Number.isFinite(value) && value >= 0 && value < THROWBACK_RATE;
}

/**
 * Old-school face-turn-only scramble of `length` moves. Avoids repeating the
 * same face and orders opposite-face pairs (U before D, R before L, F before B)
 * so the sequence is canonical and readable.
 */
export function generateThrowbackScramble(length = THROWBACK_LENGTH, rng = Math.random) {
  const random = resolveRng(rng);
  const n = Math.max(1, Math.round(Number(length) || THROWBACK_LENGTH));
  const out = [];
  let last = '';
  while (out.length < n) {
    const face = FACE_TURNS[Math.floor(nextUnit(random) * FACE_TURNS.length)];
    if (face === last) continue;
    if (last && OPPOSITE[face] === last && FACE_TURNS.indexOf(face) < FACE_TURNS.indexOf(last)) continue;
    const amount = Math.floor(nextUnit(random) * SUFFIX.length);
    out.push(face + SUFFIX[amount]);
    last = face;
  }
  return out.join(' ');
}

/**
 * Roll a throwback scramble when the preference is enabled. Returns
 * `{ text, throwback: true }` on a hit and `null` otherwise (no RNG consumed
 * when disabled).
 */
export function maybeThrowbackScramble(enabled, rng = Math.random, options = {}) {
  if (!enabled) return null;
  if (!rollThrowback(rng)) return null;
  const length = options && options.length !== undefined ? options.length : THROWBACK_LENGTH;
  return { text: generateThrowbackScramble(length, rng), throwback: true };
}
