// Shared timing + planning for manual stepping, arrow-key hold-scrubbing and
// move-chip click-to-jump. Kept free of DOM/Three.js so both the Solver and the
// algorithm follow-along use identical pacing and Node tests can cover it.
//
// Manual arrow holds advance one brisk move at a time (90-120 ms) after a
// short deliberate-hold threshold (so a normal tap never leaks a second move)
// and pause on a boundary so holding visibly reaches N/N or 0/N. Click-to-jump
// ignores the playback-speed multiplier and stays on a tight total budget: 1
// move animates crisply, 2-4 moves chain inside the renderer's rAF loop, and
// 5+ moves skip straight to the state before the target and animate only the
// final turn.

export const HOLD_STEP_MS = 105;
export const HOLD_STEP_DOUBLE_MS = 115;
export const HOLD_BOUNDARY_BEAT_MS = 220;
// A press only starts continuous scrubbing after it has been held this long.
// Normal key taps (even slightly slow ones that outlast one brisk turn) move
// exactly one step instead of leaking a second "ghost" step.
export const HOLD_ENGAGE_DELAY_MS = 250;

export const JUMP_SINGLE_MS = 175;
export const JUMP_SINGLE_DOUBLE_MS = 190;
export const JUMP_CHAIN_BUDGET_MS = 260;
export const JUMP_SKIP_MIN_DISTANCE = 5;
export const JUMP_SKIP_FINAL_MS = 170;
export const JUMP_SKIP_FINAL_DOUBLE_MS = 185;

// Upper bound for discrete (non-repeat) step requests so a stuck key or
// runaway caller can never build an unbounded backlog.
export const MAX_QUEUED_STEPS = 64;

const isDoubleMove = (move) => /2$/.test(String(move || '').trim());

/** Brisk per-move duration used while an arrow key is held (speed-independent). */
export function holdDurationFor(move) {
  return isDoubleMove(move) ? HOLD_STEP_DOUBLE_MS : HOLD_STEP_MS;
}

/** Duration of a one-move click-to-jump (speed-independent). */
export function jumpSingleDurationFor(move) {
  return isDoubleMove(move) ? JUMP_SINGLE_DOUBLE_MS : JUMP_SINGLE_MS;
}

/** Duration of the final visible turn in a 5+ move click-to-jump. */
export function jumpSkipFinalDurationFor(move) {
  return isDoubleMove(move) ? JUMP_SKIP_FINAL_DOUBLE_MS : JUMP_SKIP_FINAL_MS;
}

/**
 * Plan a click-to-jump from the current landed step `from` to `target`.
 * Returns:
 *  - { kind: 'none' }
 *  - { kind: 'single', steps: [1 step] }          (animate that one move)
 *  - { kind: 'chain', steps: [2..4 steps], totalMs }  (rAF-chained, no pauses)
 *  - { kind: 'skip', skipTo, steps: [final step] }    (snap to skipTo, animate final)
 * Steps are adjacent `{ from, to, duration }` entries; callers derive move
 * names from their own move list so direction is always start-to-target.
 */
export function planJump(from, target) {
  const start = Math.round(Number(from) || 0);
  const end = Math.round(Number(target) || 0);
  const distance = Math.abs(end - start);
  const dir = end > start ? 1 : end < start ? -1 : 0;
  if (distance === 0) return { kind: 'none', dir: 0, distance: 0, steps: [] };

  if (distance === 1) {
    return {
      kind: 'single',
      dir,
      distance,
      steps: [{ from: start, to: end, duration: JUMP_SINGLE_MS }],
    };
  }

  if (distance >= JUMP_SKIP_MIN_DISTANCE) {
    const skipTo = end - dir;
    return {
      kind: 'skip',
      dir,
      distance,
      skipTo,
      steps: [{ from: skipTo, to: end, duration: JUMP_SKIP_FINAL_MS }],
    };
  }

  // 2-4 moves: one fixed total budget split across the turns (60-85 ms each)
  // so the whole jump never scales linearly with distance or playback speed.
  const per = Math.min(85, Math.max(60, Math.round(JUMP_CHAIN_BUDGET_MS / distance)));
  const steps = [];
  for (let i = 1; i <= distance; i++) {
    const a = start + dir * (i - 1);
    steps.push({ from: a, to: a + dir, duration: per });
  }
  return { kind: 'chain', dir, distance, steps, totalMs: per * distance };
}
