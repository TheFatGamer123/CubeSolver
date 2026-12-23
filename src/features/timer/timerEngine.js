// Pure speedcubing timer logic: state machine, result formatting, manual
// entry parsing, inspection penalties and WCA trimmed averages.
//
// Nothing in this module touches the DOM, storage or wall-clock timers. The
// engine receives monotonic performance.now() values (or an injected clock in
// tests), so elapsed time is always `stop - start` and never accumulated ticks.
import { Cube } from '../../core/cubeState.js';

export const TIMER_STATES = Object.freeze({
  IDLE: 'idle',
  INSPECTING: 'inspecting',
  HOLDING: 'holding',
  READY: 'ready',
  RUNNING: 'running',
  STOPPED: 'stopped',
});

export const DEFAULT_HOLD_DELAY_MS = 300;
export const MIN_HOLD_DELAY_MS = 0;
export const MAX_HOLD_DELAY_MS = 550;
export const INSPECTION_MS = 15000;
export const INSPECTION_DNF_MS = 17000;
export const INSPECTION_WARNINGS_MS = Object.freeze([8000, 12000]);
export const PLUS_TWO_PENALTY_MS = 2000;
export const MANUAL_MAX_MS = 24 * 60 * 60 * 1000;

function clampHoldDelay(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_HOLD_DELAY_MS;
  return Math.min(MAX_HOLD_DELAY_MS, Math.max(MIN_HOLD_DELAY_MS, Math.round(n)));
}

function normalizeDecimals(value) {
  return Number(value) === 3 ? 3 : 2;
}

