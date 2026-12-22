// Shared timing + planning for manual stepping, arrow-key hold-scrubbing,
// continuous replay and move-chip click-to-jump. Kept free of DOM/Three.js so
// the Solver, Trainer, Follow-Along and Node tests share identical pacing.
//
// Single-step turns are deliberate and readable (about 400 ms for a 90-degree
// turn and 550 ms for a 180-degree turn at 1x), scaled by the playback-speed
// setting. Continuous replay runs at about 290-310 ms per move plus a short
// ~120 ms beat between moves, also scaled by playback speed. Holding an arrow
// scrubs briskly after the deliberate-hold threshold, and click-to-jump keeps
// its tight total budget for multi-move jumps.

export const SINGLE_STEP_MS = 400;
export const SINGLE_STEP_DOUBLE_MS = 550;
export const REPLAY_STEP_MS = 290;
export const REPLAY_STEP_DOUBLE_MS = 310;
export const REPLAY_BEAT_MS = 120;

export const HOLD_STEP_MS = 105;
export const HOLD_STEP_DOUBLE_MS = 115;
export const HOLD_BOUNDARY_BEAT_MS = 220;
// A press only starts continuous scrubbing after it has been held this long.
// Normal key taps move exactly one step instead of leaking a second "ghost" step.
export const HOLD_ENGAGE_DELAY_MS = 250;

export const JUMP_SINGLE_MS = SINGLE_STEP_MS;
export const JUMP_SINGLE_DOUBLE_MS = SINGLE_STEP_DOUBLE_MS;
export const JUMP_CHAIN_BUDGET_MS = 260;
export const JUMP_SKIP_MIN_DISTANCE = 5;
export const JUMP_SKIP_FINAL_MS = SINGLE_STEP_MS;
export const JUMP_SKIP_FINAL_DOUBLE_MS = SINGLE_STEP_DOUBLE_MS;

// Upper bound for discrete (non-repeat) step requests so a stuck key or
// runaway caller can never build an unbounded backlog.
export const MAX_QUEUED_STEPS = 64;

const isDoubleMove = (move) => /2$/.test(String(move || '').trim());

function normalizeSpeed(speed) {
  const value = Number(speed);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/** Brisk per-move duration used while an arrow key is held (speed-independent). */
export function holdDurationFor(move) {
  return isDoubleMove(move) ? HOLD_STEP_DOUBLE_MS : HOLD_STEP_MS;
}

/** Deliberate single-step duration, scaled by the playback-speed setting. */
export function singleStepDurationFor(move, speed = 1) {
  const base = isDoubleMove(move) ? SINGLE_STEP_DOUBLE_MS : SINGLE_STEP_MS;
  return Math.max(48, Math.round(base / normalizeSpeed(speed)));
}

/** Continuous-replay per-move duration, scaled by playback speed. */
export function replayStepDurationFor(move, speed = 1) {
  const base = isDoubleMove(move) ? REPLAY_STEP_DOUBLE_MS : REPLAY_STEP_MS;
  return Math.max(40, Math.round(base / normalizeSpeed(speed)));
}

/** Short beat between continuous-replay moves, scaled by playback speed. */
export function replayBeatMs(speed = 1) {
  return Math.max(0, Math.round(REPLAY_BEAT_MS / normalizeSpeed(speed)));
}

/** Duration of a one-move click-to-jump (scaled like a deliberate step). */
export function jumpSingleDurationFor(move, speed = 1) {
  return singleStepDurationFor(move, speed);
}

/** Duration of the final visible turn in a 5+ move click-to-jump. */
export function jumpSkipFinalDurationFor(move, speed = 1) {
  return singleStepDurationFor(move, speed);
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
