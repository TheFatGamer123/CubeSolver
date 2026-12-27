// Timer-only Déjà vu rematches: pure selection, cooldown, eligibility,
// earliest-attempt lookup, comparison and card copy helpers.
// Run: node test/dejaVu.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEJA_VU_MIN_AGE_DAYS, DEJA_VU_MIN_AGE_MS, DEJA_VU_MIN_HISTORY,
  DEJA_VU_RATE, DEJA_VU_COOLDOWN_SCRAMBLES,
  normalizeScramble, dejaVuHistory, rollDejaVu, maybeDejaVuScramble,
  findFirstAttempt, buildDejaVuComparison,
  formatDejaVuDelta, formatDejaVuHeadline, formatDejaVuFirstDate,
  formatDejaVuPercent, formatDejaVuAttempt,
} from '../src/features/timer/dejaVu.js';
import {
  captureSolvedScramble, dejaVuRematchForSolve,
} from '../src/features/timer/solveScrambleFlow.js';

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);

function mkSolve(id, timeMs, scramble, timestamp, penalty = 'none') {
  return { id, timeMs, penalty, scramble, timestamp, comment: '' };
}

function mkStore(sessions) {
  return {
    sessions: sessions.map((session, index) => ({
      id: session.id || `session-${index + 1}`,
      name: session.name || `Session ${index + 1}`,
      solves: session.solves || [],
    })),
  };
}

function rngSeq(...values) {
  let index = 0;
  const fn = () => {
    fn.calls++;
    return values[Math.min(index++, values.length - 1)];
  };
  fn.calls = 0;
  return fn;
}

// --------------------------------------------------------------- constants
{
  eq(DEJA_VU_MIN_AGE_DAYS, 14, 'minimum age is 14 days');
  eq(DEJA_VU_MIN_AGE_MS, 14 * DAY, 'minimum age in milliseconds');
  eq(DEJA_VU_MIN_HISTORY, 20, 'needs at least 20 recorded solves');
  eq(DEJA_VU_RATE, 1 / 25, 'rate is about 1 in 25');
  eq(DEJA_VU_COOLDOWN_SCRAMBLES, 6, 'cooldown is 6 new scrambles');
  eq(normalizeScramble(null), '', 'null scramble normalizes to empty');
  eq(normalizeScramble('  R   U\n R\'  F2 '), "R U R' F2", 'whitespace collapses and trims');
  eq(normalizeScramble(42), '42', 'non-string values stringify');
}

// ---------------------------------------------------------- history/candidates
{
  const store = mkStore([{
    solves: [
      mkSolve('a-recent-first', 12000, 'R U', NOW - 20 * DAY),
      mkSolve('a-older-later', 11000, ' R  U ', NOW - 30 * DAY),
      mkSolve('b-too-new', 9000, 'F2', NOW - 14 * DAY + 1),
      mkSolve('c-boundary', 8000, 'L2', NOW - 14 * DAY),
      mkSolve('d-undated', 7000, 'B', 0),
      mkSolve('e-empty', 6000, '   ', NOW - 40 * DAY),
    ],
  }]);
  const { historyCount, candidates } = dejaVuHistory(store, NOW);
  eq(historyCount, 6, 'history counts every recorded solve, including blank scrambles');
  eq(candidates.map((c) => c.key), ['R U', 'L2'], 'only unique scrambles at least two weeks old qualify');
  const ru = candidates.find((c) => c.key === 'R U');
  eq(ru.scramble, 'R U', 'candidate stores normalized scramble');
  eq(ru.firstAttempt.id, 'a-older-later', 'earliest dated attempt wins even when listed later');
  eq(ru.ageMs, 30 * DAY, 'age is measured from earliest dated attempt');
  eq(candidates.find((c) => c.key === 'L2').ageMs, 14 * DAY, 'exactly two weeks old qualifies');
  eq(candidates.find((c) => c.key === 'L2').firstAttempt.timestamp, NOW - 14 * DAY, 'snapshot keeps original timestamp');
}

