// Appearance / customization engine: sanitization, CSS variables, presets I/O,
// background DOM application and settings-form wiring.
// Run: node test/customization.test.mjs
import assert from 'node:assert/strict';
import {
  BACKGROUND_SCHEME, BACKGROUND_HOST, BACKGROUND_EXTENSIONS,
  THEME_PRESETS, ACCENT_PRESETS, MONO_FONTS, DENSITY_OPTIONS, BORDER_OPTIONS,
  GRADIENT_PRESETS, WCA_PALETTE, PALETTE_PRESETS, FACE_KEYS,
  isHexColor, normalizeHex, hexToRgb, rgba, isSafeBackgroundName, backgroundUrl,
  defaultBackground, defaultCubeCustomization, defaultTimerCustomization, defaultAudioCustomization,
  defaultCustomization, sanitizeCustomization, accentColor, themeBaseColor, highlightColorFor,
  libraryPaletteFrom, cubeAppearanceFor, themeCssVars, themeAmbientBackground, applyCustomization,
  buildThemePresetExport, parseThemePresetImport,
} from '../src/core/customization.js';
import {
  SETTINGS_TABS, defaultSettings, sanitizeSettings, renderSettingsPanel, renderSettingsForm,
  readCustomizationForm,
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
function near(actual, expected, label) {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > 1e-6) {
    throw new Error(`FAILED: ${label} (got ${actual}, expected ${expected})`);
  }
  checks++;
}

function makeClassList() {
  const set = new Set();
  return {
    add(...names) { names.forEach((n) => set.add(n)); },
    remove(...names) { names.forEach((n) => set.delete(n)); },
    toggle(name, force) {
      const on = force === undefined ? !set.has(name) : Boolean(force);
      if (on) set.add(name); else set.delete(name);
      return on;
    },
    contains(name) { return set.has(name); },
  };
}

// ------------------------------------------------------------------ defaults
{
  const d = defaultCustomization();
  eq(d.version, 1, 'customization version');
  eq(d.theme, 'charcoal', 'default theme charcoal');
  eq(d.accent, 'mint', 'default accent mint');
  eq(d.customAccent, '#3ECF8E', 'default custom accent');
  eq(d.monoFont, 'jetbrains', 'default mono font');
  eq(d.density, 'normal', 'default density');
  eq(d.borders, 'hairline', 'default borders');
  eq(d.background, defaultBackground(), 'default background block');
  eq(d.cube, defaultCubeCustomization(), 'default cube block');
  eq(d.timer, defaultTimerCustomization(), 'default timer block');
  eq(d.audio, defaultAudioCustomization(), 'default audio block');
  eq(d.background.mode, 'theme', 'default background mode');
  eq(d.background.dim, 0, 'default dim');
  eq(d.background.blur, 0, 'default blur');
  eq(d.background.brightness, 100, 'default brightness');
  eq(d.background.panelOpacity, 78, 'default panel opacity');
  eq(d.background.panelBlur, 14, 'default panel blur');
  eq(d.cube.highlight.mode, 'remaining', 'default highlight mode');
  eq(d.cube.highlight.color, 'accent', 'highlight follows accent by default');
  eq(d.cube.playbackSpeed, 1, 'default playback speed');
  eq(d.cube.crossFaceDown, true, 'cross faces down by default');
  eq(d.timer.precision, 2, 'default precision 2');
  eq(d.timer.holdDelayMs, 300, 'default hold delay 300');
  eq(d.timer.zenMode, false, 'zen off by default');
  eq(d.timer.colors.readyFollow, true, 'ready follows accent by default');
  eq(d.timer.colors.runningDefault, true, 'running uses theme text by default');
  eq(d.audio.volume, 70, 'default audio volume');
  eq(d.audio.click, false, 'click off by default');
  eq(d.audio.pbChime, true, 'pb chime on by default');

  // Fresh copies: mutating one default must not leak into the next call.
  const a = defaultCustomization();
  a.cube.palette.U = '#000000';
  a.background.mode = 'solid';
  eq(defaultCustomization().cube.palette.U, WCA_PALETTE.U, 'palette default is not shared');
  eq(defaultCustomization().background.mode, 'theme', 'background default is not shared');

  // Preset catalogues.
  eq(Object.keys(THEME_PRESETS), ['charcoal', 'oled', 'slate', 'warm', 'contrast'], 'five theme presets');
  eq(THEME_PRESETS.oled.vars['--bg'], '#000000', 'OLED theme is pitch black');
  eq(THEME_PRESETS.charcoal.vars['--bg'], '#0F1113', 'charcoal theme base color');
  eq(Object.keys(ACCENT_PRESETS), ['mint', 'cyan', 'indigo', 'amber', 'rose', 'white'], 'six accent presets');
  eq(Object.keys(MONO_FONTS), ['jetbrains', 'fira', 'system'], 'three mono font choices');
  eq(DENSITY_OPTIONS, ['compact', 'normal', 'spacious'], 'density options');
  eq(BORDER_OPTIONS, ['hairline', 'borderless'], 'border options');
  ok(Object.keys(GRADIENT_PRESETS).length >= 5, 'at least five gradient presets');
  for (const g of Object.values(GRADIENT_PRESETS)) ok(typeof g.css === 'string' && g.css.includes('gradient'), 'gradient css');
  eq(FACE_KEYS, ['U', 'D', 'F', 'B', 'L', 'R'], 'face keys');
  for (const key of Object.keys(PALETTE_PRESETS)) {
    const p = PALETTE_PRESETS[key];
    ok(typeof p.label === 'string' && p.palette, `palette preset ${key} shape`);
    for (const f of FACE_KEYS) ok(isHexColor(p.palette[f]), `palette preset ${key} ${f} hex`);
  }
  eq(PALETTE_PRESETS.wca.palette, { ...WCA_PALETTE }, 'WCA preset matches default palette');
  ok(PALETTE_PRESETS.pastel.palette.F !== WCA_PALETTE.F, 'pastel differs from WCA');
  eq(BACKGROUND_EXTENSIONS, ['png', 'jpg', 'jpeg', 'webp', 'gif'], 'allowed background extensions');
}

