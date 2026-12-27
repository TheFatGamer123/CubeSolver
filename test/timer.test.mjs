// Speedcubing timer: pure engine/state machine, formatting, manual entry,
// inspection penalties, WCA averages and the durable timer store.
// Run: node test/timer.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TIMER_STATES as S, DEFAULT_HOLD_DELAY_MS, INSPECTION_MS, INSPECTION_DNF_MS,
  INSPECTION_WARNINGS_MS, PLUS_TWO_PENALTY_MS, MANUAL_MAX_MS,
  TimerEngine, scrambleFacelets, formatTime, solveEffectiveMs, formatSolveResult,
  formatMetric, inspectionPenalty, inspectionClock, parseManualTime,
  trimmedAverage, meanOf, bestSingle, bestAverage, computeStats, trendSeries,
} from '../src/features/timer/timerEngine.js';
import { buildTrendChart } from '../src/features/timer/components/StatsPanel.js';
import { createAudioAlerts, AUDIO_SOUNDS } from '../src/features/timer/audioAlerts.js';
import { Cube } from '../src/core/cubeState.js';
import { createScramblePrefetcher } from '../src/app/scramblePrefetch.js';
import {
  captureSolvedScramble, dejaVuRematchForSolve, shouldAutoAdvanceScramble,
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
function near(actual, expected, label) {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > 1e-6) {
    throw new Error(`FAILED: ${label} (got ${actual}, expected ${expected})`);
  }
  checks++;
}
function solve(timeMs, penalty = 'none') {
  return { timeMs, penalty };
}

// ------------------------------------------------------------ state machine
{
  let clock = 1000;
  const engine = new TimerEngine({ now: () => clock });
  eq(engine.state, S.IDLE, 'starts idle');
  eq(engine.holdDelayMs, DEFAULT_HOLD_DELAY_MS, 'default hold delay');
  eq(engine.inspection, false, 'inspection off by default');
  eq(engine.elapsed(), 0, 'idle elapsed is 0');
  eq(engine.holdProgress(), 0, 'idle hold progress is 0');
  eq(engine.inspectionInfo(), null, 'no inspection info when idle');
  eq(engine.stop(), null, 'stop while idle returns null');
  eq(engine.release(), { started: false, state: S.IDLE }, 'release while idle does nothing');

  // Full idle -> holding -> ready -> running -> stopped cycle.
  eq(engine.press(), S.HOLDING, 'press enters holding');
  eq(engine.holdProgress(1150), 0.5, 'halfway through hold delay');
  eq(engine.tick(1299), S.HOLDING, 'still holding just before delay');
  eq(engine.tick(1300), S.READY, 'ready at hold delay');
  eq(engine.holdProgress(1300), 0, 'hold progress is 0 once ready');
  eq(engine.release(1300), { started: true, state: S.RUNNING }, 'release from ready starts run');
  eq(engine.state, S.RUNNING, 'state running');
  eq(engine.release(1400), { started: false, state: S.RUNNING }, 'extra release while running ignored');
  eq(engine.press(1500), S.RUNNING, 'press while running ignored');
  eq(engine.tick(1600), S.RUNNING, 'tick while running ignored');
  near(engine.elapsed(2456), 1156, 'elapsed is stop-minus-start based on injected clock');
  const result = engine.stop(3456);
  eq(result, { rawMs: 2156, timeMs: 2156, penalty: 'none' }, 'stop returns rounded raw time');
  eq(engine.state, S.STOPPED, 'stopped after stop');
  eq(engine.baseState, S.STOPPED, 'base state becomes stopped');
  eq(engine.elapsed(), 0, 'elapsed after stop is 0');
  eq(engine.lastResult, result, 'last result recorded');

  // Early release returns to the base state (stopped) without recording.
  eq(engine.press(4000), S.HOLDING, 'press from stopped holds');
  eq(engine.tick(4100), S.HOLDING, 'not ready early');
  eq(engine.release(4150), { started: false, state: S.STOPPED }, 'early release returns to stopped');
  eq(engine.baseState, S.STOPPED, 'base state still stopped');

  // cancelHold from idle/stopped base.
  engine.press(5000);
  engine.tick(5400);
  eq(engine.cancelHold(), S.STOPPED, 'cancelHold while ready returns to base');
  eq(engine.holdProgress(), 0, 'cancelHold clears holding');

  // cancel() returns to base and clears run state.
  engine.press(6000);
  engine.tick(6300);
  engine.release(6300);
  near(engine.elapsed(7000), 700, 'running before cancel');
  eq(engine.cancel(), S.STOPPED, 'cancel during run returns to stopped');
  eq(engine.lastResult, null, 'cancel does not record a result');
  eq(engine.cancel(), S.STOPPED, 'cancel while stopped stays stopped');
  eq(engine.cancelHold(), S.STOPPED, 'cancelHold while stopped is a no-op');

  // configure clamps hold delay (0-550 ms) and toggles inspection live.
  engine.configure({ holdDelayMs: -40 });
  eq(engine.holdDelayMs, 0, 'hold delay clamps to 0 ms');
  engine.configure({ holdDelayMs: 5 });
  eq(engine.holdDelayMs, 5, 'short hold delay inside range is kept');
  engine.configure({ holdDelayMs: 99999 });
  eq(engine.holdDelayMs, 550, 'hold delay clamps to 550 ms');
  engine.configure({ holdDelayMs: 'bogus' });
  eq(engine.holdDelayMs, DEFAULT_HOLD_DELAY_MS, 'invalid hold delay falls back to default');
  engine.configure({ holdDelayMs: 350 });
  engine.press(8000);
  eq(engine.tick(8349), S.HOLDING, 'custom delay not ready early');
  eq(engine.tick(8350), S.READY, 'custom delay ready');
  engine.configure({ inspection: true });
  eq(engine.state, S.READY, 'toggling inspection keeps current phase');
  eq(engine.inspection, true, 'inspection flag updated');

  // setClock swaps the clock source.
  let now2 = 0;
  engine.setClock(() => now2);
  engine.configure({ inspection: false });
  engine.cancel();
  engine.press();
  eq(engine.state, S.HOLDING, 'press uses new clock');
  now2 = 350;
  eq(engine.tick(), S.READY, 'tick uses new clock');
  eq(engine.release(), { started: true, state: S.RUNNING }, 'release starts run');
  now2 = 2350;
  eq(engine.stop().rawMs, 2000, 'stop uses new clock');
}