// Undated attempts never qualify and never beat a dated first attempt;
// tied timestamps sort by earliest recorded order, then candidates by key.
{
  const store = mkStore([
    { solves: [mkSolve('u0', 5000, 'Z', 0)] },
    { solves: [mkSolve('z-date', 4000, 'Z', NOW - 20 * DAY)] },
    { solves: [mkSolve('u-after', 3000, 'Z', 0), mkSolve('other', 9000, 'R', NOW - 20 * DAY)] },
  ]);
  const { candidates } = dejaVuHistory(store, NOW);
  eq(candidates.map((c) => c.key), ['R', 'Z'], 'candidates sort by first timestamp then key');
  const z = candidates.find((c) => c.key === 'Z');
  eq(z.firstAttempt.id, 'z-date', 'dated attempt beats an earlier-listed undated attempt');
  eq(z.ageMs, 20 * DAY, 'age uses the dated attempt');
}

// Tied oldest timestamps pick the first recorded attempt.
{
  const store = mkStore([{
    solves: [
      mkSolve('first', 10000, 'A', NOW - 15 * DAY),
      mkSolve('second', 9000, 'A', NOW - 15 * DAY),
    ],
  }]);
  const { candidates } = dejaVuHistory(store, NOW);
  eq(candidates.length, 1, 'duplicate scramble has one candidate');
  eq(candidates[0].firstAttempt.id, 'first', 'tied timestamp keeps the earlier record');
}

// ---------------------------------------------------------------- rollDejaVu
{
  eq(rollDejaVu(() => 0), true, 'zero roll hits');
  eq(rollDejaVu(() => DEJA_VU_RATE - 1e-9), true, 'just under rate hits');
  eq(rollDejaVu(() => DEJA_VU_RATE), false, 'exact rate misses');
  eq(rollDejaVu(() => 0.5), false, 'half misses');
  eq(rollDejaVu(() => 1), false, 'one misses');
  eq(rollDejaVu(() => NaN), false, 'NaN misses');
  eq(rollDejaVu(() => -0.1), false, 'negative misses');
  eq(rollDejaVu(() => Infinity), false, 'Infinity misses');
  const rng = rngSeq(0.01);
  eq(rollDejaVu(rng), true, 'hit true with stub');
  eq(rng.calls, 1, 'roll consumes exactly one RNG value');
}

// ------------------------------------------------------- gates and selection
function fullEligibleStore(count = DEJA_VU_MIN_HISTORY) {
  const solves = [];
  for (let i = 0; i < count; i++) {
    solves.push(mkSolve(`s${i}`, 10000 + i, `S${i}`, NOW - 20 * DAY + i * 1000));
  }
  return mkStore([{ solves }]);
}

