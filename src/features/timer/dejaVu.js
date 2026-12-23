// Timer-only "Déjà vu" rematches: once enough solve history exists, the Timer
// occasionally brings back one of the user's own scrambles that was first
// attempted at least two weeks ago, then compares the new attempt with that
// first attempt. Pure helpers (injected clock and RNG) keep selection, gating
// and comparison deterministic in tests; no Solver or Trainer code uses this.
import { formatTime, solveEffectiveMs } from './timerEngine.js';

export const DEJA_VU_MIN_AGE_DAYS = 14;
export const DEJA_VU_MIN_AGE_MS = DEJA_VU_MIN_AGE_DAYS * 24 * 60 * 60 * 1000;
export const DEJA_VU_MIN_HISTORY = 20;
export const DEJA_VU_RATE = 1 / 25; // about 1 in 25 new Timer scrambles
export const DEJA_VU_COOLDOWN_SCRAMBLES = 6;

export function normalizeScramble(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function resolveRng(rng) {
  return typeof rng === 'function' ? rng : Math.random;
}

function nextUnit(rng) {
  const raw = Number(resolveRng(rng)());
  if (!Number.isFinite(raw)) return 0;
  // Clamp to [0, 1) so a test stub returning 1 still picks a valid index.
  return Math.min(1 - Number.EPSILON, Math.max(0, raw));
}

function snapshotSolve(solve) {
  const timeMs = Number(solve?.timeMs);
  const timestamp = Number(solve?.timestamp);
  return {
    id: String(solve?.id ?? ''),
    timeMs: Number.isFinite(timeMs) ? timeMs : 0,
    penalty: solve?.penalty === '+2' || solve?.penalty === 'DNF' ? solve.penalty : 'none',
    scramble: normalizeScramble(solve?.scramble),
    timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0,
  };
}

/** Flatten every recorded solve across sessions, preserving order. */
function collectEntries(store) {
  const sessions = Array.isArray(store?.sessions) ? store.sessions : [];
  const entries = [];
  let historyCount = 0;
  for (let si = 0; si < sessions.length; si++) {
    const session = sessions[si];
    const solves = Array.isArray(session?.solves) ? session.solves : [];
    for (let index = 0; index < solves.length; index++) {
      const solve = solves[index];
      if (!solve || typeof solve !== 'object') continue;
      historyCount++;
      const scramble = normalizeScramble(solve.scramble);
      if (!scramble) continue;
      const rawStamp = Number(solve.timestamp);
      const timestamp = Number.isFinite(rawStamp) && rawStamp > 0 ? rawStamp : 0;
      entries.push({
        solve,
        scramble,
        timestamp,
        sessionId: String(session?.id ?? ''),
        order: entries.length,
      });
    }
  }
  return { entries, historyCount };
}

/**
 * Find the unique old scrambles eligible for a rematch. A scramble qualifies
 * when its earliest dated attempt (the first attempt) is at least two weeks
 * old. Returns `{ historyCount, candidates }` sorted by first-attempt date.
 */
export function dejaVuHistory(store, now = Date.now()) {
  const { entries, historyCount } = collectEntries(store);
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const byKey = new Map();
  for (const entry of entries) {
    const stamp = entry.timestamp;
    const prev = byKey.get(entry.scramble);
    if (!prev) {
      byKey.set(entry.scramble, {
        scramble: entry.scramble,
        firstAttempt: entry.solve,
        firstTimestamp: stamp,
        firstOrder: entry.order,
      });
    } else if (
      stamp > 0
      && (prev.firstTimestamp === 0 || stamp < prev.firstTimestamp
        || (stamp === prev.firstTimestamp && entry.order < prev.firstOrder))
    ) {
      byKey.set(entry.scramble, {
        scramble: entry.scramble,
        firstAttempt: entry.solve,
        firstTimestamp: stamp,
        firstOrder: entry.order,
      });
    }
  }
  const candidates = [];
  for (const item of byKey.values()) {
    if (!(item.firstTimestamp > 0)) continue;
    const ageMs = nowMs - item.firstTimestamp;
    if (ageMs < DEJA_VU_MIN_AGE_MS) continue;
    candidates.push({
      key: item.scramble,
      scramble: item.scramble,
      firstAttempt: snapshotSolve(item.firstAttempt),
      ageMs,
    });
  }
  candidates.sort((a, b) => (a.firstAttempt.timestamp - b.firstAttempt.timestamp)
    || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { historyCount, candidates };
}

/** True for roughly 1 in 25 rolls. Consumes exactly one RNG value. */
export function rollDejaVu(rng = Math.random) {
  const value = Number(resolveRng(rng)());
  return Number.isFinite(value) && value >= 0 && value < DEJA_VU_RATE;
}

/**
 * Roll for a Déjà vu rematch. Returns null until enough history exists (at
 * least 20 recorded solves and an eligible scramble), during cooldown, or on a
 * missed roll (no RNG consumed before eligibility passes). On a hit consumes
 * a second RNG value to pick one eligible scramble, preferring candidates not
 * in `options.exclude` when at least one remains.
 */
export function maybeDejaVuScramble(store, now = Date.now(), rng = Math.random, options = {}) {
  const cooldown = Number(options?.cooldownRemaining);
  if (Number.isFinite(cooldown) && cooldown > 0) return null;
  const { historyCount, candidates } = dejaVuHistory(store, now);
  if (historyCount < DEJA_VU_MIN_HISTORY || !candidates.length) return null;
  if (!rollDejaVu(rng)) return null;
  const exclude = new Set();
  if (options?.exclude) {
    const raw = options.exclude instanceof Set
      ? Array.from(options.exclude)
      : Array.isArray(options.exclude) ? options.exclude : [];
    for (const value of raw) {
      const key = normalizeScramble(value);
      if (key) exclude.add(key);
    }
  }
  let pool = exclude.size ? candidates.filter((c) => !exclude.has(c.key)) : candidates;
  if (!pool.length) pool = candidates;
  const random = resolveRng(rng);
  const index = Math.min(pool.length - 1, Math.floor(nextUnit(random) * pool.length));
  const chosen = pool[index];
  return {
    key: chosen.key,
    scramble: chosen.scramble,
    firstAttempt: { ...chosen.firstAttempt },
    ageMs: chosen.ageMs,
    historyCount,
  };
}

/**
 * Earliest recorded attempt for a scramble across every session, excluding
 * `options.excludeSolveId` (used to keep the just-finished attempt out of its
 * own comparison). Falls back to `options.fallbackFirstAttempt` when that
 * solve was deleted from history after the rematch started.
 */
export function findFirstAttempt(store, scramble, options = {}) {
  const key = normalizeScramble(scramble);
  if (!key) return null;
  const excludeId = options.excludeSolveId ? String(options.excludeSolveId) : '';
  const { entries } = collectEntries(store);
  let best = null;
  for (const entry of entries) {
    if (entry.scramble !== key) continue;
    if (excludeId && String(entry.solve.id ?? '') === excludeId) continue;
    if (!best) {
      best = entry;
      continue;
    }
    const bestStamp = best.timestamp;
    if (entry.timestamp > 0 && (bestStamp === 0 || entry.timestamp < bestStamp
      || (entry.timestamp === bestStamp && entry.order < best.order))) {
      best = entry;
    }
  }
  if (best) return snapshotSolve(best.solve);
  const fallback = options.fallbackFirstAttempt;
  if (fallback && normalizeScramble(fallback.scramble) === key) return snapshotSolve(fallback);
  return null;
}

/**
 * Compare the just-finished solve with the first recorded attempt of the same
 * scramble. `deltaMs` is negative when the new attempt was faster and null
 * when either side is a DNF (outcome `'unrated'`). Returns null when there is
 * no scramble or no earlier matching attempt.
 */
export function buildDejaVuComparison(currentSolve, store, options = {}) {
  if (!currentSolve || typeof currentSolve !== 'object') return null;
  const scramble = normalizeScramble(currentSolve.scramble);
  if (!scramble) return null;
  const firstAttempt = findFirstAttempt(store, scramble, {
    excludeSolveId: currentSolve.id,
    fallbackFirstAttempt: options.fallbackFirstAttempt,
  });
  if (!firstAttempt) return null;
  const currentMs = solveEffectiveMs(currentSolve);
  const firstMs = solveEffectiveMs(firstAttempt);
  const comparable = currentMs !== null && firstMs !== null;
  const deltaMs = comparable ? currentMs - firstMs : null;
  const outcome = !comparable ? 'unrated' : deltaMs < 0 ? 'faster' : deltaMs > 0 ? 'slower' : 'same';
  return {
    scramble,
    currentSolve: snapshotSolve(currentSolve),
    firstAttempt,
    currentMs,
    firstMs,
    deltaMs,
    outcome,
  };
}

/** Human delta label, e.g. "1.23s faster", "0.45s slower" or "Same time". */
export function formatDejaVuDelta(deltaMs, decimals = 2) {
  if (deltaMs === null || deltaMs === undefined) return 'No time comparison';
  const value = Number(deltaMs);
  if (!Number.isFinite(value)) return 'No time comparison';
  if (Math.abs(value) < 1e-6) return 'Same time';
  const places = Number(decimals) === 3 ? 3 : 2;
  const abs = formatTime(Math.abs(value), places);
  const unit = abs.includes(':') ? '' : 's';
  return `${abs}${unit} ${value < 0 ? 'faster' : 'slower'}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Relative age plus short date, e.g. "21 days ago · Dec 2, 2026". */
export function formatDejaVuFirstDate(timestamp, now = Date.now()) {
  const stamp = Number(timestamp);
  if (!Number.isFinite(stamp) || stamp <= 0) return 'No date recorded';
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return 'No date recorded';
  const nowMs = Number(now);
  const reference = Number.isFinite(nowMs) ? nowMs : Date.now();
  const days = Math.max(0, Math.floor((reference - stamp) / DAY_MS));
  const relative = days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  let shortDate;
  try {
    shortDate = date.toLocaleDateString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  } catch {
    shortDate = date.toISOString().slice(0, 10);
  }
  return `${relative} · ${shortDate}`;
}

/** Relative percentage change from the first attempt, e.g. "−20.8%" or "+10.4%". */
export function formatDejaVuPercent(currentMs, firstMs) {
  if (currentMs === null || currentMs === undefined
    || firstMs === null || firstMs === undefined) return '';
  const current = Number(currentMs);
  const first = Number(firstMs);
  if (!Number.isFinite(current) || !Number.isFinite(first) || first <= 0) return '';
  const pct = ((current - first) / first) * 100;
  const rounded = Math.abs(pct).toFixed(1);
  if (rounded === '0.0') return '0.0%';
  return `${pct < 0 ? '−' : '+'}${rounded}%`;
}

/** Card-ready effective time and penalty flags for one attempt. */
export function formatDejaVuAttempt(solve, decimals = 2) {
  if (!solve || typeof solve !== 'object') {
    return { text: '—', dnf: false, plus2: false, penalty: 'none' };
  }
  if (solve.penalty === 'DNF') {
    return { text: 'DNF', dnf: true, plus2: false, penalty: 'DNF' };
  }
  const effective = solveEffectiveMs(solve);
  if (effective === null) {
    return { text: '—', dnf: false, plus2: false, penalty: 'none' };
  }
  const plus2 = solve.penalty === '+2';
  const places = Number(decimals) === 3 ? 3 : 2;
  return {
    text: formatTime(effective, places),
    dnf: false,
    plus2,
    penalty: plus2 ? '+2' : 'none',
  };
}

/** Card headline covering faster/slower/same and DNF cases. */
export function formatDejaVuHeadline(comparison, decimals = 2) {
  if (!comparison || typeof comparison !== 'object') return '';
  if (comparison.outcome === 'faster' || comparison.outcome === 'slower') {
    return formatDejaVuDelta(comparison.deltaMs, decimals);
  }
  if (comparison.outcome === 'same') return 'Same time';
  const currentDnf = comparison.currentSolve?.penalty === 'DNF';
  const firstDnf = comparison.firstAttempt?.penalty === 'DNF';
  if (currentDnf && firstDnf) return 'Both attempts were DNF';
  if (currentDnf) return 'DNF this time';
  if (firstDnf) return 'First attempt was DNF';
  return 'No time comparison';
}
