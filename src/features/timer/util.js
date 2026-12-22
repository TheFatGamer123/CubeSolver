// Small DOM helpers shared by the Timer feature components.

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

// Only blur clicks performed with a pointer (keyboard activation keeps focus
// visible and does not leave focus stuck on a mouse-clicked button).
export function blurOnPointer(e, el) {
  if (e && e.detail > 0 && el && typeof el.blur === 'function') el.blur();
}

let idCounter = 0;

export function makeId(prefix = 'id') {
  idCounter = (idCounter + 1) % 1000000;
  let randomPart;
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      randomPart = crypto.randomUUID().slice(0, 8);
    }
  } catch { /* fall back below */ }
  if (!randomPart) randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${randomPart}`;
}

// Matches the renderer's animate(1) / prefers-reduced-motion handling so
// scripted enter/exit timers in the feature views can be skipped too.
export function prefersReducedMotion() {
  try {
    if (document.documentElement.classList.contains('reduce-motion')) return true;
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function formatTimestamp(timestamp) {
  const n = Number(timestamp);
  if (!Number.isFinite(n) || n <= 0) return 'No date recorded';
  const date = new Date(n);
  if (Number.isNaN(date.getTime())) return 'No date recorded';
  try {
    return date.toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    return date.toISOString();
  }
}