{
  // Not enough history: no RNG consumed.
  const shortRng = rngSeq(0, 0);
  eq(maybeDejaVuScramble(fullEligibleStore(DEJA_VU_MIN_HISTORY - 1), NOW, shortRng), null, '19 solves is not enough history');
  eq(shortRng.calls, 0, 'short history consumes no RNG');

  // Enough solves but nothing old/valid: no RNG consumed.
  const recent = mkStore([{
    solves: Array.from({ length: DEJA_VU_MIN_HISTORY }, (_, i) => mkSolve(`r${i}`, 9000, `R${i}`, NOW - DAY)),
  }]);
  const recentRng = rngSeq(0, 0);
  eq(maybeDejaVuScramble(recent, NOW, recentRng), null, 'recent scrambles are not eligible');
  eq(recentRng.calls, 0, 'no eligible candidates consumes no RNG');

  const undated = mkStore([{
    solves: Array.from({ length: DEJA_VU_MIN_HISTORY }, (_, i) => mkSolve(`u${i}`, 9000, `U${i}`, 0)),
  }]);
  const undatedRng = rngSeq(0, 0);
  eq(maybeDejaVuScramble(undated, NOW, undatedRng), null, 'undated solves are not eligible');
  eq(undatedRng.calls, 0, 'undated history consumes no RNG');

  // Cooldown is checked before eligibility/RNG.
  const cooldownRng = rngSeq(0, 0);
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, cooldownRng, { cooldownRemaining: 1 }), null, 'cooldown blocks rematches');
  eq(cooldownRng.calls, 0, 'cooldown consumes no RNG');
  const zeroCooldownRng = rngSeq(0, 0);
  ok(maybeDejaVuScramble(fullEligibleStore(), NOW, zeroCooldownRng, { cooldownRemaining: 0 }) !== null, 'zero cooldown allows rematch');
  eq(zeroCooldownRng.calls, 2, 'hit consumes roll and pick RNG');

  // Miss consumes only the roll RNG.
  const missRng = rngSeq(DEJA_VU_RATE + 0.001);
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, missRng), null, 'missed roll returns null');
  eq(missRng.calls, 1, 'miss consumes only one RNG value');

  // Invalid roll is a miss after one draw.
  const nanRng = rngSeq(NaN);
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, nanRng), null, 'NaN roll is a miss');
  eq(nanRng.calls, 1, 'NaN roll consumes one RNG value');
}

{
  // Hit picks index 0: the oldest first attempt (s0).
  const rng = rngSeq(0, 0);
  const store = fullEligibleStore();
  const hit = maybeDejaVuScramble(store, NOW, rng);
  eq(rng.calls, 2, 'hit consumes exactly two RNG values');
  eq(hit.key, 'S0', 'oldest candidate chosen at zero pick');
  eq(hit.scramble, 'S0', 'result carries scramble text');
  eq(hit.firstAttempt.id, 's0', 'result carries earliest attempt snapshot');
  eq(hit.ageMs, 20 * DAY, 'result carries age from first attempt');
  eq(hit.historyCount, DEJA_VU_MIN_HISTORY, 'result carries history count');
  ok(hit.firstAttempt !== store.sessions[0].solves[0], 'returned first attempt is a snapshot');

  // Pick last; clamp an out-of-range random of 1.
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, rngSeq(0, 0.999999)).key, 'S19', 'high roll picks last candidate');
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, rngSeq(0, 1)).key, 'S19', 'RNG value 1 clamps to last candidate');

  // Excluded keys (normalized) are skipped when alternatives remain.
  const excluded = maybeDejaVuScramble(fullEligibleStore(), NOW, rngSeq(0, 0), {
    exclude: [' S0 ', 'S1'],
  });
  eq(excluded.key, 'S2', 'excluded scrambles are skipped');
  const excludedSet = maybeDejaVuScramble(fullEligibleStore(), NOW, rngSeq(0, 0), {
    exclude: new Set(['S0']),
  });
  eq(excludedSet.key, 'S1', 'Set exclude is supported');

  // If every candidate is excluded, fall back to the full pool.
  const all = Array.from({ length: DEJA_VU_MIN_HISTORY }, (_, i) => `S${i}`);
  eq(maybeDejaVuScramble(fullEligibleStore(), NOW, rngSeq(0, 0), { exclude: all }).key, 'S0', 'all-excluded falls back to full pool');
}

// Dedupe and earliest-attempt lookup span every session.
{
  const store = mkStore([
    { solves: [mkSolve('newer', 10000, 'R U', NOW - 15 * DAY)] },
    { solves: [mkSolve('newest', 11000, 'R U', NOW - 10 * DAY)] },
    { solves: [mkSolve('oldest', 12000, 'R U', NOW - 30 * DAY)] },
  ]);
  const { candidates } = dejaVuHistory(store, NOW);
  eq(candidates.length, 1, 'same scramble across sessions is one candidate');
  eq(candidates[0].firstAttempt.id, 'oldest', 'earliest attempt is found across all sessions');
  eq(candidates[0].ageMs, 30 * DAY, 'age uses cross-session earliest date');
}

