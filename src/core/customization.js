// Appearance, background, cube, timer and audio customization.
//
// Everything here is plain data + pure sanitizers plus one DOM applier. The
// customization object is stored inside settings.json in the CubeSolver data
// folder under `customization`, so a missing field in an older file always
// falls back to a default without wiping anything the user already saved.
// Background images are never stored inline: only a basename from the
// backgrounds/ folder is kept.

export const BACKGROUND_SCHEME = 'cubesolver-bg';
export const BACKGROUND_HOST = 'local';
export const BACKGROUND_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

export const THEME_PRESETS = {
  charcoal: {
    label: 'Default Charcoal',
    vars: {
      '--bg': '#0F1113', '--bg-top': '#0F1113', '--card': '#131619', '--card-2': '#101316',
      '--inset': '#0F1215', '--elev': '#181C20', '--field': '#0C0F11',
      '--border': '#22262B', '--border-soft': '#1B1F24', '--border-strong': '#2E3339',
      '--text': '#F3F4F6', '--text-soft': '#C4CAD1', '--muted': '#8B949E', '--muted-2': '#69727C',
      '--scroll-thumb': '#2A2F35', '--switch-track': '#262B31', '--switch-knob': '#C4CAD1',
      '--stage-a': '#171B1F', '--stage-b': '#121518',
    },
  },
  oled: {
    label: 'OLED Pitch Black',
    vars: {
      '--bg': '#000000', '--bg-top': '#000000', '--card': '#070809', '--card-2': '#040505',
      '--inset': '#000000', '--elev': '#131516', '--field': '#030404',
      '--border': '#1E2225', '--border-soft': '#131618', '--border-strong': '#2E3338',
      '--text': '#F5F7F8', '--text-soft': '#C7D0D6', '--muted': '#8B959D', '--muted-2': '#636D75',
      '--scroll-thumb': '#262B2F', '--switch-track': '#22272B', '--switch-knob': '#C7D0D6',
      '--stage-a': '#0B0D0E', '--stage-b': '#050606',
    },
  },
  slate: {
    label: 'Midnight Slate',
    vars: {
      '--bg': '#0C1118', '--bg-top': '#0B0F15', '--card': '#121A25', '--card-2': '#0F161F',
      '--inset': '#0A0F16', '--elev': '#1A2533', '--field': '#090D13',
      '--border': '#253243', '--border-soft': '#1A2532', '--border-strong': '#34465C',
      '--text': '#EEF3F9', '--text-soft': '#C2CFDD', '--muted': '#8A9BAE', '--muted-2': '#65778A',
      '--scroll-thumb': '#2A394B', '--switch-track': '#253243', '--switch-knob': '#B8C7D6',
      '--stage-a': '#17263A', '--stage-b': '#0E1724',
    },
  },
  warm: {
    label: 'Warm Carbon',
    vars: {
      '--bg': '#14110F', '--bg-top': '#14110F', '--card': '#1B1714', '--card-2': '#171310',
      '--inset': '#110E0C', '--elev': '#241F1B', '--field': '#0F0C0A',
      '--border': '#332B25', '--border-soft': '#261F1A', '--border-strong': '#453A31',
      '--text': '#F5F0EA', '--text-soft': '#CEC4B9', '--muted': '#9B8E81', '--muted-2': '#756B60',
      '--scroll-thumb': '#3A322C', '--switch-track': '#332B25', '--switch-knob': '#C8BDB1',
      '--stage-a': '#251E19', '--stage-b': '#181411',
    },
  },
  contrast: {
    label: 'Light-on-Dark High Contrast',
    vars: {
      '--bg': '#000000', '--bg-top': '#000000', '--card': '#0C0E10', '--card-2': '#060708',
      '--inset': '#000000', '--elev': '#1E2329', '--field': '#000000',
      '--border': '#7E8A96', '--border-soft': '#4A535D', '--border-strong': '#C6D0DA',
      '--text': '#FFFFFF', '--text-soft': '#F0F3F6', '--muted': '#CFD6DD', '--muted-2': '#B1BAC2',
      '--scroll-thumb': '#7E8A96', '--switch-track': '#3D464F', '--switch-knob': '#FFFFFF',
      '--stage-a': '#14181C', '--stage-b': '#080A0C',
    },
  },
};

