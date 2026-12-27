// Appearance / customization engine: sanitization, CSS variables, presets I/O,
// background DOM application and settings-form wiring.
// Run: node test/customization.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BACKGROUND_SCHEME, BACKGROUND_HOST, BACKGROUND_EXTENSIONS,
  THEME_PRESETS, ACCENT_PRESETS, MONO_FONTS, DENSITY_OPTIONS, BORDER_OPTIONS,
  GRADIENT_PRESETS, WCA_PALETTE, PALETTE_PRESETS, FACE_KEYS,
  isHexColor, normalizeHex, hexToRgb, rgba, isSafeBackgroundName, backgroundUrl,
  defaultBackground, defaultCubeCustomization, defaultTimerCustomization, defaultAudioCustomization,
  defaultCustomization, sanitizeCustomization, accentColor, themeBaseColor, highlightColorFor,
  libraryPaletteFrom, cubeAppearanceFor, themeCssVars, themeAmbientBackground, applyCustomization,
  buildThemePresetExport, parseThemePresetImport,
  CONTRAST_INK_DARK, CONTRAST_INK_LIGHT, CONTRAST_LIGHT_BG_ACCENT, CONTRAST_LIGHT_BG_INK, CONTRAST_DARK_BG_INK,
  CONTRAST_POLARITY_CROSSOVER, polarityForLuminance,
  srgbToLinearChannel, linearToSrgbChannel, srgbToLinearRgb, linearToSrgbRgb, relativeLuminanceLinear,
  relativeLuminanceRgb, contrastRatio, gradientAverageRgb, effectiveBackdropRgb, compositeLinearRgb,
  adaptiveContrastTokens, backdropContrastTokens, refreshBackgroundContrast,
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
function near(actual, expected, label, eps = 1e-6) {
  if (typeof actual !== 'number' || Math.abs(actual - expected) > eps) {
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

// ------------------------------------------------------- auto text contrast
{
  // Default + sanitizer.
  eq(defaultBackground().autoTextContrast, true, 'auto text contrast on by default');
  eq(sanitizeCustomization({ background: { autoTextContrast: false } }).background.autoTextContrast, false, 'auto text contrast can be disabled');
  eq(sanitizeCustomization({ background: { autoTextContrast: 'nope' } }).background.autoTextContrast, true, 'invalid auto text contrast falls back to on');
  eq(themeCssVars(defaultCustomization())['--fg-on-bg'], THEME_PRESETS.charcoal.vars['--text'], 'theme vars include default fg-on-bg');
  eq(themeCssVars(defaultCustomization())['--fg-on-bg-halo'], 'none', 'theme vars include default halo');
  eq(themeCssVars(defaultCustomization())['--fg-on-bg-tint'], 'transparent', 'theme vars include default tint');
  eq(themeCssVars(defaultCustomization())['--fg-on-bg-accent'], ACCENT_PRESETS.mint.color, 'theme vars include default floating accent');
  eq(themeCssVars(defaultCustomization())['--fg-on-bg-plate'], 'transparent', 'theme vars include default topbar plate');
  eq(themeCssVars(defaultCustomization())['--divider-on-bg'], THEME_PRESETS.charcoal.vars['--border-soft'], 'theme vars include default divider');
  const bgPanelHtml = renderSettingsPanel('background', defaultSettings(), null, defaultCustomization());
  ok(bgPanelHtml.includes('data-cust="background.autoTextContrast"'), 'background panel renders the readability tint toggle');
  ok(bgPanelHtml.includes('Readability tint'), 'readability tint toggle is labelled');
  ok(bgPanelHtml.includes('always switch between crisp dark and light ink'), 'toggle description explains polarity always follows the backdrop');
  ok(!bgPanelHtml.includes('soft halo'), 'toggle description no longer mentions a halo');
  ok(bgPanelHtml.includes('subtle full-window tint'), 'toggle description explains the subtle tint');

  // WCAG luminance + contrast ratios.
  near(relativeLuminanceRgb({ r: 0, g: 0, b: 0 }), 0, 'black luminance');
  near(relativeLuminanceRgb({ r: 255, g: 255, b: 255 }), 1, 'white luminance');
  near(relativeLuminanceRgb({ r: 255, g: 0, b: 0 }), 0.2126, 'red luminance coefficient');
  near(contrastRatio(1, 0), 21, 'white on black contrast');
  near(contrastRatio(0.2, 0.2), 1, 'same luminance contrast');
  near(relativeLuminanceRgb({ r: 255, g: 255, b: 255 }), relativeLuminanceRgb({ r: 255, g: 255, b: 255 }), 'stable luminance');
  ok(relativeLuminanceRgb({ r: 255, g: 255, b: 255 }) > relativeLuminanceRgb(hexToRgb(CONTRAST_INK_DARK)), 'white brighter than dark ink');
  ok(relativeLuminanceRgb(hexToRgb(CONTRAST_INK_LIGHT)) > relativeLuminanceRgb(hexToRgb(CONTRAST_INK_DARK)), 'light ink brighter than dark ink');

  // Gradient averaging matches the hex stops.
  const avg = gradientAverageRgb('midnight');
  ok(avg && Number.isFinite(avg.r) && Number.isFinite(avg.g) && Number.isFinite(avg.b), 'gradient average returns rgb');
  const auroraAvg = gradientAverageRgb('aurora');
  const auroraHexes = GRADIENT_PRESETS.aurora.css.match(/#[0-9a-fA-F]{6}/g);
  const manual = auroraHexes.reduce((acc, hex) => {
    const c = hexToRgb(hex);
    return { r: acc.r + c.r / auroraHexes.length, g: acc.g + c.g / auroraHexes.length, b: acc.b + c.b / auroraHexes.length };
  }, { r: 0, g: 0, b: 0 });
  near(auroraAvg.r, manual.r, 'gradient average red');
  near(auroraAvg.g, manual.g, 'gradient average green');
  near(auroraAvg.b, manual.b, 'gradient average blue');

  // sRGB <-> linear conversion and linear-light alpha compositing.
  near(srgbToLinearChannel(0), 0, 'sRGB 0 -> linear 0');
  near(srgbToLinearChannel(255), 1, 'sRGB 255 -> linear 1');
  near(srgbToLinearChannel(10), (10 / 255) / 12.92, 'sRGB dark toe is linear');
  near(srgbToLinearChannel(128), Math.pow((128 / 255 + 0.055) / 1.055, 2.4), 'sRGB 128 -> linear');
  for (const v of [0, 24, 64, 128, 188, 255]) {
    near(linearToSrgbChannel(srgbToLinearChannel(v)), v, `sRGB round-trip ${v}`, 1e-9);
  }
  near(relativeLuminanceLinear(srgbToLinearRgb({ r: 255, g: 0, b: 0 })), 0.2126, 'linear red luminance');
  const halfOverlay = compositeLinearRgb({ r: 255, g: 255, b: 255 }, {
    overlays: [{ rgb: { r: 0, g: 0, b: 0 }, alpha: 0.5 }],
  });
  near(halfOverlay.r, 187.51603, 'linear black 50% over white encodes to ~188', 1e-4);
  near(relativeLuminanceRgb(halfOverlay), 0.5, 'linear black 50% leaves luminance 0.5', 1e-9);
  const stacked = compositeLinearRgb({ r: 255, g: 255, b: 255 }, {
    overlays: [
      { rgb: { r: 0, g: 0, b: 0 }, alpha: 0.5 },
      { rgb: { r: 255, g: 255, b: 255 }, alpha: 0.5 },
    ],
  });
  near(relativeLuminanceRgb(stacked), 0.75, 'overlays composite in order in linear light', 1e-9);

  // Effective backdrop composes brightness then the black dim overlay in
  // linear light (sRGB -> linear -> blend -> sRGB), not raw sRGB scaling.
  const solidWhite = effectiveBackdropRgb({ mode: 'solid', solidColor: '#FFFFFF', brightness: 100, dim: 0 });
  near(solidWhite.r, 255, 'white backdrop red');
  const dimmed = effectiveBackdropRgb({ mode: 'solid', solidColor: '#FFFFFF', brightness: 100, dim: 50 });
  near(dimmed.r, 187.51603, 'dim 50 composited in linear light keeps half luminance', 1e-4);
  near(dimmed.g, 187.51603, 'dim 50 green', 1e-4);
  near(dimmed.b, 187.51603, 'dim 50 blue', 1e-4);
  near(relativeLuminanceRgb(dimmed), 0.5, 'dim 50 white luminance is 0.5', 1e-9);
  ok(Math.abs(dimmed.r - 127.5) > 50, 'dim is not raw sRGB scaling');
  const bright = effectiveBackdropRgb({ mode: 'solid', solidColor: '#808080', brightness: 125, dim: 0 });
  near(bright.r, 141.83834, 'brightness 125 scales linear light', 1e-4);
  const clamped = effectiveBackdropRgb({ mode: 'solid', solidColor: '#808080', brightness: 500, dim: 0 });
  near(clamped.r, 141.83834, 'brightness clamps to 125%', 1e-4);
  eq(effectiveBackdropRgb({ mode: 'image', image: 'a.png' }, null), null, 'image backdrop needs a probe');
  const probed = effectiveBackdropRgb({ mode: 'image', image: 'a.png', brightness: 100, dim: 0 }, { r: 240, g: 238, b: 235 });
  near(probed.r, 240, 'image backdrop uses probe red');
  eq(effectiveBackdropRgb({ mode: 'theme' }, null), null, 'theme backdrop has no effective color');

  // Adaptive tokens: light vs dark vs mixed.
  eq(CONTRAST_INK_DARK, '#0B0F12', 'crisp dark ink constant');
  eq(CONTRAST_LIGHT_BG_INK.fg, '#0B0F12', 'light-background primary ink');
  eq(CONTRAST_LIGHT_BG_INK.soft, 'rgba(11, 15, 18, 0.86)', 'light-background soft ink');
  eq(CONTRAST_LIGHT_BG_INK.muted, 'rgba(11, 15, 18, 0.78)', 'light-background muted ink');
  eq(CONTRAST_LIGHT_BG_INK.subtle, 'rgba(11, 15, 18, 0.56)', 'light-background subtle ink');
  eq(CONTRAST_LIGHT_BG_INK.divider, 'rgba(11, 15, 18, 0.18)', 'light-background divider ink');
  eq(CONTRAST_LIGHT_BG_INK.halo, 'none', 'light-background palette has no halo');
  eq(CONTRAST_DARK_BG_INK.fg, '#F3F4F6', 'dark-background primary ink');
  eq(CONTRAST_DARK_BG_INK.soft, 'rgba(243, 244, 246, 0.88)', 'dark-background soft ink');
  eq(CONTRAST_DARK_BG_INK.muted, 'rgba(243, 244, 246, 0.74)', 'dark-background muted ink');
  eq(CONTRAST_DARK_BG_INK.subtle, 'rgba(243, 244, 246, 0.58)', 'dark-background subtle ink');
  eq(CONTRAST_DARK_BG_INK.divider, 'rgba(243, 244, 246, 0.18)', 'dark-background divider ink');
  eq(CONTRAST_DARK_BG_INK.halo, 'none', 'dark-background palette has no halo');
  eq(CONTRAST_LIGHT_BG_INK.tint, 'rgba(255, 255, 255, 0.2)', 'light-background tint stays subtle');
  eq(CONTRAST_LIGHT_BG_INK.plate, 'rgba(255, 255, 255, 0.55)', 'light topbar plate softened from 0.72 for flat light wallpapers');
  eq(CONTRAST_DARK_BG_INK.plate, 'rgba(10, 12, 14, 0.66)', 'dark topbar plate unchanged');
  ok(CONTRAST_LIGHT_BG_ACCENT === '#047857' || CONTRAST_LIGHT_BG_ACCENT === '#059669', 'deep emerald floating accent constant');
  const onWhite = adaptiveContrastTokens({ r: 255, g: 255, b: 255 }, { accent: '#3ECF8E' });
  eq(onWhite.direction, 'light-background', 'white backdrop picks dark ink');
  eq(onWhite.tone, 'light', 'white backdrop reports the light tone flag');
  eq(onWhite.fg, CONTRAST_LIGHT_BG_INK.fg, 'white backdrop fg is dark ink');
  eq(onWhite.divider, CONTRAST_LIGHT_BG_INK.divider, 'white backdrop divider is dark ink');
  eq(onWhite.halo, 'none', 'clean light backdrop needs no halo');
  eq(onWhite.tint, 'transparent', 'clean light backdrop needs no tint');
  eq(onWhite.accent, CONTRAST_LIGHT_BG_ACCENT, 'white backdrop shifts mint accent to deep emerald');
  eq(onWhite.link, CONTRAST_LIGHT_BG_ACCENT, 'white backdrop link uses the deep emerald accent');
  ok(contrastRatio(relativeLuminanceRgb(hexToRgb(onWhite.link)), 1) >= 3, 'link ink reaches 3:1 on white');
  const onBlack = adaptiveContrastTokens({ r: 0, g: 0, b: 0 }, { accent: '#3ECF8E' });
  eq(onBlack.direction, 'dark-background', 'black backdrop picks light ink');
  eq(onBlack.tone, 'dark', 'black backdrop reports the dark tone flag');
  eq(onBlack.fg, CONTRAST_DARK_BG_INK.fg, 'black backdrop fg is white');
  eq(onBlack.divider, CONTRAST_DARK_BG_INK.divider, 'black backdrop divider is light ink');
  eq(onBlack.halo, 'none', 'clean dark backdrop needs no halo');
  eq(onBlack.tint, 'transparent', 'clean dark backdrop needs no tint');
  eq(onBlack.accent, '#3ECF8E', 'dark backdrop keeps the bright accent');
  eq(onBlack.plate, CONTRAST_DARK_BG_INK.plate, 'dark backdrop topbar plate');
  const onMid = adaptiveContrastTokens({ r: 121, g: 121, b: 121 }, { accent: '#3ECF8E' });
  ok(onMid.busy, 'worst-case mid grey asks for contrast help');
  eq(onMid.halo, 'none', 'mid grey never adds a text halo');
  ok(onMid.tint !== 'transparent' && onMid.tint === CONTRAST_LIGHT_BG_INK.tint, 'mid grey adds the subtle full-window tint');
  const onBusy = adaptiveContrastTokens({ r: 30, g: 30, b: 30 }, { spread: 0.45, accent: '#3ECF8E' });
  ok(onBusy.busy, 'large luminance spread marks backdrop busy');
  eq(onBusy.halo, 'none', 'busy dark backdrop still has no halo');
  eq(onBusy.tint, CONTRAST_DARK_BG_INK.tint, 'busy dark backdrop gets the dark full-window tint');
  const onMuted = adaptiveContrastTokens({ r: 250, g: 250, b: 250 }, { spread: 0.1, accent: '#3ECF8E' });
  ok(!onMuted.busy && onMuted.halo === 'none' && onMuted.tint === 'transparent', 'small spread stays clean');
  const busyNoTint = adaptiveContrastTokens({ r: 30, g: 30, b: 30 }, { spread: 0.45, accent: '#3ECF8E', allowTint: false });
  eq(busyNoTint.tone, 'dark', 'busy backdrop with tint disabled still reports the dark tone');
  eq(busyNoTint.fg, CONTRAST_DARK_BG_INK.fg, 'busy backdrop with tint disabled still uses light ink');
  eq(busyNoTint.tint, 'transparent', 'allowTint false never applies a tint');
  const busyLightNoTint = adaptiveContrastTokens({ r: 214, g: 206, b: 198 }, { spread: 0.85, accent: '#3ECF8E', allowTint: false });
  eq(busyLightNoTint.tone, 'light', 'busy light backdrop with tint disabled still reports the light tone');
  eq(busyLightNoTint.fg, CONTRAST_LIGHT_BG_INK.fg, 'busy light backdrop with tint disabled still uses dark ink');
  eq(busyLightNoTint.tint, 'transparent', 'allowTint false skips the light tint too');
  const lowLink = adaptiveContrastTokens({ r: 140, g: 140, b: 140 }, { accent: '#8A8A8A' });
  ok(contrastRatio(relativeLuminanceRgb(hexToRgb(lowLink.link)), relativeLuminanceRgb({ r: 140, g: 140, b: 140 })) >= 3, 'low-contrast accent link falls back to readable ink');
  const onLightTeal = adaptiveContrastTokens({ r: 143, g: 217, b: 210 }, { accent: '#3ECF8E' });
  eq(onLightTeal.direction, 'light-background', 'light teal backdrop picks dark ink');
  eq(onLightTeal.accent, CONTRAST_LIGHT_BG_ACCENT, 'light teal backdrop shifts mint accent to deep emerald');
  eq(onLightTeal.tint, 'transparent', 'clean light teal backdrop needs no tint');

  // Strict WCAG polarity crossover between light ink #F3F4F6 and dark ink
  // #0B0F12 sits at L ~= 0.1782 (~0.179, sRGB grey around #757575).
  eq(CONTRAST_INK_LIGHT, '#F3F4F6', 'light ink constant matches the default theme text');
  eq(CONTRAST_DARK_BG_INK.fg, '#F3F4F6', 'dark-background adaptive ink matches the light ink constant');
  near(CONTRAST_POLARITY_CROSSOVER, 0.1781668, 'polarity crossover from WCAG ink luminances', 1e-6);
  ok(CONTRAST_POLARITY_CROSSOVER > 0.177 && CONTRAST_POLARITY_CROSSOVER < 0.18, 'crossover is about 0.179');
  const darkInkLum = relativeLuminanceRgb(hexToRgb(CONTRAST_INK_DARK));
  const lightInkLum = relativeLuminanceRgb(hexToRgb(CONTRAST_INK_LIGHT));
  near(
    CONTRAST_POLARITY_CROSSOVER,
    Math.sqrt((lightInkLum + 0.05) * (darkInkLum + 0.05)) - 0.05,
    'crossover equalises both ink contrast ratios',
  );
  near(contrastRatio(CONTRAST_POLARITY_CROSSOVER, darkInkLum), contrastRatio(CONTRAST_POLARITY_CROSSOVER, lightInkLum), 'crossover contrasts match', 1e-12);
  ok(contrastRatio(CONTRAST_POLARITY_CROSSOVER - 0.002, lightInkLum) > contrastRatio(CONTRAST_POLARITY_CROSSOVER - 0.002, darkInkLum), 'below crossover light ink has higher contrast');
  ok(contrastRatio(CONTRAST_POLARITY_CROSSOVER + 0.002, darkInkLum) > contrastRatio(CONTRAST_POLARITY_CROSSOVER + 0.002, lightInkLum), 'above crossover dark ink has higher contrast');
  eq(polarityForLuminance(CONTRAST_POLARITY_CROSSOVER - 0.002), 'dark-background', 'below crossover picks light ink');
  eq(polarityForLuminance(CONTRAST_POLARITY_CROSSOVER + 0.002), 'light-background', 'above crossover picks dark ink');
  eq(polarityForLuminance(0.1), 'dark-background', 'L 0.1 picks light ink');
  eq(polarityForLuminance(0.3), 'light-background', 'L 0.3 picks dark ink');
  // sRGB #757575 (L ~= 0.1779) sits below the crossover; #767676 (~0.1812) above.
  const gray117 = adaptiveContrastTokens({ r: 117, g: 117, b: 117 }, { accent: '#3ECF8E' });
  eq(gray117.direction, 'dark-background', 'sRGB #757575 picks light ink');
  eq(gray117.fg, CONTRAST_DARK_BG_INK.fg, '#757575 fg is light ink');
  const gray118 = adaptiveContrastTokens({ r: 118, g: 118, b: 118 }, { accent: '#3ECF8E' });
  eq(gray118.direction, 'light-background', 'sRGB #767676 picks dark ink');
  eq(gray118.fg, CONTRAST_LIGHT_BG_INK.fg, '#767676 fg is dark ink');
  ok(relativeLuminanceRgb({ r: 117, g: 117, b: 117 }) < CONTRAST_POLARITY_CROSSOVER, '#757575 luminance below crossover');
  ok(relativeLuminanceRgb({ r: 118, g: 118, b: 118 }) > CONTRAST_POLARITY_CROSSOVER, '#767676 luminance above crossover');

  // Bright backdrops dimmed dark cross from dark ink to light ink exactly at
  // the crossover: dim 82% -> L 0.18 (dark ink + light tint), dim 83% -> L 0.17
  // (light ink + dark tint). Linear dimming is required for these numbers.
  const dim82 = effectiveBackdropRgb({ mode: 'solid', solidColor: '#FFFFFF', brightness: 100, dim: 82 });
  const dim83 = effectiveBackdropRgb({ mode: 'solid', solidColor: '#FFFFFF', brightness: 100, dim: 83 });
  near(relativeLuminanceRgb(dim82), 0.18, 'white dim 82% leaves L 0.18', 1e-9);
  near(relativeLuminanceRgb(dim83), 0.17, 'white dim 83% leaves L 0.17', 1e-9);
  const tok82 = adaptiveContrastTokens(dim82, { accent: '#3ECF8E' });
  eq(tok82.direction, 'light-background', 'L 0.18 stays on dark ink');
  eq(tok82.fg, CONTRAST_LIGHT_BG_INK.fg, 'L 0.18 fg is dark ink');
  eq(tok82.tint, CONTRAST_LIGHT_BG_INK.tint, 'L 0.18 adds the light tint');
  const tok83 = adaptiveContrastTokens(dim83, { accent: '#3ECF8E' });
  eq(tok83.direction, 'dark-background', 'L 0.17 flips to light ink');
  eq(tok83.fg, CONTRAST_DARK_BG_INK.fg, 'L 0.17 fg is light ink');
  eq(tok83.tint, CONTRAST_DARK_BG_INK.tint, 'L 0.17 adds the dark tint');
  ok(tok83.accent !== CONTRAST_LIGHT_BG_ACCENT, 'L 0.17 does not use the light-background deep emerald');
  ok(contrastRatio(tok83.luminance, relativeLuminanceRgb(hexToRgb(tok83.accent))) >= 3, 'L 0.17 accent is lifted to 3:1');
  const brightProbe = { r: 242, g: 238, b: 232, minLuminance: 0.7, maxLuminance: 1 };
  const brightImageBackdrop = effectiveBackdropRgb(
    { mode: 'image', image: 'bright.png', brightness: 100, dim: 85 },
    brightProbe,
  );
  near(
    relativeLuminanceRgb(brightImageBackdrop),
    relativeLuminanceRgb({ r: 242, g: 238, b: 232 }) * 0.15,
    'bright image dim composes in linear light',
    1e-9,
  );
  ok(relativeLuminanceRgb(brightImageBackdrop) < CONTRAST_POLARITY_CROSSOVER, 'bright image dimmed 85% composited below crossover');
  const brightImageTokens = backdropContrastTokens(
    { background: { mode: 'image', image: 'bright.png', brightness: 100, dim: 85, autoTextContrast: true } },
    { ok: true, ...brightProbe, luminance: 0.86 },
  );
  eq(brightImageTokens.vars['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'bright image dimmed dark uses light ink');
  eq(brightImageTokens.tokens.direction, 'dark-background', 'bright image dimmed dark direction');
  ok(brightImageTokens.vars['--fg-on-bg-accent'] !== CONTRAST_LIGHT_BG_ACCENT, 'bright image dimmed dark does not use the deep emerald');
  ok(contrastRatio(brightImageTokens.tokens.luminance, relativeLuminanceRgb(hexToRgb(brightImageTokens.vars['--fg-on-bg-accent']))) >= 3, 'bright image dimmed dark accent reaches 3:1');
  eq(brightImageTokens.vars['--fg-on-bg-plate'], CONTRAST_DARK_BG_INK.plate, 'bright image dimmed dark topbar plate is dark');
  ok(brightImageTokens.tokens.luminance < 0.179, 'bright image dimmed dark final luminance below 0.179');

  // backdropContrastTokens guards: the tint toggle only controls the tint,
  // never the ink polarity.
  eq(backdropContrastTokens({ background: { mode: 'theme' } }), null, 'no adaptive tokens for theme mode');
  eq(backdropContrastTokens({ background: { mode: 'image', image: 'bg.png' } }, null), null, 'no adaptive tokens until image probe arrives');
  const solidNoTint = backdropContrastTokens({ background: { mode: 'solid', solidColor: '#FFFFFF', autoTextContrast: false } });
  eq(solidNoTint.vars['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'tint off still switches solid white to dark ink');
  eq(solidNoTint.vars['--fg-on-bg-muted'], CONTRAST_LIGHT_BG_INK.muted, 'tint off still uses the dark muted ink');
  eq(solidNoTint.vars['--divider-on-bg'], CONTRAST_LIGHT_BG_INK.divider, 'tint off still uses the dark divider');
  eq(solidNoTint.vars['--fg-on-bg-tint'], 'transparent', 'tint off skips the tint');
  eq(solidNoTint.tokens.tone, 'light', 'tint off still reports the light tone');
  eq(solidNoTint.vars['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'tint off still uses deep emerald on light backdrops');
  const darkNoTint = backdropContrastTokens({ background: { mode: 'solid', solidColor: '#0B0D0F', autoTextContrast: false } });
  eq(darkNoTint.vars['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'tint off switches a dark backdrop to light ink');
  eq(darkNoTint.vars['--fg-on-bg-muted'], CONTRAST_DARK_BG_INK.muted, 'tint off uses coherent light muted ink on dark backdrop');
  eq(darkNoTint.vars['--fg-on-bg-accent'], ACCENT_PRESETS.mint.color, 'tint off keeps the bright accent on dark backdrops');
  eq(darkNoTint.tokens.tone, 'dark', 'tint off reports the dark tone for dark backdrops');
  const busyProbe = { ok: true, r: 90, g: 88, b: 86, luminance: 0.1, minLuminance: 0.02, maxLuminance: 0.8 };
  const busyNoTintBackdrop = backdropContrastTokens(
    { background: { mode: 'image', image: 'busy.png', autoTextContrast: false } },
    busyProbe,
  );
  eq(busyNoTintBackdrop.vars['--fg-on-bg-tint'], 'transparent', 'busy image with tint off stays untinted');
  eq(busyNoTintBackdrop.vars['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'busy image with tint off still uses light ink');
  const busyAllowTint = backdropContrastTokens(
    { background: { mode: 'image', image: 'busy.png', autoTextContrast: false } },
    busyProbe,
    { allowTint: true },
  );
  eq(busyAllowTint.vars['--fg-on-bg-tint'], CONTRAST_DARK_BG_INK.tint, 'allowTint override can still add the readability tint');
  const solidTokens = backdropContrastTokens({ background: { mode: 'solid', solidColor: '#FFFFFF', dim: 0, brightness: 100, autoTextContrast: true } });
  eq(solidTokens.vars['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'solid white switches --fg-on-bg to dark ink');
  eq(solidTokens.vars['--fg-on-bg-muted'], CONTRAST_LIGHT_BG_INK.muted, 'solid white uses crisp muted ink');
  eq(solidTokens.vars['--fg-on-bg-tint'], 'transparent', 'clean solid white has no tint');
  eq(solidTokens.vars['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'solid white uses the deep emerald floating accent');
  eq(solidTokens.vars['--timer-running-color'], CONTRAST_LIGHT_BG_INK.fg, 'default running clock follows adaptive ink');
  eq(solidTokens.vars['--timer-ready-color'], CONTRAST_LIGHT_BG_ACCENT, 'follow-accent ready clock uses the deep emerald');
  eq(solidTokens.tokens.direction, 'light-background', 'solid white direction');
  const customRun = backdropContrastTokens({
    background: { mode: 'solid', solidColor: '#FFFFFF', dim: 0, brightness: 100, autoTextContrast: true },
    timer: { colors: { runningDefault: false, running: '#FF0000', readyFollow: false, ready: '#00FF00' } },
  });
  ok(!('--timer-running-color' in customRun.vars), 'custom running clock colour is preserved');
  ok(!('--timer-ready-color' in customRun.vars), 'custom ready clock colour is preserved');

  // DOM application: restoring defaults, timer scope and async image probe.
  const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const makeRoot = () => {
    const props = {};
    return {
      props,
      dataset: {},
      classList: makeClassList(),
      style: { setProperty(k, v) { props[k] = String(v); } },
    };
  };
  const mediaEl = { style: { cssText: '' } };
  const dimEl = { style: {} };
  const layer = {
    hidden: false,
    classList: makeClassList(),
    querySelector(sel) { return sel.includes('media') ? mediaEl : dimEl; },
  };
  const body = { classList: makeClassList(), dataset: { view: 'solver' }, firstChild: null };
  let probeCalls = [];
  let resolveProbe = null;
  const windowStub = {
    cubesolver: {
      backgroundLuminance(name) {
        probeCalls.push(name);
        return new Promise((res) => { resolveProbe = res; });
      },
    },
  };
  const documentStub = {
    body,
    documentElement: { dataset: {} },
    getElementById(id) { return id === 'app-background' ? layer : null; },
    createElement() { throw new Error('no element creation expected'); },
  };
  Object.defineProperty(globalThis, 'document', { value: documentStub, writable: true, configurable: true });
  Object.defineProperty(globalThis, 'window', { value: windowStub, writable: true, configurable: true });
  try {
    const root = makeRoot();
    const docEl = documentStub.documentElement;
    const defaultFg = THEME_PRESETS.charcoal.vars['--text'];
    const defaultAccent = ACCENT_PRESETS.mint.color;
    const defaultDivider = THEME_PRESETS.charcoal.vars['--border-soft'];
    const applyTo = (c) => applyCustomization(root, c, null);
    const tone = () => root.dataset.bgTone;
    const bodyTone = () => body.dataset.bgTone;
    const docTone = () => docEl.dataset.bgTone;

    // Theme mode resets everything to the default tokens and clears the tone flag.
    applyTo({ theme: 'charcoal', background: { mode: 'theme' } });
    eq(root.props['--fg-on-bg'], defaultFg, 'theme resets --fg-on-bg');
    eq(root.props['--fg-on-bg-halo'], 'none', 'theme resets halo');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'theme resets tint');
    eq(root.props['--fg-on-bg-accent'], defaultAccent, 'theme resets floating accent');
    eq(root.props['--timer-ready-color'], defaultAccent, 'theme resets ready clock colour');
    eq(root.props['--fg-on-bg-plate'], 'transparent', 'theme resets plate');
    eq(root.props['--divider-on-bg'], defaultDivider, 'theme resets divider token');
    eq(tone(), undefined, 'theme clears root data-bg-tone');
    eq(bodyTone(), undefined, 'theme clears body data-bg-tone');
    eq(docTone(), undefined, 'theme clears documentElement data-bg-tone');
    eq(body.classList.contains('has-wallpaper-visible'), false, 'legacy wallpaper class is never set');
    eq(body.classList.contains('has-light-wallpaper'), false, 'legacy light wallpaper class is never set');

    // Solid white wallpaper switches to dark ink and sets the single light tone.
    applyTo({ theme: 'charcoal', background: { mode: 'solid', solidColor: '#FFFFFF', autoTextContrast: true, scope: 'all' } });
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'white wallpaper uses dark ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_LIGHT_BG_INK.muted, 'white wallpaper muted ink');
    eq(root.props['--fg-on-bg-subtle'], CONTRAST_LIGHT_BG_INK.subtle, 'white wallpaper subtle ink');
    eq(root.props['--divider-on-bg'], CONTRAST_LIGHT_BG_INK.divider, 'white wallpaper divider ink');
    eq(root.props['--fg-on-bg-halo'], 'none', 'white wallpaper has no halo');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'clean white wallpaper has no tint');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'white wallpaper shifts the floating accent to deep emerald');
    eq(root.props['--fg-on-bg-link'], CONTRAST_LIGHT_BG_ACCENT, 'white wallpaper link uses deep emerald');
    eq(root.props['--timer-running-color'], CONTRAST_LIGHT_BG_INK.fg, 'running clock follows adaptive ink');
    eq(root.props['--timer-ready-color'], CONTRAST_LIGHT_BG_ACCENT, 'ready clock follows the deep emerald accent');
    eq(root.props['--fg-on-bg-plate'], CONTRAST_LIGHT_BG_INK.plate, 'topbar plate follows adaptive ink');
    eq(tone(), 'light', 'white wallpaper sets root data-bg-tone=light');
    eq(bodyTone(), 'light', 'white wallpaper mirrors the tone on body');
    eq(docTone(), 'light', 'white wallpaper mirrors the tone on documentElement');
    eq(body.classList.contains('has-wallpaper-visible'), false, 'legacy wallpaper class stays off');
    eq(body.classList.contains('has-light-wallpaper'), false, 'legacy light class stays off');

    // Light teal solid wallpaper also uses crisp dark ink and the deep emerald.
    applyTo({ theme: 'charcoal', background: { mode: 'solid', solidColor: '#8FD9D2', autoTextContrast: true, scope: 'all' } });
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'light teal wallpaper uses dark ink');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'light teal wallpaper uses deep emerald');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'clean light teal wallpaper has no tint');
    eq(tone(), 'light', 'light teal wallpaper sets light tone');

    // Regression: the live saved tint-toggle-off state (autoTextContrast:false)
    // must still switch every floating token for a custom backdrop, only
    // skipping the optional readability tint.
    applyTo({ theme: 'charcoal', background: { mode: 'solid', solidColor: '#D1E8FF', autoTextContrast: false, scope: 'all' } });
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'light solid with tint off still uses dark ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_LIGHT_BG_INK.muted, 'light solid with tint off uses dark muted ink');
    eq(root.props['--fg-on-bg-subtle'], CONTRAST_LIGHT_BG_INK.subtle, 'light solid with tint off uses dark subtle ink');
    eq(root.props['--divider-on-bg'], CONTRAST_LIGHT_BG_INK.divider, 'light solid with tint off uses dark divider');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'light solid with tint off still uses deep emerald');
    eq(root.props['--fg-on-bg-link'], CONTRAST_LIGHT_BG_ACCENT, 'light solid with tint off link still uses deep emerald');
    eq(root.props['--timer-running-color'], CONTRAST_LIGHT_BG_INK.fg, 'light solid with tint off clock follows dark ink');
    eq(root.props['--fg-on-bg-plate'], CONTRAST_LIGHT_BG_INK.plate, 'light solid with tint off gets the light frosted plate');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'light solid with tint off skips the tint');
    eq(tone(), 'light', 'light solid with tint off sets root data-bg-tone=light');
    eq(bodyTone(), 'light', 'light solid with tint off mirrors body tone');

    // Dim slider live recalculation: very dark result switches to coherent light ink.
    applyTo({ theme: 'charcoal', background: { mode: 'solid', solidColor: '#FFFFFF', dim: 90, autoTextContrast: true, scope: 'all' } });
    eq(root.props['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'dimmed white wallpaper switches to light ink');
    eq(root.props['--fg-on-bg-soft'], CONTRAST_DARK_BG_INK.soft, 'dimmed white wallpaper uses coherent light soft ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_DARK_BG_INK.muted, 'dimmed white wallpaper uses coherent light muted ink');
    eq(root.props['--fg-on-bg-subtle'], CONTRAST_DARK_BG_INK.subtle, 'dimmed white wallpaper uses coherent light subtle ink');
    eq(root.props['--divider-on-bg'], CONTRAST_DARK_BG_INK.divider, 'dimmed white wallpaper uses light divider');
    eq(root.props['--fg-on-bg-accent'], defaultAccent, 'dark wallpaper restores the bright accent');
    eq(root.props['--timer-ready-color'], defaultAccent, 'dark wallpaper restores the bright ready clock');
    eq(root.props['--fg-on-bg-plate'], CONTRAST_DARK_BG_INK.plate, 'dark wallpaper gets the dark frosted plate');
    eq(tone(), 'dark', 'dark wallpaper sets root data-bg-tone=dark');
    eq(bodyTone(), 'dark', 'dark wallpaper mirrors body tone');

    // Dimmed busyLight failure case with tint off: still flips to light ink.
    applyTo({ theme: 'charcoal', background: { mode: 'solid', solidColor: '#FFFFFF', dim: 90, autoTextContrast: false, scope: 'all' } });
    eq(root.props['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'dimmed solid with tint off still switches to light ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_DARK_BG_INK.muted, 'dimmed solid with tint off uses light muted ink');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'dimmed solid with tint off has no tint');
    eq(tone(), 'dark', 'dimmed solid with tint off keeps dark tone');

    // Timer-only scope adapts only while the Timer view is showing.
    body.dataset.view = 'solver';
    const timerScoped = {
      theme: 'charcoal',
      background: { mode: 'solid', solidColor: '#FFFFFF', autoTextContrast: true, scope: 'timer' },
    };
    applyTo(timerScoped);
    eq(root.props['--fg-on-bg'], defaultFg, 'timer-scoped wallpaper hidden in Solver uses default ink');
    eq(tone(), undefined, 'timer-scoped wallpaper hidden in Solver clears root tone');
    eq(bodyTone(), undefined, 'timer-scoped wallpaper hidden in Solver clears body tone');
    body.dataset.view = 'timer';
    refreshBackgroundContrast(root, timerScoped);
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'timer-scoped wallpaper adapts in Timer view');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'timer-scoped light wallpaper uses deep emerald in Timer view');
    eq(tone(), 'light', 'timer-scoped wallpaper sets root tone in Timer view');
    eq(bodyTone(), 'light', 'timer-scoped wallpaper mirrors tone in Timer view');
    body.dataset.view = 'solver';
    refreshBackgroundContrast(root, timerScoped);
    eq(root.props['--fg-on-bg'], defaultFg, 'leaving Timer restores default ink for timer-scoped wallpaper');
    eq(root.props['--fg-on-bg-accent'], defaultAccent, 'leaving Timer restores default accent for timer-scoped wallpaper');
    eq(tone(), undefined, 'leaving Timer clears root tone');
    eq(bodyTone(), undefined, 'leaving Timer clears body tone');

    // Image mode: defaults while the Rust luminance probe is pending, then
    // adaptive ink once it resolves (and the pending result is not stale).
    applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-light.png', autoTextContrast: true, scope: 'all' } });
    eq(root.props['--fg-on-bg'], defaultFg, 'image keeps default ink until probe resolves');
    eq(tone(), undefined, 'image keeps root tone cleared until probe resolves');
    ok(probeCalls.includes('bg-probe-light.png'), 'image luminance probe requested');
    resolveProbe({ ok: true, r: 244, g: 242, b: 239, luminance: 0.89, minLuminance: 0.84, maxLuminance: 0.94 });
    await Promise.resolve();
    await Promise.resolve();
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'resolved light image probe switches to dark ink');
    eq(root.props['--fg-on-bg-halo'], 'none', 'uniform light image needs no halo');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'uniform light image needs no tint');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'uniform light image uses deep emerald accent');
    eq(root.props['--fg-on-bg-plate'], CONTRAST_LIGHT_BG_INK.plate, 'uniform light image gets the light plate');
    eq(root.props['--divider-on-bg'], CONTRAST_LIGHT_BG_INK.divider, 'uniform light image uses the dark divider');
    eq(tone(), 'light', 'uniform light image sets light tone');
    eq(bodyTone(), 'light', 'uniform light image mirrors light tone');

    // Busy/mixed image: a subtle full-window tint appears (never a halo);
    // cached probe does not refetch.
    const callsBefore = probeCalls.length;
    await new Promise((resolve) => {
      applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-busy.png', autoTextContrast: true, scope: 'all' } });
      resolveProbe({ ok: true, r: 90, g: 88, b: 86, luminance: 0.1, minLuminance: 0.02, maxLuminance: 0.8 });
      setTimeout(resolve, 0);
    });
    await Promise.resolve();
    eq(probeCalls.length, callsBefore + 1, 'new image requests its own probe');
    eq(root.props['--fg-on-bg-halo'], 'none', 'mixed image never adds a halo');
    eq(root.props['--fg-on-bg-tint'], CONTRAST_DARK_BG_INK.tint, 'mixed image adds the subtle full-window dark tint');
    eq(root.props['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'mixed dark image uses light ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_DARK_BG_INK.muted, 'mixed dark image uses light muted ink');
    eq(root.props['--divider-on-bg'], CONTRAST_DARK_BG_INK.divider, 'mixed dark image uses light divider ink');
    eq(tone(), 'dark', 'mixed dark image sets dark tone');
    eq(bodyTone(), 'dark', 'mixed dark image mirrors dark tone');
    // Re-applying (e.g. dragging the dim slider) reuses the cached probe.
    applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-busy.png', dim: 20, autoTextContrast: true, scope: 'all' } });
    eq(probeCalls.length, callsBefore + 1, 'cached image probe not requested twice');

    // Busy/mixed light image: crisp dark ink, deep emerald accent and the
    // subtle light full-window tint, still with no halo.
    await new Promise((resolve) => {
      applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-busy-light.png', autoTextContrast: true, scope: 'all' } });
      resolveProbe({ ok: true, r: 214, g: 206, b: 198, luminance: 0.62, minLuminance: 0.05, maxLuminance: 0.9 });
      setTimeout(resolve, 0);
    });
    await Promise.resolve();
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'mixed light image uses crisp dark ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_LIGHT_BG_INK.muted, 'mixed light image uses crisp muted ink');
    eq(root.props['--fg-on-bg-subtle'], CONTRAST_LIGHT_BG_INK.subtle, 'mixed light image uses crisp subtle ink');
    eq(root.props['--fg-on-bg-halo'], 'none', 'mixed light image never adds a halo');
    eq(root.props['--fg-on-bg-tint'], CONTRAST_LIGHT_BG_INK.tint, 'mixed light image adds the subtle full-window light tint');
    eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'mixed light image uses deep emerald accent');
    eq(tone(), 'light', 'mixed light image sets light tone');

    // Busy light image with the tint toggle off: polarity still flips, tint stays off.
    await new Promise((resolve) => {
      applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-busy-light-notint.png', autoTextContrast: false, scope: 'all' } });
      resolveProbe({ ok: true, r: 214, g: 206, b: 198, luminance: 0.62, minLuminance: 0.05, maxLuminance: 0.9 });
      setTimeout(resolve, 0);
    });
    await Promise.resolve();
    eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'busy light image with tint off still uses dark ink');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'busy light image with tint off skips the light tint');
    eq(tone(), 'light', 'busy light image with tint off sets light tone');

    // Dimmed busy light image with the tint toggle off (busyLight regression):
    // crosses to light ink and the dark tone without needing a tint.
    await new Promise((resolve) => {
      applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-busy-dark-notint.png', dim: 80, autoTextContrast: false, scope: 'all' } });
      resolveProbe({ ok: true, r: 214, g: 206, b: 198, luminance: 0.62, minLuminance: 0.05, maxLuminance: 0.9 });
      setTimeout(resolve, 0);
    });
    await Promise.resolve();
    eq(root.props['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'dimmed busy light image with tint off flips to light ink');
    eq(root.props['--fg-on-bg-muted'], CONTRAST_DARK_BG_INK.muted, 'dimmed busy light image with tint off uses light muted ink');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'dimmed busy light image with tint off has no tint');
    eq(tone(), 'dark', 'dimmed busy light image with tint off sets dark tone');

    // Failed probe keeps default ink, clears the tone and leaves the topbar opaque.
    probeCalls = [];
    applyTo({ theme: 'charcoal', background: { mode: 'image', image: 'bg-probe-missing.png', autoTextContrast: true, scope: 'all' } });
    resolveProbe({ ok: false, error: 'missing' });
    await Promise.resolve();
    await Promise.resolve();
    eq(root.props['--fg-on-bg'], defaultFg, 'failed probe keeps default ink');
    eq(root.props['--fg-on-bg-tint'], 'transparent', 'failed probe keeps tint transparent');
    eq(root.props['--fg-on-bg-accent'], defaultAccent, 'failed probe keeps the default accent');
    eq(root.props['--divider-on-bg'], defaultDivider, 'failed probe keeps the default divider');
    eq(tone(), undefined, 'failed probe keeps root tone cleared');
    eq(bodyTone(), undefined, 'failed probe keeps body tone cleared');

    // Image-load coherence: the probe runs in parallel with the load, but
    // adaptive tokens only drive the page once the browser actually paints the
    // image. A failed load falls back to the theme base and must never keep
    // bright-image tokens / the pale topbar plate (the busyLight bug).
    const savedImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
    const imageQueue = [];
    class FakeImage {
      constructor() { this.onload = null; this.onerror = null; this._src = ''; }
      set src(value) { this._src = value; imageQueue.push(this); }
      get src() { return this._src; }
    }
    Object.defineProperty(globalThis, 'Image', { value: FakeImage, writable: true, configurable: true });
    try {
      const settle = async (result) => {
        resolveProbe(result);
        await Promise.resolve();
        await Promise.resolve();
      };
      const themeBg = themeBaseColor({ theme: 'charcoal' });
      const loadLight = {
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-load-light.png', autoTextContrast: true, scope: 'all' },
      };

      // Light image: probe resolves before paint; tokens wait for onload.
      applyTo(loadLight);
      eq(imageQueue.length, 1, 'image preload starts for bg-load-light.png');
      ok(layer.classList.contains('is-fallback'), 'unloaded image shows the theme fallback first');
      eq(mediaEl.style.backgroundColor, themeBg, 'fallback paints the theme base colour');
      eq(root.props['--fg-on-bg'], defaultFg, 'unloaded image keeps default ink');
      eq(tone(), undefined, 'unloaded image keeps root tone cleared');
      eq(probeCalls.filter((n) => n === 'bg-load-light.png').length, 1, 'probe is requested in parallel with the image load');
      await settle({ ok: true, r: 244, g: 242, b: 239, luminance: 0.89, minLuminance: 0.84, maxLuminance: 0.94 });
      eq(root.props['--fg-on-bg'], defaultFg, 'probe resolving before paint keeps default ink on the fallback');
      eq(root.props['--fg-on-bg-tint'], 'transparent', 'probe resolving before paint adds no tint to the fallback');
      eq(tone(), undefined, 'probe resolving before paint keeps root tone cleared');
      eq(bodyTone(), undefined, 'probe resolving before paint keeps body tone cleared');
      imageQueue.shift().onload();
      eq(layer.classList.contains('is-fallback'), false, 'loaded image clears the fallback');
      ok(mediaEl.style.backgroundImage.includes('bg-load-light.png'), 'loaded image is painted as the CSS background');
      eq(probeCalls.filter((n) => n === 'bg-load-light.png').length, 1, 'onload reuses the cached probe');
      eq(root.props['--fg-on-bg'], CONTRAST_LIGHT_BG_INK.fg, 'painted light image switches to dark ink');
      eq(root.props['--fg-on-bg-plate'], CONTRAST_LIGHT_BG_INK.plate, 'painted light image gets the light frosted plate');
      eq(root.props['--fg-on-bg-accent'], CONTRAST_LIGHT_BG_ACCENT, 'painted light image uses deep emerald');
      eq(root.props['--divider-on-bg'], CONTRAST_LIGHT_BG_INK.divider, 'painted light image uses the light divider');
      eq(tone(), 'light', 'painted light image sets root tone light');
      eq(bodyTone(), 'light', 'painted light image mirrors light tone');

      // Dimming the loaded bright image below the crossover reuses the cached
      // probe and switches to light ink + the dark topbar plate.
      applyTo({
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-load-light.png', dim: 85, autoTextContrast: true, scope: 'all' },
      });
      eq(imageQueue.length, 0, 'already-loaded image reuses its preload');
      eq(probeCalls.filter((n) => n === 'bg-load-light.png').length, 1, 'dim change reuses the cached probe');
      eq(root.props['--fg-on-bg'], CONTRAST_DARK_BG_INK.fg, 'dimmed bright image switches to light ink');
      eq(root.props['--fg-on-bg-tint'], 'transparent', 'uniform dimmed image needs no tint');
      ok(root.props['--fg-on-bg-accent'] !== CONTRAST_LIGHT_BG_ACCENT, 'dimmed bright image leaves the light-background deep emerald');
      eq(root.props['--fg-on-bg-plate'], CONTRAST_DARK_BG_INK.plate, 'dimmed bright image gets a dark topbar plate');
      eq(tone(), 'dark', 'dimmed bright image switches to dark tone');
      eq(bodyTone(), 'dark', 'dimmed bright image mirrors dark tone');

      // busyLight failure: bright busy probe + missing image. While loading and
      // after onerror the fallback stays dark with default ink and opaque bar.
      applyTo({
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-fail-bright.png', autoTextContrast: true, scope: 'all' },
      });
      eq(imageQueue.length, 1, 'image preload starts for bg-fail-bright.png');
      eq(root.props['--fg-on-bg'], defaultFg, 'loading image starts from default ink, not stale adaptive tokens');
      await settle({ ok: true, r: 214, g: 206, b: 198, luminance: 0.62, minLuminance: 0.05, maxLuminance: 0.9 });
      eq(root.props['--fg-on-bg'], defaultFg, 'bright probe while unpainted keeps default ink');
      eq(root.props['--fg-on-bg-tint'], 'transparent', 'bright probe while unpainted keeps tint transparent');
      eq(root.props['--fg-on-bg-plate'], 'transparent', 'bright probe while unpainted keeps the topbar opaque');
      eq(tone(), undefined, 'bright probe while unpainted sets no tone');
      imageQueue.shift().onerror();
      ok(layer.classList.contains('is-fallback'), 'failed image keeps the theme fallback');
      eq(mediaEl.style.backgroundImage, '', 'failed image clears the background image');
      eq(mediaEl.style.backgroundColor, themeBg, 'failed image paints the dark theme base');
      eq(root.props['--fg-on-bg'], defaultFg, 'failed image load keeps default light ink');
      eq(root.props['--fg-on-bg-soft'], THEME_PRESETS.charcoal.vars['--text-soft'], 'failed image load restores default soft ink');
      eq(root.props['--fg-on-bg-muted'], THEME_PRESETS.charcoal.vars['--muted'], 'failed image load restores default muted ink');
      eq(root.props['--fg-on-bg-tint'], 'transparent', 'failed image load has no light tint over the dark fallback');
      eq(root.props['--fg-on-bg-accent'], defaultAccent, 'failed image load restores the bright accent');
      eq(root.props['--fg-on-bg-plate'], 'transparent', 'failed image load keeps the topbar opaque');
      eq(root.props['--divider-on-bg'], defaultDivider, 'failed image load restores default divider');
      eq(tone(), undefined, 'failed image load clears root tone');
      eq(bodyTone(), undefined, 'failed image load clears body tone');
      refreshBackgroundContrast(root, {
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-fail-bright.png', autoTextContrast: true, scope: 'all' },
      });
      eq(root.props['--fg-on-bg'], defaultFg, 'view refresh after failed load still keeps default ink');
      applyTo({
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-fail-bright.png', autoTextContrast: true, scope: 'all' },
      });
      eq(imageQueue.length, 0, 'failed image is not retried on every apply');
      eq(root.props['--fg-on-bg'], defaultFg, 're-applying failed image keeps default ink');
      eq(tone(), undefined, 're-applying failed image keeps root tone cleared');

      // Image error before its bright probe resolves: the late probe callback
      // must not apply bright-image tokens to the failed dark fallback.
      applyTo({
        theme: 'charcoal',
        background: { mode: 'image', image: 'bg-fail-late.png', autoTextContrast: true, scope: 'all' },
      });
      imageQueue.shift().onerror();
      await settle({ ok: true, r: 230, g: 224, b: 216, luminance: 0.74, minLuminance: 0.3, maxLuminance: 0.95 });
      eq(root.props['--fg-on-bg'], defaultFg, 'late probe after failed load keeps default ink');
      eq(root.props['--fg-on-bg-tint'], 'transparent', 'late probe after failed load keeps tint transparent');
      eq(root.props['--fg-on-bg-plate'], 'transparent', 'late probe after failed load keeps the topbar opaque');
      eq(tone(), undefined, 'late probe after failed load keeps root tone cleared');
      eq(bodyTone(), undefined, 'late probe after failed load keeps body tone cleared');
      eq(root.props['--fg-on-bg-accent'], defaultAccent, 'late probe after failed load keeps the default accent');

      // Switching away to the default theme clears everything again.
      applyTo({ theme: 'charcoal', background: { mode: 'theme' } });
      eq(root.props['--fg-on-bg'], defaultFg, 'theme after failed image keeps default ink');
      eq(root.props['--fg-on-bg-plate'], 'transparent', 'theme after failed image keeps the topbar opaque');
      eq(tone(), undefined, 'theme after failed image keeps root tone cleared');
      eq(bodyTone(), undefined, 'theme after failed image keeps body tone cleared');
    } finally {
      if (savedImage) Object.defineProperty(globalThis, 'Image', savedImage);
      else delete globalThis.Image;
    }
  } finally {
    if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
    else delete globalThis.document;
    if (savedWindow) Object.defineProperty(globalThis, 'window', savedWindow);
    else delete globalThis.window;
  }
}

// ------------------------------------------- adaptive UI polish CSS checks
{
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const readSrc = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8');
  const stylesCss = readSrc('src', 'app', 'styles.css');
  const timerCss = readSrc('src', 'features', 'timer', 'timer.css');
  const trainerCss = readSrc('src', 'features', 'trainer', 'trainer.css');
  const algorithmsCss = readSrc('src', 'features', 'algorithms', 'algorithms.css');
  const customizationJs = readSrc('src', 'core', 'customization.js');
  const allCss = [stylesCss, timerCss, trainerCss, algorithmsCss].join('\n');

  ok(!/text-shadow\s*:\s*var\(--fg-on-bg-halo\)/.test(allCss), 'no CSS text shadow uses the adaptive halo token');
  ok(!/--fg-on-bg-scrim/.test(allCss), 'no CSS rule uses the old milky scrim token');
  ok(!/--fg-on-bg-scrim/.test(customizationJs), 'contrast tokens no longer define a slab scrim');
  ok(!/\.timer-stage-inner\s*\{[^}]*background\s*:/.test(timerCss), 'timer stage inner paints no milky slab');
  ok(!/\.timer-stage-inner\s*\{[^}]*border-radius\s*:/.test(timerCss), 'timer stage inner has no slab corners');
  ok(/\.app-background::after\s*\{[^}]*background\s*:\s*var\(--fg-on-bg-tint/.test(stylesCss), 'subtle full-window tint is painted on the background layer');

  // One polarity flag drives every adaptive rule; the old split classes are gone.
  ok(!allCss.includes('has-wallpaper-visible'), 'CSS never keys adaptive rules off the old wallpaper-visible class');
  ok(!allCss.includes('has-light-wallpaper'), 'CSS never keys adaptive rules off the old light-wallpaper class');
  ok(!customizationJs.includes('has-wallpaper-visible') && !customizationJs.includes('has-light-wallpaper'), 'JS never toggles the old split wallpaper classes');
  ok(customizationJs.includes('target.dataset.bgTone = tone'), 'JS writes the single data-bg-tone flag');
  ok(customizationJs.includes('result.tokens.tone'), 'the tone flag comes from the adaptive token result');
  ok(stylesCss.includes('[data-bg-tone] .topbar') && stylesCss.includes('[data-bg-tone] .footer'), 'topbar and footer follow the single tone flag');
  ok(timerCss.includes('[data-bg-tone="light"]') && timerCss.includes('[data-bg-tone="dark"]'), 'timer floating pills have both light and dark tone rules');
  ok(trainerCss.includes('[data-bg-tone="light"] .trainer-rating-btn') && trainerCss.includes('[data-bg-tone="dark"] .trainer-rating-btn'), 'trainer rating pills have both light and dark tone rules');

  ok(stylesCss.includes('[data-bg-tone="light"] .brand-mark'), 'light wallpaper gives the brand mark a dark backing');
  ok(stylesCss.includes('--fg-on-bg-accent: var(--accent);'), 'surface panels reset the adaptive accent to bright --accent');
  ok(stylesCss.includes('--fg-on-bg-link: var(--accent);'), 'surface panels reset the adaptive link to bright --accent');
  ok(stylesCss.includes('--fg-on-bg-tint: transparent;'), 'surface panels reset the adaptive tint');
  ok(stylesCss.includes('--divider-on-bg: var(--border-soft);'), 'theme vars and opaque panels define the divider token');
  const resetBlock = (stylesCss.match(/\.card,\s*\n\.cross-tabs[\s\S]*?\.scramble-field\s*\{/) || [''])[0];
  ok(resetBlock.includes('.mode-tabs,') && resetBlock.includes('.topbar .btn,'), 'dark islands (nav pill, topbar buttons) reset adaptive tokens');
  ok(resetBlock.includes('.timer-session-select,') && resetBlock.includes('.timer-settings-pop,'), 'opaque timer cards and controls live in the reset selector list');
  const resetBody = (stylesCss.match(/\.card,\s*\n\.cross-tabs[\s\S]*?\.scramble-field\s*\{[^}]*\}/) || [''])[0];
  ok(resetBody.includes('--divider-on-bg: var(--border-soft);'), 'opaque panels reset all adaptive tokens including the divider');
  ok(resetBlock.includes('.timer-preview-panel,') && resetBlock.includes('.timer-modal-card,'), '3D cube preview and modals stay on their own dark card tokens');
  ok(/:focus-visible\s*\{[^}]*var\(--fg-on-bg-link/.test(stylesCss), 'focus rings use the adaptive link/ascent colour');
  ok(stylesCss.includes('[data-bg-tone] .footer { border-top-color: var(--divider-on-bg); }'), 'footer hairline follows the tone divider token');
  ok(/\[data-bg-tone\] \.topbar\s*\{\s*background:\s*var\(--fg-on-bg-plate\);/.test(stylesCss), 'topbar plate always follows the adaptive fg token');
  ok(stylesCss.includes('box-shadow: inset 0 -1px 0 var(--divider-on-bg);'), 'topbar hairline follows the tone divider token');

  // Timer floating pills: light translucent white pills with dark ink,
  // dark glass pills with light ink.
  ok(/\[data-bg-tone="light"\] \.timer-controls > \.timer-chip,\s*\n\[data-bg-tone="light"\] \.timer-controls > \.timer-gear-btn,\s*\n\[data-bg-tone="light"\] \.timer-session-controls > \.timer-mini-btn\s*\{[^}]*border-color:\s*rgba\(11, 15, 18, 0\.22\);\s*\n\s*background:\s*rgba\(255, 255, 255, 0\.36\);\s*\n\s*color:\s*var\(--fg-on-bg-muted\);/.test(timerCss), 'light-tone floating pills use a dark hairline, translucent white fill and dark ink');
  ok(/\[data-bg-tone="dark"\] \.timer-controls > \.timer-chip,\s*\n\[data-bg-tone="dark"\] \.timer-controls > \.timer-gear-btn,\s*\n\[data-bg-tone="dark"\] \.timer-session-controls > \.timer-mini-btn\s*\{[^}]*border-color:\s*color-mix\(in srgb, var\(--fg-on-bg\) 24%, transparent\);\s*\n\s*background:\s*rgba\(10, 12, 14, 0\.38\);\s*\n\s*color:\s*var\(--fg-on-bg-muted\);/.test(timerCss), 'dark-tone floating pills use light borders, dark glass fill and light ink');
  ok(timerCss.includes('background: rgba(11, 15, 18, 0.08);'), 'light-tone pill hover uses rgba(11, 15, 18, 0.08)');
  ok(timerCss.includes('background: rgba(243, 244, 246, 0.12);'), 'dark-tone pill hover uses light ink at 12%');
  ok(timerCss.includes('[data-bg-tone] .timer-session-controls > .timer-mini-btn') && /\[data-bg-tone\] \.timer-session-controls > \.timer-mini-btn\s*\{[^}]*height:\s*30px[^}]*padding:\s*0 11px/.test(timerCss), 'timer backdrop tone aligns + New / Rename / Delete with 30px timer pills');
  ok(/\[data-bg-tone="light"\] \.timer-controls > \.timer-chip\.is-active:not\(\.timer-chip-plus\):not\(\.timer-chip-dnf\),\s*\n\[data-bg-tone="light"\] \.timer-controls > \.timer-gear-btn\.is-active\s*\{[^}]*color:\s*var\(--fg-on-bg-accent\);\s*\n\s*border-color:\s*var\(--fg-on-bg-accent\);/.test(timerCss), 'light tone uses deep emerald for the active Inspection pill and gear');
  ok(/\[data-bg-tone="light"\] \.timer-controls > \.timer-chip\.is-active:not\(\.timer-chip-plus\):not\(\.timer-chip-dnf\) \.timer-chip-dot\s*\{[^}]*background:\s*var\(--fg-on-bg-accent\)/.test(timerCss), 'light tone uses deep emerald for the active dot');
  ok(/\[data-bg-tone="dark"\] \.timer-controls > \.timer-chip\.is-active:not\(\.timer-chip-plus\):not\(\.timer-chip-dnf\),\s*\n\[data-bg-tone="dark"\] \.timer-controls > \.timer-gear-btn\.is-active\s*\{[^}]*color:\s*var\(--fg-on-bg-accent\);\s*\n\s*border-color:\s*var\(--fg-on-bg-accent\);/.test(timerCss), 'dark tone uses the lifted accent for the active Inspection pill and gear');
  ok(/\[data-bg-tone="dark"\] \.timer-controls > \.timer-chip\.is-active:not\(\.timer-chip-plus\):not\(\.timer-chip-dnf\) \.timer-chip-dot\s*\{[^}]*background:\s*var\(--fg-on-bg-accent\)/.test(timerCss), 'dark tone uses the lifted accent for the active dot');
  ok(!/\.timer-text-btn\.is-copied\s*\{[^}]*var\(--accent\)/.test(timerCss), 'copied scramble action uses adaptive link instead of bright accent');

  // Trainer and algorithms floating elements.
  ok(/\[data-bg-tone="light"\] \.trainer-rating-btn\.is-active\[data-rating="clean"\]\s*\{[^}]*var\(--fg-on-bg-accent\)/.test(trainerCss), 'trainer clean rating uses adaptive accent on light backdrops');
  ok(/\[data-bg-tone="dark"\] \.trainer-rating-btn\.is-active\[data-rating="clean"\]\s*\{[^}]*var\(--fg-on-bg-accent\)/.test(trainerCss), 'trainer clean rating uses adaptive accent on dark backdrops');
  ok(/\[data-bg-tone="light"\] \.trainer-rating-btn\s*\{[^}]*border-color:\s*rgba\(11, 15, 18, 0\.22\);\s*\n\s*background:\s*rgba\(255, 255, 255, 0\.36\);/.test(trainerCss), 'trainer presence pills are translucent white on light backdrops');
  ok(/\[data-bg-tone="dark"\] \.trainer-rating-btn\s*\{[^}]*background:\s*rgba\(10, 12, 14, 0\.38\);/.test(trainerCss), 'trainer presence pills are dark glass on dark backdrops');
  ok(/\.follow-learned\.is-learned\s*\{[^}]*var\(--fg-on-bg-accent\)/.test(algorithmsCss), 'learned follow button uses adaptive accent');
  ok(/\[data-bg-tone="light"\] \.follow-back,\s*\n\[data-bg-tone="light"\] \.follow-learned\s*\{[^}]*border-color:\s*rgba\(11, 15, 18, 0\.22\);\s*\n\s*background:\s*rgba\(255, 255, 255, 0\.36\);/.test(algorithmsCss), 'follow-along top buttons are translucent white pills on light backdrops');
  ok(/\[data-bg-tone="dark"\] \.follow-back,\s*\n\[data-bg-tone="dark"\] \.follow-learned\s*\{[^}]*background:\s*rgba\(10, 12, 14, 0\.38\);/.test(algorithmsCss), 'follow-along top buttons are dark glass pills on dark backdrops');
  ok(/\[data-bg-tone="light"\] \.follow-learned\.is-learned\s*\{[^}]*var\(--fg-on-bg-accent\)/.test(algorithmsCss), 'learned follow button uses deep emerald on light backdrops');
  ok(algorithmsCss.includes('.alg-credit a { color: var(--fg-on-bg-link);'), 'algorithm credit link uses adaptive link');
  ok(/\[data-bg-tone\] \.alg-credit\s*\{[^}]*border-top-color:\s*var\(--divider-on-bg\);/.test(algorithmsCss), 'algorithm credit hairline follows the tone divider token');
  ok(/\[data-bg-tone\] \.alg-empty\s*\{[^}]*border-color:\s*var\(--divider-on-bg\);/.test(algorithmsCss), 'algorithm empty state border follows the tone divider token');

  // Inspection, Hide time and Manual share the same .timer-chip pill metrics.
  const timerView = readSrc('src', 'features', 'timer', 'TimerView.js');
  ok(/class="timer-chip" data-toggle="inspection"/.test(timerView), 'Inspection uses .timer-chip');
  ok(/class="timer-chip" data-toggle="hideTime"/.test(timerView), 'Hide time uses .timer-chip');
  ok(/class="timer-chip" data-action="manual"/.test(timerView), 'Manual uses .timer-chip');
  const chipRule = (timerCss.match(/^\.timer-chip\s*\{[^}]*\}/m) || [''])[0];
  ok(/height:\s*30px/.test(chipRule) && /padding:\s*0 11px/.test(chipRule) && /border:\s*1px solid/.test(chipRule), 'Inspection / Hide time / Manual share 30px height, 0 11px padding and 1px border');
  ok(/\.timer-chip\.is-active\s*\{[^}]*color:\s*var\(--fg-on-bg\)/.test(timerCss), 'default dark mode active chip keeps the normal ink and bright accent');

  // Teal/light-wallpaper and dark-wallpaper polish: brighter disabled actions,
  // unmistakable Inspection ON/OFF dot, and short-window Timer spacing that
  // fits ao100.
  ok(/\[data-bg-tone\] \.timer-text-btn:disabled\s*\{[^}]*opacity:\s*0\.56/.test(timerCss), 'custom backdrop tone gently raises disabled scramble action contrast');
  ok(/\[data-bg-tone\] \.timer-mini-btn:disabled\s*\{[^}]*opacity:\s*0\.54/.test(timerCss), 'custom backdrop tone gently raises disabled session action (Delete) contrast');
  ok(/\[data-bg-tone\] \.timer-controls > \.timer-chip:not\(\.is-active\) \.timer-chip-dot\s*\{[^}]*background:\s*transparent[^}]*inset 0 0 0 1\.5px/.test(timerCss), 'custom backdrop tone shows a hollow muted Inspection dot when off');
  const shortHeight = (timerCss.match(/@media \(max-height: 900px\)\s*\{[\s\S]*?\n\}/) || [''])[0];
  ok(shortHeight.includes('.timer-shell { padding-top: 12px; padding-bottom: 12px; gap: 10px; }'), 'short windows tighten timer shell padding and gaps');
  ok(shortHeight.includes('.timer-stage { min-height: 200px; padding-top: 6px; padding-bottom: 6px; }'), 'short windows reduce timer stage min-height');
  ok(shortHeight.includes('.timer-stats-grid { row-gap: 6px; }'), 'short windows tighten session stats rows so ao100 fits');
  const statsGridIndex = timerCss.indexOf('.timer-stats-grid {');
  ok(statsGridIndex > 0 && statsGridIndex < timerCss.indexOf('@media (max-height: 900px)'), 'short-window overrides come after the base stats rules in the cascade');
  ok(customizationJs.includes('CONTRAST_POLARITY_CROSSOVER'), 'contrast engine exposes the WCAG polarity crossover');
  ok(!customizationJs.includes('contrastRatio(lum, 1)'), 'polarity compares both inks instead of pure white');
  ok(customizationJs.includes('bg.autoTextContrast !== false : Boolean(options.allowTint)'), 'backdrop polarity is computed even when the tint toggle is off');

  // Algorithms category accordions on light custom backgrounds: opaque dark
  // cards (never a translucent wash), readable dark-card ink throughout.
  const algCatRule = (algorithmsCss.match(/^\.alg-cat\s*\{[^}]*\}/m) || [''])[0];
  ok(/background:\s*var\(--card-2\);/.test(algCatRule), 'algorithm category accordions paint an opaque dark card surface');
  ok(!/transparent|color-mix/.test(algCatRule), 'algorithm category accordions never use a translucent wash');
  ok(!/body\.panel-translucent\s+\.alg-cat\b/.test(stylesCss), 'frosted-panel mode never makes category accordions translucent');
  ok(/\.alg-cat-learned\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'category learned counters use readable muted dark-card ink');
  ok(/\.alg-cat-learned\.is-complete\s*\{[^}]*color:\s*var\(--accent\);/.test(algorithmsCss), 'completed category counters keep the bright emerald accent');
  ok(/\.alg-cat-cue\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'category subtitle uses readable muted dark-card ink');
  ok(/\.alg-cat-chevron\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'category chevron uses readable muted dark-card ink');
  ok(/\.alg-count\s*\{[^}]*color:\s*var\(--muted\)/.test(algorithmsCss) && !/\.alg-count\s*\{[^}]*color:\s*var\(--muted-2\)/.test(algorithmsCss), 'algorithm case count is brightened to muted ink in the dark filter bar');
  ok(/\.alg-tab-count\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'filter-bar tab counts use readable muted ink');
  // Light wallpapers: the dark sticky filter bar becomes a rounded card like
  // the category panels below, with enough padding that the active tab bar
  // clears the curved edge. Default dark keeps the sharp full-bleed bar.
  const algToolbarRule = (algorithmsCss.match(/^\.alg-toolbar\s*\{[^}]*\}/m) || [''])[0];
  ok(/margin:\s*0 -4px;\s*padding:\s*6px 4px 8px;/.test(algToolbarRule) && /border-bottom:\s*1px solid var\(--border-soft\);/.test(algToolbarRule) && !/border-radius/.test(algToolbarRule), 'default dark filter bar stays a sharp full-bleed strip');
  const lightToolbarDecl = (algorithmsCss.match(/@media \(min-width: 861px\)\s*\{\s*\[data-bg-tone="light"\] \.alg-toolbar\s*\{([^}]*)\}/) || [''])[1] || '';
  ok(/margin:\s*0;/.test(lightToolbarDecl) && /padding:\s*6px 14px 8px;/.test(lightToolbarDecl) && /border:\s*1px solid var\(--border-soft\);/.test(lightToolbarDecl), 'light filter bar aligns with category cards with comfortable horizontal padding');
  ok(/border-radius:\s*16px;/.test(lightToolbarDecl), 'light filter bar is rounded like the category panels below');
  const lightPadX = Number((lightToolbarDecl.match(/padding:\s*6px (\d+(?:\.\d+)?)px 8px;/) || [])[1] || 0);
  const lightRadius = Number((lightToolbarDecl.match(/border-radius:\s*(\d+(?:\.\d+)?)px;/) || [])[1] || 0);
  const indicatorLift = 8 + 1; // toolbar bottom padding + 1px border above the indicator line
  const cornerInsetAtIndicator = lightRadius - Math.sqrt(Math.max(0, lightRadius * lightRadius - Math.max(0, lightRadius - indicatorLift) ** 2));
  ok(lightPadX >= 12 && cornerInsetAtIndicator < lightPadX - 6, 'active F2L/OLL/PLL tab indicator sits well inside the rounded filter bar');
  ok(/@media \(max-width: 860px\)\s*\{\s*\.alg-toolbar\s*\{\s*position:\s*static;\s*background:\s*transparent;/.test(algorithmsCss), 'narrow layout keeps the static transparent toolbar (rounding is scoped to min-width 861px)');
  ok(/\.case-card-cue\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'PLL case cue uses readable muted ink on dark case tiles');
  // PLL symbol legend: compact trigger beside the mode toggle, opaque dark
  // matte popover (never translucent in frosted mode) anchored right-aligned.
  const legendBtnRule = (algorithmsCss.match(/^\.pll-legend-btn\s*\{[^}]*\}/m) || [''])[0];
  ok(/display:\s*inline-grid;\s*place-items:\s*center;/.test(legendBtnRule) && /width:\s*34px;\s*height:\s*34px;/.test(legendBtnRule), 'PLL legend trigger is a compact 34px icon button');
  ok(/background:\s*var\(--card-2\);/.test(legendBtnRule) && /border:\s*1px solid var\(--border-soft\);/.test(legendBtnRule), 'PLL legend trigger matches the dark filter-bar pills');
  const legendPopRule = (algorithmsCss.match(/^\.pll-legend-pop\s*\{[^}]*\}/m) || [''])[0];
  ok(/position:\s*absolute;[^}]*right:\s*0;/.test(legendPopRule) && /z-index:\s*60;/.test(legendPopRule), 'PLL legend popover is anchored right-aligned beneath the ? button above cards');
  ok(/background:\s*var\(--card\);/.test(legendPopRule) && !/transparent|color-mix|gradient|backdrop-filter/.test(legendPopRule), 'PLL legend popover paints an opaque matte dark card surface');
  ok(/border:\s*1px solid var\(--border-strong\);/.test(legendPopRule) && /border-radius:\s*14px;/.test(legendPopRule), 'PLL legend popover uses a strong card border and 14px radius');
  ok(/width:\s*420px;/.test(legendPopRule) && /max-width:\s*calc\(100vw - 24px\);/.test(legendPopRule) && /color:\s*var\(--text\);/.test(legendPopRule), 'PLL legend popover is 420px wide (still viewport-capped) with crisp light-on-dark ink');
  const legendShadowAlphas = [...legendPopRule.matchAll(/rgba\(0, 0, 0, ([0-9.]+)\)/g)].map((m) => Number(m[1]));
  ok(legendShadowAlphas.length >= 3 && Math.max(...legendShadowAlphas) >= 0.7 && /box-shadow:[^;]*0 0 0 1px rgba\(0, 0, 0, 0\.62\)/.test(legendPopRule), 'PLL legend popover lifts off dark category/case cards with a stronger layered shadow and dark edge ring');
  ok(!/body\.panel-translucent\s+\.pll-legend-pop\b/.test(stylesCss), 'frosted-panel mode never makes the PLL legend translucent');
  ok(/\.pll-legend-title strong\s*\{[^}]*color:\s*var\(--text\);/.test(algorithmsCss) && /\.pll-legend-desc\s*\{[^}]*color:\s*var\(--muted\);[^}]*text-wrap:\s*balance;/.test(algorithmsCss) && /\.pll-legend-foot\s*\{[^}]*color:\s*var\(--muted\);/.test(algorithmsCss), 'PLL legend rows/footer use readable dark-card ink and balance wrapped descriptions so examples never sit on orphan lines');
  ok(/@media \(min-width: 861px\) and \(max-width: 1120px\)\s*\{[\s\S]*?\.alg-toolbar\s*\{\s*gap:\s*6px;/.test(algorithmsCss), 'mid-width desktop filter bar tightens gaps so the legend button + count still fit');
  for (const sel of ['.alg-cat', '.case-card', '.alg-progress', '.alg-toolbar', '.alg-filters', '.pll-modes', '.pll-legend-pop', '.case-hover-preview-card']) {
    ok(resetBlock.includes(`${sel},`), `dark island reset covers ${sel}`);
  }

  // Trainer panels on light custom backgrounds: opaque dark cards, readable
  // dark-card ink inside, adaptive page ink for the floating stats strip.
  const trainerPanelRule = (trainerCss.match(/^\.trainer-panel\s*\{[^}]*\}/m) || [''])[0];
  ok(/background:\s*var\(--card-2\);/.test(trainerPanelRule) && !/transparent|color-mix/.test(trainerPanelRule), 'trainer panels paint an opaque dark card surface');
  ok(!/body\.panel-translucent\s+\.trainer-panel\b/.test(stylesCss), 'frosted-panel mode never makes trainer panels translucent');
  const replayBarRule = (trainerCss.match(/^\.trainer-replay-bar\s*\{[^}]*\}/m) || [''])[0];
  ok(/background:\s*var\(--card-2\);/.test(replayBarRule) && !/transparent|color-mix|backdrop-filter/.test(replayBarRule), 'trainer replay bar stays an opaque dark card');
  for (const [sel, label] of [
    ['.trainer-panel-chevron', 'panel chevrons'],
    ['.trainer-empty', 'empty panel states'],
    ['.trainer-field-label', 'config labels'],
    ['.trainer-pair-sep', 'pair badge separators'],
    ['.trainer-section-label', 'reveal section labels'],
    ['.trainer-route-label', 'route labels'],
    ['.trainer-fact-label', 'fact labels'],
    ['.trainer-history-scramble', 'history scramble text'],
    ['.trainer-history-del', 'history delete action'],
    ['.trainer-history-more', 'history overflow note'],
    ['.trainer-case-sub', 'breakdown case subtitles'],
  ]) {
    const pattern = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*color:\\s*var\\(--muted\\);`);
    ok(pattern.test(trainerCss), `trainer ${label} use readable muted dark-card ink`);
  }
  ok(resetBlock.includes('.trainer-panel,') && resetBlock.includes('.trainer-info-pill,'), 'trainer panels and info pills reset adaptive tokens');
  ok(/\.trainer-stat-label\s*\{[^}]*color:\s*var\(--fg-on-bg-subtle\);/.test(trainerCss), 'trainer stat labels outside cards follow adaptive page ink');
  ok(/\.trainer-stat-value\s*\{[^}]*color:\s*var\(--fg-on-bg\);/.test(trainerCss), 'trainer stat values outside cards follow adaptive page ink');
  ok(/\.trainer-stat-sub\s*\{[^}]*color:\s*var\(--fg-on-bg-muted\);/.test(trainerCss), 'trainer stat captions outside cards follow adaptive page ink');
  ok(!/\.trainer-stats[^{]*\{[^}]*--fg-on-bg/.test(stylesCss), 'floating trainer stats are not reset to dark-card ink');
  const relLum = (hex) => relativeLuminanceRgb(hexToRgb(hex));
  ok(contrastRatio(relLum('#8B949E'), relLum('#101316')) >= 4.5 && contrastRatio(relLum('#8B949E'), relLum('#131619')) >= 4.5, 'muted dark-card ink clears 4.5:1 on card surfaces');
  ok(contrastRatio(relLum('#3ECF8E'), relLum('#101316')) >= 4.5, 'emerald learned counter clears 4.5:1 on the dark card');
  ok(contrastRatio(relLum('#F3F4F6'), relLum('#101316')) >= 4.5, 'primary dark-card ink clears 4.5:1 on the dark card');

  // Polish: Settings drawer sits below the titlebar so the caption buttons stay
  // visible/clickable; the drawer header no longer reserves the titlebar height.
  const topbarRule = (stylesCss.match(/^\.topbar\s*\{[^}]*\}/m) || [''])[0];
  ok(/position:\s*sticky;\s*top:\s*0;\s*z-index:\s*76;/.test(topbarRule), 'titlebar stacks above the drawer shadow');
  const wcBlock = (stylesCss.match(/html\.is-tauri \.window-controls\s*\{[^}]*\}/) || [''])[0];
  ok(/position:\s*fixed;\s*top:\s*0;\s*right:\s*0;\s*z-index:\s*90;/.test(wcBlock), 'window controls stay on top of every overlay');
  ok(/#drawer-backdrop\s*\{\s*top:\s*var\(--topbar-h\);\s*\}/.test(stylesCss), 'drawer backdrop starts below the titlebar');
  const backdropBase = (stylesCss.match(/^\.backdrop\s*\{[^}]*\}/m) || [''])[0];
  ok(/position:\s*fixed;\s*inset:\s*0;\s*z-index:\s*70;/.test(backdropBase), 'base backdrop still covers the full window (modals unchanged)');
  const drawerRule = (stylesCss.match(/^\.drawer\s*\{[^}]*\}/m) || [''])[0];
  ok(/top:\s*var\(--topbar-h\);/.test(drawerRule) && /height:\s*auto;/.test(drawerRule) && !/height:\s*100%/.test(drawerRule), 'drawer starts below the titlebar without overflowing the window');
  ok(/background:\s*var\(--card\);/.test(drawerRule), 'drawer stays an opaque dark surface');
  const drawerHeadRule = (stylesCss.match(/^\.drawer-head\s*\{[^}]*\}/m) || [''])[0];
  ok(/padding:\s*18px 20px 14px;/.test(drawerHeadRule) && !/calc\(var\(--topbar-h\)/.test(drawerHeadRule), 'drawer header padding no longer reserves the titlebar height');
  ok(resetBlock.includes('.drawer,'), 'drawer remains in the dark-island reset list');
  ok(/\.drawer-body\s*\{[^}]*overflow-y:\s*auto;[^}]*scrollbar-gutter:\s*stable;/.test(stylesCss), 'drawer scrollbar still lives inside the drawer body below the header');
  ok(/#modal-backdrop\s*\{\s*z-index:\s*84;\s*\}/.test(stylesCss) && !/#modal-backdrop\s*\{[^}]*top:/.test(stylesCss), 'modal backdrop still spans the whole window at its own layer');

  // Settings header button toggles the drawer through the same close path,
  // mirrors its state via aria-expanded/is-active, and ignores clicks while
  // the drawer is still sliding shut (so backdrop-close + button click cannot
  // bounce it straight back open).
  const indexHtml = readSrc('index.html');
  const mainJs = readSrc('src', 'app', 'main.js');
  const settingsBtnTag = (indexHtml.match(/<button id="btn-settings"[^>]*>/) || [''])[0];
  ok(/aria-expanded="false"/.test(settingsBtnTag) && /aria-controls="settings-drawer"/.test(settingsBtnTag), 'Settings header button starts collapsed and points at the drawer');
  const syncSettingsBtn = (mainJs.match(/function syncSettingsButton\(open\) \{[\s\S]*?\n\}/) || [''])[0];
  ok(syncSettingsBtn.includes("setAttribute('aria-expanded', open ? 'true' : 'false')") && syncSettingsBtn.includes("classList.toggle('is-active', open)"), 'Settings button state syncs aria-expanded and is-active');
  const toggleSettingsFn = (mainJs.match(/function toggleSettings\(\) \{[\s\S]*?\n\}/) || [''])[0];
  ok(toggleSettingsFn.includes("classList.contains('is-closing')") && toggleSettingsFn.includes('isDrawerOpen()') && toggleSettingsFn.includes('closeSettings()') && toggleSettingsFn.includes('openSettings()'), 'Settings button toggles open/close and guards the closing animation');
  ok(/els\.btnSettings\.addEventListener\('click', toggleSettings\);/.test(mainJs) && !/els\.btnSettings\.addEventListener\('click', openSettings\);/.test(mainJs), 'Settings header button is wired to the toggle handler');
  const openSettingsFn = (mainJs.match(/function openSettings\(\) \{[\s\S]*?\n\}/) || [''])[0];
  const closeSettingsFn = (mainJs.match(/function closeSettings\(\) \{[\s\S]*?\n\}/) || [''])[0];
  ok(openSettingsFn.includes('syncSettingsButton(true)') && closeSettingsFn.includes('syncSettingsButton(false)') && closeSettingsFn.includes("els.btnSettings.focus({ preventScroll: true })"), 'open/close keep the Settings button state and focus in sync');
  const settingsExpandedRule = (stylesCss.match(/\.settings-btn\[aria-expanded="true"\]\s*\{[^}]*\}/) || [''])[0];
  ok(/background:\s*var\(--elev\);/.test(settingsExpandedRule) && /border-color:\s*var\(--border-strong\);/.test(settingsExpandedRule) && /color:\s*var\(--text\);/.test(settingsExpandedRule), 'expanded Settings button shows an active state');
  ok(/\.topbar\s*\{[^}]*z-index:\s*76;/.test(stylesCss) && /\.drawer\s*\{[^}]*z-index:\s*75;/.test(stylesCss) && /#drawer-backdrop\s*\{\s*top:\s*var\(--topbar-h\);\s*\}/.test(stylesCss), 'drawer and backdrop stay below the clickable Settings header button');

  // Polish: Revealed status text on light wallpapers is boosted a touch over
  // generic disabled actions, stays secondary to Copy / Next scramble, and has
  // no halo.
  const revealRule = (trainerCss.match(/\[data-bg-tone="light"\] \.trainer-scramble-actions \.timer-text-btn\.is-active:disabled\s*\{[^}]*\}/) || [''])[0];
  ok(revealRule.includes('color: var(--fg-on-bg-muted);') && revealRule.includes('opacity: 0.76;') && revealRule.includes('text-shadow: none;'), 'Revealed uses slightly stronger opacity on light wallpapers without a text shadow');
  const mixOver = (fg, alpha, bg) => ({ r: bg.r * (1 - alpha) + fg.r * alpha, g: bg.g * (1 - alpha) + fg.g * alpha, b: bg.b * (1 - alpha) + fg.b * alpha });
  const lightBg = hexToRgb('#D1E8FF');
  const ink = hexToRgb('#0B0F12');
  const revealedContrast = contrastRatio(relativeLuminanceRgb(mixOver(ink, 0.78 * 0.76, lightBg)), relativeLuminanceRgb(lightBg));
  const actionContrast = contrastRatio(relativeLuminanceRgb(mixOver(ink, 0.78, lightBg)), relativeLuminanceRgb(lightBg));
  ok(revealedContrast >= 4.5 && revealedContrast < actionContrast, `Revealed ink clears 4.5:1 on #D1E8FF (${revealedContrast.toFixed(2)}) while staying softer than Copy/Next (${actionContrast.toFixed(2)})`);
  const shadowDecls = [...allCss.matchAll(/text-shadow\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  ok(shadowDecls.every((value) => value === 'none'), 'CSS never paints a text-shadow halo');

  // Polish: depth breakdown slots are grouped into separated tiles (4x2 grid,
  // 2 columns on narrow screens) so counts never read as the next label.
  const depthGridRule = (trainerCss.match(/^\.trainer-depth-grid\s*\{[^}]*\}/m) || [''])[0];
  ok(/display:\s*grid;/.test(depthGridRule) && /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/.test(depthGridRule) && /gap:\s*8px;/.test(depthGridRule), 'depth breakdown uses a spaced 4-column grid');
  const depthRowRule = (trainerCss.match(/^\.trainer-depth-row\s*\{[^}]*\}/m) || [''])[0];
  ok(/display:\s*grid;/.test(depthRowRule) && /grid-template-columns:\s*auto minmax\(24px,\s*1fr\) minmax\(20px,\s*auto\);/.test(depthRowRule) && /border:\s*1px solid var\(--border-soft\);/.test(depthRowRule) && /background:\s*var\(--inset\);/.test(depthRowRule) && /padding:\s*7px 10px;/.test(depthRowRule), 'each depth slot is a grouped inset tile');
  const depthLabelRule = (trainerCss.match(/^\.trainer-depth-label\s*\{[^}]*\}/m) || [''])[0];
  ok(/white-space:\s*nowrap;/.test(depthLabelRule), 'depth labels never wrap or collide with counts');
  const depthCountRule = (trainerCss.match(/^\.trainer-depth-count\s*\{[^}]*\}/m) || [''])[0];
  ok(/text-align:\s*right;/.test(depthCountRule) && /min-width:\s*20px;/.test(depthCountRule), 'depth counts are right-aligned inside their slot');
  const trainerNarrow = trainerCss.slice(trainerCss.indexOf('@media (max-width: 760px)'));
  ok(/\.trainer-depth-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);\s*\}/.test(trainerNarrow), 'depth tiles collapse to two columns on narrow screens');
}

console.log(`customization tests passed (${checks} checks)`);