// ---------------------------------------------------------- findFirstAttempt
{
  const store = mkStore([
    {
      solves: [
        mkSolve('undated', 15000, 'R U', 0),
        mkSolve('later', 12000, 'R U', NOW - 10 * DAY),
        mkSolve('tie-a', 11000, 'F2', NOW - 12 * DAY),
      ],
    },
    {
      solves: [
        mkSolve('earliest', 10000, 'R  U', NOW - 20 * DAY),
        mkSolve('tie-b', 10500, 'F2', NOW - 12 * DAY),
      ],
    },
  ]);
  eq(findFirstAttempt(store, 'R U').id, 'earliest', 'earliest dated attempt wins across sessions');
  eq(findFirstAttempt(store, ' R   U ').id, 'earliest', 'lookup normalizes scramble');
  eq(findFirstAttempt(store, 'R U', { excludeSolveId: 'earliest' }).id, 'later', 'excluded solve is skipped');
  eq(findFirstAttempt(store, 'R U', { excludeSolveId: 'earliest' }).timestamp, NOW - 10 * DAY, 'returns later dated attempt');
  eq(findFirstAttempt(store, 'R U', { excludeSolveId: 'earliest' }).id === 'undated', false, 'undated solve is not chosen over dated');
  eq(findFirstAttempt(store, 'F2').id, 'tie-a', 'tied timestamp uses recorded order');
  eq(findFirstAttempt(store, 'missing'), null, 'unknown scramble returns null');
  eq(findFirstAttempt(store, '   '), null, 'blank scramble returns null');

  const fallback = mkSolve('gone', 9000, 'R U', NOW - 25 * DAY);
  eq(findFirstAttempt(mkStore([{ solves: [] }]), 'R U', { fallbackFirstAttempt: fallback }).id, 'gone', 'matching fallback used when original is gone');
  eq(findFirstAttempt(mkStore([{ solves: [] }]), 'R U', { fallbackFirstAttempt: mkSolve('wrong', 9000, 'L2', NOW - 25 * DAY) }), null, 'wrong-scramble fallback ignored');
}