export const ACCENT_PRESETS = {
  mint: { label: 'Default Mint', color: '#3ECF8E' },
  cyan: { label: 'Cyan', color: '#22D3EE' },
  indigo: { label: 'Indigo', color: '#818CF8' },
  amber: { label: 'Amber', color: '#F5B942' },
  rose: { label: 'Rose', color: '#FB7185' },
  white: { label: 'Monochrome White', color: '#F8FAFC' },
};

export const MONO_FONTS = {
  jetbrains: { label: 'JetBrains Mono', stack: '"JetBrains Mono", "Cascadia Code", ui-monospace, Consolas, monospace' },
  fira: { label: 'Fira Code', stack: '"Fira Code", "Cascadia Code", ui-monospace, Consolas, monospace' },
  system: { label: 'System monospace', stack: 'ui-monospace, "Cascadia Code", "Cascadia Mono", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace' },
};

export const DENSITY_OPTIONS = ['compact', 'normal', 'spacious'];
export const BORDER_OPTIONS = ['hairline', 'borderless'];

export const GRADIENT_PRESETS = {
  midnight: {
    label: 'Midnight',
    css: 'radial-gradient(circle at 20% 20%, #1b2a4a 0%, transparent 55%), radial-gradient(circle at 80% 80%, #2a1b45 0%, transparent 55%), #070a12',
  },
  aurora: {
    label: 'Aurora',
    css: 'radial-gradient(60% 50% at 15% 10%, #123c3a 0%, transparent 60%), radial-gradient(55% 55% at 85% 80%, #1d2b52 0%, transparent 60%), #080b10',
  },
  ember: {
    label: 'Ember',
    css: 'radial-gradient(60% 55% at 80% 15%, #3a1d12 0%, transparent 60%), radial-gradient(50% 50% at 15% 85%, #1c1410 0%, transparent 60%), #0c0908',
  },
  violet: {
    label: 'Violet Dusk',
    css: 'radial-gradient(55% 55% at 20% 20%, #2b1a44 0%, transparent 60%), radial-gradient(50% 50% at 80% 85%, #151a3a 0%, transparent 60%), #090810',
  },
  forest: {
    label: 'Deep Forest',
    css: 'radial-gradient(55% 55% at 80% 10%, #12321f 0%, transparent 60%), radial-gradient(55% 55% at 10% 90%, #122a2e 0%, transparent 60%), #070c0a',
  },
  graphite: {
    label: 'Graphite',
    css: 'linear-gradient(135deg, #191c20 0%, #0e1013 50%, #15181c 100%)',
  },
};

export const WCA_PALETTE = Object.freeze({
  U: '#E9ECEF',
  D: '#F4CB1B',
  F: '#1A9E4F',
  B: '#1F50C4',
  L: '#E5801B',
  R: '#D22328',
});

export const PALETTE_PRESETS = {
  wca: { label: 'Standard WCA', palette: { ...WCA_PALETTE } },
  pastel: {
    label: 'Pastel',
    palette: { U: '#f4f1ea', D: '#f7e08b', F: '#8fd6a8', B: '#9db7ea', L: '#f2b58a', R: '#ee9a9f' },
  },
  colorblind: {
    label: 'Colorblind-friendly high contrast',
    palette: { U: '#FFFFFF', D: '#FFD60A', F: '#00C2A8', B: '#3A6FF7', L: '#FF9F1C', R: '#FF2E63' },
  },
};

export const FACE_KEYS = ['U', 'D', 'F', 'B', 'L', 'R'];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const BG_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(png|jpe?g|webp|gif)$/i;

export function isHexColor(value) {
  return typeof value === 'string' && HEX_RE.test(value.trim());
}

export function normalizeHex(value, fallback = '#000000') {
  const text = typeof value === 'string' ? value.trim() : '';
  if (HEX_RE.test(text)) return text.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(text)) {
    return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`.toUpperCase();
  }
  return normalizeHex(fallback, '#000000');
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex, '#000000');
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

export function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(alpha) || 0))})`;
}

function mixHex(a, b, amount) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const t = Math.max(0, Math.min(1, Number(amount) || 0));
  const ch = (p, q) => Math.round(p + (q - p) * t).toString(16).padStart(2, '0');
  return `#${ch(x.r, y.r)}${ch(x.g, y.g)}${ch(x.b, y.b)}`.toUpperCase();
}

