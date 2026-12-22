// Single-slot prefetch cache for TNoodle scrambles. Keeps one scramble
// generated ahead of time at idle so the next Generate / New scramble click
// resolves immediately instead of paying the JVM spawn + first response.

const BRIDGE_ERROR = 'TNoodle scramble generation is only available in the CubeSolver desktop app. Type a scramble and press Solve.';

function defaultBridge() {
  return typeof window !== 'undefined' ? window.cubesolver : undefined;
}

function defaultScheduleIdle(fn, timeout) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout });
  } else {
    setTimeout(fn, 350);
  }
}

export function createScramblePrefetcher(options = {}) {
  const getBridge = typeof options.bridge === 'function' ? options.bridge : defaultBridge;
  const scheduleIdle = typeof options.scheduleIdle === 'function' ? options.scheduleIdle : defaultScheduleIdle;
  const idleTimeout = Number(options.idleTimeout) > 0 ? Number(options.idleTimeout) : 2500;
  let slot = null;
  let idleScheduled = false;
  let liveFetches = 0;

  function available() {
    const bridge = getBridge();
    return Boolean(bridge && typeof bridge.nextScramble === 'function');
  }

  async function callBridge() {
    const bridge = getBridge();
    if (!bridge || typeof bridge.nextScramble !== 'function') throw new Error(BRIDGE_ERROR);
    liveFetches += 1;
    try {
      const res = await bridge.nextScramble();
      if (!res || !res.ok || !res.scramble) {
        throw new Error(res && res.error ? res.error : 'TNoodle could not generate a scramble.');
      }
      return String(res.scramble).trim();
    } finally {
      liveFetches -= 1;
    }
  }

  function startSlot() {
    const ref = {};
    ref.promise = callBridge().catch((err) => {
      if (slot === ref) slot = null;
      throw err;
    });
    // Background prefetches are best-effort and must never surface as
    // unhandled rejections; a real request still sees the error.
    ref.promise.catch(() => {});
    slot = ref;
    return ref;
  }

  function schedule() {
    if (slot || idleScheduled || liveFetches > 0 || !available()) return;
    idleScheduled = true;
    scheduleIdle(() => {
      idleScheduled = false;
      if (slot || liveFetches > 0 || !available()) return;
      startSlot();
    }, idleTimeout);
  }

  async function next() {
    let current = slot;
    if (!current) {
      if (!available()) throw new Error(BRIDGE_ERROR);
      current = startSlot();
    }
    slot = null;
    const text = await current.promise;
    schedule();
    return text;
  }

  return {
    next,
    schedule,
    get pending() { return Boolean(slot); },
  };
}