// ---------------------------------------------------- buildDejaVuComparison
{
  const first = mkSolve('first', 12000, 'R U', NOW - 20 * DAY);
  const current = mkSolve('current', 10000, 'R U', NOW);
  const store = mkStore([{ solves: [first, current] }]);
  const before = JSON.stringify(store);
  const comparison = buildDejaVuComparison(current, store);
  eq(comparison.scramble, 'R U', 'comparison carries scramble');
  eq(comparison.currentSolve.id, 'current', 'comparison snapshots current solve');
  eq(comparison.currentSolve !== current, true, 'current solve snapshot is a copy');
  eq(comparison.firstAttempt.id, 'first', 'current solve is excluded from its own comparison');
  eq(comparison.currentMs, 10000, 'current effective time');
  eq(comparison.firstMs, 12000, 'first effective time');
  eq(comparison.deltaMs, -2000, 'faster gives negative delta');
  eq(comparison.outcome, 'faster', 'faster outcome');
  eq(JSON.stringify(store), before, 'comparison does not mutate the store');

  // Only the current solve present: nothing earlier to compare with.
  eq(buildDejaVuComparison(current, mkStore([{ solves: [current] }])), null, 'single attempt has no comparison');
  eq(buildDejaVuComparison({ ...current, scramble: '  ' }, store), null, 'blank scramble has no comparison');
  eq(buildDejaVuComparison(null, store), null, 'missing solve has no comparison');

  // Fallback snapshot when the original solve was deleted mid-session.
  const withFallback = buildDejaVuComparison(current, mkStore([{ solves: [current] }]), {
    fallbackFirstAttempt: first,
  });
  eq(withFallback.firstAttempt.id, 'first', 'fallback first attempt fills deleted original');
  eq(withFallback.deltaMs, -2000, 'fallback comparison computes delta');

  // Slower / same / penalties.
  const slow = buildDejaVuComparison(mkSolve('slow', 13000, 'R U', NOW), store);
  eq(slow.deltaMs, 1000, 'slower gives positive delta');
  eq(slow.outcome, 'slower', 'slower outcome');

  const sameStore = mkStore([{ solves: [mkSolve('f', 12000, 'R U', NOW - 20 * DAY)] }]);
  const same = buildDejaVuComparison(mkSolve('c', 12000, 'R U', NOW), sameStore);
  eq(same.deltaMs, 0, 'equal times give zero delta');
  eq(same.outcome, 'same', 'same time outcome');

  const firstPlus2 = mkStore([{ solves: [mkSolve('f', 10000, 'R U', NOW - 20 * DAY, '+2')] }]);
  const faster = buildDejaVuComparison(mkSolve('c', 11000, 'R U', NOW), firstPlus2);
  eq(faster.firstMs, 12000, 'first +2 adds two seconds');
  eq(faster.deltaMs, -1000, 'current faster than penalised first');
  eq(faster.outcome, 'faster', 'penalised first comparison outcome');

  const currentPlus2 = buildDejaVuComparison(mkSolve('c', 10000, 'R U', NOW, '+2'), sameStore);
  eq(currentPlus2.currentMs, 12000, 'current +2 adds two seconds');
  eq(currentPlus2.deltaMs, 0, '+2 makes current tie first');
  eq(currentPlus2.outcome, 'same', '+2 tie outcome');

  // DNF is unrated.
  const currentDnf = buildDejaVuComparison(mkSolve('c', 10000, 'R U', NOW, 'DNF'), sameStore);
  eq(currentDnf.currentMs, null, 'current DNF has no effective time');
  eq(currentDnf.deltaMs, null, 'current DNF delta is null');
  eq(currentDnf.outcome, 'unrated', 'current DNF is unrated');
  const firstDnfStore = mkStore([{ solves: [mkSolve('f', 10000, 'R U', NOW - 20 * DAY, 'DNF')] }]);
  eq(buildDejaVuComparison(current, firstDnfStore).outcome, 'unrated', 'first DNF is unrated');
  eq(buildDejaVuComparison(mkSolve('c', 10000, 'R U', NOW, 'DNF'), firstDnfStore).outcome, 'unrated', 'both DNF is unrated');
}

// ---------------------------------------------------------------- formatting
{
  eq(formatDejaVuDelta(-1230), '1.23s faster', 'negative delta formats as faster without unit space');
  eq(formatDejaVuDelta(450), '0.45s slower', 'positive delta formats as slower without unit space');
  eq(formatDejaVuDelta(0), 'Same time', 'zero delta is same time');
  eq(formatDejaVuDelta(0.0000001), 'Same time', 'near-zero delta is same time');
  eq(formatDejaVuDelta(null), 'No time comparison', 'null delta');
  eq(formatDejaVuDelta(undefined), 'No time comparison', 'undefined delta');
  eq(formatDejaVuDelta(NaN), 'No time comparison', 'NaN delta');
  eq(formatDejaVuDelta(-1234, 3), '1.234s faster', 'three-decimal delta');
  eq(formatDejaVuDelta(-65000), '1:05.00 faster', 'over-a-minute delta omits unit suffix');
}