function finiteNow(now) {
  const n = Number(now);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Timer state machine:
 *   idle -> holding -> ready -> running -> stopped  (inspection off)
 *   idle -> inspecting -> holding -> ready -> running -> stopped (inspection on)
 *
 * `press` starts holding (or inspection); the caller calls `tick` every frame
 * so holding matures to ready after holdDelayMs, then `release` starts the
 * run. `stop` records the run with any inspection penalty; `cancel` discards
 * an inspection or an in-progress solve and returns to the previous base state.
 */
export class TimerEngine {
  constructor(options = {}) {
    this.now = typeof options.now === 'function' ? options.now : () => performance.now();
    this._holdDelayMs = clampHoldDelay(options.holdDelayMs);
    this._inspection = Boolean(options.inspection);
    this.state = TIMER_STATES.IDLE;
    this.baseState = TIMER_STATES.IDLE;
    this.holdStart = null;
    this.holdOrigin = null; // 'base' | 'inspection'
    this.inspectionStart = null;
    this.runStart = null;
    this.runPenalty = 'none';
    this.lastResult = null;
  }

  get holdDelayMs() { return this._holdDelayMs; }
  get inspection() { return this._inspection; }

  /** Update live settings without losing the current idle/stopped display. */
  configure({ inspection, holdDelayMs } = {}) {
    if (inspection !== undefined) {
      const next = Boolean(inspection);
      if (next !== this._inspection) {
        this._inspection = next;
        if (!next && this.state === TIMER_STATES.INSPECTING) this.cancel();
      }
    }
    if (holdDelayMs !== undefined) this._holdDelayMs = clampHoldDelay(holdDelayMs);
    return this.state;
  }

  setClock(now) {
    if (typeof now === 'function') this.now = now;
  }

  /** Space keydown / pointerdown. Returns the resulting state. */
  press(now = this.now()) {
    const t = finiteNow(now);
    if (this.state === TIMER_STATES.IDLE || this.state === TIMER_STATES.STOPPED) {
      this.baseState = this.state;
      this.lastResult = null;
      if (this._inspection) {
        this.state = TIMER_STATES.INSPECTING;
        this.inspectionStart = t;
        this.holdStart = null;
        this.holdOrigin = null;
      } else {
        this.state = TIMER_STATES.HOLDING;
        this.holdStart = t;
        this.holdOrigin = 'base';
        this.inspectionStart = null;
      }
      return this.state;
    }
    if (this.state === TIMER_STATES.INSPECTING) {
      this.state = TIMER_STATES.HOLDING;
      this.holdStart = t;
      this.holdOrigin = 'inspection';
      return this.state;
    }
    return this.state;
  }

  /** Advance holding -> ready. Call from the animation-frame loop. */
  tick(now = this.now()) {
    if (this.state === TIMER_STATES.HOLDING && this.holdStart !== null) {
      if (finiteNow(now) - this.holdStart >= this._holdDelayMs) {
        this.state = TIMER_STATES.READY;
      }
    }
    return this.state;
  }

  /** Space keyup / pointerup. Starts running only when the hold completed. */
  release(now = this.now()) {
    const t = finiteNow(now);
    if (this.state === TIMER_STATES.READY) {
      let penalty = 'none';
      if (this.holdOrigin === 'inspection' && this.inspectionStart !== null) {
        penalty = inspectionPenalty(Math.max(0, t - this.inspectionStart));
      }
      this.runPenalty = penalty;
      this.inspectionStart = null;
      this.holdStart = null;
      this.holdOrigin = null;
      this.runStart = t;
      this.state = TIMER_STATES.RUNNING;
      this.lastResult = null;
      return { started: true, state: this.state };
    }
    if (this.state === TIMER_STATES.HOLDING) {
      this.holdStart = null;
      if (this.holdOrigin === 'inspection') {
        this.holdOrigin = null;
        this.state = TIMER_STATES.INSPECTING;
      } else {
        this.holdOrigin = null;
        this.state = this.baseState;
        this.inspectionStart = null;
      }
      return { started: false, state: this.state };
    }
    return { started: false, state: this.state };
  }

  /** Stop a running solve and return its raw time + inspection penalty. */
  stop(now = this.now()) {
    if (this.state !== TIMER_STATES.RUNNING) return null;
    const rawMs = Math.max(0, finiteNow(now) - (this.runStart ?? finiteNow(now)));
    const penalty = this.runPenalty;
    this.runStart = null;
    this.runPenalty = 'none';
    this.state = TIMER_STATES.STOPPED;
    this.baseState = TIMER_STATES.STOPPED;
    const result = { rawMs, timeMs: Math.round(rawMs), penalty };
    this.lastResult = result;
    return result;
  }

  /**
   * Cancel only the current hold/ready phase (window blur or pointer cancel):
   * returns to the base idle/stopped state, or back to inspection when the
   * hold was started during an inspection.
   */
  cancelHold() {
    if (this.state !== TIMER_STATES.HOLDING && this.state !== TIMER_STATES.READY) return this.state;
    const fromInspection = this.holdOrigin === 'inspection' && this.inspectionStart !== null;
    this.holdStart = null;
    this.holdOrigin = null;
    if (fromInspection) {
      this.state = TIMER_STATES.INSPECTING;
    } else {
      this.state = this.baseState === TIMER_STATES.STOPPED ? TIMER_STATES.STOPPED : TIMER_STATES.IDLE;
      this.inspectionStart = null;
    }
    return this.state;
  }

  /** Esc: discard an inspection, hold, ready state or in-progress solve. */
  cancel() {
    if (this.state === TIMER_STATES.IDLE) return this.state;
    const base = this.baseState;
    this.state = base === TIMER_STATES.STOPPED ? TIMER_STATES.STOPPED : TIMER_STATES.IDLE;
    this.baseState = this.state;
    this.holdStart = null;
    this.holdOrigin = null;
    this.inspectionStart = null;
    this.runStart = null;
    this.runPenalty = 'none';
    return this.state;
  }

  /** Raw elapsed run time in milliseconds (0 unless running). */
  elapsed(now = this.now()) {
    if (this.state !== TIMER_STATES.RUNNING || this.runStart === null) return 0;
    return Math.max(0, finiteNow(now) - this.runStart);
  }

  /** Holding progress 0..1 for the current press. */
  holdProgress(now = this.now()) {
    if (this.state !== TIMER_STATES.HOLDING || this.holdStart === null) return 0;
    return Math.max(0, Math.min(1, (finiteNow(now) - this.holdStart) / this._holdDelayMs));
  }

  /** Inspection countdown info while inspecting / holding / ready during inspection. */
  inspectionInfo(now = this.now()) {
    if (this.inspectionStart === null) return null;
    const active = this.state === TIMER_STATES.INSPECTING
      || (this.state === TIMER_STATES.HOLDING && this.holdOrigin === 'inspection')
      || (this.state === TIMER_STATES.READY && this.holdOrigin === 'inspection');
    if (!active) return null;
    const elapsedMs = Math.max(0, finiteNow(now) - this.inspectionStart);
    return {
      elapsedMs,
      remainingMs: Math.max(0, INSPECTION_MS - elapsedMs),
      penalty: inspectionPenalty(elapsedMs),
      clock: inspectionClock(elapsedMs),
    };
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/** Facelet string for a scramble, used by the Timer's 3D scramble preview. */
export function scrambleFacelets(scramble) {
  const cube = new Cube();
  const text = String(scramble ?? '').trim();
  if (text) {
    try {
      cube.applyAlg(text);
    } catch {
      return new Cube().toFacelets();
    }
  }
  return cube.toFacelets();
}

/**
 * Format milliseconds as `ss.cc` or `m:ss.cc` (hundredths truncated, matching
 * a speedcubing stopwatch readout so a run can never display faster than it
 * really was by rounding up past the next centisecond).
 */
export function formatTime(ms, decimals = 2) {
  const n = Number(ms);
  const safe = Number.isFinite(n) && n > 0 ? n : 0;
  const places = normalizeDecimals(decimals);
  const unit = places === 3 ? 1 : 10;
  const perSec = places === 3 ? 1000 : 100;
  const totalUnits = Math.floor(safe / unit + 1e-6);
  const frac = totalUnits % perSec;
  const totalSec = Math.floor(totalUnits / perSec);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  const fracText = String(frac).padStart(places, '0');
  if (min > 0) return `${min}:${String(sec).padStart(2, '0')}.${fracText}`;
  return `${sec}.${fracText}`;
}

/** Effective time in ms (with +2 applied) or null for a DNF. */
export function solveEffectiveMs(solve) {
  if (!solve || typeof solve !== 'object') return null;
  const timeMs = Number(solve.timeMs);
  if (!Number.isFinite(timeMs) || timeMs < 0) return null;
  if (solve.penalty === 'DNF') return null;
  return timeMs + (solve.penalty === '+2' ? PLUS_TWO_PENALTY_MS : 0);
}

/** Result string for a solve: `12.34`, `14.34+` (penalised time + marker) or `DNF`. */
export function formatSolveResult(solve, decimals = 2) {
  if (!solve || typeof solve !== 'object') return '—';
  if (solve.penalty === 'DNF') return 'DNF';
  const effective = solveEffectiveMs(solve);
  if (effective === null) return '—';
  return solve.penalty === '+2' ? `${formatTime(effective, decimals)}+` : formatTime(effective, decimals);
}

/** Display helper for stats values (number, 'DNF' or null/insufficient data). */
export function formatMetric(value, decimals = 2) {
  if (value === null || value === undefined) return '—';
  if (value === 'DNF') return 'DNF';
  if (typeof value === 'number' && Number.isFinite(value)) return formatTime(value, decimals);
  return '—';
}

/** WCA inspection penalty from elapsed inspection time. */
export function inspectionPenalty(elapsedMs) {
  const n = Number(elapsedMs);
  if (!Number.isFinite(n) || n <= 0) return 'none';
  if (n > INSPECTION_DNF_MS) return 'DNF';
  if (n >= INSPECTION_MS) return '+2';
  return 'none';
}

/** Big clock text during inspection: countdown 15..1, then +2 / DNF. */
export function inspectionClock(elapsedMs) {
  const n = Number.isFinite(Number(elapsedMs)) ? Math.max(0, Number(elapsedMs)) : 0;
  if (n > INSPECTION_DNF_MS) return 'DNF';
  if (n >= INSPECTION_MS) return '+2';
  return String(Math.max(0, Math.ceil((INSPECTION_MS - n) / 1000)));
}

/**
 * Parse manually entered times: `12.34`, `12.3`, `12`, `1:05.21`, `0:05.2`.
 * Minutes are optional; seconds must be < 60 when minutes are present.
 * Returns integer milliseconds or null when the text is not a valid time.
 */
export function parseManualTime(text) {
  const src = String(text ?? '').trim();
  if (!src) return null;
  let minutes = 0;
  let secondsText;
  let fracText = '';
  const withMin = /^(\d{1,4}):([0-5]?\d)(?:\.(\d{1,2}))?$/.exec(src);
  if (withMin) {
    minutes = Number(withMin[1]);
    secondsText = withMin[2];
    fracText = withMin[3] || '';
  } else {
    const plain = /^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(src);
    if (!plain) return null;
    secondsText = plain[1];
    fracText = plain[2] || '';
  }
  const seconds = Number(secondsText);
  const frac = Number(fracText.padEnd(2, '0') || '0');
  const totalMs = minutes * 60000 + seconds * 1000 + frac * 10;
  if (!Number.isFinite(totalMs) || totalMs <= 0 || totalMs > MANUAL_MAX_MS) return null;
  return totalMs;
}

// ---------------------------------------------------------------------------
// WCA averages and session statistics
// ---------------------------------------------------------------------------

/**
 * WCA trimmed average of the newest `count` solves. The best and worst
 * ceil(5% of count) results are dropped (none for count <= 3). One DNF counts
 * as the worst result and is consumed by the worst-drop slots; when there are
 * more DNFs than worst-drop slots the average is DNF. Returns:
 *   null   -> fewer than `count` solves
 *   'DNF'  -> not enough valid results
 *   number -> average in milliseconds
 */
export function trimmedAverage(solves, count) {
  const n = Math.round(Number(count));
  if (!Array.isArray(solves) || !Number.isFinite(n) || n <= 0 || solves.length < n) return null;
  const window = solves.slice(-n);
  const drop = n <= 3 ? 0 : Math.ceil(n * 0.05);
  const values = [];
  let dnf = 0;
  for (const solve of window) {
    const value = solveEffectiveMs(solve);
    if (value === null) dnf++;
    else values.push(value);
  }
  if (dnf > drop) return 'DNF';
  const lowDrop = drop - dnf;
  values.sort((a, b) => a - b);
  const remaining = values.slice(lowDrop, values.length - drop);
  if (!remaining.length) return 'DNF';
  let sum = 0;
  for (const value of remaining) sum += value;
  return sum / remaining.length;
}

/** Arithmetic mean of all provided solves; any DNF makes the mean DNF. */
export function meanOf(solves) {
  if (!Array.isArray(solves) || solves.length === 0) return null;
  let sum = 0;
  for (const solve of solves) {
    const value = solveEffectiveMs(solve);
    if (value === null) return 'DNF';
    sum += value;
  }
  return sum / solves.length;
}

/** Fastest single (effective time with +2), excluding DNFs. */
export function bestSingle(solves) {
  if (!Array.isArray(solves) || solves.length === 0) return null;
  let best = null;
  for (const solve of solves) {
    const value = solveEffectiveMs(solve);
    if (value === null) continue;
    if (best === null || value < best) best = value;
  }
  return best === null ? 'DNF' : best;
}

/**
 * Best trimmed average of size `count` across every contiguous window in the
 * session. Returns null when there are too few solves, 'DNF' when every window
 * is a DNF average, or the best average in milliseconds.
 */
export function bestAverage(solves, count) {
  const n = Math.round(Number(count));
  if (!Array.isArray(solves) || !Number.isFinite(n) || n <= 0 || solves.length < n) return null;
  let best = null;
  let sawWindow = false;
  for (let end = n; end <= solves.length; end++) {
    const avg = trimmedAverage(solves.slice(end - n, end), n);
    if (avg === null) continue;
    sawWindow = true;
    if (avg === 'DNF') continue;
    if (best === null || avg < best) best = avg;
  }
  if (best !== null) return best;
  return sawWindow ? 'DNF' : null;
}

/**
 * Rolling session trend for the StatsPanel sparkline. With at least `count`
 * solves it returns the trimmed average ending at each solve; before that it
 * falls back to raw single results so a new session still shows progress.
 * Points are oldest -> newest and capped to the newest `maxPoints`.
 */
export function trendSeries(solves, count = 5, maxPoints = 40) {
  const list = Array.isArray(solves) ? solves : [];
  const n = Math.round(Number(count));
  const limit = Math.max(2, Math.round(Number(maxPoints)) || 40);
  if (!list.length || !Number.isFinite(n) || n <= 0) {
    return { mode: 'none', window: n > 0 ? n : 0, points: [] };
  }
  if (list.length < n) {
    const start = Math.max(0, list.length - limit);
    return {
      mode: 'single',
      window: 1,
      points: list.slice(start).map((solve, i) => {
        const value = solveEffectiveMs(solve);
        return { index: start + i, value: value === null ? 'DNF' : value };
      }),
    };
  }
  const points = [];
  for (let end = n; end <= list.length; end++) {
    points.push({ index: end - 1, value: trimmedAverage(list.slice(end - n, end), n) });
  }
  return { mode: 'average', window: n, points: points.slice(-limit) };
}

/**
 * All stats shown by StatsPanel. Each row has `{ now, best }`; `mean.best` is
 * null because a session mean is a single whole-session value rather than a
 * rolling window.
 */
export function computeStats(solves) {
  const list = Array.isArray(solves) ? solves : [];
  const count = list.length;
  const last = count ? list[count - 1] : null;
  const singleNow = count === 0 ? null : (solveEffectiveMs(last) === null ? 'DNF' : solveEffectiveMs(last));
  const singleBest = bestSingle(list);
  const meanNow = meanOf(list);
  const row = (n) => ({ now: trimmedAverage(list, n), best: bestAverage(list, n) });
  return {
    count,
    single: { now: singleNow, best: singleBest },
    mo3: row(3),
    ao5: row(5),
    ao12: row(12),
    ao50: row(50),
    ao100: row(100),
    mean: { now: meanNow, best: null },
  };
}