function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** True only for a plain image basename (no folders, drive letters or ..). */
export function isSafeBackgroundName(name) {
  if (typeof name !== 'string') return false;
  const text = name.trim();
  if (!text || text.length > 128) return false;
  if (text !== name || /[\\/\0:]/.test(text) || text.includes('..')) return false;
  if (!BG_NAME_RE.test(text)) return false;
  const ext = text.slice(text.lastIndexOf('.') + 1).toLowerCase();
  return BACKGROUND_EXTENSIONS.includes(ext);
}

/** URL used by the background protocol handler. Only a basename is sent.
 *
 * On Windows, Tauri serves the custom `cubesolver-bg` scheme through WebView2
 * as `http://cubesolver-bg.localhost/<host>/<name>` (useHttpsScheme stays
 * false so this origin never changes). The Rust handler in background.rs
 * validates the scheme, host and basename. */
export function backgroundUrl(name) {
  if (!isSafeBackgroundName(name)) return '';
  return `http://${BACKGROUND_SCHEME}.localhost/${BACKGROUND_HOST}/${encodeURIComponent(name)}`;
}

export function defaultBackground() {
  return {
    mode: 'theme', // theme | solid | gradient | image
    solidColor: '#0F1113',
    gradient: 'midnight',
    image: '', // basename inside userData/backgrounds
    dim: 0, // 0..90 %
    blur: 0, // 0..24 px
    brightness: 100, // 50..125 %
    fit: 'cover', // cover | contain | tile
    position: 'center', // center | top | bottom
    scope: 'all', // all | timer
    panelTranslucent: false,
    panelOpacity: 78, // 35..100 %
    panelBlur: 14, // 0..30 px
  };
}

export function defaultCubeCustomization() {
  return {
    palette: { ...WCA_PALETTE },
    finish: { darkness: 70, gloss: true },
    highlight: { color: 'accent', thickness: 1, dimLevel: 32, mode: 'remaining' },
    playbackSpeed: 1,
    crossFaceDown: true,
  };
}

export function defaultTimerCustomization() {
  return {
    digitSize: 100,
    precision: 2,
    colors: {
      hold: '#E8B34A',
      readyFollow: true,
      ready: '#3ECF8E',
      runningDefault: true,
      running: '#F3F4F6',
    },
    zenMode: false,
    holdDelayMs: 300,
  };
}

export function defaultAudioCustomization() {
  return {
    volume: 70,
    click: false,
    pbChime: true,
  };
}

export function defaultCustomization() {
  return {
    version: 1,
    theme: 'charcoal',
    accent: 'mint',
    customAccent: '#3ECF8E',
    monoFont: 'jetbrains',
    density: 'normal',
    borders: 'hairline',
    background: defaultBackground(),
    cube: defaultCubeCustomization(),
    timer: defaultTimerCustomization(),
    audio: defaultAudioCustomization(),
  };
}

function num(value, fallback, min, max, int = false) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = fallback;
  if (int) n = Math.round(n);
  return Math.min(max, Math.max(min, n));
}

function bool(value, fallback) {
  return value === undefined || value === null ? Boolean(fallback) : Boolean(value);
}

function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function section(raw, key) {
  return raw && typeof raw[key] === 'object' && raw[key] && !Array.isArray(raw[key]) ? raw[key] : {};
}

