// Validates the shared manual-stepping / hold / click-to-jump timing plan used
// by both the Solver and the algorithm follow-along.
import assert from 'node:assert/strict';
import {
  HOLD_STEP_MS, HOLD_STEP_DOUBLE_MS, HOLD_BOUNDARY_BEAT_MS,
  HOLD_ENGAGE_DELAY_MS,
  SINGLE_STEP_MS, SINGLE_STEP_DOUBLE_MS,
  REPLAY_STEP_MS, REPLAY_STEP_DOUBLE_MS, REPLAY_BEAT_MS,
  JUMP_SINGLE_MS, JUMP_SINGLE_DOUBLE_MS,
  JUMP_CHAIN_BUDGET_MS, JUMP_SKIP_MIN_DISTANCE,
  JUMP_SKIP_FINAL_MS, JUMP_SKIP_FINAL_DOUBLE_MS, MAX_QUEUED_STEPS,
  holdDurationFor, singleStepDurationFor, replayStepDurationFor, replayBeatMs,
  jumpSingleDurationFor, jumpSkipFinalDurationFor, planJump,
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

// Deliberate single-step turns: ~350-450 ms for 90 degrees, ~500-600 ms
// for 180 degrees at 1x, scaled by the playback-speed setting.
inRange(SINGLE_STEP_MS, 350, 450, 'SINGLE_STEP_MS');
inRange(SINGLE_STEP_DOUBLE_MS, 500, 600, 'SINGLE_STEP_DOUBLE_MS');
assert.equal(singleStepDurationFor('R'), SINGLE_STEP_MS);
assert.equal(singleStepDurationFor("U'"), SINGLE_STEP_MS);
assert.equal(singleStepDurationFor('U2'), SINGLE_STEP_DOUBLE_MS);
assert.equal(singleStepDurationFor('B2', 2), Math.round(SINGLE_STEP_DOUBLE_MS / 2));
assert.equal(singleStepDurationFor('R', 0.5), SINGLE_STEP_MS * 2);
assert.equal(singleStepDurationFor('R', 0), SINGLE_STEP_MS, 'invalid speed falls back to 1x');
assert.ok(singleStepDurationFor('R', 20) >= 48, 'speed scaling has a floor');

// Continuous replay: 260-320 ms per move plus a ~120 ms beat, scaled by speed.
inRange(REPLAY_STEP_MS, 260, 320, 'REPLAY_STEP_MS');
inRange(REPLAY_STEP_DOUBLE_MS, 260, 320, 'REPLAY_STEP_DOUBLE_MS');
inRange(REPLAY_BEAT_MS, 100, 140, 'REPLAY_BEAT_MS');
assert.equal(replayStepDurationFor('R'), REPLAY_STEP_MS);
assert.equal(replayStepDurationFor('R2'), REPLAY_STEP_DOUBLE_MS);
assert.equal(replayStepDurationFor('R', 2), Math.round(REPLAY_STEP_MS / 2));
assert.equal(replayBeatMs(), REPLAY_BEAT_MS);
assert.equal(replayBeatMs(2), Math.round(REPLAY_BEAT_MS / 2));
assert.equal(replayBeatMs(10), 12, 'beat scales with playback speed');

// Single click-to-jump matches the deliberate single-step pace.
inRange(JUMP_SINGLE_MS, 350, 450, 'JUMP_SINGLE_MS');
inRange(JUMP_SINGLE_DOUBLE_MS, 500, 600, 'JUMP_SINGLE_DOUBLE_MS');
assert.equal(JUMP_SINGLE_MS, SINGLE_STEP_MS);
assert.equal(JUMP_SINGLE_DOUBLE_MS, SINGLE_STEP_DOUBLE_MS);
assert.equal(jumpSingleDurationFor('F'), JUMP_SINGLE_MS);
assert.equal(jumpSingleDurationFor('F2'), JUMP_SINGLE_DOUBLE_MS);
assert.equal(jumpSingleDurationFor('F', 2), Math.round(JUMP_SINGLE_MS / 2));

// Skip (5+ moves) final visible turn matches the single-step pace.
inRange(JUMP_SKIP_FINAL_MS, 350, 450, 'JUMP_SKIP_FINAL_MS');
inRange(JUMP_SKIP_FINAL_DOUBLE_MS, 500, 600, 'JUMP_SKIP_FINAL_DOUBLE_MS');
assert.equal(JUMP_SKIP_FINAL_MS, SINGLE_STEP_MS);
assert.equal(JUMP_SKIP_FINAL_DOUBLE_MS, SINGLE_STEP_DOUBLE_MS);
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