// ----------------------------------------------- readable dates and percents
{
  const localNow = new Date(2026, 11, 23, 12, 0, 0).getTime();
  const localOld = new Date(2026, 11, 2, 12, 0, 0).getTime();
  eq(formatDejaVuFirstDate(localOld, localNow), '21 days ago · Dec 2, 2026', 'first date shows relative age and short date');
  eq(formatDejaVuFirstDate(localNow - 3 * 60 * 60 * 1000, localNow), 'today · Dec 23, 2026', 'same-day attempt reads today');
  eq(formatDejaVuFirstDate(localNow - DAY, localNow), '1 day ago · Dec 22, 2026', 'single day is singular');
  eq(formatDejaVuFirstDate(0, localNow), 'No date recorded', 'missing timestamp fallback');
  eq(formatDejaVuFirstDate(-5, localNow), 'No date recorded', 'negative timestamp fallback');
  eq(formatDejaVuFirstDate(NaN, localNow), 'No date recorded', 'NaN timestamp fallback');
  eq(formatDejaVuFirstDate(localNow, localNow), 'today · Dec 23, 2026', 'zero age reads today');

  eq(formatDejaVuPercent(9500, 12000), '−20.8%', 'faster percent uses true minus and one decimal');
  eq(formatDejaVuPercent(13250, 12000), '+10.4%', 'slower percent uses plus sign');
  eq(formatDejaVuPercent(12000, 12000), '0.0%', 'equal percent is zero');
  eq(formatDejaVuPercent(12000.1, 12000), '0.0%', 'sub-tenth percent rounds to zero');
  eq(formatDejaVuPercent(null, 12000), '', 'missing current time has no percent');
  eq(formatDejaVuPercent(9500, null), '', 'missing first time has no percent');
  eq(formatDejaVuPercent(9500, 0), '', 'zero first time has no percent');
  eq(formatDejaVuPercent(NaN, 12000), '', 'NaN current time has no percent');

  eq(formatDejaVuAttempt({ timeMs: 10234, penalty: 'none' }), {
    text: '10.23', dnf: false, plus2: false, penalty: 'none',
  }, 'plain attempt formats effective time');
  eq(formatDejaVuAttempt({ timeMs: 10000, penalty: '+2' }), {
    text: '12.00', dnf: false, plus2: true, penalty: '+2',
  }, 'plus-two attempt shows penalised time and flag');
  eq(formatDejaVuAttempt({ timeMs: 10000, penalty: 'DNF' }), {
    text: 'DNF', dnf: true, plus2: false, penalty: 'DNF',
  }, 'DNF attempt shows DNF flag');
  eq(formatDejaVuAttempt({ timeMs: 12345, penalty: 'none' }, 3), {
    text: '12.345', dnf: false, plus2: false, penalty: 'none',
  }, 'attempt respects three decimals');
  eq(formatDejaVuAttempt(null), {
    text: '—', dnf: false, plus2: false, penalty: 'none',
  }, 'missing attempt is an em dash');
}

{
  const base = {
    scramble: 'R U',
    currentSolve: { id: 'c', timeMs: 10000, penalty: 'none' },
    firstAttempt: { id: 'f', timeMs: 12000, penalty: 'none' },
    currentMs: 10000,
    firstMs: 12000,
    deltaMs: -2000,
    outcome: 'faster',
  };
  eq(formatDejaVuHeadline(base), '2.00s faster', 'faster headline');
  eq(formatDejaVuHeadline({ ...base, deltaMs: 1500, outcome: 'slower' }), '1.50s slower', 'slower headline');
  eq(formatDejaVuHeadline({ ...base, deltaMs: 0, outcome: 'same' }), 'Same time', 'same headline');
  eq(formatDejaVuHeadline({ ...base, deltaMs: -1234, outcome: 'faster' }, 3), '1.234s faster', 'headline respects decimals');

  const dnfCurrent = { ...base, outcome: 'unrated', deltaMs: null, currentMs: null, currentSolve: { id: 'c', penalty: 'DNF' } };
  eq(formatDejaVuHeadline(dnfCurrent), 'DNF this time', 'current DNF headline');
  const dnfFirst = { ...base, outcome: 'unrated', deltaMs: null, firstMs: null, firstAttempt: { id: 'f', penalty: 'DNF' } };
  eq(formatDejaVuHeadline(dnfFirst), 'First attempt was DNF', 'first DNF headline');
  const bothDnf = { ...dnfCurrent, firstAttempt: { id: 'f', penalty: 'DNF' } };
  eq(formatDejaVuHeadline(bothDnf), 'Both attempts were DNF', 'both DNF headline');
  eq(formatDejaVuHeadline({ ...base, outcome: 'unrated', deltaMs: null }), 'No time comparison', 'generic unrated headline');
  eq(formatDejaVuHeadline(null), '', 'missing comparison headline is empty');
}