export function sanitizeCustomization(raw) {
  const d = defaultCustomization();
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const bgSrc = section(src, 'background');
  const bg = d.background;
  const image = typeof bgSrc.image === 'string' && isSafeBackgroundName(bgSrc.image.trim())
    ? bgSrc.image.trim()
    : '';
  const background = {
    mode: pick(bgSrc.mode, ['theme', 'solid', 'gradient', 'image'], bg.mode),
    solidColor: normalizeHex(bgSrc.solidColor, bg.solidColor),
    gradient: pick(bgSrc.gradient, Object.keys(GRADIENT_PRESETS), bg.gradient),
    image,
    dim: num(bgSrc.dim, bg.dim, 0, 90),
    blur: num(bgSrc.blur, bg.blur, 0, 24),
    brightness: num(bgSrc.brightness, bg.brightness, 50, 125),
    fit: pick(bgSrc.fit, ['cover', 'contain', 'tile'], bg.fit),
    position: pick(bgSrc.position, ['center', 'top', 'bottom'], bg.position),
    scope: pick(bgSrc.scope, ['all', 'timer'], bg.scope),
    panelTranslucent: bool(bgSrc.panelTranslucent, bg.panelTranslucent),
    panelOpacity: num(bgSrc.panelOpacity, bg.panelOpacity, 35, 100),
    panelBlur: num(bgSrc.panelBlur, bg.panelBlur, 0, 30),
  };

  const cubeSrc = section(src, 'cube');
  const palSrc = section(cubeSrc, 'palette');
  const palette = {};
  for (const face of FACE_KEYS) palette[face] = normalizeHex(palSrc[face], WCA_PALETTE[face]);
  const finishSrc = section(cubeSrc, 'finish');
  const hlSrc = section(cubeSrc, 'highlight');
  const hlColorRaw = typeof hlSrc.color === 'string' ? hlSrc.color.trim() : '';
  const hlColor = hlColorRaw === 'accent'
    ? 'accent'
    : (isHexColor(hlColorRaw) ? normalizeHex(hlColorRaw, ACCENT_PRESETS.mint.color) : 'accent');
  const speedRaw = Number(cubeSrc.playbackSpeed);
  const playbackSpeed = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].includes(speedRaw) ? speedRaw : 1;

  const cube = {
    palette,
    finish: {
      darkness: num(finishSrc.darkness, d.cube.finish.darkness, 0, 100),
      gloss: bool(finishSrc.gloss, d.cube.finish.gloss),
    },
    highlight: {
      color: hlColor,
      thickness: num(hlSrc.thickness, d.cube.highlight.thickness, 0.5, 2.5),
      dimLevel: num(hlSrc.dimLevel, d.cube.highlight.dimLevel, 5, 80),
      mode: pick(hlSrc.mode, ['remaining', 'next', 'off'], d.cube.highlight.mode),
    },
    playbackSpeed,
    crossFaceDown: bool(cubeSrc.crossFaceDown, d.cube.crossFaceDown),
  };

  const timerSrc = section(src, 'timer');
  const timerColors = section(timerSrc, 'colors');
  const timer = {
    digitSize: num(timerSrc.digitSize, d.timer.digitSize, 70, 140),
    precision: Number(timerSrc.precision) === 3 ? 3 : 2,
    colors: {
      hold: normalizeHex(timerColors.hold, d.timer.colors.hold),
      readyFollow: bool(timerColors.readyFollow, d.timer.colors.readyFollow),
      ready: normalizeHex(timerColors.ready, d.timer.colors.ready),
      runningDefault: bool(timerColors.runningDefault, d.timer.colors.runningDefault),
      running: normalizeHex(timerColors.running, d.timer.colors.running),
    },
    zenMode: bool(timerSrc.zenMode, d.timer.zenMode),
    holdDelayMs: num(timerSrc.holdDelayMs, d.timer.holdDelayMs, 0, 550, true),
  };

  const audioSrc = section(src, 'audio');
  const audio = {
    volume: num(audioSrc.volume, d.audio.volume, 0, 100),
    click: bool(audioSrc.click, d.audio.click),
    pbChime: bool(audioSrc.pbChime, d.audio.pbChime),
  };

  const accent = pick(src.accent, [...Object.keys(ACCENT_PRESETS), 'custom'], d.accent);
  const customAccent = normalizeHex(src.customAccent, d.customAccent);

  return {
    version: 1,
    theme: pick(src.theme, Object.keys(THEME_PRESETS), d.theme),
    accent,
    customAccent,
    monoFont: pick(src.monoFont, Object.keys(MONO_FONTS), d.monoFont),
    density: pick(src.density, DENSITY_OPTIONS, d.density),
    borders: pick(src.borders, BORDER_OPTIONS, d.borders),
    background,
    cube,
    timer,
    audio,
  };
}

/** Resolve the effective accent color for a customization object. */
export function accentColor(customization) {
  const c = sanitizeCustomization(customization);
  if (c.accent === 'custom') return c.customAccent;
  return (ACCENT_PRESETS[c.accent] || ACCENT_PRESETS.mint).color;
}

