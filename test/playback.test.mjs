// Validates the shared manual-stepping / hold / click-to-jump timing plan used
// by both the Solver and the algorithm follow-along.
import assert from 'node:assert/strict';
import {
  HOLD_STEP_MS, HOLD_STEP_DOUBLE_MS, HOLD_BOUNDARY_BEAT_MS,
  HOLD_ENGAGE_DELAY_MS,
  JUMP_SINGLE_MS, JUMP_SINGLE_DOUBLE_MS,
  JUMP_CHAIN_BUDGET_MS, JUMP_SKIP_MIN_DISTANCE,
  JUMP_SKIP_FINAL_MS, JUMP_SKIP_FINAL_DOUBLE_MS, MAX_QUEUED_STEPS,
  holdDurationFor, jumpSingleDurationFor, jumpSkipFinalDurationFor, planJump,
} from '../src/components/playbackTiming.js';

const inRange = (v, lo, hi, label) => assert.ok(v >= lo && v <= hi, `${label} ${v} not in ${lo}..${hi}`);

// Hold steps are brisk (90-120 ms, speed-independent) and leave a visible
// boundary beat at N/N or 0/N (200-250 ms).
inRange(HOLD_STEP_MS, 90, 120, 'HOLD_STEP_MS');
inRange(HOLD_STEP_DOUBLE_MS, 90, 120, 'HOLD_STEP_DOUBLE_MS');
inRange(HOLD_BOUNDARY_BEAT_MS, 200, 250, 'HOLD_BOUNDARY_BEAT_MS');
// A tap must not turn into continuous scrubbing: the hold only engages after a
// deliberate press, comfortably longer than one brisk turn (so normal slow key
// taps move exactly one step instead of leaking a second "ghost" step).
inRange(HOLD_ENGAGE_DELAY_MS, 200, 350, 'HOLD_ENGAGE_DELAY_MS');
assert.ok(HOLD_ENGAGE_DELAY_MS > HOLD_STEP_DOUBLE_MS + 100, 'hold engages after a clear deliberate press');
assert.equal(holdDurationFor('R'), HOLD_STEP_MS);
assert.equal(holdDurationFor("U'"), HOLD_STEP_MS);
assert.equal(holdDurationFor('R2'), HOLD_STEP_DOUBLE_MS);
assert.equal(holdDurationFor('Uw2'), HOLD_STEP_DOUBLE_MS);

// Single click-to-jump: 150-200 ms.
inRange(JUMP_SINGLE_MS, 150, 200, 'JUMP_SINGLE_MS');
inRange(JUMP_SINGLE_DOUBLE_MS, 150, 200, 'JUMP_SINGLE_DOUBLE_MS');
assert.equal(jumpSingleDurationFor('F'), JUMP_SINGLE_MS);
assert.equal(jumpSingleDurationFor('F2'), JUMP_SINGLE_DOUBLE_MS);

// Skip (5+ moves) final visible turn: ~150-190 ms.
inRange(JUMP_SKIP_FINAL_MS, 150, 190, 'JUMP_SKIP_FINAL_MS');
inRange(JUMP_SKIP_FINAL_DOUBLE_MS, 150, 190, 'JUMP_SKIP_FINAL_DOUBLE_MS');
assert.equal(jumpSkipFinalDurationFor("R'"), JUMP_SKIP_FINAL_MS);
assert.equal(jumpSkipFinalDurationFor('D2'), JUMP_SKIP_FINAL_DOUBLE_MS);
assert.ok(JUMP_SKIP_MIN_DISTANCE >= 5 && JUMP_SKIP_MIN_DISTANCE <= 5, 'skip starts at 5 moves');
assert.ok(MAX_QUEUED_STEPS >= 16 && MAX_QUEUED_STEPS <= 256, 'bounded step queue');

// Same target is a no-op.
assert.deepEqual(planJump(4, 4), { kind: 'none', dir: 0, distance: 0, steps: [] });

// 1 move: single turn, either direction.
for (const [from, to, dir] of [[2, 3, 1], [7, 6, -1]]) {
  const plan = planJump(from, to);
  assert.equal(plan.kind, 'single');
  assert.equal(plan.dir, dir);
  assert.equal(plan.distance, 1);
  assert.equal(plan.steps.length, 1);
  assert.deepEqual(plan.steps[0], { from, to, duration: JUMP_SINGLE_MS });
}

// 2-4 moves: adjacent steps back-to-back on the shared total budget, each turn
// 60-85 ms, total <= 300 ms, ending exactly on the target in either direction.
for (const [from, to] of [[1, 3], [1, 4], [1, 5], [9, 7], [9, 6], [9, 5], [0, 4], [12, 9]]) {
  const plan = planJump(from, to);
  const dist = Math.abs(to - from);
  assert.equal(plan.kind, 'chain', `${from}->${to} should chain`);
  assert.equal(plan.distance, dist);
  assert.equal(plan.dir, Math.sign(to - from));
  assert.equal(plan.steps.length, dist);
  let total = 0;
  let cursor = from;
  for (const step of plan.steps) {
    inRange(step.duration, 60, 85, `chain step ${from}->${to}`);
    assert.equal(step.from, cursor);
    assert.equal(step.to, cursor + plan.dir);
    cursor = step.to;
    total += step.duration;
  }
  assert.equal(cursor, to, 'chain lands on target');
  assert.equal(plan.totalMs, total);
  assert.ok(total <= 300, `chain ${from}->${to} total ${total} > 300`);
  assert.ok(total <= JUMP_CHAIN_BUDGET_MS + 4, 'chain stays near the fixed budget');
  assert.ok(total >= 150, 'chain is not instant');
}

// 5+ moves: snap to the state right before the target (in the travel
// direction), then animate only the final move. Never wraps past an end.
for (const [from, to] of [[0, 5], [2, 12], [12, 7], [15, 0], [9, 4]]) {
  const plan = planJump(from, to);
  assert.equal(plan.kind, 'skip', `${from}->${to} should skip`);
  assert.equal(plan.steps.length, 1);
  const step = plan.steps[0];
  const dir = Math.sign(to - from);
  assert.equal(step.from, to - dir, 'skipTo is one move before the target');
  assert.equal(step.to, to);
  assert.equal(step.duration, JUMP_SKIP_FINAL_MS);
  assert.ok(step.from >= 0 && step.from <= 20, 'skip state stays in range');
  assert.equal(plan.skipTo, step.from);
}

// Targets clamp safely when callers pass numeric strings.
assert.equal(planJump('2', '3').kind, 'single');
assert.equal(planJump(0, 0).kind, 'none');

console.log('playback timing tests ok');
