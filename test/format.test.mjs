// Verifies shared formatting helpers and that nextPaint can never stall in a
// hidden or occluded window where animation frames are suspended.
import { nextPaint, getPath, setPath, deepMerge, fmtSec, signed } from '../src/app/format.js';

let checks = 0;
function eq(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
  checks++;
}
function ok(value, label) {
  if (!value) throw new Error(label);
  checks++;
}

const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const savedRaf = globalThis.requestAnimationFrame;
try {
  // 1. Hidden window: skip rAF entirely and resolve on a timer.
  let rafCalled = 0;
  globalThis.document = { visibilityState: 'hidden' };
  globalThis.requestAnimationFrame = () => { rafCalled++; return 1; };
  let start = Date.now();
  await nextPaint();
  eq(rafCalled, 0, 'hidden nextPaint does not wait for requestAnimationFrame');
  ok(Date.now() - start < 500, 'hidden nextPaint resolves promptly');

  // 2. Visible window: resolve once the animation frame callback runs.
  globalThis.document = { visibilityState: 'visible' };
  globalThis.requestAnimationFrame = (cb) => { rafCalled++; cb(0); return 1; };
  start = Date.now();
  await nextPaint();
  eq(rafCalled, 1, 'visible nextPaint uses requestAnimationFrame');
  ok(Date.now() - start < 500, 'visible nextPaint resolves after the frame callback');

  // 3. Visible according to the DOM, but frames never arrive (occluded):
  //    the fallback timer still resolves instead of hanging forever.
  globalThis.requestAnimationFrame = () => { rafCalled++; return 1; };
  start = Date.now();
  await nextPaint();
  const elapsed = Date.now() - start;
  ok(elapsed >= 50 && elapsed < 5000, `stalled rAF falls back to timer (${elapsed}ms)`);
  eq(rafCalled, 2, 'fallback path still requested a frame first');
} finally {
  if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
  else delete globalThis.document;
  if (savedRaf === undefined) delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame = savedRaf;
}

// Nested path helpers and small formatters.
const obj = {};
setPath(obj, 'cost.triggerBonus', 12);
eq(getPath(obj, 'cost.triggerBonus'), 12, 'getPath/setPath round-trip');
eq(getPath(obj, 'missing.deep'), undefined, 'getPath missing path is undefined');
const merged = deepMerge({ a: 1, nested: { x: 1, y: 2 } }, { nested: { y: 3 } });
eq(merged.nested.x, 1, 'deepMerge keeps untouched nested keys');
eq(merged.nested.y, 3, 'deepMerge overrides nested keys');
eq(fmtSec(12.345, 3), '12.345s', 'fmtSec digits');
eq(fmtSec(null), '–', 'fmtSec null');
eq(signed(-1.5), '−1.50', 'signed negative');

console.log(`format: ${checks} checks passed`);
