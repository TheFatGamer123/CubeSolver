// Pure sequencing helpers for the Timer post-solve scramble lifecycle.
// Capturing the solved scramble alongside its blind rematch keeps the Déjà vu
// card bound to the attempt that was just saved, even after the next scramble
// has already been loaded underneath it.
import { normalizeScramble } from './dejaVu.js';

/** Snapshot the scramble that was just solved and its rematch metadata. */
export function captureSolvedScramble(currentScramble, currentRematch) {
  return {
    scramble: String(currentScramble ?? ''),
    rematch: currentRematch && typeof currentRematch === 'object' ? currentRematch : null,
  };
}

/**
 * Return the rematch record when this saved solve completes a blind rematch.
 * Uses the captured solve context, never the live current scramble/rematch.
 */
export function dejaVuRematchForSolve(solve, solved, enabled = true) {
  if (!enabled || !solve || !solved) return null;
  const rematch = solved.rematch;
  if (!rematch || rematch.consumed) return null;
  const key = normalizeScramble(rematch.scramble);
  if (!key || key !== normalizeScramble(solve.scramble)) return null;
  return rematch;
}

/** Auto-advance only after a saved solve, when enabled and not already rolling. */
export function shouldAutoAdvanceScramble({ autoNewScramble, busy = false, destroyed = false } = {}) {
  return Boolean(autoNewScramble) && !busy && !destroyed;
}
