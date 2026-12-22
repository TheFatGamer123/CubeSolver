// Small Web Audio helper for Timer sounds.
//
// Sounds are synthesised (no bundled audio files): inspection warnings
// (two beeps at 8 s, three higher beeps at 12 s), a subtle start click and a
// short PB chime. Every call is best-effort: a missing/blocked AudioContext
// must never interfere with timing, so all errors are swallowed and the helper
// can be safely constructed in tests or browsers without audio support.

export const AUDIO_SOUNDS = Object.freeze(['warn8', 'warn12', 'click', 'pb']);

export function createAudioAlerts() {
  let context = null;
  let failed = false;
  let volume = 1;

  function setVolume(percent) {
    const n = Number(percent);
    if (!Number.isFinite(n)) return;
    volume = Math.max(0, Math.min(1, n / 100));
  }

  function ensureContext() {
    if (failed) return null;
    if (context) return context;
    try {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) {
        failed = true;
        return null;
      }
      context = new Ctor();
      return context;
    } catch (err) {
      failed = true;
      return null;
    }
  }

  function resume(ctx) {
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      const res = ctx.resume();
      if (res && typeof res.catch === 'function') res.catch(() => {});
    }
  }

  /** Call from a user gesture (Space keydown / pointerdown) to unlock audio. */
  function unlock() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      resume(ctx);
    } catch (err) { /* audio is optional */ }
  }

  function beep(ctx, { frequency, startOffset = 0, duration = 0.09, type = 'sine', peak = 0.16 }) {
    const level = peak * volume;
    if (level <= 0) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + startOffset;
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t0);
    // Short soft envelope so the call is audible without a harsh click.
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function withContext(fn) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      resume(ctx);
      fn(ctx);
    } catch (err) { /* audio is optional */ }
  }

  /**
   * Play the inspection warning for the given elapsed seconds (8 or 12).
   * 8 s -> two mid beeps; 12 s -> three higher beeps.
   */
  function warn(seconds) {
    withContext((ctx) => {
      const isTwelve = Number(seconds) >= 12;
      const freq = isTwelve ? 1040 : 820;
      const count = isTwelve ? 3 : 2;
      for (let i = 0; i < count; i++) {
        beep(ctx, { frequency: freq, startOffset: i * 0.16, duration: 0.09 });
      }
    });
  }

  /** A very soft tick when a run starts. */
  function click() {
    withContext((ctx) => {
      beep(ctx, { frequency: 660, startOffset: 0, duration: 0.035, type: 'triangle', peak: 0.065 });
    });
  }

  /** Short two-note rising chime for a new personal best. */
  function pbChime() {
    withContext((ctx) => {
      beep(ctx, { frequency: 880, startOffset: 0, duration: 0.16, peak: 0.14 });
      beep(ctx, { frequency: 1318.5, startOffset: 0.13, duration: 0.28, peak: 0.15 });
    });
  }

  /** Test one sound from the Audio settings tab. */
  function test(kind) {
    switch (kind) {
      case 'warn8': warn(8); return true;
      case 'warn12': warn(12); return true;
      case 'click': click(); return true;
      case 'pb': pbChime(); return true;
      default: return false;
    }
  }

  function destroy() {
    try { context?.close?.(); } catch (err) { /* ignore */ }
    context = null;
  }

  return { unlock, warn, click, pbChime, test, setVolume, getVolume: () => volume, destroy };
}