// ------------------------------------------------------------------- helpers
{
  eq(isHexColor('#AABBCC'), true, 'hex valid');
  eq(isHexColor('#abc'), false, 'short hex rejected by isHexColor');
  eq(isHexColor('AABBCC'), false, 'missing # rejected');
  eq(isHexColor(null), false, 'null not hex');
  eq(normalizeHex('#abc'), '#AABBCC', 'short hex expands');
  eq(normalizeHex('  #12abEF '), '#12ABEF', 'hex trimmed and uppercased');
  eq(normalizeHex('nope', '#112233'), '#112233', 'bad hex uses fallback');
  eq(normalizeHex('nope'), '#000000', 'bad hex default fallback');
  eq(hexToRgb('#3ECF8E'), { r: 62, g: 207, b: 142 }, 'hex to rgb');
  eq(rgba('#3ECF8E', 0.5), 'rgba(62, 207, 142, 0.5)', 'rgba formatting');
  eq(rgba('#3ECF8E', 5), 'rgba(62, 207, 142, 1)', 'rgba alpha clamped high');
  eq(rgba('#3ECF8E', -1), 'rgba(62, 207, 142, 0)', 'rgba alpha clamped low');

  // Background basename safety.
  autoSafe();
  function autoSafe() {
    eq(isSafeBackgroundName('bg-abc123.png'), true, 'safe png name');
    eq(isSafeBackgroundName('wall_1.JPG'), true, 'safe jpg name uppercase');
    eq(isSafeBackgroundName('a.jpeg'), true, 'safe jpeg name');
    eq(isSafeBackgroundName('a.webp'), true, 'safe webp name');
    eq(isSafeBackgroundName('a.gif'), true, 'safe gif name');
    eq(isSafeBackgroundName('a.b.c.png'), true, 'dots inside name allowed');
    for (const bad of ['', ' ', null, undefined, 42, '../x.png', '..\\x.png', 'a/b.png', 'a\\b.png', 'C:x.png',
      'C:\\x.png', 'x.png.exe', 'x.svg', 'x.bmp', 'x.mp4', '.png', '-x.png', 'x..png', ' x.png', 'x.png ',
      `${'a'.repeat(125)}.png`, 'name with space.png']) {
      eq(isSafeBackgroundName(bad), false, `unsafe background name rejected: ${String(bad).slice(0, 24)}`);
    }
  }
  eq(backgroundUrl('bg-abc.png'), 'http://cubesolver-bg.localhost/local/bg-abc.png', 'background url (Tauri Windows scheme origin)');
  eq(BACKGROUND_SCHEME, 'cubesolver-bg', 'background scheme name');
  eq(BACKGROUND_HOST, 'local', 'background host name');
  eq(backgroundUrl('a b.png'), '', 'unsafe url empty');
  eq(backgroundUrl('../secret.png'), '', 'traversal url empty');
  eq(backgroundUrl(''), '', 'empty url');
  eq(backgroundUrl('bg-a b.png'), '', 'space url empty');
}

// -------------------------------------------------------------- sanitization
{
  for (const bad of [null, undefined, 'nope', 42, [], true, () => {}]) {
    eq(sanitizeCustomization(bad), defaultCustomization(), `sanitize ${String(bad)} falls back to defaults`);
  }

  const dirty = {
    version: 99,
    theme: 'nope',
    accent: 'nope',
    customAccent: 'not-a-color',
    monoFont: 'comic',
    density: 'huge',
    borders: 'dotted',
    background: {
      mode: 'video', solidColor: '#abc', gradient: 'nope', image: '../evil.png',
      dim: 900, blur: -50, brightness: 5, fit: 'stretch', position: 'left', scope: 'solver',
      panelTranslucent: 'yes', panelOpacity: 1, panelBlur: 999,
    },
    cube: {
      palette: { U: '#abc', D: 'bad', F: '#123456', B: null, L: '#zzzzzz', R: '#ff0000' },
      finish: { darkness: -10, gloss: 0 },
      highlight: { color: 'rainbow', thickness: 99, dimLevel: -5, mode: 'everything' },
      playbackSpeed: 3,
      crossFaceDown: 0,
    },
    timer: {
      digitSize: 999, precision: 9,
      colors: { hold: 'orange', readyFollow: 0, ready: '#abc', runningDefault: 0, running: 'bad' },
      zenMode: 1, holdDelayMs: 9999,
    },
    audio: { volume: 500, click: 1, pbChime: 0 },
  };
  const c = sanitizeCustomization(dirty);
  eq(c.version, 1, 'version normalized');
  eq(c.theme, 'charcoal', 'bad theme falls back');
  eq(c.accent, 'mint', 'bad accent falls back');
  eq(c.customAccent, '#3ECF8E', 'bad custom accent falls back');
  eq(c.monoFont, 'jetbrains', 'bad mono font falls back');
  eq(c.density, 'normal', 'bad density falls back');
  eq(c.borders, 'hairline', 'bad borders falls back');
  eq(c.background.mode, 'theme', 'video mode rejected');
  eq(c.background.solidColor, '#AABBCC', 'short hex expanded in background');
  eq(c.background.gradient, 'midnight', 'bad gradient falls back');
  eq(c.background.image, '', 'unsafe image name rejected');
  eq(c.background.dim, 90, 'dim clamped high');
  eq(c.background.blur, 0, 'blur clamped low');
  eq(c.background.brightness, 50, 'brightness clamped low');
  eq(c.background.fit, 'cover', 'bad fit falls back');
  eq(c.background.position, 'center', 'bad position falls back');
  eq(c.background.scope, 'all', 'bad scope falls back');
  eq(c.background.panelTranslucent, true, 'panelTranslucent coerced');
  eq(c.background.panelOpacity, 35, 'panelOpacity clamped low');
  eq(c.background.panelBlur, 30, 'panelBlur clamped high');
  eq(c.cube.palette.U, '#AABBCC', 'palette short hex expanded');
  eq(c.cube.palette.D, WCA_PALETTE.D, 'palette bad hex uses WCA');
  eq(c.cube.palette.F, '#123456', 'palette valid kept');
  eq(c.cube.palette.B, WCA_PALETTE.B, 'palette null uses WCA');
  eq(c.cube.palette.L, WCA_PALETTE.L, 'palette garbage uses WCA');
  eq(c.cube.finish.darkness, 0, 'darkness clamped low');
  eq(c.cube.finish.gloss, false, 'gloss coerced false');
  eq(c.cube.highlight.color, 'accent', 'bad highlight color falls back to accent');
  eq(c.cube.highlight.thickness, 2.5, 'highlight thickness clamped high');
  eq(c.cube.highlight.dimLevel, 5, 'highlight dim clamped low');
  eq(c.cube.highlight.mode, 'remaining', 'bad highlight mode falls back');
  eq(c.cube.playbackSpeed, 1, 'unsupported playback speed falls back');
  eq(c.cube.crossFaceDown, false, 'crossFaceDown falsy coerced');
  eq(c.timer.digitSize, 140, 'digit size clamped high');
  eq(c.timer.precision, 2, 'invalid precision falls back');
  eq(c.timer.colors.hold, '#E8B34A', 'bad hold color falls back');
  eq(c.timer.colors.readyFollow, false, 'readyFollow false kept');
  eq(c.timer.colors.ready, '#AABBCC', 'ready short hex expanded');
  eq(c.timer.colors.runningDefault, false, 'runningDefault false kept');
  eq(c.timer.colors.running, defaultTimerCustomization().colors.running, 'bad running color falls back to default');
  eq(c.timer.zenMode, true, 'zen coerced true');
  eq(c.timer.holdDelayMs, 550, 'hold delay clamped to 550');
  eq(c.audio.volume, 100, 'audio volume clamped high');
  eq(c.audio.click, true, 'click coerced true');
  eq(c.audio.pbChime, false, 'pb chime coerced false');

  // Lower bounds and allowed enum values.
  const low = sanitizeCustomization({
    theme: 'oled', accent: 'custom', customAccent: '#12ab34', monoFont: 'fira', density: 'compact', borders: 'borderless',
    background: { mode: 'image', image: '  bg-ok_1.webp  ', dim: -5, brightness: 999, panelOpacity: 999, panelBlur: -4, fit: 'tile', position: 'bottom', scope: 'timer' },
    cube: { highlight: { color: '#aabbcc', thickness: 0.1, dimLevel: 999, mode: 'off' }, playbackSpeed: 2, crossFaceDown: false },
    timer: { digitSize: 10, precision: 3, colors: { readyFollow: true, runningDefault: true }, holdDelayMs: -50 },
    audio: { volume: -20 },
  });
  eq(low.theme, 'oled', 'oled theme kept');
  eq(low.accent, 'custom', 'custom accent kept');
  eq(low.customAccent, '#12AB34', 'custom accent normalized');
  eq(low.monoFont, 'fira', 'fira mono kept');
  eq(low.density, 'compact', 'compact kept');
  eq(low.borders, 'borderless', 'borderless kept');
  eq(low.background.mode, 'image', 'image mode kept');
  eq(low.background.image, 'bg-ok_1.webp', 'safe image trimmed and kept');
  eq(low.background.dim, 0, 'dim clamped low');
  eq(low.background.brightness, 125, 'brightness clamped high');
  eq(low.background.panelOpacity, 100, 'panelOpacity clamped high');
  eq(low.background.panelBlur, 0, 'panelBlur clamped low');
  eq(low.background.fit, 'tile', 'tile fit kept');
  eq(low.background.position, 'bottom', 'bottom kept');
  eq(low.background.scope, 'timer', 'timer scope kept');
  eq(low.cube.highlight.color, '#AABBCC', 'custom highlight hex kept');
  eq(low.cube.highlight.thickness, 0.5, 'thickness clamped low');
  eq(low.cube.highlight.dimLevel, 80, 'dim clamped high');
  eq(low.cube.highlight.mode, 'off', 'off mode kept');
  eq(low.cube.playbackSpeed, 2, '2x speed kept');
  eq(low.cube.crossFaceDown, false, 'crossFaceDown false kept');
  eq(low.timer.digitSize, 70, 'digit size clamped low');
  eq(low.timer.precision, 3, 'precision 3 kept');
  eq(low.timer.colors.readyFollow, true, 'readyFollow true kept');
  eq(low.timer.colors.runningDefault, true, 'runningDefault true kept');
  eq(low.timer.holdDelayMs, 0, 'hold delay clamped to 0');
  eq(low.audio.volume, 0, 'audio volume clamped low');

  for (const speed of [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]) {
    eq(sanitizeCustomization({ cube: { playbackSpeed: speed } }).cube.playbackSpeed, speed, `playback speed ${speed} kept`);
  }
  for (const mode of ['remaining', 'next', 'off']) {
    eq(sanitizeCustomization({ cube: { highlight: { mode } } }).cube.highlight.mode, mode, `highlight mode ${mode} kept`);
  }
  for (const badImage of ['../a.png', 'a/b.png', 'C:\\a.png', 'a.svg', 'a.mp4', { name: 'a.png' }]) {
    eq(sanitizeCustomization({ background: { image: badImage } }).background.image, '', `unsafe image cleared: ${String(badImage)}`);
  }
}

