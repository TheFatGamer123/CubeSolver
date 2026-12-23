// Preferences, Settings Appearance controls and OLL/PLL hover-preview helpers.
// Run: node test/preferences.test.mjs
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFERENCES, defaultPreferences, sanitizePreferences,
} from '../src/core/preferences.js';
import { LIBRARY_STAGE_BY_KEY, primaryAlgorithm } from '../src/features/algorithms/data/index.js';
import { CaseCard } from '../src/components/CaseCard.js';
import {
  hoverPreviewFooter, pointerTiltFromRect,
} from '../src/features/algorithms/CaseHoverPreview.js';
import {
  defaultSettings, renderSettingsForm, readPreferencesForm,
} from '../src/app/settings.js';

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}

const OLL27 = LIBRARY_STAGE_BY_KEY.oll.cases.find((c) => c.id === 'OLL 27');
const AA = LIBRARY_STAGE_BY_KEY.pll.cases.find((c) => c.id === 'Aa');

// ------------------------------------------------------------ pure defaults
{
  const d = defaultPreferences();
  eq(d, { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'default preferences');
  ok(d !== defaultPreferences(), 'defaultPreferences returns a fresh object');
  d.libraryPreview.enabled = false;
  eq(defaultPreferences().libraryPreview.enabled, true, 'mutating one default does not affect the next');
  eq(DEFAULT_PREFERENCES.libraryPreview.enabled, true, 'default constant stays on');
  eq(DEFAULT_PREFERENCES.libraryPreview.motion, 'tilt', 'default motion is cursor tilt');

  for (const bad of [null, undefined, 'nope', 42, [], true]) {
    eq(sanitizePreferences(bad), { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, `sanitize ${String(bad)}`);
  }
  eq(sanitizePreferences({ libraryPreview: null, reduceMotion: 'yes' }), { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'invalid nested values fall back');
  eq(
    sanitizePreferences({ libraryPreview: { enabled: false, motion: 'static' }, reduceMotion: true }),
    { version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false },
    'valid preferences round-trip',
  );
  eq(
    sanitizePreferences({ version: 1, libraryPreview: { enabled: false, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false }),
    { version: 1, libraryPreview: { enabled: false, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false },
    'cursor tilt round-trips',
  );
  eq(sanitizePreferences({ libraryPreview: { enabled: 0, motion: 'spin' } }), { version: 1, libraryPreview: { enabled: false, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'enabled coerces, bad motion resets tilt');
  eq(sanitizePreferences({ libraryPreview: { enabled: 'yes', motion: 'STATIC' } }), { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'motion is case-sensitive enum');
  // Legacy saved values: the old autonomous 'rotate' sway migrates to cursor tilt.
  eq(
    sanitizePreferences({ libraryPreview: { enabled: true, motion: 'rotate' }, reduceMotion: false }),
    { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false },
    'legacy rotate motion migrates to cursor tilt',
  );
  eq(DEFAULT_PREFERENCES.cubeStyle, 'stickered', 'default cube style is stickered');
  eq(sanitizePreferences({ cubeStyle: 'stickerless' }).cubeStyle, 'stickerless', 'stickerless cube style round-trips');
  eq(sanitizePreferences({ cubeStyle: 'STICKERLESS' }).cubeStyle, 'stickered', 'cube style is a case-sensitive enum');
  eq(sanitizePreferences({ cubeStyle: 'glass' }).cubeStyle, 'stickered', 'unknown cube style falls back to stickered');
  eq(sanitizePreferences({ cubeStyle: null }).cubeStyle, 'stickered', 'null cube style falls back to stickered');
  eq(sanitizePreferences({ throwbackScrambles: true }).throwbackScrambles, true, 'throwback preference round-trips when on');
  eq(sanitizePreferences({ throwbackScrambles: 'yes' }).throwbackScrambles, false, 'throwback preference only accepts true');
  eq(sanitizePreferences({ throwbackScrambles: 1 }).throwbackScrambles, false, 'throwback preference rejects truthy non-boolean');
}

// ----------------------------------------------------- pointer tilt mapping
{
  const rect = { left: 100, top: 70, width: 100, height: 100 };
  eq(pointerTiltFromRect(150, 120, rect), { x: 0, y: 0 }, 'rect centre is neutral');
  eq(pointerTiltFromRect(200, 70, rect), { x: 1, y: -1 }, 'top-right corner is +1/-1');
  eq(pointerTiltFromRect(100, 170, rect), { x: -1, y: 1 }, 'bottom-left corner is -1/+1');
  eq(pointerTiltFromRect(50, 300, rect), { x: -1, y: 1 }, 'outside pointer clamps to edges');
  eq(pointerTiltFromRect(300, -20, rect), { x: 1, y: -1 }, 'far outside pointer clamps to edges');
  eq(pointerTiltFromRect(150, 120, { left: 0, top: 0, width: 0, height: 100 }), { x: 0, y: 0 }, 'zero-width rect is neutral');
  eq(pointerTiltFromRect(150, 120, null), { x: 0, y: 0 }, 'missing rect is neutral');
  eq(pointerTiltFromRect(Number.NaN, 120, rect), { x: 0, y: 0 }, 'non-numeric pointer is neutral');
}

// ------------------------------------------------------------- store mocks
async function freshStore(label) {
  return import(`../src/core/preferences.js?case=${encodeURIComponent(label)}-${Date.now()}-${Math.random()}`);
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
function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
function restoreGlobals(descriptors) {
  for (const [name, desc] of Object.entries(descriptors)) {
    if (desc) Object.defineProperty(globalThis, name, desc);
    else delete globalThis[name];
  }
}
const savedDescriptors = {
  window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
};

try {
  // Electron bridge: file exists -> read userData value, loaded flag flips.
  {
    const legacy = makeLocalStorage({ 'cubesolver.preferences.v1': JSON.stringify({ libraryPreview: { enabled: true, motion: 'tilt' } }) });
    const store = new Map([['prefs', JSON.stringify({ version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false })]]);
    const saves = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadPreferences: async () => ({ ok: true, exists: true, preferences: JSON.parse(store.get('prefs')) }),
        savePreferences: async (p) => { saves.push(p); store.set('prefs', JSON.stringify(p)); return { ok: true }; },
      },
    });
    const m = await freshStore('bridge-existing');
    eq(m.isLoaded(), false, 'not loaded before read');
    eq(m.preferencesLoaded(), false, 'preferencesLoaded alias before read');
    const loaded = await m.loadPreferences();
    eq(loaded, { version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false }, 'loads existing userData preferences');
    eq(m.isLoaded(), true, 'loaded after read');
    ok(await m.loadPreferences() === loaded, 'cached after first read');
    eq(legacy.map.has('cubesolver.preferences.v1'), false, 'existing userData file drops stale legacy key');

    const res = await m.savePreferences({ libraryPreview: { enabled: true, motion: 'bogus' }, reduceMotion: 1 });
    eq(res, { ok: true }, 'save resolves ok');
    eq(saves.length, 1, 'bridge save called once');
    eq(saves[0], { version: 1, libraryPreview: { enabled: true, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'save sends sanitized preferences');
    eq(await m.loadPreferences(), saves[0], 'cache reflects save');
  }

  // First Electron run (no preferences.json): adopt legacy localStorage once.
  {
    const legacy = makeLocalStorage({
      'cubesolver.preferences.v1': JSON.stringify({ libraryPreview: { enabled: false, motion: 'rotate' }, reduceMotion: true }),
    });
    const saved = [];
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadPreferences: async () => ({ ok: true, exists: false, preferences: null }),
        savePreferences: async (p) => { saved.push(p); return { ok: true }; },
      },
    });
    const m = await freshStore('bridge-first-run');
    const expected = { version: 1, libraryPreview: { enabled: false, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false };
    eq(await m.loadPreferences(), expected, 'first run adopts localStorage and migrates legacy rotate');
    eq(saved, [expected], 'migration writes cleaned value to userData once');
    eq(legacy.map.has('cubesolver.preferences.v1'), false, 'legacy key removed after successful migration');
    eq(m.isLoaded(), true, 'migrated store is hydrated');
  }

  // Migration must not drop the legacy key when the userData write fails.
  {
    const legacy = makeLocalStorage({
      'cubesolver.preferences.v1': JSON.stringify({ libraryPreview: { enabled: false, motion: 'static' }, reduceMotion: false }),
    });
    setGlobal('localStorage', legacy);
    setGlobal('window', {
      cubesolver: {
        loadPreferences: async () => ({ ok: true, exists: false, preferences: null }),
        savePreferences: async () => ({ ok: false, error: 'disk full' }),
      },
    });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await freshStore('bridge-migration-save-fail');
      const val = await m.loadPreferences();
      eq(val.libraryPreview.motion, 'static', 'legacy value still used in memory');
      eq(legacy.map.has('cubesolver.preferences.v1'), true, 'legacy key kept when migration save fails');
    } finally { console.warn = origWarn; }
  }

  // First Electron run with no legacy value -> defaults.
  {
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadPreferences: async () => ({ ok: true, exists: false, preferences: null }),
        savePreferences: async () => ({ ok: true }),
      },
    });
    const m = await freshStore('bridge-first-run-empty');
    eq(await m.loadPreferences(), defaultPreferences(), 'first run without legacy value uses defaults');
  }

  // Bridge failure: stay unhydrated and refuse writes instead of forking data
  // into localStorage. A real browser without the bridge still uses localStorage.
  {
    const legacy = makeLocalStorage({
      'cubesolver.preferences.v1': JSON.stringify({ libraryPreview: { enabled: false, motion: 'static' }, reduceMotion: false }),
    });
    let saveCalls = 0;
    setGlobal('localStorage', legacy);
    setGlobal('window', { cubesolver: {
      loadPreferences: async () => { throw new Error('ipc down'); },
      savePreferences: async () => { saveCalls++; throw new Error('ipc down'); },
    } });
    const origWarn = console.warn;
    console.warn = () => {};
    try {
      const m = await freshStore('bridge-fail');
      eq(await m.loadPreferences(), defaultPreferences(), 'bridge load failure yields defaults in memory');
      eq(m.isLoaded(), false, 'failed bridge load does not mark loaded');
      const res = await m.savePreferences({ libraryPreview: { enabled: true, motion: 'rotate' }, reduceMotion: true });
      eq(res.ok, false, 'save refuses while userData could not be read');
      eq(saveCalls, 0, 'failed save never reaches the bridge');
      eq(legacy.map.get('cubesolver.preferences.v1'), JSON.stringify({ libraryPreview: { enabled: false, motion: 'static' }, reduceMotion: false }), 'legacy value untouched on bridge failure');
    } finally { console.warn = origWarn; }
  }
  {
    delete globalThis.window;
    setGlobal('localStorage', makeLocalStorage());
    const m = await freshStore('browser-only');
    eq(await m.loadPreferences(), defaultPreferences(), 'browser defaults');
    const res = await m.savePreferences({ libraryPreview: { enabled: false, motion: 'static' } });
    eq(res, { ok: true }, 'browser save ok');
    const stored = JSON.parse(globalThis.localStorage.getItem('cubesolver.preferences.v1'));
    eq(stored, { version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: false, throwbackScrambles: false }, 'browser save stored');
  }

  // Save called while the initial read is still in flight waits for it and wins.
  {
    let resolveLoad;
    const saves = [];
    setGlobal('localStorage', makeLocalStorage());
    setGlobal('window', {
      cubesolver: {
        loadPreferences: () => new Promise((resolve) => { resolveLoad = resolve; }),
        savePreferences: async (p) => { saves.push(p); return { ok: true }; },
      },
    });
    const m = await freshStore('bridge-race');
    const loadP = m.loadPreferences();
    const saveP = m.savePreferences({ libraryPreview: { enabled: false, motion: 'static' }, reduceMotion: false });
    await new Promise((r) => setTimeout(r, 5));
    eq(saves.length, 0, 'save waits for an in-flight initial load');
    resolveLoad({ ok: true, exists: true, preferences: { libraryPreview: { enabled: true, motion: 'rotate' }, reduceMotion: true } });
    eq(await saveP, { ok: true }, 'queued save completes');
    eq(saves.length, 1, 'save runs after load resolves');
    eq((await loadP).libraryPreview.enabled, true, 'initial load still resolves with file contents');
    eq((await m.loadPreferences()).libraryPreview.enabled, false, 'cache after race holds the saved value');
    eq((await m.loadPreferences()).reduceMotion, false, 'stale loaded value does not overwrite the save');
  }
} finally {
  restoreGlobals(savedDescriptors);
}

// ----------------------------------------------------- Settings Appearance UI
{
  const custom = { version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: true };
  const html = renderSettingsForm(defaultSettings(), custom);
  ok(html.includes('<h3>Appearance</h3>'), 'Appearance section rendered');
  ok(html.includes('3D hover preview on OLL / PLL'), 'preview toggle title');
  ok(html.includes('data-pref="libraryPreview.enabled"'), 'preview toggle uses data-pref');
  const toggle = html.match(/<input[^>]*data-pref="libraryPreview\.enabled"[^>]*>/)?.[0] || '';
  ok(toggle && !toggle.includes('checked'), 'preview toggle unchecked when disabled');
  ok(html.includes('data-pref="libraryPreview.motion"'), 'motion select uses data-pref');
  ok(/<option value="static" selected>/.test(html), 'static option selected');
  ok(!/<option value="tilt" selected>/.test(html), 'tilt option not selected');
  ok(html.includes('Cursor tilt (look at cursor)'), 'cursor tilt option label');
  ok(html.includes('data-pref="cubeStyle"'), 'cube style select uses data-pref');
  ok(/<option value="stickered" selected>/.test(html), 'stickered cube style selected');
  ok(!/<option value="stickerless" selected>/.test(html), 'stickerless not selected by default');
  ok(html.includes('Stickerless (colored plastic)'), 'stickerless option label');
  const stickerlessHtml = renderSettingsForm(
    defaultSettings(),
    { ...custom, cubeStyle: 'stickerless' },
  );
  ok(/<option value="stickerless" selected>/.test(stickerlessHtml), 'stickerless option selected when saved');
  ok(!/<option value="stickered" selected>/.test(stickerlessHtml), 'stickered not selected when stickerless saved');
  const motion = html.match(/<input[^>]*data-pref="reduceMotion"[^>]*>/)?.[0] || '';
  ok(motion && motion.includes('checked'), 'reduce motion checked');
  ok(!html.includes('data-path="libraryPreview'), 'preview controls are not solver [data-path] fields');
  ok(!html.includes('data-path="reduceMotion"'), 'reduce motion is not a solver [data-path] field');
  ok(html.includes('data-pref="throwbackScrambles"'), 'throwback toggle uses data-pref');
  const throwback = html.match(/<input[^>]*data-pref="throwbackScrambles"[^>]*>/)?.[0] || '';
  ok(throwback.includes('checked'), 'throwback toggle checked when saved on');
  ok(html.includes('Throwback scrambles'), 'throwback toggle title');

  const defHtml = renderSettingsForm(defaultSettings());
  const defToggle = defHtml.match(/<input[^>]*data-pref="libraryPreview\.enabled"[^>]*>/)?.[0] || '';
  ok(defToggle.includes('checked'), 'preview toggle defaults on');
  ok(/<option value="tilt" selected>/.test(defHtml), 'tilt motion default selected');
  ok(!/<option value="static" selected>/.test(defHtml), 'static not default');
  const defMotion = defHtml.match(/<input[^>]*data-pref="reduceMotion"[^>]*>/)?.[0] || '';
  ok(!defMotion.includes('checked'), 'reduce motion defaults off');
  const defThrowback = defHtml.match(/<input[^>]*data-pref="throwbackScrambles"[^>]*>/)?.[0] || '';
  ok(defThrowback && !defThrowback.includes('checked'), 'throwback defaults off');

  const fakeForm = {
    querySelectorAll(sel) {
      if (sel !== '[data-pref]') return [];
      return [
        { dataset: { pref: 'libraryPreview.enabled' }, checked: true },
        { dataset: { pref: 'libraryPreview.motion' }, value: 'static' },
        { dataset: { pref: 'cubeStyle' }, value: 'stickerless' },
        { dataset: { pref: 'reduceMotion' }, checked: true },
        { dataset: { pref: 'throwbackScrambles' }, checked: false },
      ];
    },
  };
  eq(readPreferencesForm(fakeForm, custom), { version: 1, libraryPreview: { enabled: true, motion: 'static' }, cubeStyle: 'stickerless', reduceMotion: true, throwbackScrambles: false }, 'readPreferencesForm maps form controls');
  const tiltForm = {
    querySelectorAll: () => [{ dataset: { pref: 'libraryPreview.motion' }, value: 'tilt' }],
  };
  eq(readPreferencesForm(tiltForm, custom).libraryPreview.motion, 'tilt', 'select tilt maps to cursor tilt');
  const badStyleForm = {
    querySelectorAll: () => [{ dataset: { pref: 'cubeStyle' }, value: 'weird' }],
  };
  eq(readPreferencesForm(badStyleForm, { ...custom, cubeStyle: 'stickerless' }).cubeStyle, 'stickered', 'bad cube style sanitized to stickered');
  const partialForm = {
    querySelectorAll: () => [{ dataset: { pref: 'libraryPreview.motion' }, value: 'weird' }],
  };
  const base = { version: 1, libraryPreview: { enabled: false, motion: 'static' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false };
  eq(readPreferencesForm(partialForm, base), { version: 1, libraryPreview: { enabled: false, motion: 'tilt' }, cubeStyle: 'stickered', reduceMotion: true, throwbackScrambles: false }, 'missing controls keep base, bad select sanitized');
  eq(readPreferencesForm(partialForm, { ...base, cubeStyle: 'stickerless' }).cubeStyle, 'stickerless', 'missing cube style control keeps base');
  eq(base.libraryPreview.motion, 'static', 'readPreferencesForm does not mutate base');
  const throwbackForm = {
    querySelectorAll: () => [{ dataset: { pref: 'throwbackScrambles' }, checked: true }],
  };
  eq(readPreferencesForm(throwbackForm, base).throwbackScrambles, true, 'throwback toggle reads from form');
  eq(readPreferencesForm(tiltForm, custom).throwbackScrambles, true, 'missing throwback control keeps base value');
}

// ----------------------------------------------- CaseCard tooltip suppression
{
  const plain = CaseCard('oll', OLL27);
  ok(plain.includes('data-tooltip="OLL 27 / Sune — '), 'default OLL card keeps tooltip');
  const previewCard = CaseCard('oll', OLL27, { learned: true, hoverPreview: true });
  ok(!previewCard.includes('data-tooltip'), 'preview-enabled OLL card omits tooltip');
  ok(previewCard.includes('data-stage="oll"') && previewCard.includes('data-case-id="OLL 27"'), 'preview card keeps hover data');
  ok(previewCard.includes('is-learned') && previewCard.includes('case-card-dot'), 'preview card keeps learned styling');
  const pllPreview = CaseCard('pll', AA, { hoverPreview: true });
  ok(!pllPreview.includes('data-tooltip'), 'preview-enabled PLL card omits tooltip');
  ok(pllPreview.includes('data-case-id="Aa"'), 'PLL preview card data');
  const f2lCard = CaseCard('f2l', LIBRARY_STAGE_BY_KEY.f2l.cases[0]);
  ok(f2lCard.includes('data-tooltip'), 'F2L card keeps tooltip by default');
  // AlgorithmsView passes hoverPreview only on OLL/PLL cards; the option
  // itself is the single suppression switch, so F2L never triggers it.
  const f2lWithFlag = CaseCard('f2l', LIBRARY_STAGE_BY_KEY.f2l.cases[0], { hoverPreview: true });
  ok(!f2lWithFlag.includes('data-tooltip'), 'hoverPreview option is the tooltip suppression switch');
}

// ------------------------------------------------------------ footer content
{
  const alg = primaryAlgorithm(OLL27).moves;
  const f = hoverPreviewFooter(OLL27, primaryAlgorithm(OLL27), true);
  eq(f, { title: 'OLL 27', subgroup: 'OCLL', alg, learned: true }, 'OLL footer content');
  const aa = hoverPreviewFooter(AA, primaryAlgorithm(AA), false);
  eq(aa.title, 'Aa-Perm', 'PLL footer title');
  eq(aa.subgroup, 'Adjacent Swap', 'PLL footer subgroup');
  eq(aa.alg, primaryAlgorithm(AA).moves, 'PLL footer alg');
  eq(aa.learned, false, 'PLL footer learned flag');
  eq(hoverPreviewFooter({ id: 'X', name: 'X-Perm', group: 'Group' }, { moves: 'R U' }, true).subgroup, 'Group', 'subgroup falls back to group');
  eq(hoverPreviewFooter({ id: 'X', group: 'Group' }, null, false).alg, '', 'empty alg tolerated');
}

console.log(`preferences tests passed (${checks} checks)`);