// ---------------------------------------------------------- inspection flow
{
  let clock = 0;
  const engine = new TimerEngine({ now: () => clock, inspection: true });
  eq(engine.press(), S.INSPECTING, 'press starts inspection');
  eq(engine.inspectionInfo().clock, '15', 'inspection clock starts at 15');
  eq(engine.release(), { started: false, state: S.INSPECTING }, 'release during inspection keeps inspecting');
  clock = 4000;
  eq(engine.tick(), S.INSPECTING, 'tick does not mature inspection');
  eq(engine.inspectionInfo().remainingMs, 11000, 'inspection remaining');
  eq(engine.inspectionInfo().penalty, 'none', 'no penalty at 4 s');

  // Press during inspection holds; early release returns to inspection.
  clock = 5000;
  eq(engine.press(), S.HOLDING, 'second press begins hold during inspection');
  eq(engine.inspectionInfo().clock, '10', 'inspection info continues while holding');
  eq(engine.release(5200), { started: false, state: S.INSPECTING }, 'early release returns to inspection');
  ok(engine.inspectionInfo() !== null, 'inspection still active after aborted hold');

  // cancelHold during an inspection hold returns to inspection.
  clock = 6000;
  engine.press();
  eq(engine.cancelHold(), S.INSPECTING, 'cancelHold returns to inspection');
  eq(engine.inspectionStart, 0, 'inspection start preserved after cancelHold');

  // Complete the hold and release after 16 s -> +2 run penalty.
  clock = 16000;
  engine.press();
  clock = 16300;
  eq(engine.tick(), S.READY, 'ready during inspection hold');
  eq(engine.inspectionInfo().penalty, '+2', '16 s inspection shows +2');
  const started = engine.release(16300);
  eq(started, { started: true, state: S.RUNNING }, 'release starts penalised run');
  eq(engine.inspectionInfo(), null, 'no inspection info while running');
  clock = 26300;
  eq(engine.stop(), { rawMs: 10000, timeMs: 10000, penalty: '+2' }, 'run carries +2 inspection penalty');
  eq(engine.state, S.STOPPED, 'stopped after penalised run');

  // Past 17 s -> DNF run penalty.
  engine.press(30000);
  engine.press(31000);
  engine.tick(31300);
  eq(engine.inspectionInfo(47300).penalty, 'DNF', '17+ s inspection shows DNF');
  eq(engine.release(47300).started, true, 'DNF run starts');
  eq(engine.stop(48000), { rawMs: 700, timeMs: 700, penalty: 'DNF' }, 'run carries DNF penalty');

  // Esc during inspection cancels back to the base state.
  engine.press(40000);
  eq(engine.state, S.INSPECTING, 'inspection restarts after stopped');
  eq(engine.cancel(), S.STOPPED, 'cancel returns to stopped base');
  eq(engine.baseState, S.STOPPED, 'base state sticky');

  // Disabling inspection mid-inspection cancels it.
  engine.press(50000);
  eq(engine.state, S.INSPECTING, 'inspecting again');
  engine.configure({ inspection: false });
  eq(engine.state, S.STOPPED, 'disabling inspection cancels active inspection');

  // Injected now is also honoured by press/release without arguments.
  let t = 100;
  const e2 = new TimerEngine({ now: () => t, holdDelayMs: 100, inspection: false });
  e2.press(); t = 200; e2.tick();
  eq(e2.release(), { started: true, state: S.RUNNING }, 'starts at 200');
  t = 450;
  eq(e2.stop().rawMs, 250, 'stop at 450');
}

// --------------------------------------------------------------- formatting
{
  eq(formatTime(0), '0.00', 'zero');
  eq(formatTime(5), '0.00', 'under one centisecond truncates');
  eq(formatTime(1234), '1.23', 'milliseconds truncate, never round up');
  eq(formatTime(1239), '1.23', '1239 ms stays 1.23');
  eq(formatTime(12340), '12.34', 'seconds with hundredths');
  eq(formatTime(9999), '9.99', 'nine seconds');
  eq(formatTime(10000), '10.00', 'ten seconds');
  eq(formatTime(59999), '59.99', '59.99');
  eq(formatTime(60000), '1:00.00', 'one minute');
  eq(formatTime(65210), '1:05.21', 'minutes and seconds');
  eq(formatTime(600000), '10:00.00', 'ten minutes');
  eq(formatTime(-50), '0.00', 'negative clamps to zero');
  eq(formatTime(NaN), '0.00', 'NaN shows zero');
  eq(formatTime(Infinity), '0.00', 'Infinity shows zero');
  eq(formatTime('12340'), '12.34', 'numeric string accepted');
  eq(formatTime(12345, 3), '12.345', 'three decimals keep milliseconds');
  eq(formatTime(5, 3), '0.005', 'three decimals under one centisecond');
  eq(formatTime(60000, 3), '1:00.000', 'three decimals one minute');
  eq(formatTime(65210, 3), '1:05.210', 'three decimals minutes and seconds');
  eq(formatTime(12340, 2), '12.34', 'two decimals truncate milliseconds');
  eq(formatTime(12340, 9), '12.34', 'invalid decimal count falls back to 2');
  eq(formatSolveResult({ timeMs: 12345, penalty: 'none' }, 3), '12.345', 'result with three decimals');
  eq(formatSolveResult({ timeMs: 12345, penalty: '+2' }, 3), '14.345+', 'result +2 with three decimals');
  eq(formatMetric(12345, 3), '12.345', 'metric with three decimals');

  eq(solveEffectiveMs({ timeMs: 12340, penalty: 'none' }), 12340, 'effective none');
  eq(solveEffectiveMs({ timeMs: 12340, penalty: '+2' }), 14340, 'effective +2');
  eq(solveEffectiveMs({ timeMs: 12340, penalty: 'DNF' }), null, 'effective DNF is null');
  eq(solveEffectiveMs(null), null, 'effective null solve');
  eq(solveEffectiveMs({ timeMs: -1 }), null, 'negative time invalid');
  eq(PLUS_TWO_PENALTY_MS, 2000, '+2 is two seconds');

  eq(formatSolveResult({ timeMs: 12340, penalty: 'none' }), '12.34', 'result none');
  eq(formatSolveResult({ timeMs: 12340, penalty: '+2' }), '14.34+', 'result +2 marker');
  eq(formatSolveResult({ timeMs: 12340, penalty: 'DNF' }), 'DNF', 'result DNF');
  eq(formatSolveResult({ timeMs: 'nope' }), '—', 'invalid result placeholder');
  eq(formatSolveResult(null), '—', 'null result placeholder');

  eq(formatMetric(12340), '12.34', 'metric number');
  eq(formatMetric('DNF'), 'DNF', 'metric DNF');
  eq(formatMetric(null), '—', 'metric null');
  eq(formatMetric(undefined), '—', 'metric undefined');
  eq(formatMetric(NaN), '—', 'metric non-finite');

  eq(MANUAL_MAX_MS, 24 * 60 * 60 * 1000, 'manual entry max is 24h');
  eq(INSPECTION_MS, 15000, 'inspection limit 15 s');
  eq(INSPECTION_DNF_MS, 17000, 'inspection DNF limit 17 s');
  eq(INSPECTION_WARNINGS_MS, [8000, 12000], 'inspection warnings at 8 s and 12 s');

  eq(inspectionPenalty(0), 'none', 'inspection 0 s');
  eq(inspectionPenalty(14999), 'none', 'inspection under 15 s');
  eq(inspectionPenalty(15000), '+2', 'inspection at exactly 15 s is +2');
  eq(inspectionPenalty(17000), '+2', 'inspection at 17 s is +2');
  eq(inspectionPenalty(17001), 'DNF', 'inspection past 17 s is DNF');
  eq(inspectionPenalty(-1), 'none', 'negative inspection none');
  eq(inspectionPenalty(NaN), 'none', 'NaN inspection none');

  eq(inspectionClock(0), '15', 'clock 15');
  eq(inspectionClock(1), '15', 'clock 15 after a millisecond');
  eq(inspectionClock(1000), '14', 'clock 14');
  eq(inspectionClock(8000), '7', 'clock 7 at 8 s');
  eq(inspectionClock(12000), '3', 'clock 3 at 12 s');
  eq(inspectionClock(14999), '1', 'clock 1 just before 15 s');
  eq(inspectionClock(15000), '+2', 'clock +2');
  eq(inspectionClock(17000), '+2', 'clock +2 at 17 s');
  eq(inspectionClock(17001), 'DNF', 'clock DNF after 17 s');
  eq(inspectionClock(NaN), '15', 'clock NaN');
}