// ------------------------------------------------------------- derived values
{
  const custom = sanitizeCustomization({ accent: 'custom', customAccent: '#ff00aa' });
  eq(accentColor(custom), '#FF00AA', 'custom accent color used');
  eq(accentColor({ accent: 'cyan' }), ACCENT_PRESETS.cyan.color, 'cyan accent color');
  eq(accentColor({ accent: 'nope' }), ACCENT_PRESETS.mint.color, 'bad accent uses mint');
  eq(themeBaseColor({ theme: 'oled' }), '#000000', 'OLED base color');
  eq(themeBaseColor({}), '#0F1113', 'default theme base color');

  eq(highlightColorFor({ accent: 'cyan' }), ACCENT_PRESETS.cyan.color, 'highlight follows accent');
  eq(highlightColorFor({ cube: { highlight: { color: '#123456' } } }), '#123456', 'highlight fixed color');

  eq(libraryPaletteFrom({ U: '#111111', D: '#222222', F: '#333333', B: '#444444', L: '#555555', R: '#666666' }),
    { U: '#222222', D: '#111111', F: '#444444', B: '#333333', L: '#555555', R: '#666666' }, 'library palette swaps U/D and F/B');
  eq(libraryPaletteFrom(null), libraryPaletteFrom(WCA_PALETTE), 'library palette defaults to WCA');

  const app = cubeAppearanceFor({ theme: 'oled', accent: 'rose', cube: { finish: { darkness: 20, gloss: false }, highlight: { color: 'accent', thickness: 1.5, dimLevel: 40 }, playbackSpeed: 1.5, crossFaceDown: false } });
  eq(app.accentColor, ACCENT_PRESETS.rose.color, 'appearance accent');
  eq(app.finish, { darkness: 20, gloss: false }, 'appearance finish');
  eq(app.highlight.color, ACCENT_PRESETS.rose.color, 'appearance highlight resolves accent');
  eq(app.highlight.thickness, 1.5, 'appearance highlight thickness');
  eq(app.highlight.mode, 'remaining', 'appearance default mode');
  eq(app.playbackSpeed, 1.5, 'appearance playback speed');
  eq(app.crossFaceDown, false, 'appearance crossFaceDown');
  ok(app.palette !== WCA_PALETTE, 'appearance palette is a copy');
  const lib = cubeAppearanceFor({}, null, { library: true });
  eq(lib.palette.U, WCA_PALETTE.D, 'library appearance swaps U to D color');
  const override = cubeAppearanceFor({}, '#00ff00');
  eq(override.accentColor, '#00FF00', 'accent override accepted');
}

