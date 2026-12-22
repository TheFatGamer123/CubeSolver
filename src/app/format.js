// Small text/formatting helpers shared by the UI modules.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function fmtSec(sec, digits = 2) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '–';
  return `${sec.toFixed(digits)}s`;
}

export function fmtNum(value, digits = 1) {
  if (!Number.isFinite(value)) return '–';
  return value.toFixed(digits);
}

export function signed(value, digits = 2) {
  const s = Math.abs(value).toFixed(digits);
  return `${value < 0 ? '−' : '+'}${s}`;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function nextPaint() {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    // Hidden or occluded windows never fire animation frames, so fall back to
    // a timer instead of stalling whatever was waiting for the next paint.
    if (typeof requestAnimationFrame !== 'function' || document.visibilityState === 'hidden') {
      setTimeout(done, 0);
      return;
    }
    requestAnimationFrame(() => setTimeout(done, 0));
    setTimeout(done, 100);
  });
}

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function deepMerge(base, extra) {
  if (!extra || typeof extra !== 'object') return clone(base);
  const out = clone(base);
  for (const key of Object.keys(extra)) {
    const v = extra[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && out[key] && typeof out[key] === 'object' && !Array.isArray(out[key])) {
      out[key] = deepMerge(out[key], v);
    } else if (v !== undefined) {
      out[key] = Array.isArray(v) ? clone(v) : v;
    }
  }
  return out;
}

/** Restore nested settings paths like "cost.triggerBonus" or "recog.f2lBase". */
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}