// ------------------------------------------------------------ manual entry
{
  eq(parseManualTime('12.34'), 12340, 'parse 12.34');
  eq(parseManualTime('12.3'), 12300, 'parse one decimal digit');
  eq(parseManualTime('12'), 12000, 'parse whole seconds');
  eq(parseManualTime('1:05.21'), 65210, 'parse minutes');
  eq(parseManualTime('0:05.2'), 5200, 'parse 0 minutes');
  eq(parseManualTime(' 9.99 '), 9990, 'parse trims whitespace');
  eq(parseManualTime('59.99'), 59990, 'parse 59.99 seconds');
  eq(parseManualTime('25:00'), 1500000, 'parse 25 minutes');
  eq(parseManualTime('86000'), 86000000, 'parse seconds up to 5 digits');
  eq(parseManualTime('86400'), 86400000, 'parse time exactly 24 hours');
  eq(parseManualTime('86400.01'), null, 'reject manual time past 24 hours');
  for (const bad of ['', '   ', 'abc', '12.', '.5', '-1', '1:60', '1:5:3', '12.345', '0', '0.00', '0:00.00', '123456', '1:005', '12,34', null, undefined, '1440:01']) {
    eq(parseManualTime(bad), null, `reject manual time ${JSON.stringify(bad)}`);
  }
}