// ------------------------------------------------------------------- CSS vars
{
  const vars = themeCssVars(defaultCustomization());
  for (const key of ['--bg', '--bg-top', '--card', '--card-2', '--inset', '--elev', '--field', '--border',
    '--border-soft', '--border-strong', '--text', '--text-soft', '--muted', '--muted-2', '--scroll-thumb',
    '--switch-track', '--switch-knob', '--stage-a', '--stage-b']) {
    ok(typeof vars[key] === 'string' && vars[key].startsWith('#'), `theme var ${key} present`);
  }
  eq(vars['--bg'], '#0F1113', 'default charcoal bg');
  eq(vars['--accent'], '#3ECF8E', 'default accent var');
  eq(vars['--good'], '#3ECF8E', 'good follows accent');
  eq(vars['--accent-ink'], '#07130E', 'light mint accent gets dark ink');
  eq(vars['--accent-hi'], '#68DAA7', 'mint accent-hi mixed lighter');
  eq(vars['--accent-soft'], 'rgba(62, 207, 142, 0.12)', 'accent-soft');
  eq(vars['--accent-border'], 'rgba(62, 207, 142, 0.36)', 'accent-border');
  eq(vars['--accent-line'], 'rgba(62, 207, 142, 0.62)', 'accent-line');
  eq(vars['--cross-rgb'], '62, 207, 142', 'cross rgb');
  eq(vars['--f2l-rgb'], '62, 207, 142', 'f2l rgb');
  eq(vars['--oll-rgb'], '62, 207, 142', 'oll rgb');
  eq(vars['--pll-rgb'], '62, 207, 142', 'pll rgb');
  eq(vars['--mono'], MONO_FONTS.jetbrains.stack, 'mono font stack');
  eq(vars['--timer-digit-scale'], '1', 'timer digit scale default');
  eq(vars['--timer-hold-color'], '#E8B34A', 'timer hold color');
  eq(vars['--timer-ready-color'], '#3ECF8E', 'ready color follows accent');
  eq(vars['--timer-running-color'], '#F3F4F6', 'running color uses theme text');
  eq(vars['--panel-opacity'], '0.78', 'panel opacity var');
  eq(vars['--panel-blur'], '14px', 'panel blur var');

  const oled = themeCssVars({
    theme: 'oled', accent: 'indigo', monoFont: 'system',
    timer: { digitSize: 130, colors: { readyFollow: false, ready: '#112233', runningDefault: false, running: '#445566' }, holdDelayMs: 100 },
    background: { panelOpacity: 50, panelBlur: 4 },
  });
  eq(oled['--bg'], '#000000', 'OLED vars');
  eq(oled['--accent'], ACCENT_PRESETS.indigo.color, 'indigo accent');
  eq(oled['--mono'], MONO_FONTS.system.stack, 'system mono stack');
  eq(oled['--timer-digit-scale'], '1.3', 'timer digit scale 130%');
  eq(oled['--timer-ready-color'], '#112233', 'custom ready color');
  eq(oled['--timer-running-color'], '#445566', 'custom running color');
  eq(oled['--panel-opacity'], '0.5', 'panel opacity 50%');
  eq(oled['--panel-blur'], '4px', 'panel blur 4px');

  // Dark accents get white ink; light accents get dark ink.
  eq(themeCssVars({ accent: 'custom', customAccent: '#000000' })['--accent-ink'], '#FFFFFF', 'black accent gets white ink');
  eq(themeCssVars({ accent: 'custom', customAccent: '#FFFFFF' })['--accent-ink'], '#07130E', 'white accent gets dark ink');

  // Sanitized input is used, so junk cannot inject arbitrary CSS values.
  const dirty = themeCssVars({ theme: 'oled; background:url(x)', accent: 'red', customAccent: 'red' });
  eq(dirty['--bg'], '#0F1113', 'junk theme falls back in vars');
  eq(dirty['--accent'], '#3ECF8E', 'junk accent falls back in vars');
}

// ------------------------------------------------------- applyCustomization
{
  const props = new Map();
  const root = {
    style: { setProperty(k, v) { props.set(k, v); } },
    dataset: {},
    classList: makeClassList(),
  };
  const custom = sanitizeCustomization({ theme: 'slate', accent: 'amber', density: 'compact', borders: 'borderless' });
  const out = applyCustomization(root, custom, { reduceMotion: true });
  eq(out.theme, 'slate', 'apply returns sanitized customization');
  eq(props.get('--accent'), ACCENT_PRESETS.amber.color, 'accent css var applied to root');
  eq(props.get('--bg'), THEME_PRESETS.slate.vars['--bg'], 'theme css var applied to root');
  eq(root.dataset.theme, 'slate', 'theme dataset');
  eq(root.dataset.accent, 'amber', 'accent dataset');
  eq(root.dataset.density, 'compact', 'density dataset');
  eq(root.dataset.borders, 'borderless', 'borders dataset');
  eq(root.classList.contains('reduce-motion'), true, 'reduce-motion class mirrored');
  applyCustomization(root, custom, { reduceMotion: false });
  eq(root.classList.contains('reduce-motion'), false, 'reduce-motion class removed');
  // Alternate call form: just a customization object, no root.
  const bare = applyCustomization({ theme: 'warm' });
  eq(bare.theme, 'warm', 'single-argument call returns sanitized customization');
  eq(bare.accent, 'mint', 'single-argument call sanitizes');
}