// ------------------------------------- auto-new scramble + Déjà vu ordering
{
  const firstAttempt = mkSolve('first-old', 14000, 'R U', NOW - 30 * DAY);
  const store = mkStore([{ solves: [firstAttempt] }]);
  const rematch = {
    key: 'R U',
    scramble: 'R U',
    firstAttempt: { ...firstAttempt },
    consumed: false,
  };
  const solved = captureSolvedScramble('R U', rematch);
  const currentSolve = mkSolve('now-rematch', 11000, 'R U', NOW);
  store.sessions[0].solves.push(currentSolve);

  // The next scramble loads underneath the card and becomes the live state.
  const liveNext = { key: 'F2 D', scramble: 'F2 D', firstAttempt: { ...firstAttempt }, consumed: false };
  const liveScramble = 'F2 D';
  const liveRematch = liveNext;

  const fromCaptured = dejaVuRematchForSolve(currentSolve, solved, true);
  ok(fromCaptured === rematch, 'captured context keeps the solved rematch after auto-advance');
  const fromLive = dejaVuRematchForSolve(
    currentSolve,
    captureSolvedScramble(liveScramble, liveRematch),
    true,
  );
  eq(fromLive, null, 'newly loaded scramble can never hijack the Déjà vu card');

  const comparison = buildDejaVuComparison(currentSolve, store, {
    fallbackFirstAttempt: fromCaptured.firstAttempt,
  });
  ok(comparison, 'rematch comparison still builds after next scramble loads');
  eq(comparison.scramble, 'R U', 'card displays/copies the just-solved rematch scramble');
  eq(comparison.firstAttempt.id, 'first-old', 'View first attempt links to the original attempt of the rematch');
  eq(normalizeScramble(liveScramble) === normalizeScramble(comparison.scramble), false, 'card scramble differs from the newly rolled one');
  ok(liveNext.consumed === false, 'next scramble rematch state is untouched');

  rematch.consumed = true;
  eq(dejaVuRematchForSolve(currentSolve, solved, true), null, 'completed rematch is never shown twice');
  ok(liveNext.consumed === false, 'marking solved rematch consumed never consumes the next rematch');

  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8');
  const cardJs = read('src', 'features', 'timer', 'components', 'DejaVuCard.js');
  const viewJs = read('src', 'features', 'timer', 'TimerView.js');
  ok(cardJs.includes('const scramble = comparison.scramble || \'\';'), 'card renders comparison scramble');
  ok(cardJs.includes('String(comparison?.scramble || \'\').trim()'), 'card copies comparison scramble');
  ok(cardJs.includes("closest('[data-dejavu-view-original]')") && cardJs.includes("this.comparison?.firstAttempt?.id"), 'View first attempt uses comparison firstAttempt id');
  ok(viewJs.includes('_maybeShowDejaVuCard(solve, solved)'), 'solve saves pass captured rematch into DejaVu check');
  ok(viewJs.includes('dejaVuRematchForSolve(solve, context, enabled)'), 'DejaVu card uses captured solve context');
  ok(viewJs.includes('_maybeAutoNewScramble()'), 'saved solves trigger auto-new scramble');
  const renderStart = viewJs.indexOf('_maybeShowDejaVuCard(solve, solved = null) {');
  const render = viewJs.slice(renderStart, viewJs.indexOf('_closeDejaVuCard(', renderStart));
  ok(render.includes('this.dejaVuCard.open(comparison'), 'card opens with comparison bound to solved scramble');
  ok(render.includes('this._openFirstAttempt') === false, 'View first attempt stays an explicit user action');
}

console.log(`dejaVu tests passed (${checks} checks)`);