// ------------------------------------------------------------- WCA averages
{
  eq(trimmedAverage(null, 5), null, 'null solves');
  eq(trimmedAverage([], 5), null, 'empty solves');
  eq(trimmedAverage([solve(10000)], 5), null, 'too few solves');
  eq(trimmedAverage([solve(10000), solve(20000)], 0), null, 'zero count invalid');

  const ao5 = [solve(14000), solve(10000), solve(12000), solve(11000), solve(13000)];
  eq(trimmedAverage(ao5, 5), 12000, 'ao5 drops best and worst');
  eq(trimmedAverage([...ao5, solve(1000)], 5), 11000, 'ao5 uses the newest 5 solves');
  eq(trimmedAverage([solve(10000), solve(20000), solve(30000)], 3), 20000, 'count <= 3 has no drop');
  eq(trimmedAverage([solve(10000), solve(20000), solve(30000), solve(40000)], 4), 25000, 'count 4 drops one each side');

  // One DNF in ao5 fills the worst slot: drop best + DNF.
  const oneDnf = [solve(10000), solve(11000), solve(12000), solve(13000), solve(9000, 'DNF')];
  eq(trimmedAverage(oneDnf, 5), 11000, 'one DNF allowed in ao5 and counts as worst');
  eq(trimmedAverage([solve(10000), solve(11000), solve(12000), solve(13000)], 5), null, 'ao5 still needs 5 solves with a DNF');

  // Two DNFs in ao5 -> DNF average.
  eq(trimmedAverage([solve(10000), solve(11000), solve(12000), solve(8000, 'DNF'), solve(9000, 'DNF')], 5), 'DNF', 'two DNFs in ao5 is DNF');

  // +2 adds 2 seconds before sorting and trimming.
  eq(trimmedAverage([solve(9500, '+2'), solve(11000), solve(12000), solve(12500), solve(13000)], 5), 12000, '+2 applied before trimming');

  // ao12: ceil(0.6) = 1 dropped each side.
  const twelve = Array.from({ length: 12 }, (_, i) => solve((i + 1) * 1000));
  // Drop 1 and 12 -> 2..11 -> avg 6.5 s.
  eq(trimmedAverage(twelve, 12), 6500, 'ao12 drops best and worst');
  eq(trimmedAverage([...twelve.slice(0, 11), solve(1, 'DNF')], 12), 5500, 'one DNF allowed in ao12');
  eq(trimmedAverage([...twelve.slice(0, 10), solve(1, 'DNF'), solve(2, 'DNF')], 12), 'DNF', 'two DNFs in ao12 is DNF');

  // ao50: ceil(2.5) = 3 dropped; ao100: ceil(5) = 5 dropped.
  const fifty = Array.from({ length: 50 }, (_, i) => solve((i + 1) * 1000));
  // Drop 1,2,3 and 48,49,50 -> 4..47 -> avg 25.5 s.
  eq(trimmedAverage(fifty, 50), 25500, 'ao50 drops three each side');
  check100();
  function check100() {
    const hundred = Array.from({ length: 100 }, (_, i) => solve((i + 1) * 1000));
    // Drop 1..5 and 96..100 -> 6..95 -> avg 50.5 s.
    eq(trimmedAverage(hundred, 100), 50500, 'ao100 drops five each side');
    const twoDnf = hundred.slice(0, 98).concat([solve(1, 'DNF'), solve(2, 'DNF')]);
    // values 1..98; DNFs take 2 worst slots, low drop 3 -> slice(3, 93) = 4..93 -> 48.5 s.
    eq(trimmedAverage(twoDnf, 100), 48500, 'two DNFs allowed in ao100');
    const sixDnf = hundred.slice(0, 94).concat(Array.from({ length: 6 }, (_, i) => solve(100, 'DNF')));
    eq(trimmedAverage(sixDnf, 100), 'DNF', 'six DNFs in ao100 is DNF');
  }

  eq(meanOf([]), null, 'mean empty');
  eq(meanOf(null), null, 'mean null');
  eq(meanOf([solve(10000), solve(20000)]), 15000, 'mean average');
  eq(meanOf([solve(10000), solve(8000, '+2'), solve(10000)]), 10000, 'mean applies +2');
  eq(meanOf([solve(10000), solve(20000), solve(1, 'DNF')]), 'DNF', 'mean with DNF is DNF');

  eq(bestSingle([]), null, 'best single empty');
  eq(bestSingle([solve(12340), solve(9000, 'DNF'), solve(11000, '+2')]), 12340, 'best single excludes DNF, applies +2');
  eq(bestSingle([solve(1000, 'DNF')]), 'DNF', 'all DNF best single is DNF');

  eq(bestAverage([], 5), null, 'best average too few');
  eq(bestAverage(Array.from({ length: 5 }, () => solve(100, 'DNF')), 5), 'DNF', 'best average all DNF');
  eq(bestAverage(twelve.slice(0, 10), 12), null, 'best ao12 needs 12 solves');
  eq(bestAverage([
    solve(10000), solve(20000), solve(30000), solve(40000), solve(50000),
    solve(11000), solve(12000), solve(13000), solve(14000), solve(15000),
  ], 5), 13000, 'best ao5 scans every contiguous window');

  const statsEmpty = computeStats([]);
  eq(statsEmpty, {
    count: 0,
    single: { now: null, best: null },
    mo3: { now: null, best: null },
    ao5: { now: null, best: null },
    ao12: { now: null, best: null },
    ao50: { now: null, best: null },
    ao100: { now: null, best: null },
    mean: { now: null, best: null },
  }, 'empty stats');
  eq(computeStats(null).count, 0, 'null solves treated as empty');

  const stats = computeStats([
    solve(10000), solve(12000), solve(14000), solve(16000), solve(11000, '+2'),
  ]);
  eq(stats.count, 5, 'stats count');
  eq(stats.single.now, 13000, 'single now is newest effective time');
  eq(stats.single.best, 10000, 'single best');
  eq(stats.mo3.now, 43000 / 3, 'mo3 now is mean of newest three');
  eq(stats.mo3.best, 12000, 'mo3 best scans every rolling window');
  eq(stats.ao5.now, 13000, 'ao5 now');
  eq(stats.ao5.best, 13000, 'ao5 best');
  eq(stats.ao12.now, null, 'ao12 now needs 12');
  eq(stats.ao50.now, null, 'ao50 now null');
  eq(stats.ao100.best, null, 'ao100 best null');
  eq(stats.mean.now, 13000, 'session mean');
  eq(stats.mean.best, null, 'mean best not tracked');
  const dnfStats = computeStats([
    solve(10000), solve(12000), solve(14000), solve(16000), solve(18000, 'DNF'),
  ]);
  eq(dnfStats.single.now, 'DNF', 'newest DNF single');
  eq(dnfStats.single.best, 10000, 'best single still valid');
  eq(dnfStats.mo3.now, 'DNF', 'mo3 with a DNF in its window');
  eq(dnfStats.ao5.now, 12000, 'ao5 with one DNF');
  eq(dnfStats.mean.now, 'DNF', 'mean with DNF');

  // Session trend: fewer than 5 solves shows raw singles, then rolling ao5s.
  eq(trendSeries([]), { mode: 'none', window: 5, points: [] }, 'empty trend');
  const singleTrend = trendSeries([solve(10000), solve(12000, '+2'), solve(15000, 'DNF')]);
  eq(singleTrend.mode, 'single', 'trend falls back to singles before 5 solves');
  eq(singleTrend.window, 1, 'single trend window');
  eq(singleTrend.points, [
    { index: 0, value: 10000 },
    { index: 1, value: 14000 },
    { index: 2, value: 'DNF' },
  ], 'single trend points');
  const five = [solve(10000), solve(12000), solve(14000), solve(16000), solve(18000)];
  const avgTrend = trendSeries(five, 5, 40);
  eq(avgTrend.mode, 'average', 'trend switches to rolling average at 5');
  eq(avgTrend.window, 5, 'trend window');
  eq(avgTrend.points, [{ index: 4, value: 14000 }], 'trend ao5 single window');
  const many = Array.from({ length: 12 }, (_, i) => solve(10000 + i * 1000));
  const capped = trendSeries(many, 5, 3);
  eq(capped.points.length, 3, 'trend caps points to the newest');
  eq(capped.points.map((p) => p.index), [9, 10, 11], 'trend point indices are newest');
  eq(capped.points[2].value, 19000, 'trend latest window mean');
  const dnfTrend = trendSeries([
    solve(10000), solve(11000), solve(12000), solve(13000), solve(14000, 'DNF'),
    solve(9000), solve(10000), solve(11000), solve(12000), solve(13000),
  ], 5, 40);
  eq(dnfTrend.mode, 'average', 'trend with dnf');
  eq(dnfTrend.points[0].value, 11000, 'trend consumes one DNF as the dropped worst result');
  eq(dnfTrend.points.length, 6, 'trend includes every rolling window');

  const emptyChart = buildTrendChart({ mode: 'none', window: 5, points: [] }, 2);
  ok(emptyChart.empty, 'chart empty for no points');
  eq(emptyChart.html, '', 'empty chart has no markup');
  const singleChart = buildTrendChart(singleTrend, 2);
  eq(singleChart.title, 'Solve trend', 'single chart title');
  ok(singleChart.meta.includes('best 10.00'), 'single chart best meta');
  ok(singleChart.html.includes('timer-trend-svg'), 'chart renders svg');
  ok(singleChart.html.includes('timer-trend-dnf'), 'chart marks DNF gaps');
  ok(singleChart.html.includes('aria-label='), 'chart is accessible');
  const avgChart = buildTrendChart(avgTrend, 2);
  eq(avgChart.title, 'ao5 trend', 'average chart title');
  ok(avgChart.meta.includes('1 ao5'), 'average chart counts windows');
  const dnfOnly = buildTrendChart({ mode: 'average', points: [{ index: 0, value: 'DNF' }] }, 2);
  ok(dnfOnly.html.includes('No valid results'), 'all-DNF chart shows empty message');
  ok(dnfOnly.ariaLabel.includes('DNF'), 'all-DNF chart label mentions DNF');
}