// ----------------------------------------------- background DOM application
{
  const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const savedImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');

  // Minimal CSSStyleDeclaration stand-in: `cssText = ''` really clears inline
  // properties, so branches that reset the media element are exercised honestly.
  const makeStyle = () => {
    const style = {};
    Object.defineProperty(style, 'cssText', {
      enumerable: false,
      configurable: true,
      get() {
        return Object.keys(style).map((k) => `${k}: ${style[k]};`).join(' ');
      },
      set(value) {
        for (const k of Object.keys(style)) delete style[k];
        if (typeof value === 'string' && value) {
          for (const decl of value.split(';')) {
            const idx = decl.indexOf(':');
            if (idx > 0) style[decl.slice(0, idx).trim()] = decl.slice(idx + 1).trim();
          }
        }
      },
    });
    return style;
  };
  const media = { style: makeStyle() };
  const dim = { style: makeStyle() };
  const layer = {
    hidden: true,
    style: makeStyle(),
    classList: makeClassList(),
    querySelector(sel) {
      if (sel === '[data-bg-media]') return media;
      if (sel === '[data-bg-dim]') return dim;
      return null;
    },
  };
  const body = {
    classList: makeClassList(),
    dataset: {},
    firstChild: null,
    insertBefore() { throw new Error('layer should already exist in this fake DOM'); },
  };
  const documentStub = {
    body,
    getElementById(id) { return id === 'app-background' ? layer : null; },
    createElement() { throw new Error('no element creation expected'); },
  };

  const serverFiles = new Set(['bg-abc.png', 'bg-wall.webp']);
  class FakeImage {
    set src(url) {
      this._src = url;
      const name = decodeURIComponent(String(url).split('/').pop());
      if (serverFiles.has(name)) { if (typeof this.onload === 'function') this.onload(); }
      else if (typeof this.onerror === 'function') this.onerror();
    }
    get src() { return this._src; }
  }

  Object.defineProperty(globalThis, 'document', { value: documentStub, writable: true, configurable: true });
  Object.defineProperty(globalThis, 'Image', { value: FakeImage, writable: true, configurable: true });
  const rootStub = () => ({ style: { setProperty() {} }, dataset: {}, classList: makeClassList() });
  const apply = (c) => applyCustomization(rootStub(), c, null);
  try {
    // Theme mode: layer hidden, nothing marked.
    apply({ theme: 'charcoal', background: { mode: 'theme' } });
    eq(layer.hidden, true, 'theme background hides layer');
    eq(body.classList.contains('has-app-background'), false, 'theme background not active');
    eq(body.classList.contains('panel-translucent'), false, 'theme background leaves frosted panels off');
    eq(body.dataset.bgMode, 'theme', 'bg mode dataset');

    // Theme mode + frosted panels: visible ambient backdrop powers the blur/translucency.
    apply({ theme: 'charcoal', accent: 'mint', background: { mode: 'theme', panelTranslucent: true } });
    eq(layer.hidden, false, 'theme frosted panels show ambient layer');
    eq(body.classList.contains('has-app-background'), true, 'theme frosted background active');
    eq(body.classList.contains('panel-translucent'), true, 'theme frosted panels toggled on');
    eq(layer.classList.contains('is-fallback'), false, 'theme ambient clears fallback class');
    eq(media.style.background, themeAmbientBackground({ theme: 'charcoal', accent: 'mint' }), 'theme ambient gradient applied');
    ok(media.style.background.includes('radial-gradient'), 'theme ambient uses radial gradients');
    ok(media.style.background.endsWith(THEME_PRESETS.charcoal.vars['--bg']), 'theme ambient keeps theme base color');
    ok(themeAmbientBackground({ theme: 'oled', accent: 'cyan' }).includes(rgba(ACCENT_PRESETS.cyan.color, 0.34)), 'theme ambient follows accent');
    eq(dim.style.background, 'rgba(0, 0, 0, 0)', 'theme ambient clears dim overlay');
    eq(media.style.filter, undefined, 'theme ambient has no brightness filter');

    // Turning frosted panels back off hides the ambient layer again.
    apply({ theme: 'charcoal', background: { mode: 'theme', panelTranslucent: false } });
    eq(layer.hidden, true, 'theme without frosted panels hides ambient layer');
    eq(body.classList.contains('has-app-background'), false, 'theme without frosted panels clears active class');
    eq(body.classList.contains('panel-translucent'), false, 'theme without frosted panels clears translucent class');
    eq(media.style.cssText, '', 'theme without frosted panels clears inline media styles');

    // Solid mode with every adjustment.
    apply({
      theme: 'charcoal',
      background: {
        mode: 'solid', solidColor: '#123456', dim: 40, blur: 8, brightness: 110,
        scope: 'timer', panelTranslucent: true, panelOpacity: 60, panelBlur: 20,
      },
    });
    eq(layer.hidden, false, 'solid background shows layer');
    eq(body.classList.contains('has-app-background'), true, 'solid background active');
    eq(body.classList.contains('panel-translucent'), true, 'translucent panels toggled on');
    eq(body.dataset.bgMode, 'solid', 'solid bg mode dataset');
    eq(body.dataset.bgScope, 'timer', 'timer scope dataset');
    eq(media.style.backgroundColor, '#123456', 'solid color applied');
    eq(media.style.filter, 'brightness(110%) blur(8px)', 'brightness and blur filter');
    eq(media.style.transform, 'scale(1.03)', 'blur scales media slightly');
    eq(dim.style.background, 'rgba(0, 0, 0, 0.4)', 'dim overlay');

    // Gradient mode.
    apply({ background: { mode: 'gradient', gradient: 'aurora' } });
    eq(media.style.background, GRADIENT_PRESETS.aurora.css, 'gradient css applied');
    eq(layer.classList.contains('is-fallback'), false, 'gradient clears fallback class');
    eq(body.classList.contains('panel-translucent'), false, 'translucent off when option false');
    eq(dim.style.background, 'rgba(0, 0, 0, 0)', 'dim 0 overlay');

    // Switching gradient -> solid clears the shorthand and keeps blur scaling
    // (regression: clearing cssText used to drop the solid blur transform).
    apply({ background: { mode: 'solid', solidColor: '#224466', blur: 4, brightness: 95, dim: 15 } });
    eq(media.style.background, undefined, 'solid clears gradient shorthand');
    eq(media.style.backgroundColor, '#224466', 'solid after gradient applies color');
    eq(media.style.filter, 'brightness(95%) blur(4px)', 'solid after gradient applies filter');
    eq(media.style.transform, 'scale(1.03)', 'solid after gradient keeps blur scale');
    eq(dim.style.background, 'rgba(0, 0, 0, 0.15)', 'solid after gradient applies dim');

    // Image mode: existing file loads through the protocol URL.
    apply({ background: { mode: 'image', image: 'bg-abc.png', fit: 'tile', position: 'bottom', brightness: 90 } });
    eq(body.dataset.bgMode, 'image', 'image bg mode dataset');
    eq(media.style.backgroundImage, 'url("http://cubesolver-bg.localhost/local/bg-abc.png")', 'image url uses protocol');
    eq(media.style.backgroundRepeat, 'repeat', 'tile fit repeats');
    eq(media.style.backgroundSize, 'auto', 'tile fit uses natural size');
    eq(media.style.backgroundPosition, 'center bottom', 'position bottom applied');
    eq(layer.classList.contains('is-fallback'), false, 'loaded image is not fallback');
    eq(media.style.filter, 'brightness(90%)', 'image brightness filter');

    // Re-applying adjustments for the same image keeps it (no fallback flash).
    apply({ background: { mode: 'image', image: 'bg-abc.png', fit: 'cover', position: 'top', brightness: 100, blur: 6 } });
    eq(media.style.backgroundImage, 'url("http://cubesolver-bg.localhost/local/bg-abc.png")', 'cached image stays applied');
    eq(media.style.backgroundSize, 'cover', 'cover fit');
    eq(media.style.backgroundRepeat, 'no-repeat', 'cover does not repeat');
    eq(media.style.backgroundPosition, 'center top', 'position top');
    eq(media.style.filter, 'brightness(100%) blur(6px)', 'blur filter applied');
    eq(layer.classList.contains('is-fallback'), false, 'cached image keeps loaded state');

    // Missing file silently falls back to the theme base color.
    apply({ theme: 'oled', background: { mode: 'image', image: 'bg-missing.png' } });
    eq(layer.classList.contains('is-fallback'), true, 'missing image marked fallback');
    eq(media.style.backgroundImage, '', 'missing image clears url');
    eq(media.style.backgroundColor, '#000000', 'fallback uses theme base color');
    eq(body.dataset.bgMode, 'image', 'mode stays image when file missing');
    // Still missing on a later adjustment: stays at the fallback color.
    apply({ theme: 'oled', background: { mode: 'image', image: 'bg-missing.png', dim: 20 } });
    eq(layer.classList.contains('is-fallback'), true, 'missing image stays fallback');
    eq(media.style.backgroundColor, '#000000', 'fallback color remains theme base');
    eq(dim.style.background, 'rgba(0, 0, 0, 0.2)', 'dim still updates on fallback');

    // Unsafe image name: sanitized to empty, so the theme fallback is shown.
    apply({ theme: 'warm', background: { mode: 'image', image: '../secret.png' } });
    eq(layer.classList.contains('is-fallback'), true, 'unsafe image falls back');
    eq(media.style.backgroundImage, '', 'unsafe image has no url');
    eq(media.style.backgroundColor, THEME_PRESETS.warm.vars['--bg'], 'unsafe image uses theme base color');

    // Image with no name at all: fallback.
    apply({ background: { mode: 'image', image: '' } });
    eq(layer.classList.contains('is-fallback'), true, 'empty image falls back');

    // Another real image loads normally after the failures.
    apply({ background: { mode: 'image', image: 'bg-wall.webp' } });
    eq(media.style.backgroundImage, 'url("http://cubesolver-bg.localhost/local/bg-wall.webp")', 'second image loads');
    eq(layer.classList.contains('is-fallback'), false, 'second image clears fallback');

    // Back to theme with frosted panels off clears classes and hides the layer.
    apply({ background: { mode: 'theme', panelTranslucent: false } });
    eq(layer.hidden, true, 'back to theme hides layer');
    eq(body.classList.contains('has-app-background'), false, 'theme clears active class');
    eq(body.classList.contains('panel-translucent'), false, 'theme clears translucent class');
    eq(media.style.cssText, '', 'theme clears inline media styles');
    eq(dim.style.background, '', 'theme clears inline dim styles');

    // Back to theme with frosted panels on swaps to the ambient layer.
    apply({ theme: 'slate', accent: 'cyan', background: { mode: 'theme', panelTranslucent: true } });
    eq(layer.hidden, false, 'theme frosted shows ambient layer');
    eq(body.classList.contains('has-app-background'), true, 'theme frosted sets active class');
    eq(body.classList.contains('panel-translucent'), true, 'theme frosted keeps translucent class');
    ok(media.style.background.includes('radial-gradient'), 'theme frosted applies ambient gradient');
    ok(media.style.background.endsWith(THEME_PRESETS.slate.vars['--bg']), 'theme frosted ambient ends with theme bg');
  } finally {
    if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
    else delete globalThis.document;
    if (savedImage) Object.defineProperty(globalThis, 'Image', savedImage);
    else delete globalThis.Image;
  }
}

