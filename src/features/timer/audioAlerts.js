// Small Web Audio helper for Timer inspection warnings.
//
// Sounds are synthesised (no bundled audio files): a two-beep call at 8 s and
// a three-beep call at 12 s of WCA inspection. Every call is best-effort: a
// missing/blocked AudioContext must never interfere with timing, so all errors
// are swallowed and the helper can be safely constructed in tests or browsers
// without audio support.

export function createAudioAlerts() {
  let context = null;
  let failed = false;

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

  /** Call from a user gesture (Space keydown / pointerdown) to unlock audio. */
  function unlock() {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch (err) { /* audio is optional */ }
  }

  function beep(ctx, frequency, startOffset, duration) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + startOffset;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, t0);
    // Short soft envelope so the call is audible without a harsh click.
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /**
   * Play the inspection warning for the given elapsed seconds (8 or 12).
   * 8 s -> two mid beeps; 12 s -> three higher beeps.
   */
  function warn(seconds) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
      const isTwelve = Number(seconds) >= 12;
      const freq = isTwelve ? 1040 : 820;
      const count = isTwelve ? 3 : 2;
      for (let i = 0; i < count; i++) {
        beep(ctx, freq, i * 0.16, 0.09);
      }
    } catch (err) { /* audio is optional */ }
  }

  function destroy() {
    try { context?.close?.(); } catch (err) { /* ignore */ }
    context = null;
  }

  return { unlock, warn, destroy };
}
