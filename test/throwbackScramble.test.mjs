// Rare "throwback" scrambles: deterministic RNG stubs cover the roll boundary,
// move validity (face turns only, no same-face repeats, canonical opposite
// order), and that disabling the preference consumes no randomness.
import {
  THROWBACK_RATE, THROWBACK_LENGTH, rollThrowback,
  generateThrowbackScramble, maybeThrowbackScramble,
} from '../src/core/throwbackScramble.js';

let checks = 0;
function ok(value, label) {
  if (!value) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
  checks++;
}
function makeSeq(values) {
  let i = 0;
  const rng = () => values[i++ % values.length];
  rng.calls = () => i;
  return rng;
}

// ----------------------------------------------------------- roll boundary
{
  eq(THROWBACK_RATE, 1 / 100, 'rate is 1 in 100');
  eq(THROWBACK_LENGTH, 25, 'throwback length is 25 moves');
  ok(rollThrowback(() => 0), 'zero roll hits');
  ok(rollThrowback(() => 0.009999), 'just under rate hits');
  eq(rollThrowback(() => 1 / 100), false, 'exact rate misses');
  eq(rollThrowback(() => 0.5), false, 'half misses');
  eq(rollThrowback(() => 0.999999), false, 'high roll misses');
  eq(rollThrowback(() => NaN), false, 'NaN misses');
  eq(rollThrowback(() => -1), false, 'negative misses');
  let calls = 0;
  eq(rollThrowback(() => { calls++; return 0.5; }), false, 'miss is false');
  eq(calls, 1, 'roll consumes one RNG value');

  // Enabled: hit consumes one roll + 2 values per move, miss consumes only roll.
  const hitRng = makeSeq([0, 0, 0, 1, 0, 2, 0, 0]);
  const hit = maybeThrowbackScramble(true, hitRng);
  ok(hit && hit.throwback === true, 'enabled hit returns throwback marker');
  eq(typeof hit.text, 'string', 'hit text is a string');
  const missRng = makeSeq([0.5]);
  eq(maybeThrowbackScramble(true, missRng), null, 'enabled miss returns null');
  eq(missRng.calls(), 1, 'miss only consumes roll');
  const offRng = makeSeq([0, 0]);
  eq(maybeThrowbackScramble(false, offRng), null, 'disabled returns null');
  eq(offRng.calls(), 0, 'disabled consumes no RNG');
  function lcgRoll(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  // Front-load the roll hit with 0, then use varied values for the moves.
  function makeHitRng(seed) {
    let first = true;
    const moves = lcgRoll(seed);
    return () => {
      if (first) { first = false; return 0; }
      return moves();
    };
  }
  const defaultLength = maybeThrowbackScramble(true, makeHitRng(7));
  ok(defaultLength && defaultLength.text.split(' ').length === 25, 'default hit generates 25 moves');
  const customLength = maybeThrowbackScramble(true, makeHitRng(8), { length: 6 });
  eq(customLength.text.split(' ').length, 6, 'custom length respected');
}

// ----------------------------------------------------- move sequence quality
{
  const FACE_MOVES = /^[UDRLFB](2|')?$/;
  const opposite = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
  // Deterministic sweep of LCG values to stress the generator.
  function lcgSweep(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  for (let seed = 1; seed <= 40; seed++) {
    const alg = generateThrowbackScramble(25, lcgSweep(seed));
    const moves = alg.split(' ');
    eq(moves.length, 25, `seed ${seed}: 25 moves`);
    let previous = '';
    for (const move of moves) {
      ok(FACE_MOVES.test(move), `seed ${seed}: face turn only (${move})`);
      const face = move[0];
      ok(face !== previous, `seed ${seed}: no direct same-face repeat (${alg})`);
      if (previous && opposite[face] === previous) {
        ok('UDRLFB'.indexOf(previous) < 'UDRLFB'.indexOf(face), `seed ${seed}: opposite pair canonical (${alg})`);
      }
      previous = face;
    }
  }
  // Stubbed choices: index 4 is F, then index 0 is U; suffixes plain then 2.
  const rng = makeSeq([
    0.7, 0, // floor(.7*6)=4 -> F, amount 0 -> F
    0.0, 0.4, // U, floor(.4*3)=1 -> U2
  ]);
  eq(generateThrowbackScramble(2, rng), 'F U2', 'deterministic sequence uses face and amount indexes');
  // Length is rounded and never below one move.
  const one = generateThrowbackScramble(0, lcgSweep(9));
  eq(one.split(' ').length, 25, 'zero length falls back to default length');
}

console.log(`throwback scramble tests passed (${checks} checks)`);