// ------------------------------------------------------------- preset export
{
  const custom = sanitizeCustomization({
    theme: 'slate', accent: 'custom', customAccent: '#FF8800', density: 'spacious',
    background: { mode: 'image', image: 'bg-abc.png', dim: 30, panelTranslucent: true },
    cube: { playbackSpeed: 1.5, highlight: { mode: 'next', thickness: 2 } },
    timer: { precision: 3, colors: { readyFollow: false, ready: '#112233' }, zenMode: true },
    audio: { volume: 42, pbChime: false },
  });
  const exported = buildThemePresetExport(custom);
  eq(exported.format, 'cubesolver-theme-preset', 'export format tag');
  eq(exported.version, 1, 'export version');
  ok(typeof exported.exportedAt === 'string' && !Number.isNaN(Date.parse(exported.exportedAt)), 'export timestamp');
  eq(exported.omittedBackgroundImage, true, 'local image noted as omitted');
  eq(exported.customization.background.image, '', 'export never includes image basename');
  eq(exported.customization.background.mode, 'theme', 'image mode falls back to theme in export');
  eq(exported.customization.background.dim, 30, 'background adjustments still exported');
  eq(exported.customization.background.panelTranslucent, true, 'panel translucency exported');
  eq(exported.customization.theme, 'slate', 'theme exported');
  eq(exported.customization.accent, 'custom', 'accent mode exported');
  eq(exported.customization.customAccent, '#FF8800', 'custom accent exported');
  eq(exported.customization.cube.playbackSpeed, 1.5, 'cube settings exported');
  eq(exported.customization.timer.precision, 3, 'timer settings exported');
  eq(exported.customization.audio.volume, 42, 'audio settings exported');
  const raw = JSON.stringify(exported);
  ok(!raw.includes('bg-abc.png'), 'exported json has no local image name');
  ok(!raw.includes('data:image'), 'exported json has no embedded image data');

  const gradientExport = buildThemePresetExport({ background: { mode: 'gradient', gradient: 'ember' } });
  eq(gradientExport.omittedBackgroundImage, false, 'no omitted image for gradient');
  eq(gradientExport.customization.background.mode, 'gradient', 'gradient mode preserved in export');
  eq(gradientExport.customization.background.gradient, 'ember', 'gradient preset preserved in export');
}

