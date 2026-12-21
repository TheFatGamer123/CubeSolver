// Small shared helpers for the algorithm library UI.

export function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function blurOnPointer(e, el) {
  if (e && e.detail > 0 && el && typeof el.blur === 'function') el.blur();
}

export function caseKey(stage, id) {
  return `${stage}:${id}`;
}