// -------------------------------------------------------- scramble preview
{
  const solved = new Cube().toFacelets();
  eq(solved.length, 54, 'solved facelets is 54 stickers');
  eq(solved.join(''), 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB', 'solved facelet order');
  eq(scrambleFacelets(''), solved, 'empty scramble is solved cube');
  eq(scrambleFacelets(null), solved, 'null scramble is solved cube');
  const scrambled = scrambleFacelets("R U R' U'");
  ok(Array.isArray(scrambled) && scrambled.length === 54, 'scrambled facelets is 54 stickers');
  ok(scrambled.join('') !== solved.join(''), 'scramble changes sticker positions');
  eq(scrambleFacelets("R U R' U'"), scrambled, 'same scramble gives same facelets');
  eq(scrambleFacelets('X Y Z'), solved, 'invalid scramble falls back to solved cube');
}

// ---------------------------------------------------------- audio (no-op ok)
{
  const alerts = createAudioAlerts();
  ok(typeof alerts.unlock === 'function', 'audio unlock exists');
  ok(typeof alerts.warn === 'function', 'audio warn exists');
  ok(typeof alerts.destroy === 'function', 'audio destroy exists');
  alerts.unlock();
  alerts.warn(8);
  alerts.warn(12);
  alerts.destroy();
  checks++;
  eq([...AUDIO_SOUNDS], ['warn8', 'warn12', 'click', 'pb'], 'audio sound kinds');

  // With a stub AudioContext, verify volume clamping and each test sound.
  {
    const oscs = [];
    class FakeAudioContext {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime() {} },
          connect() {},
          start(t) { this.started = t; oscs.push(this); },
          stop() {},
        };
      }
      createGain() {
        return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
      }
      resume() {}
      close() {}
    }
    const prevCtx = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
    Object.defineProperty(globalThis, 'AudioContext', { value: FakeAudioContext, writable: true, configurable: true });
    try {
      const a = createAudioAlerts();
      eq(a.getVolume(), 1, 'audio default volume');
      a.setVolume(50);
      near(a.getVolume(), 0.5, 'audio setVolume percent');
      a.setVolume(500);
      eq(a.getVolume(), 1, 'audio volume clamps high');
      a.setVolume(-20);
      eq(a.getVolume(), 0, 'audio volume clamps low');
      a.setVolume(100);
      eq(a.test('warn8'), true, 'test warn8 ok');
      eq(oscs.length, 2, 'warn8 plays two beeps');
      eq(a.test('warn12'), true, 'test warn12 ok');
      eq(oscs.length, 5, 'warn12 plays three beeps');
      eq(a.test('click'), true, 'test click ok');
      eq(oscs.length, 6, 'click plays one tick');
      eq(a.test('pb'), true, 'test pb ok');
      eq(oscs.length, 8, 'pb chime plays two notes');
      eq(a.test('bogus'), false, 'unknown sound rejected');
      eq(oscs.length, 8, 'unknown sound plays nothing');
      a.setVolume('nope');
      near(a.getVolume(), 1, 'invalid volume ignored');
      a.destroy();
    } finally {
      if (prevCtx) Object.defineProperty(globalThis, 'AudioContext', prevCtx);
      else delete globalThis.AudioContext;
    }
  }
}

// ------------------------------------------------------------- timer store
const savedDescriptors = {
  window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
};
function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
function restoreGlobals() {
  for (const [name, desc] of Object.entries(savedDescriptors)) {
    if (desc) Object.defineProperty(globalThis, name, desc);
    else delete globalThis[name];
  }
}
function makeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
let caseId = 0;
function fresh(relPath, label) {
  caseId++;
  return import(`../${relPath}?case=${encodeURIComponent(label)}-${caseId}-${Date.now()}-${Math.random()}`);
}