// ------------------------------------------------------------- preset import
{
  const custom = sanitizeCustomization({ theme: 'warm', accent: 'rose', background: { mode: 'gradient', gradient: 'aurora' }, timer: { precision: 3 } });
  const exported = buildThemePresetExport(custom);
  const roundTrip = parseThemePresetImport(JSON.stringify(exported));
  eq(roundTrip.ok, true, 'round-trip import ok');
  eq(roundTrip.omittedBackgroundImage, false, 'round-trip has no omitted image');
  eq(roundTrip.customization, custom, 'round-trip customization matches');

  // Bare customization object is accepted too.
  const bare = parseThemePresetImport({ theme: 'oled', accent: 'cyan' });
  eq(bare.ok, true, 'bare customization object accepted');
  eq(bare.customization.theme, 'oled', 'bare import theme');
  eq(bare.customization.accent, 'cyan', 'bare import accent');
  eq(bare.omittedBackgroundImage, false, 'bare import without image');

  // Imported presets never point at a local image file.
  const withImage = parseThemePresetImport(JSON.stringify({
    format: 'cubesolver-theme-preset', version: 1, omittedBackgroundImage: true,
    customization: { theme: 'oled', background: { mode: 'image', image: 'bg-abc.png', dim: 20 } },
  }));
  eq(withImage.ok, true, 'preset with image metadata imports');
  eq(withImage.omittedBackgroundImage, true, 'omitted image flagged');
  eq(withImage.customization.background.image, '', 'imported image cleared');
  eq(withImage.customization.background.mode, 'theme', 'imported image mode becomes theme');
  eq(withImage.customization.background.dim, 20, 'other background settings kept');

  // A malicious preset cannot smuggle traversal names or inline data URLs.
  const evil = parseThemePresetImport(JSON.stringify({
    format: 'cubesolver-theme-preset', version: 1,
    customization: { theme: 'oled', background: { mode: 'image', image: 'data:image/png;base64,AAAA' } },
  }));
  eq(evil.ok, true, 'malicious image value imports safely');
  eq(evil.omittedBackgroundImage, true, 'image mode flagged omitted');
  eq(evil.customization.background.image, '', 'data url image rejected');
  eq(evil.customization.background.mode, 'theme', 'image mode neutralized');
  const traversal = parseThemePresetImport({ customization: { background: { mode: 'gradient', image: '../../secret.png' } } });
  eq(traversal.customization.background.image, '', 'traversal image rejected on import');

  // Unknown keys are stripped; only known customization keys survive.
  const stripped = parseThemePresetImport({ format: 'cubesolver-theme-preset', customization: { theme: 'oled', evil: '<script>', __proto__: { polluted: true } } });
  eq(stripped.ok, true, 'unknown keys ignored');
  eq(Object.keys(stripped.customization).sort(), Object.keys(defaultCustomization()).sort(), 'import result has only known keys');
  eq({}.polluted, undefined, 'prototype not polluted');
  eq(stripped.customization.evil, undefined, 'unknown key dropped');

  // Invalid inputs.
  eq(parseThemePresetImport('not json').ok, false, 'invalid json rejected');
  eq(parseThemePresetImport('{').ok, false, 'broken json rejected');
  eq(parseThemePresetImport(null).ok, false, 'null rejected');
  eq(parseThemePresetImport([]).ok, false, 'array rejected');
  eq(parseThemePresetImport('"text"').ok, false, 'string json rejected');
  eq(parseThemePresetImport(42).ok, false, 'number rejected');
  eq(parseThemePresetImport({}).ok, false, 'empty object rejected');
  eq(parseThemePresetImport({ hello: 'world' }).ok, false, 'unrelated object rejected');
  eq(parseThemePresetImport({ format: 'other-app', customization: { theme: 'oled' } }).ok, false, 'wrong format rejected');
  eq(parseThemePresetImport({ format: 'cubesolver-theme-preset', customization: { theme: 'oled' } }).ok, true, 'matching format accepted');
  ok(typeof parseThemePresetImport('not json').error === 'string', 'parse error message provided');
}

