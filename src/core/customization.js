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
      '--text': '#F3F4F6', '--text-soft': '#C4CAD1', '--muted': '#8B949E', '--muted-2': '#7A8490',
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
      '--text': '#F5F7F8', '--text-soft': '#C7D0D6', '--muted': '#8B959D', '--muted-2': '#747E87',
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
      '--text': '#EEF3F9', '--text-soft': '#C2CFDD', '--muted': '#8A9BAE', '--muted-2': '#788A9D',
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
      '--text': '#F5F0EA', '--text-soft': '#CEC4B9', '--muted': '#9B8E81', '--muted-2': '#908477',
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
    autoTextContrast: true,
    panelTranslucent: false,
    panelOpacity: 78, // 35..100 %
    panelBlur: 14, // 0..30 px
  };
}

export function defaultCubeCustomization() {
  return {
    palette: { ...WCA_PALETTE },
    finish: { darkness: 70, gloss: true },
    highlight: { color: 'accent', thickness: 1, dimLevel: 38, mode: 'remaining' },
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
    autoTextContrast: bool(bgSrc.autoTextContrast, bg.autoTextContrast),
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

// ------------------------------------------------------- adaptive contrast
// Colours used for text/icons that sit directly on a custom wallpaper. The
// calculation uses WCAG relative luminance so bright wallpapers switch every
// floating element to crisp dark ink and dark wallpapers to light ink. Text is
// never haloed; busy or low-contrast images can get one subtle full-window
// tint layer (the Readability tint toggle).

export const CONTRAST_INK_DARK = '#0B0F12';
export const CONTRAST_INK_LIGHT = '#F3F4F6';
// Deeper emerald used for green UI accents sitting directly on light
// wallpapers (active pills, focus rings, the logo backing) where the bright
// mint accent would wash out. Dark surfaces keep the normal --accent.
export const CONTRAST_LIGHT_BG_ACCENT = '#047857';
export const CONTRAST_LIGHT_BG_INK = Object.freeze({
  fg: '#0B0F12',
  soft: 'rgba(11, 15, 18, 0.86)',
  muted: 'rgba(11, 15, 18, 0.78)',
  subtle: 'rgba(11, 15, 18, 0.56)',
  divider: 'rgba(11, 15, 18, 0.18)',
  halo: 'none',
  tint: 'rgba(255, 255, 255, 0.2)',
  // Softened from 0.72 so the frosted header blends into flat light
  // wallpapers instead of cutting a hard pale stripe across the top.
  plate: 'rgba(255, 255, 255, 0.55)',
});
export const CONTRAST_DARK_BG_INK = Object.freeze({
  fg: '#F3F4F6',
  soft: 'rgba(243, 244, 246, 0.88)',
  muted: 'rgba(243, 244, 246, 0.74)',
  subtle: 'rgba(243, 244, 246, 0.58)',
  divider: 'rgba(243, 244, 246, 0.18)',
  halo: 'none',
  tint: 'rgba(0, 0, 0, 0.22)',
  plate: 'rgba(10, 12, 14, 0.66)',
});

const CONTRAST_LIGHT_TINT_LAYER = Object.freeze({
  rgb: Object.freeze({ r: 255, g: 255, b: 255 }),
  alpha: 0.2,
});
const CONTRAST_DARK_TINT_LAYER = Object.freeze({
  rgb: Object.freeze({ r: 0, g: 0, b: 0 }),
  alpha: 0.22,
});
const BLACK_RGB = Object.freeze({ r: 0, g: 0, b: 0 });

/** sRGB channel (0..255) -> linear light (0..1). */
export function srgbToLinearChannel(value) {
  const c = Math.max(0, Math.min(255, Number(value) || 0)) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Linear light (0..1) -> sRGB channel (0..255). */
export function linearToSrgbChannel(value) {
  const c = Math.max(0, Math.min(1, Number(value) || 0));
  const encoded = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return encoded * 255;
}

export function srgbToLinearRgb(rgb) {
  return {
    r: srgbToLinearChannel(rgb && rgb.r),
    g: srgbToLinearChannel(rgb && rgb.g),
    b: srgbToLinearChannel(rgb && rgb.b),
  };
}

export function linearToSrgbRgb(lin) {
  return {
    r: linearToSrgbChannel(lin && lin.r),
    g: linearToSrgbChannel(lin && lin.g),
    b: linearToSrgbChannel(lin && lin.b),
  };
}

export function relativeLuminanceLinear(lin) {
  return 0.2126 * (Number(lin && lin.r) || 0)
    + 0.7152 * (Number(lin && lin.g) || 0)
    + 0.0722 * (Number(lin && lin.b) || 0);
}

export function relativeLuminanceRgb(rgb) {
  return relativeLuminanceLinear(srgbToLinearRgb(rgb));
}

export function contrastRatio(lumA, lumB) {
  const a = Math.max(0, Math.min(1, Number(lumA) || 0));
  const b = Math.max(0, Math.min(1, Number(lumB) || 0));
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

// A highlight outline keeps its chosen accent colour; when that colour sits
// too close to the sticker underneath, both the 3D viewer and the Settings
// preview add a dark separator halo so the outline stays legible without
// overriding the accent. This helper is the shared source of truth used by
// both the 3D viewer and the Settings preview.
export const OUTLINE_SEPARATION_THRESHOLD = 2.2;
export function outlineNeedsSeparation(highlightHex, stickerHex, threshold = OUTLINE_SEPARATION_THRESHOLD) {
  if (!isHexColor(highlightHex) || !isHexColor(stickerHex)) return false;
  const lumA = relativeLuminanceRgb(hexToRgb(highlightHex));
  const lumB = relativeLuminanceRgb(hexToRgb(stickerHex));
  return contrastRatio(lumA, lumB) < threshold;
}

/**
 * Alpha-composite sRGB overlays over a base colour in linear light:
 * sRGB -> linear, brightness gain, then each `{ rgb, alpha }` painted in order
 * (the way the dim layer and readability tint sit over the backdrop), then
 * encode back to sRGB. The returned colour's relative luminance is the real
 * final composited luminance used for polarity.
 */
export function compositeLinearRgb(baseRgb, { brightness = 1, overlays = [] } = {}) {
  const gain = Math.max(0, Number(brightness) || 0);
  let lin = srgbToLinearRgb(baseRgb);
  lin = {
    r: Math.max(0, Math.min(1, lin.r * gain)),
    g: Math.max(0, Math.min(1, lin.g * gain)),
    b: Math.max(0, Math.min(1, lin.b * gain)),
  };
  for (const layer of overlays) {
    if (!layer || !layer.rgb) continue;
    const alpha = Math.max(0, Math.min(1, Number(layer.alpha) || 0));
    if (!alpha) continue;
    const top = srgbToLinearRgb(layer.rgb);
    lin = {
      r: top.r * alpha + lin.r * (1 - alpha),
      g: top.g * alpha + lin.g * (1 - alpha),
      b: top.b * alpha + lin.b * (1 - alpha),
    };
  }
  return linearToSrgbRgb(lin);
}

const DARK_INK_LUMINANCE = relativeLuminanceRgb(hexToRgb(CONTRAST_INK_DARK));
const LIGHT_INK_LUMINANCE = relativeLuminanceRgb(hexToRgb(CONTRAST_INK_LIGHT));
// WCAG crossover where contrast(#F3F4F6) == contrast(#0B0F12): L ~= 0.1782
// (about 0.179, sRGB grey around #757575). Above it dark ink wins, below it
// light ink wins, so dark ink is never used below the crossover.
export const CONTRAST_POLARITY_CROSSOVER = Math.sqrt(
  (LIGHT_INK_LUMINANCE + 0.05) * (DARK_INK_LUMINANCE + 0.05),
) - 0.05;

function inkPolarityForLuminance(luminance) {
  const lum = Math.max(0, Math.min(1, Number(luminance) || 0));
  const darkContrast = contrastRatio(lum, DARK_INK_LUMINANCE);
  const lightContrast = contrastRatio(lum, LIGHT_INK_LUMINANCE);
  const useDarkInk = darkContrast >= lightContrast;
  return {
    useDarkInk,
    best: useDarkInk ? darkContrast : lightContrast,
    darkContrast,
    lightContrast,
  };
}

/** Strict WCAG polarity for a final composited luminance value. */
export function polarityForLuminance(luminance) {
  return inkPolarityForLuminance(luminance).useDarkInk ? 'light-background' : 'dark-background';
}

/** Average RGB of the hex stops in a gradient preset (covers + base). */
export function gradientAverageRgb(gradientKey) {
  const preset = GRADIENT_PRESETS[gradientKey] || GRADIENT_PRESETS.midnight;
  const hexes = String(preset.css).match(/#[0-9a-fA-F]{6}/g) || [];
  if (!hexes.length) return { r: 0, g: 0, b: 0 };
  let r = 0;
  let g = 0;
  let b = 0;
  for (const hex of hexes) {
    const c = hexToRgb(hex);
    r += c.r;
    g += c.g;
    b += c.b;
  }
  return { r: r / hexes.length, g: g / hexes.length, b: b / hexes.length };
}

function compositeBackdropRgb(base, background) {
  const bg = background && typeof background === 'object' ? background : defaultBackground();
  const brightness = Math.max(0.5, Math.min(1.25, (Number(bg.brightness) || 100) / 100));
  const dim = Math.max(0, Math.min(0.9, (Number(bg.dim) || 0) / 100));
  return compositeLinearRgb(base, {
    brightness,
    overlays: dim > 0 ? [{ rgb: BLACK_RGB, alpha: dim }] : [],
  });
}

/**
 * Effective average backdrop colour after the CSS brightness gain and the dark
 * dim layer are composited in linear light. `imageProbe` is the Rust luminance
 * result (average sRGB channels 0..255, with transparent pixels composited
 * over black). The returned values are sRGB-encoded; their WCAG relative
 * luminance is the final linear-light composite luminance. Returns null while
 * no base is available.
 */
export function effectiveBackdropRgb(background, imageProbe = null) {
  const bg = background && typeof background === 'object' ? background : defaultBackground();
  let base = null;
  if (bg.mode === 'solid') base = hexToRgb(bg.solidColor);
  else if (bg.mode === 'gradient') base = gradientAverageRgb(bg.gradient);
  else if (bg.mode === 'image' && imageProbe
    && Number.isFinite(Number(imageProbe.r))
    && Number.isFinite(Number(imageProbe.g))
    && Number.isFinite(Number(imageProbe.b))) {
    base = { r: Number(imageProbe.r), g: Number(imageProbe.g), b: Number(imageProbe.b) };
  }
  if (!base) return null;
  return compositeBackdropRgb(base, bg);
}

// The green UI accent over a light wallpaper switches to a deeper emerald
// (default mint -> #047857). Other custom accents are darkened toward black
// until they reach UI contrast, then fall back to the crisp ink if needed.
function floatingAccentColor(accent, lum, ink, useDarkInk) {
  const ratio = (hex) => contrastRatio(lum, relativeLuminanceRgb(hexToRgb(hex)));
  if (useDarkInk) {
    if (accent === normalizeHex(ACCENT_PRESETS.mint.color)) {
      return ratio(CONTRAST_LIGHT_BG_ACCENT) >= 3 ? CONTRAST_LIGHT_BG_ACCENT : ink.fg;
    }
    for (const amount of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]) {
      const candidate = mixHex(accent, '#000000', amount);
      if (ratio(candidate) >= 4.5) return candidate;
    }
    return ink.fg;
  }
  // Dark backdrops keep the bright accent; mid-tone ones lift it toward white
  // only when the plain accent drops below 3:1.
  if (ratio(accent) >= 3) return accent;
  const lifted = mixHex(accent, '#FFFFFF', 0.32);
  return ratio(lifted) >= 3 ? lifted : ink.fg;
}

/**
 * Readable foreground tokens for an effective backdrop colour. Chooses one ink
 * polarity by strict WCAG contrast ratio (light #F3F4F6 vs dark #0B0F12)
 * against the final composited backdrop, including the subtle readability tint
 * when allowed. Never returns dark ink below the L ~= 0.178 crossover. Every
 * floating token (text, dividers, accent, pills) follows the same tone; busy or
 * low-contrast images may get one full-window tint (never text halos or boxed
 * slabs), controlled separately via `allowTint`.
 */
export function adaptiveContrastTokens(rgb, options = {}) {
  const baseRgb = {
    r: Number(rgb && rgb.r) || 0,
    g: Number(rgb && rgb.g) || 0,
    b: Number(rgb && rgb.b) || 0,
  };
  const baseLuminance = relativeLuminanceRgb(baseRgb);
  const rawSpread = Number(options.spread);
  const spread = Number.isFinite(rawSpread) ? Math.max(0, rawSpread) : 0;
  const accent = normalizeHex(options.accent, ACCENT_PRESETS.mint.color);
  const busy = options.busy === true || spread >= 0.3;
  const initial = inkPolarityForLuminance(baseLuminance);
  const needsHelp = busy || initial.best < 4.5;
  const allowTint = options.allowTint !== false;

  let pick = initial;
  let tint = 'transparent';
  let compositedRgb = baseRgb;
  let finalLuminance = baseLuminance;
  if (needsHelp && allowTint) {
    const tintedFor = (useDarkInk) => {
      const tintValue = useDarkInk ? CONTRAST_LIGHT_BG_INK.tint : CONTRAST_DARK_BG_INK.tint;
      const layer = useDarkInk ? CONTRAST_LIGHT_TINT_LAYER : CONTRAST_DARK_TINT_LAYER;
      const composited = compositeLinearRgb(baseRgb, { overlays: [layer] });
      return {
        tint: tintValue,
        compositedRgb: composited,
        finalLuminance: relativeLuminanceRgb(composited),
      };
    };
    let state = tintedFor(pick.useDarkInk);
    let after = inkPolarityForLuminance(state.finalLuminance);
    // Tints move the backdrop away from the crossover, but re-check against
    // the final tinted luminance so polarity can never disagree with it.
    if (after.useDarkInk !== pick.useDarkInk) {
      state = tintedFor(after.useDarkInk);
      after = inkPolarityForLuminance(state.finalLuminance);
    }
    tint = state.tint;
    compositedRgb = state.compositedRgb;
    finalLuminance = state.finalLuminance;
    pick = after;
  }

  const useDarkInk = pick.useDarkInk;
  const ink = useDarkInk ? CONTRAST_LIGHT_BG_INK : CONTRAST_DARK_BG_INK;
  const floatingAccent = floatingAccentColor(accent, finalLuminance, ink, useDarkInk);
  const link = contrastRatio(finalLuminance, relativeLuminanceRgb(hexToRgb(floatingAccent))) >= 3
    ? floatingAccent
    : ink.fg;
  return {
    fg: ink.fg,
    fgSoft: ink.soft,
    fgMuted: ink.muted,
    fgSubtle: ink.subtle,
    divider: ink.divider,
    accent: floatingAccent,
    link,
    halo: 'none',
    tint,
    plate: ink.plate,
    tone: useDarkInk ? 'light' : 'dark',
    direction: useDarkInk ? 'light-background' : 'dark-background',
    luminance: finalLuminance,
    baseLuminance,
    contrast: pick.best,
    busy: needsHelp,
    compositedRgb,
  };
}

function contrastTokensToVars(tokens) {
  return {
    '--fg-on-bg': tokens.fg,
    '--fg-on-bg-soft': tokens.fgSoft,
    '--fg-on-bg-muted': tokens.fgMuted,
    '--fg-on-bg-subtle': tokens.fgSubtle,
    '--divider-on-bg': tokens.divider,
    '--fg-on-bg-link': tokens.link,
    '--fg-on-bg-accent': tokens.accent,
    '--fg-on-bg-halo': tokens.halo,
    '--fg-on-bg-tint': tokens.tint,
    '--fg-on-bg-plate': tokens.plate,
  };
}

function defaultContrastTokens(c) {
  const theme = (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars;
  const accent = accentColor(c);
  return {
    fg: theme['--text'],
    fgSoft: theme['--text-soft'],
    fgMuted: theme['--muted'],
    fgSubtle: theme['--muted-2'],
    divider: theme['--border-soft'],
    link: accent,
    accent,
    halo: 'none',
    tint: 'transparent',
    plate: 'transparent',
    tone: '',
  };
}

function backgroundScale(background) {
  const brightness = Math.max(0.5, Math.min(1.25, (Number(background.brightness) || 100) / 100));
  const dim = Math.max(0, Math.min(0.9, (Number(background.dim) || 0) / 100));
  return brightness * (1 - dim);
}

/**
 * Full adaptive-contrast result for a customization: effective backdrop RGB,
 * luminance spread (busy/mixed detection) and the CSS variables to apply.
 * Every custom backdrop always picks one ink polarity, even when the optional
 * readability tint toggle is off; the toggle only gates that full-window tint
 * (or `options.allowTint` can override it explicitly). Returns null only for
 * the theme backdrop or while an image has no effective probe colour yet.
 */
export function backdropContrastTokens(customization, imageProbe = null, options = {}) {
  const c = sanitizeCustomization(customization);
  const bg = c.background;
  if (bg.mode === 'theme') return null;
  const rgb = effectiveBackdropRgb(bg, imageProbe);
  if (!rgb) return null;
  const scale = backgroundScale(bg);
  let spread = 0;
  const probeMin = Number(imageProbe && imageProbe.minLuminance);
  const probeMax = Number(imageProbe && imageProbe.maxLuminance);
  if (bg.mode === 'image' && Number.isFinite(probeMin) && Number.isFinite(probeMax)) {
    spread = Math.max(0, probeMax - probeMin) * scale;
  } else if (bg.mode === 'gradient') {
    const preset = GRADIENT_PRESETS[bg.gradient] || GRADIENT_PRESETS.midnight;
    const hexes = String(preset.css).match(/#[0-9a-fA-F]{6}/g) || [];
    const lums = hexes.map((hex) => relativeLuminanceRgb(compositeBackdropRgb(hexToRgb(hex), bg)));
    if (lums.length) spread = Math.max(...lums) - Math.min(...lums);
  }
  const allowTint = options.allowTint === undefined ? bg.autoTextContrast !== false : Boolean(options.allowTint);
  const tokens = adaptiveContrastTokens(rgb, { spread, accent: accentColor(c), allowTint });
  const vars = contrastTokensToVars(tokens);
  if (c.timer.colors.runningDefault) vars['--timer-running-color'] = tokens.fg;
  if (c.timer.colors.readyFollow) vars['--timer-ready-color'] = tokens.accent;
  return { vars, tokens, rgb: tokens.compositedRgb, backdropRgb: rgb, spread };
}

function defaultContrastVars(c) {
  const theme = (THEME_PRESETS[c.theme] || THEME_PRESETS.charcoal).vars;
  const accent = accentColor(c);
  return {
    ...contrastTokensToVars(defaultContrastTokens(c)),
    '--timer-running-color': c.timer.colors.runningDefault ? theme['--text'] : c.timer.colors.running,
    '--timer-ready-color': c.timer.colors.readyFollow ? accent : c.timer.colors.ready,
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
    ...contrastTokensToVars(defaultContrastTokens(c)),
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

// Image luminance probes (average RGB + light/dark spread) come from the Rust
// side so the renderer never reads pixels across the custom protocol origin.
const _bgProbeCache = new Map(); // name -> { status: 'ok', data } | { status: 'failed' }
const _bgProbePending = new Set();
let _contrastState = null;

function imageProbe(name) {
  if (!name) return null;
  const entry = _bgProbeCache.get(name);
  if (!entry) {
    if (!_bgProbePending.has(name)) {
      const bridge = typeof window !== 'undefined' && window.cubesolver;
      const request = bridge && typeof bridge.backgroundLuminance === 'function'
        ? bridge.backgroundLuminance(name)
        : null;
      if (!request || typeof request.then !== 'function') {
        _bgProbeCache.set(name, { status: 'failed' });
        return null;
      }
      _bgProbePending.add(name);
      request.then((res) => {
        _bgProbePending.delete(name);
        if (res && res.ok !== false
          && [res.r, res.g, res.b, res.minLuminance, res.maxLuminance].every((v) => Number.isFinite(Number(v)))) {
          _bgProbeCache.set(name, {
            status: 'ok',
            data: {
              r: Number(res.r),
              g: Number(res.g),
              b: Number(res.b),
              luminance: Number(res.luminance),
              minLuminance: Number(res.minLuminance),
              maxLuminance: Number(res.maxLuminance),
            },
          });
        } else {
          _bgProbeCache.set(name, { status: 'failed' });
        }
        if (_contrastState && _contrastState.c.background.mode === 'image'
          && _contrastState.c.background.image === name) {
          applyContrastTokens(_contrastState.c, _contrastState.root);
        }
      }).catch(() => {
        _bgProbePending.delete(name);
        _bgProbeCache.set(name, { status: 'failed' });
      });
    }
    return null;
  }
  return entry.status === 'ok' ? entry.data : null;
}

function wallpaperVisibleInView(c) {
  const bg = c.background;
  if (bg.mode === 'theme') return false;
  if (bg.scope !== 'timer') return true;
  return typeof document !== 'undefined' && Boolean(document.body) && document.body.dataset.view === 'timer';
}

function setToneAttribute(target, tone) {
  if (!target || !target.dataset) return;
  if (tone) target.dataset.bgTone = tone;
  else delete target.dataset.bgTone;
}

function applyContrastTokens(c, root) {
  if (!root || !root.style || typeof root.style.setProperty !== 'function') return;
  const visible = wallpaperVisibleInView(c);
  _contrastState = { c, root };
  for (const [key, value] of Object.entries(defaultContrastVars(c))) root.style.setProperty(key, value);
  const bg = c.background;
  let result = null;
  if (visible) {
    let probe = null;
    let probeKnown = true;
    if (bg.mode === 'image') {
      const url = bg.image && isSafeBackgroundName(bg.image) ? backgroundUrl(bg.image) : '';
      // Start the luminance probe in parallel with the image load (it is
      // cached by file name), but only trust it while the image itself is
      // actually painted. A failed load paints the theme fallback, so applying
      // bright-image tokens there would put dark ink on a dark body; while
      // loading or failed we keep the theme's own ink + opaque topbar, and
      // onload/onerror re-run this function to settle the tokens.
      const prefetched = url ? imageProbe(bg.image) : null;
      const painted = Boolean(url) && !_bgFailedUrls.has(url)
        && (typeof Image !== 'function' || _bgLoadedUrl === url);
      if (painted && prefetched) {
        probe = prefetched;
      } else {
        probeKnown = false;
      }
    }
    if (probeKnown) result = backdropContrastTokens(c, probe);
  }
  if (result) {
    for (const [key, value] of Object.entries(result.vars)) root.style.setProperty(key, value);
  }
  // One polarity flag drives every floating token in CSS: light backdrop =>
  // dark ink (`light`), dark backdrop => light ink (`dark`). It is cleared for
  // the theme backdrop, Timer-only views without the Timer showing, and while
  // an image is loading or failed so the theme fallback stays coherent.
  const tone = result ? result.tokens.tone : '';
  setToneAttribute(root, tone);
  if (typeof document !== 'undefined') {
    if (document.body && document.body !== root) setToneAttribute(document.body, tone);
    if (document.documentElement && document.documentElement !== root) setToneAttribute(document.documentElement, tone);
  }
}

/** Re-evaluate contrast tokens after a view switch (Timer-only backdrops). */
export function refreshBackgroundContrast(root, customization) {
  if (!root) return;
  applyContrastTokens(sanitizeCustomization(customization), root);
}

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
  // Adaptive text tokens are recomputed on every apply (mode, image, dim,
  // brightness or toggle changes) and reset to the theme text otherwise.
  applyContrastTokens(c, root);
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
        // Re-run contrast now that the real image pixels are on screen and the
        // probe is allowed to drive tokens; resets a previous fallback state.
        applyContrastTokens(c, root);
      };
      probe.onerror = () => {
        if (token !== _bgPreloadToken) return;
        _bgFailedUrls.add(url);
        if (_bgLoadedUrl === url) _bgLoadedUrl = '';
        setFallback();
        // The fallback is the dark theme base: drop bright-image tokens/plate.
        applyContrastTokens(c, root);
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