try {
  const m = await fresh('src/core/storage.js', 'timer-pure');
  eq(m.DEFAULT_TIMER_SETTINGS, { inspection: false, holdDelayMs: 300, hideTime: false, audioAlerts: true }, 'default timer settings');
  const d1 = m.defaultTimerSettings();
  ok(d1 !== m.DEFAULT_TIMER_SETTINGS, 'defaultTimerSettings returns a fresh object');
  eq(m.emptyTimerStore(), {
    version: 1,
    settings: { inspection: false, holdDelayMs: 300, hideTime: false, audioAlerts: true },
    activeSessionId: 'session-1',
    sessions: [{ id: 'session-1', name: 'Session 1', createdAt: 0, solves: [] }],
  }, 'empty timer store');

  // Sanitising a valid store preserves it.
  const valid = {
    version: 1,
    settings: { inspection: true, holdDelayMs: 500, hideTime: true, audioAlerts: false },
    activeSessionId: 'session-b',
    sessions: [
      { id: 'session-a', name: 'Warmup', createdAt: 1000, solves: [] },
      {
        id: 'session-b',
        name: 'Main',
        createdAt: 2000,
        solves: [{
          id: 'solve-1', timeMs: 12345, penalty: '+2', scramble: "R U R' U'", timestamp: 1700000000000, comment: 'PLL skip',
        }],
      },
    ],
  };
  eq(m.sanitizeTimerStore(valid), valid, 'valid store round-trips unchanged');

  // Defaults and clamps.
  for (const bad of [null, undefined, 'nope', 42, [], true]) {
    eq(m.sanitizeTimerStore(bad), m.emptyTimerStore(), `sanitize ${String(bad)}`);
  }
  const clamped = m.sanitizeTimerStore({
    settings: { inspection: 1, holdDelayMs: -12, hideTime: 0, audioAlerts: 'yes' },
  });
  eq(clamped.settings, { inspection: true, holdDelayMs: 0, hideTime: false, audioAlerts: true }, 'settings coerced and hold delay clamped low');
  eq(m.sanitizeTimerStore({ settings: { holdDelayMs: 99999 } }).settings.holdDelayMs, 550, 'hold delay clamped high');
  eq(m.sanitizeTimerStore({ settings: { holdDelayMs: 5 } }).settings.holdDelayMs, 5, 'short hold delay kept');
  eq(m.sanitizeTimerStore({ settings: { holdDelayMs: 550 } }).settings.holdDelayMs, 550, 'hold delay 550 kept');
  eq(m.sanitizeTimerStore({ settings: { holdDelayMs: 'fast' } }).settings.holdDelayMs, 300, 'invalid hold delay default');
  eq(m.sanitizeTimerStore({ settings: { holdDelayMs: 333.6 } }).settings.holdDelayMs, 334, 'hold delay rounded');

  // Sessions: junk dropped, duplicates renamed, active fallback, caps.
  const messySessions = m.sanitizeTimerStore({
    activeSessionId: 'missing',
    sessions: [
      null,
      'junk',
      [],
      { name: '  First   Session  ', createdAt: -5, solves: 'bad' },
      { id: 'dup', name: 'Dup One', solves: [] },
      { id: 'dup', name: 'Dup Two', solves: [] },
    ],
  });
  eq(messySessions.sessions.length, 3, 'junk sessions dropped');
  eq(messySessions.sessions[0].id, 'session-1', 'missing session id generated');
  eq(messySessions.sessions[0].name, 'First Session', 'session name whitespace collapsed');
  eq(messySessions.sessions[0].createdAt, 0, 'negative createdAt zeroed');
  eq(messySessions.sessions[0].solves, [], 'bad solves list becomes empty');
  eq(messySessions.sessions[1].id, 'dup', 'first duplicate id kept');
  eq(messySessions.sessions[2].id, 'session-3', 'duplicate session id regenerated');
  eq(messySessions.activeSessionId, 'session-1', 'missing active session falls back to first');

  const manySessions = m.sanitizeTimerStore({
    activeSessionId: 'session-25',
    sessions: Array.from({ length: 25 }, (_, i) => ({
      id: `session-${i + 1}`,
      name: `S${i + 1}`,
      solves: [],
    })),
  });
  eq(manySessions.sessions.length, 20, 'sessions capped at 20');
  eq(manySessions.sessions[0].id, 'session-6', 'oldest sessions dropped first');
  eq(manySessions.sessions[19].id, 'session-25', 'newest session kept');
  eq(manySessions.activeSessionId, 'session-25', 'valid active session kept after trim');

  // Solves: junk dropped, fields cleaned, caps.
  const messySolves = m.sanitizeTimerStore({
    sessions: [{
      id: 's1',
      name: 'S',
      solves: [
        null,
        { timeMs: 'abc' },
        { timeMs: -1 },
        { timeMs: 1234.4, penalty: 'weird', scramble: '  R   U  ', timestamp: '1700000000000.4', comment: '  a\r\nb  ' },
        { timeMs: 999999999999, timestamp: -1, id: 'huge' },
        { id: 'dup', timeMs: 1000 },
        { id: 'dup', timeMs: 2000 },
        { id: 'x'.repeat(100), timeMs: 5000, comment: 'c'.repeat(2000), scramble: 'R'.repeat(600) },
      ],
    }],
  });
  const solves = messySolves.sessions[0].solves;
  eq(solves.length, 4, 'junk and duplicate solves dropped');
  eq(solves[0], {
    id: 'solve-1700000000000-1234',
    timeMs: 1234,
    penalty: 'none',
    scramble: 'R U',
    timestamp: 1700000000000,
    comment: 'a\nb',
  }, 'solve fields cleaned and id generated');
  eq(solves[1], {
    id: 'huge', timeMs: 24 * 60 * 60 * 1000, penalty: 'none', scramble: '', timestamp: 0, comment: '',
  }, 'timeMs capped at 24h, bad timestamp zeroed');
  eq(solves[2].id, 'dup', 'first duplicate solve kept');
  eq(solves[3].id.length, 64, 'solve id length capped');
  eq(solves[3].comment.length, 1000, 'comment length capped');
  eq(solves[3].scramble.length, 400, 'scramble length capped');

  const overSolves = m.sanitizeTimerStore({
    sessions: [{
      id: 'big',
      solves: Array.from({ length: 2005 }, (_, i) => ({ id: `solve-${i}`, timeMs: (i + 1) * 1000 })),
    }],
  }).sessions[0].solves;
  eq(overSolves.length, 2000, 'solves capped at 2000');
  eq(overSolves[0].id, 'solve-5', 'oldest solves dropped');
  eq(overSolves[1999].id, 'solve-2004', 'newest solve kept');
  ok(overSolves.every((s) => s.penalty === 'none' && s.timestamp === 0 && s.comment === ''), 'solve defaults filled');

  // Browser localStorage fallback round-trip.
  {
    const ls = makeLocalStorage();
    setGlobal('window', undefined);
    setGlobal('localStorage', ls);
    const store = await fresh('src/core/storage.js', 'timer-local');
    eq(store.timerStoreHydrated(), false, 'not hydrated before load');
    const loaded = await store.loadTimerStore();
    eq(loaded, store.emptyTimerStore(), 'empty browser store');
    eq(store.timerStoreHydrated(), true, 'hydrated after browser load');
    const next = store.sanitizeTimerStore({
      activeSessionId: 'session-1',
      sessions: [{ id: 'session-1', name: 'Solo', solves: [{ id: 'a', timeMs: 9870, penalty: '+2' }] }],
    });
    eq(await store.saveTimerStore(next), { ok: true }, 'browser save ok');
    eq(JSON.parse(ls.map.get('cubesolver.timer.v1')).sessions[0].solves[0].penalty, '+2', 'browser save wrote fallback key');
    const again = await fresh('src/core/storage.js', 'timer-local-reload');
    const reloaded = await again.loadTimerStore();
    eq(reloaded.sessions[0].name, 'Solo', 'localStorage data reloaded');
    eq(reloaded.sessions[0].solves[0].timeMs, 9870, 'localStorage solve reloaded');
  }

  // Tauri bridge: existing timer.json is read and stale legacy key cleared.
  {
    const legacy = makeLocalStorage({ 'cubesolver.timer.v1': JSON.stringify({ sessions: [{ id: 'old', name: 'Old', solves: [] }] }) });
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: true, timer: valid }),
        saveTimerData: async (t) => { saves.push(t); return { ok: true }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-bridge-existing');
    const loaded = await store.loadTimerStore();
    eq(loaded, valid, 'userData timer data loaded over legacy');
    eq(store.timerStoreHydrated(), true, 'hydrated flag set');
    eq(legacy.map.has('cubesolver.timer.v1'), false, 'stale legacy timer key cleared');
    eq(saves.length, 0, 'no migration save when timer.json exists');
    const saved = await store.saveTimerStore({ ...valid, activeSessionId: 'session-a' });
    eq(saved, { ok: true }, 'bridge save ok');
    eq(saves.length, 1, 'bridge save called once');
    eq(saves[0].sessions.length, 2, 'saved payload sanitised and complete');
    eq((await store.loadTimerStore()).activeSessionId, 'session-a', 'cache reflects saved store');
  }

  // Tauri bridge: first run migrates legacy localStorage once.
  {
    const legacyStore = {
      settings: { inspection: true, holdDelayMs: 700 },
      sessions: [{ id: 'session-1', name: 'Migrated', solves: [{ id: 'm1', timeMs: 10000 }] }],
    };
    const legacy = makeLocalStorage({ 'cubesolver.timer.v1': JSON.stringify(legacyStore) });
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: false, timer: null }),
        saveTimerData: async (t) => { saves.push(t); return { ok: true }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-migrate');
    const loaded = await store.loadTimerStore();
    eq(loaded.sessions[0].name, 'Migrated', 'legacy timer migrated');
    eq(loaded.sessions[0].solves[0].timeMs, 10000, 'legacy solves migrated');
    eq(loaded.settings.inspection, true, 'legacy settings migrated');
    eq(saves.length, 1, 'migration saved through bridge once');
    eq(saves[0].sessions[0].name, 'Migrated', 'migration payload keeps data');
    eq(legacy.map.has('cubesolver.timer.v1'), false, 'legacy key removed after successful save');
  }

  // Failed migration save keeps the legacy key.
  {
    const legacy = makeLocalStorage({ 'cubesolver.timer.v1': JSON.stringify({ sessions: [{ id: 'session-1', name: 'Keep', solves: [] }] }) });
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: false, timer: null }),
        saveTimerData: async () => ({ ok: false, error: 'disk full' }),
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-migrate-fail');
    const loaded = await store.loadTimerStore();
    eq(loaded.sessions[0].name, 'Keep', 'legacy data still loaded when migration save fails');
    eq(legacy.map.has('cubesolver.timer.v1'), true, 'legacy key kept when migration save fails');
  }

  // Fresh bridge run with no file and no legacy data.
  {
    const legacy = makeLocalStorage();
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: false, timer: null }),
        saveTimerData: async (t) => { saves.push(t); return { ok: true }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-first-run');
    const loaded = await store.loadTimerStore();
    eq(loaded.sessions.length, 1, 'fresh run has one session');
    eq(loaded.sessions[0].name, 'Session 1', 'fresh default session name');
    eq(saves.length, 0, 'fresh run does not write until something changes');
  }

  // Hydration guard: a save waits for the in-flight load and persists afterwards.
  {
    let resolveLoad;
    const saves = [];
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadTimerData: () => new Promise((resolve) => { resolveLoad = resolve; }),
        saveTimerData: async (t) => { saves.push(t); return { ok: true }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-race');
    const loadP = store.loadTimerStore();
    const dirty = store.sanitizeTimerStore({
      sessions: [{ id: 'session-1', name: 'Race', solves: [{ id: 'r1', timeMs: 5000 }] }],
    });
    const saveP = store.saveTimerStore(dirty);
    await new Promise((r) => setTimeout(r, 5));
    eq(saves.length, 0, 'save waits for in-flight load');
    resolveLoad({ ok: true, exists: true, timer: store.emptyTimerStore() });
    eq(await saveP, { ok: true }, 'queued save completes after load');
    eq(saves.length, 1, 'save runs after load resolves');
    eq(saves[0].sessions[0].name, 'Race', 'queued save wrote new data');
    eq((await loadP).sessions[0].name, 'Session 1', 'initial load resolved with file contents');
    eq((await store.loadTimerStore()).sessions[0].name, 'Race', 'cache holds saved value after race');
    eq(await store.flushTimerStore(), true, 'flush resolves true');
  }

  // Failed load leaves the store unhydrated and refuses writes.
  {
    const saves = [];
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: false, error: 'EACCES' }),
        saveTimerData: async (t) => { saves.push(t); return { ok: true }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-load-fail');
    const loaded = await store.loadTimerStore();
    eq(loaded, store.emptyTimerStore(), 'failed load returns empty defaults');
    eq(store.timerStoreHydrated(), false, 'failed load does not mark hydrated');
    const res = await store.saveTimerStore(loaded);
    eq(res.ok, false, 'save refused until hydration succeeds');
    ok(res.error.includes('could not be loaded'), 'refusal explains hydration guard');
    eq(saves.length, 0, 'no bridge write while unhydrated');

    // A throw from IPC is also treated as a failed load.
    const store2 = await fresh('src/core/storage.js', 'timer-load-throw');
    globalThis.window.cubesolver.loadTimerData = async () => { throw new Error('ipc dead'); };
    const loaded2 = await store2.loadTimerStore();
    eq(loaded2.sessions.length, 1, 'thrown load still yields default session');
    eq(store2.timerStoreHydrated(), false, 'thrown load stays unhydrated');
  }

  // Failed save resolves to { ok: false, error } and does not throw.
  {
    const saved = [];
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: true, timer: null }),
        saveTimerData: async (t) => { saved.push(t); return { ok: false, error: 'disk full' }; },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-save-fail');
    await store.loadTimerStore();
    const res = await store.saveTimerStore(store.emptyTimerStore());
    eq(res, { ok: false, error: 'disk full' }, 'bridge save failure surfaces error');
    eq(saved.length, 1, 'bridge save was attempted');
    globalThis.window.cubesolver.saveTimerData = async () => { throw new Error('ipc gone'); };
    const res2 = await store.saveTimerStore(store.emptyTimerStore());
    eq(res2, { ok: false, error: 'ipc gone' }, 'thrown bridge save returns error');
    eq(await store.flushTimerStore(), true, 'flush still resolves after failed saves');
  }

  // Saves are serialised in order.
  {
    const order = [];
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadTimerData: async () => ({ ok: true, exists: true, timer: null }),
        saveTimerData: async (t) => {
          order.push(t.sessions[0].name);
          await new Promise((r) => setTimeout(r, 5));
          return { ok: true };
        },
      },
    });
    const store = await fresh('src/core/storage.js', 'timer-serial');
    await store.loadTimerStore();
    const mk = (name) => store.sanitizeTimerStore({ sessions: [{ id: 'session-1', name, solves: [] }] });
    const p1 = store.saveTimerStore(mk('one'));
    const p2 = store.saveTimerStore(mk('two'));
    const p3 = store.saveTimerStore(mk('three'));
    eq(await Promise.all([p1, p2, p3]), [{ ok: true }, { ok: true }, { ok: true }], 'all queued saves resolve');
    eq(order, ['one', 'two', 'three'], 'saves execute strictly in order');
  }
} finally {
  restoreGlobals();
}