// --------------------------------------------- settings persistence + panels
{
  eq(SETTINGS_TABS, ['solver', 'appearance', 'background', 'cube', 'timer', 'audio', 'data'], 'seven settings tabs');

  const base = defaultSettings();
  eq(base.customization, defaultCustomization(), 'default settings embed default customization');
  const raw = sanitizeSettings({ ...base, customization: { theme: 'oled', accent: 'cyan', background: { mode: 'image', image: '../evil.png', dim: 200 } } });
  eq(raw.customization.theme, 'oled', 'settings sanitize keeps theme');
  eq(raw.customization.accent, 'cyan', 'settings sanitize keeps accent');
  eq(raw.customization.background.image, '', 'settings sanitize rejects unsafe image');
  eq(raw.customization.background.dim, 90, 'settings sanitize clamps dim');
  ok(raw.tps === base.tps && raw.beamWidth === base.beamWidth, 'sanitizing keeps solver heuristics');

  // Saving/reloading through sanitizeSettings preserves customization fields.
  const saved = sanitizeSettings({ ...base, customization: raw.customization });
  eq(saved.customization, raw.customization, 'customization survives a save/load round trip');

  const html = renderSettingsForm(base, null, raw.customization);
  for (const tab of SETTINGS_TABS) {
    ok(html.includes(`id="settings-panel-${tab}"`), `panel ${tab} rendered`);
    ok(html.includes(`data-settings-panel="${tab}"`), `panel ${tab} data attribute`);
  }
  ok(html.includes('id="settings-panel-solver"') && html.includes('role="tabpanel"'), 'panel roles present');
  ok(!/<section class="settings-panel" id="settings-panel-solver"[^>]*\shidden/.test(html), 'solver panel visible by default');
  ok(/<section class="settings-panel" id="settings-panel-appearance"[^>]*\shidden/.test(html), 'appearance panel hidden by default');

  // Every tab renders its key controls.
  const appearance = renderSettingsPanel('appearance', base, null, raw.customization);
  for (const label of ['Theme', 'Accent color', 'Monospace font', 'Interface density', 'Panel borders', 'Reduce motion',
    '3D hover preview on OLL / PLL', 'Preview motion', 'Cube style']) {
    ok(appearance.includes(label), `appearance panel has ${label}`);
  }
  for (const theme of Object.keys(THEME_PRESETS)) ok(appearance.includes(`data-theme="${theme}"`), `theme card ${theme}`);
  for (const accent of Object.keys(ACCENT_PRESETS)) ok(appearance.includes(`data-accent="${accent}"`), `accent swatch ${accent}`);
  ok(appearance.includes('data-cust="customAccent"'), 'custom accent picker present');
  ok(appearance.includes('data-theme="oled"') && appearance.includes('theme-card is-active'), 'active theme reflected');
  ok(/<button[^>]*class="theme-card is-active"[^>]*data-theme="oled"/.test(appearance), 'oled marked active');

  const background = renderSettingsPanel('background', base, null, raw.customization);
  for (const label of ['Background type', 'Apply background to', 'Solid color', 'Gradient', 'Custom image or GIF',
    'Background adjustments', 'Dim', 'Blur', 'Brightness', 'Image fit', 'Image position', 'Frosted translucent panels',
    'Panel opacity', 'Panel blur']) {
    ok(background.includes(label), `background panel has ${label}`);
  }
  ok(background.includes('data-bg-dropzone'), 'background dropzone present');
  ok(background.includes('Choose image…') && background.includes('Remove image'), 'background buttons present');
  ok(background.includes('data-bg-section="solid" hidden'), 'solid section hidden when mode is image');
  ok(background.includes('data-bg-section="gradient" hidden'), 'gradient section hidden when mode is image');

  const cube = renderSettingsPanel('cube', base, null, raw.customization);
  for (const label of ['Sticker palette', 'Plastic and gap darkness', 'Glossy finish', 'Orientation', 'Cross face down',
    'Follow accent color', 'Outline color', 'Highlight mode', 'Outline thickness', 'Non-moving piece dim', 'Default playback speed']) {
    ok(cube.includes(label), `cube panel has ${label}`);
  }
  ok(cube.includes('data-cust="cube.crossFaceDown"'), 'cube panel has cross-face-down checkbox');
  ok(/data-cust="cube\.crossFaceDown"[^>]*checked/.test(cube), 'cross-face-down checked by default');
  for (const face of FACE_KEYS) ok(cube.includes(`data-cust="cube.palette.${face}"`), `cube palette picker ${face}`);
  for (const key of Object.keys(PALETTE_PRESETS)) ok(cube.includes(`data-palette="${key}"`), `palette chip ${key}`);
  ok(cube.includes('Reset to WCA'), 'reset palette chip present');

  const timer = renderSettingsPanel('timer', base, null, sanitizeCustomization({ timer: { precision: 3, colors: { readyFollow: true } } }));
  for (const label of ['Time precision', '2 decimals (12.34)', '3 decimals (12.345)', 'Digit size', 'Hold delay', 'Zen mode',
    'Clock colors', 'Holding', 'Ready', 'Running', 'Ready color follows accent', 'Running color uses theme text']) {
    ok(timer.includes(label), `timer panel has ${label}`);
  }
  ok(timer.includes('value="3" selected'), 'precision 3 selected when saved');
  ok(timer.includes('data-cust="timer.colors.ready" value="#3ECF8E"'), 'default ready color value');
  ok(/data-cust="timer\.colors\.ready"[^>]*disabled/.test(timer), 'ready color disabled when it follows accent');

  const audio = renderSettingsPanel('audio', base, null, raw.customization);
  for (const label of ['Master volume', 'Inspection warning beeps (8 s / 12 s)', 'Subtle timer click', 'New personal best chime',
    '8 s warning', '12 s warning', 'Timer click', 'PB chime']) {
    ok(audio.includes(label), `audio panel has ${label}`);
  }
  for (const sound of ['warn8', 'warn12', 'click', 'pb']) ok(audio.includes(`data-sound="${sound}"`), `audio test button ${sound}`);

  const data = renderSettingsPanel('data', base, null, raw.customization);
  for (const label of ['Check for updates', 'Export theme preset (.json)', 'Import theme preset (.json)',
    'Open data folder', 'Reset appearance &amp; audio', 'Reset appearance &amp; audio settings?', 'Solver settings, learned algorithms, timer solves, and Trainer history are never touched.']) {
    ok(data.includes(label), `data panel has ${label}`);
  }
  ok(data.includes('data-action="confirm-reset-appearance"') && data.includes('data-action="cancel-reset-appearance"'), 'inline reset confirmation present');

  // Solver tab still carries the solver-only footer controls (in index.html) and recog gating hooks.
  const solver = renderSettingsPanel('solver', base);
  ok(solver.includes('data-recog-fields') && solver.includes('data-recog-dependent'), 'solver recog gating hooks present');
  for (const title of ['Search depth &amp; budgets', 'Advanced recognition constants', 'Move base weights']) {
    ok(solver.includes(title), `solver collapsible ${title}`);
  }

  // Reading customization controls back from the form.
  const defaults = defaultCustomization();
  const inputs = [
    { dataset: { cust: 'theme' }, type: 'hidden', value: 'oled' },
    { dataset: { cust: 'accent' }, type: 'hidden', value: 'custom' },
    { dataset: { cust: 'customAccent' }, type: 'color', value: '#ff00aa' },
    { dataset: { cust: 'monoFont' }, type: 'select-one', value: 'fira' },
    { dataset: { cust: 'density' }, type: 'select-one', value: 'compact' },
    { dataset: { cust: 'borders' }, type: 'select-one', value: 'borderless' },
    { dataset: { cust: 'background.mode' }, type: 'select-one', value: 'solid' },
    { dataset: { cust: 'background.solidColor' }, type: 'color', value: '#123456' },
    { dataset: { cust: 'background.dim' }, type: 'range', value: '45' },
    { dataset: { cust: 'background.panelTranslucent' }, type: 'checkbox', checked: true },
    { dataset: { cust: 'cube.palette.U' }, type: 'color', value: '#abcdef' },
    { dataset: { cust: 'cube.highlight.color' }, type: 'color', value: '#123456' },
    { dataset: { cust: 'cube.highlight.mode' }, type: 'select-one', value: 'next' },
    { dataset: { cust: 'cube.playbackSpeed' }, type: 'select-one', value: '1.5' },
    { dataset: { cust: 'cube.crossFaceDown' }, type: 'checkbox', checked: false },
    { dataset: { cust: 'timer.precision' }, type: 'select-one', value: '3' },
    { dataset: { cust: 'timer.zenMode' }, type: 'checkbox', checked: true },
    { dataset: { cust: 'timer.holdDelayMs' }, type: 'range', value: '450' },
    { dataset: { cust: 'timer.colors.readyFollow' }, type: 'checkbox', checked: false },
    { dataset: { cust: 'audio.volume' }, type: 'range', value: '35' },
    { dataset: { cust: 'audio.pbChime' }, type: 'checkbox', checked: false },
  ];
  let followChecked = false;
  const form = {
    querySelectorAll: (sel) => (sel === '[data-cust]' ? inputs : []),
    querySelector: (sel) => (sel === '[data-highlight-follow-accent]' ? { checked: followChecked } : null),
  };
  const read = readCustomizationForm(form, defaults);
  eq(read.theme, 'oled', 'read form theme');
  eq(read.accent, 'custom', 'read form accent');
  eq(read.customAccent, '#FF00AA', 'read form custom accent');
  eq(read.monoFont, 'fira', 'read form mono font');
  eq(read.density, 'compact', 'read form density');
  eq(read.borders, 'borderless', 'read form borders');
  eq(read.background.mode, 'solid', 'read form background mode');
  eq(read.background.solidColor, '#123456', 'read form solid color');
  eq(read.background.dim, 45, 'read form dim (number)');
  eq(read.background.panelTranslucent, true, 'read form translucent checkbox');
  eq(read.cube.palette.U, '#ABCDEF', 'read form palette U');
  eq(read.cube.highlight.color, '#123456', 'read form highlight color');
  eq(read.cube.highlight.mode, 'next', 'read form highlight mode');
  eq(read.cube.playbackSpeed, 1.5, 'read form playback speed (number)');
  eq(read.cube.crossFaceDown, false, 'read form crossFaceDown checkbox');
  eq(read.timer.precision, 3, 'read form precision');
  eq(read.timer.zenMode, true, 'read form zen checkbox');
  eq(read.timer.holdDelayMs, 450, 'read form hold delay (number)');
  eq(read.timer.colors.readyFollow, false, 'read form readyFollow checkbox');
  eq(read.audio.volume, 35, 'read form volume');
  eq(read.audio.pbChime, false, 'read form pb chime');

  followChecked = true;
  const readFollow = readCustomizationForm(form, defaults);
  eq(readFollow.cube.highlight.color, 'accent', 'follow-accent checkbox forces accent highlight');
  eq(readFollow.accent, 'custom', 'accent stays custom');
  eq(defaults.cube.palette.U, WCA_PALETTE.U, 'base customization not mutated by readCustomizationForm');
  // Custom accent colour only applies while accent mode is custom.
  inputs.find((i) => i.dataset.cust === 'accent').value = 'mint';
  eq(readCustomizationForm(form, defaults).accent, 'mint', 'non-custom accent ignores custom hex');
  eq(readCustomizationForm(null, defaults), defaults, 'null form returns base customization');
}

console.log(`customization tests passed (${checks} checks)`);