/** The base dark color for the current theme (used for background fallback). */
export function themeBaseColor(customization) {
  const c = sanitizeCustomization(customization);
  return (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars['--bg'];
}

export function highlightColorFor(customization) {
  const c = sanitizeCustomization(customization);
  return c.cube.highlight.color === 'accent' ? accentColor(c) : c.cube.highlight.color;
}

/**
 * The algorithm library uses the standard yellow-top diagram frame, which is
 * the solver palette with U/D and F/B exchanged. Mapping the user's palette
 * through the same exchange keeps "yellow top, blue front" intact while still
 * honoring custom colors.
 */
export function libraryPaletteFrom(palette) {
  const src = palette && typeof palette === 'object' ? palette : {};
  const p = {};
  for (const face of FACE_KEYS) p[face] = normalizeHex(src[face], WCA_PALETTE[face]);
  return { U: p.D, D: p.U, F: p.B, B: p.F, L: p.L, R: p.R };
}

/** CubeView appearance options for a customization object. */
export function cubeAppearanceFor(customization, accentOverride = null, { library = false } = {}) {
  const c = sanitizeCustomization(customization);
  const accent = isHexColor(accentOverride) ? normalizeHex(accentOverride) : accentColor(c);
  const palette = library ? libraryPaletteFrom(c.cube.palette) : { ...c.cube.palette };
  const highlight = {
    thickness: c.cube.highlight.thickness,
    dimLevel: c.cube.highlight.dimLevel,
    mode: c.cube.highlight.mode,
    color: c.cube.highlight.color === 'accent' ? accent : c.cube.highlight.color,
  };
  return {
    palette,
    finish: { ...c.cube.finish },
    highlight,
    accentColor: accent,
    playbackSpeed: c.cube.playbackSpeed,
    crossFaceDown: c.cube.crossFaceDown,
  };
}

/** Pure CSS-variable map for a customization + preferences (testable). */
export function themeCssVars(customization, preferences = null) {
  const c = sanitizeCustomization(customization);
  const theme = (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars;
  const accent = accentColor(c);
  const rgb = hexToRgb(accent);
  const ink = luminance(accent) > 0.55 ? '#07130E' : '#FFFFFF';
  const vars = {
    ...theme,
    '--accent': accent,
    '--accent-hi': mixHex(accent, '#FFFFFF', 0.22),
    '--accent-ink': ink,
    '--accent-soft': rgba(accent, 0.12),
    '--accent-border': rgba(accent, 0.36),
    '--accent-line': rgba(accent, 0.62),
    '--good': accent,
    '--cross-rgb': `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    '--f2l-rgb': `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    '--oll-rgb': `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    '--pll-rgb': `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    '--mono': (MONO_FONTS[c.monoFont] || MONO_FONTS.jetbrains).stack,
    '--timer-digit-scale': String(c.timer.digitSize / 100),
    '--timer-hold-color': c.timer.colors.hold,
    '--timer-ready-color': c.timer.colors.readyFollow ? accent : c.timer.colors.ready,
    '--timer-running-color': c.timer.colors.runningDefault ? theme['--text'] : c.timer.colors.running,
    '--panel-opacity': String(c.background.panelOpacity / 100),
    '--panel-blur': `${c.background.panelBlur}px`,
  };
  return vars;
}

function ensureBackgroundLayer() {
  if (typeof document === 'undefined' || !document.body) return null;
  let layer = document.getElementById('app-background');
  if (layer) return layer;
  layer = document.createElement('div');
  layer.id = 'app-background';
  layer.className = 'app-background';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<div class="app-bg-media" data-bg-media></div><div class="app-bg-dim" data-bg-dim></div>';
  document.body.insertBefore(layer, document.body.firstChild);
  return layer;
}

/**
 * Ambient backdrop used for the Default theme when frosted translucent
 * panels are enabled. Without a non-flat backdrop the translucent cards and
 * backdrop blur have nothing to show, so the setting appeared to do nothing.
 */
export function themeAmbientBackground(customization) {
  const c = sanitizeCustomization(customization);
  const theme = (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars;
  const accent = accentColor(c);
  const base = theme['--bg'];
  const lift = mixHex(base, '#FFFFFF', 0.08);
  return [
    `radial-gradient(60% 55% at 12% 8%, ${rgba(accent, 0.34)} 0%, transparent 64%)`,
    `radial-gradient(52% 55% at 88% 88%, ${rgba(accent, 0.22)} 0%, transparent 66%)`,
    `radial-gradient(50% 48% at 82% 12%, ${rgba(lift, 0.85)} 0%, transparent 62%)`,
    base,
  ].join(', ');
}

let _bgPreloadToken = 0;
let _bgLoadedUrl = '';
const _bgFailedUrls = new Set();

function applyBackgroundDom(c, root) {
  if (typeof document === 'undefined' || !document.body) return;
  const bg = c.background;
  const themeBg = themeBaseColor(c);
  const layer = ensureBackgroundLayer();
  const body = document.body;
  if (!layer) return;
  const media = layer.querySelector('[data-bg-media]');
  const dimEl = layer.querySelector('[data-bg-dim]');
  // Any apply invalidates a still-pending image probe from a previous call so a
  // late load cannot overwrite the active mode/backdrop (e.g. theme ambient).
  const token = ++_bgPreloadToken;
  // In the Default theme, frosted panels bring up a subtle accent-tinted
  // ambient backdrop so the translucent panels and blur have a visible effect.
  const active = bg.mode !== 'theme' || bg.panelTranslucent;
  body.classList.toggle('has-app-background', active);
  body.classList.toggle('panel-translucent', Boolean(active && bg.panelTranslucent));
  body.dataset.bgMode = bg.mode;
  body.dataset.bgScope = bg.scope;
  layer.hidden = !active;
  if (!active) {
    layer.classList.remove('is-fallback');
    media.style.cssText = '';
    if (dimEl) dimEl.style.background = '';
    return;
  }
  if (bg.mode === 'theme') {
    layer.classList.remove('is-fallback');
    media.style.cssText = '';
    media.style.background = themeAmbientBackground(c);
    media.style.backgroundSize = 'cover';
    media.style.backgroundRepeat = 'no-repeat';
    media.style.backgroundPosition = 'center center';
    if (dimEl) dimEl.style.background = 'rgba(0, 0, 0, 0)';
    return;
  }

  // Sizing / filters shared by every background type.
  media.style.filter = `brightness(${bg.brightness}%)${bg.blur > 0 ? ` blur(${bg.blur}px)` : ''}`;
  media.style.transform = bg.blur > 0 ? 'scale(1.03)' : '';
  media.style.backgroundPosition = bg.position === 'top' ? 'center top' : bg.position === 'bottom' ? 'center bottom' : 'center center';
  if (dimEl) dimEl.style.background = `rgba(0, 0, 0, ${bg.dim / 100})`;

  const setFallback = () => {
    layer.classList.add('is-fallback');
    media.style.backgroundImage = '';
    media.style.backgroundColor = themeBg;
    media.style.backgroundSize = '';
    media.style.backgroundRepeat = '';
    media.style.backgroundPosition = '';
  };

  if (bg.mode === 'solid') {
    layer.classList.remove('is-fallback');
    media.style.cssText = '';
    media.style.backgroundColor = bg.solidColor;
    media.style.filter = `brightness(${bg.brightness}%)${bg.blur > 0 ? ` blur(${bg.blur}px)` : ''}`;
    media.style.transform = bg.blur > 0 ? 'scale(1.03)' : '';
    if (dimEl) dimEl.style.background = `rgba(0, 0, 0, ${bg.dim / 100})`;
    return;
  }
  if (bg.mode === 'gradient') {
    layer.classList.remove('is-fallback');
    media.style.cssText = '';
    // `background` (not backgroundImage) so the final base color layer is valid.
    media.style.background = (GRADIENT_PRESETS[bg.gradient] || GRADIENT_PRESETS.midnight).css;
    media.style.backgroundSize = 'cover';
    media.style.backgroundRepeat = 'no-repeat';
    media.style.backgroundPosition = 'center center';
    media.style.filter = `brightness(${bg.brightness}%)${bg.blur > 0 ? ` blur(${bg.blur}px)` : ''}`;
    media.style.transform = bg.blur > 0 ? 'scale(1.03)' : '';
    if (dimEl) dimEl.style.background = `rgba(0, 0, 0, ${bg.dim / 100})`;
    return;
  }
  if (bg.mode === 'image') {
    const url = backgroundUrl(bg.image);
    if (!url) {
      setFallback();
      return;
    }
    const positionCss = bg.position === 'top' ? 'center top' : bg.position === 'bottom' ? 'center bottom' : 'center center';
    const applyImage = () => {
      layer.classList.remove('is-fallback');
      media.style.backgroundImage = `url("${url}")`;
      media.style.backgroundColor = themeBg;
      media.style.backgroundRepeat = bg.fit === 'tile' ? 'repeat' : 'no-repeat';
      media.style.backgroundSize = bg.fit === 'tile' ? 'auto' : bg.fit;
      media.style.backgroundPosition = positionCss;
    };
    // Already loaded once: reuse it so slider drags do not flash the fallback.
    if (_bgLoadedUrl === url) {
      applyImage();
      return;
    }
    // Fall back silently to the theme base color if the file went missing.
    setFallback();
    if (_bgFailedUrls.has(url)) return;
    if (typeof Image === 'function') {
      const probe = new Image();
      probe.onload = () => {
        if (token !== _bgPreloadToken) return;
        _bgLoadedUrl = url;
        _bgFailedUrls.delete(url);
        applyImage();
      };
      probe.onerror = () => {
        if (token !== _bgPreloadToken) return;
        _bgFailedUrls.add(url);
        if (_bgLoadedUrl === url) _bgLoadedUrl = '';
        setFallback();
      };
      probe.src = url;
    }
    return;
  }
  setFallback();
}

/**
 * Apply theme variables, font, density, borders, timer colors and background
 * to the page. Safe to call repeatedly for live previews.
 */
export function applyCustomization(rootOrCustomization, customizationArg, preferencesArg = null) {
  let root = typeof document !== 'undefined' ? document.documentElement : null;
  let customization = customizationArg;
  let preferences = preferencesArg;
  if (rootOrCustomization && typeof rootOrCustomization === 'object'
    && rootOrCustomization.style && typeof rootOrCustomization.style.setProperty === 'function') {
    root = rootOrCustomization;
    customization = customizationArg;
    preferences = preferencesArg;
  } else if (rootOrCustomization && typeof rootOrCustomization === 'object') {
    customization = rootOrCustomization;
    preferences = arguments.length >= 2 ? customizationArg : null;
  }
  const c = sanitizeCustomization(customization);
  if (!root) return c;
  const vars = themeCssVars(c, preferences);
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  root.dataset.theme = c.theme;
  root.dataset.accent = c.accent;
  root.dataset.density = c.density;
  root.dataset.borders = c.borders;
  if (preferences && typeof preferences === 'object') {
    root.classList.toggle('reduce-motion', Boolean(preferences.reduceMotion));
  }
  applyBackgroundDom(c, root);
  return c;
}

// ---------------------------------------------------------------- presets I/O
export function buildThemePresetExport(customization) {
  const c = sanitizeCustomization(customization);
  const omitted = Boolean(c.background.image);
  const exported = {
    ...c,
    background: {
      ...c.background,
      // Local image/GIF files stay on this PC; presets only carry settings.
      image: '',
      mode: c.background.mode === 'image' ? 'theme' : c.background.mode,
    },
  };
  return {
    format: 'cubesolver-theme-preset',
    version: 1,
    exportedAt: new Date().toISOString(),
    omittedBackgroundImage: omitted,
    customization: exported,
  };
}

export function parseThemePresetImport(input) {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      return { ok: false, error: 'That file is not valid JSON.' };
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'That file is not a CubeSolver theme preset.' };
  }
  const payload = raw.customization && typeof raw.customization === 'object' ? raw.customization : raw;
  if (raw.format && raw.format !== 'cubesolver-theme-preset') {
    return { ok: false, error: 'That file is not a CubeSolver theme preset.' };
  }
  if (!raw.format && !raw.customization && !('theme' in raw) && !('accent' in raw)) {
    return { ok: false, error: 'That file is not a CubeSolver theme preset.' };
  }
  const omitted = Boolean(raw.omittedBackgroundImage || (payload.background && payload.background.image));
  const clean = sanitizeCustomization({
    ...payload,
    background: {
      ...(payload.background && typeof payload.background === 'object' ? payload.background : {}),
      image: '',
      // Never point an imported preset at a local file that is not shipped.
      mode: payload.background && payload.background.mode === 'image' ? 'theme' : (payload.background && payload.background.mode),
    },
  });
  const sourceMode = payload.background && typeof payload.background === 'object' ? payload.background.mode : '';
  const omittedImage = Boolean(omitted || sourceMode === 'image' || (payload.background && payload.background.image));
  return { ok: true, customization: clean, omittedBackgroundImage: omittedImage };
}