// -------------------------------------------------------- scramble prefetch
{
  const idleQueue = [];
  const calls = [];
  let n = 0;
  const bridge = {
    nextScramble: async () => {
      n += 1;
      const value = `R U ${n}`;
      calls.push(value);
      return { ok: true, scramble: value };
    },
  };
  const prefetcher = createScramblePrefetcher({
    bridge: () => bridge,
    scheduleIdle: (fn) => { idleQueue.push(fn); },
  });
  prefetcher.schedule();
  eq(idleQueue.length, 1, 'schedule queues one idle prefetch');
  idleQueue.shift()();
  eq(prefetcher.pending, true, 'idle prefetch starts in the background');
  await new Promise((r) => setTimeout(r, 0));
  eq(calls, ['R U 1'], 'prefetch calls TNoodle once');
  eq(await prefetcher.next(), 'R U 1', 'next consumes the prefetched scramble');
  eq(calls, ['R U 1'], 'consuming cached scramble does not call TNoodle again');
  eq(idleQueue.length, 1, 'consumption schedules the next prefetch at idle');
  idleQueue.shift()();
  eq(await prefetcher.next(), 'R U 2', 'in-flight prefetch is reused by next()');
  eq(calls, ['R U 1', 'R U 2'], 'in-flight prefetch is not duplicated');
  eq(prefetcher.pending, false, 'consumed prefetch clears the slot');

  const noBridge = createScramblePrefetcher({ bridge: () => undefined, scheduleIdle: () => {} });
  let errMsg = '';
  try { await noBridge.next(); } catch (err) { errMsg = err.message; }
  ok(errMsg.includes('only available in the CubeSolver desktop app'), 'missing bridge explains desktop-only generation');

  let fail = true;
  const flaky = createScramblePrefetcher({
    bridge: () => ({
      nextScramble: async () => (fail ? { ok: false, error: 'java missing' } : { ok: true, scramble: 'F2 D' }),
    }),
    scheduleIdle: (fn) => { idleQueue.push(fn); },
  });
  flaky.schedule();
  idleQueue.shift()();
  await new Promise((r) => setTimeout(r, 0));
  fail = false;
  eq(await flaky.next(), 'F2 D', 'failed prefetch falls through when the next request retries');
}

// ------------------------------------------- auto-new scramble after solves
{
  eq(captureSolvedScramble(null, null), { scramble: '', rematch: null }, 'capture handles missing values');
  const rematch = { key: 'R U', scramble: 'R U', consumed: false };
  const captured = captureSolvedScramble('R U', rematch);
  eq(captured.scramble, 'R U', 'capture keeps the solved scramble');
  ok(captured.rematch === rematch, 'capture keeps rematch metadata');
  const solved = { id: 'now', timeMs: 9000, penalty: 'none', scramble: 'R U', timestamp: 1, comment: '' };
  ok(dejaVuRematchForSolve(solved, captured, true) === rematch, 'matching solve returns rematch');
  eq(dejaVuRematchForSolve(solved, captured, false), null, 'disabled throwback ignores rematch');
  eq(dejaVuRematchForSolve({ ...solved, scramble: 'F2 D' }, captured, true), null, 'next scramble does not match solved rematch');
  rematch.consumed = true;
  eq(dejaVuRematchForSolve(solved, captured, true), null, 'consumed rematch never opens twice');
  rematch.consumed = false;
  eq(dejaVuRematchForSolve(solved, { scramble: 'R U', rematch: null }, true), null, 'no rematch metadata means no card');
  eq(dejaVuRematchForSolve(null, captured, true), null, 'missing solve means no card');

  eq(shouldAutoAdvanceScramble({ autoNewScramble: true }), true, 'auto-new on advances after a save');
  eq(shouldAutoAdvanceScramble({ autoNewScramble: false }), false, 'auto-new off leaves scramble unchanged');
  eq(shouldAutoAdvanceScramble({ autoNewScramble: true, busy: true }), false, 'in-flight scramble is not replaced');
  eq(shouldAutoAdvanceScramble({ autoNewScramble: true, destroyed: true }), false, 'destroyed timer never advances');
  eq(shouldAutoAdvanceScramble(), false, 'missing options defaults to no advance');

  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8');
  const viewJs = read('src', 'features', 'timer', 'TimerView.js');
  const settingsJs = read('src', 'app', 'settings.js');
  const mainJs = read('src', 'app', 'main.js');
  const stopRun = viewJs.slice(viewJs.indexOf('_stopRun() {'), viewJs.indexOf('_cancelTimer() {'));
  ok(stopRun.includes('captureSolvedScramble(this.currentScramble, this.currentRematch)'), 'timer stop captures solved scramble and rematch');
  ok(stopRun.indexOf('_maybeShowDejaVuCard(solve, solved)') >= 0, 'DejaVu card is opened from captured solve context');
  ok(stopRun.indexOf('_maybeShowDejaVuCard(solve, solved)') < stopRun.indexOf('_maybeAutoNewScramble()'), 'DejaVu card is bound before next scramble loads');
  ok(stopRun.indexOf('_maybeAutoNewScramble()') >= 0, 'timer stop auto-loads the next scramble');
  const manualStart = viewJs.indexOf('_submitManual(e) {');
  const autoStart = viewJs.indexOf('_maybeAutoNewScramble() {');
  const manual = viewJs.slice(manualStart, autoStart);
  ok(manual.includes('captureSolvedScramble(this.currentScramble, this.currentRematch)'), 'manual entry captures solved scramble');
  ok(manual.indexOf('_maybeShowDejaVuCard(solve, solved)') < manual.indexOf('_maybeAutoNewScramble()'), 'manual entry keeps DejaVu ordering');
  const cancel = viewJs.slice(viewJs.indexOf('_cancelTimer() {'), viewJs.indexOf('_handleStagePointerDown('));
  ok(!cancel.includes('_maybeAutoNewScramble') && !cancel.includes('_newScramble'), 'Esc/cancel never changes the scramble');
  const auto = viewJs.slice(autoStart, viewJs.indexOf('_toggleTimerSettings(force)', autoStart));
  ok(auto.includes('shouldAutoAdvanceScramble') && auto.includes('this._newScramble()'), 'auto-new loads via _newScramble exactly once');
  ok(settingsJs.includes('data-pref="autoNewScramble"') || settingsJs.includes("switchField('autoNewScramble'"), 'Timer settings renders auto-new scramble toggle');
  ok(settingsJs.includes("path === 'autoNewScramble'"), 'readPreferencesForm maps auto-new scramble');
  ok(mainJs.includes('autoNewScramble: defaultPreferences().autoNewScramble'), 'Timer settings reset restores auto-new scramble default');
  ok(mainJs.includes('return scramblePrefetcher.next()'), 'auto-new uses the shared scramble prefetcher');
}

console.log(`timer tests passed (${checks} checks)`);
