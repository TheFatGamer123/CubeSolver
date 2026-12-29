// Static, lightweight SVG icons for the algorithm library grid.
// - OLL: top-down yellow/dark orientation mask + side strips showing yellow
//   stickers on the sides (bars, headlights), so visually similar shapes such
//   as the two T-shapes stay distinguishable.
// - PLL: top-down last-layer mask with side stickers + permutation arrows
// - F2L: mini isometric cube with last-layer and unrelated F2L stickers blacked
//   out, leaving only the target corner+edge pair (plus centers and cross) visible
// No WebGL or per-tile Three.js contexts are created here.
import {
  caseStartCube, canonicalPllCube, faceColorHex, pllArrows, pllSideStrips, f2lFaceletRoles,
  PLL_GRID_POINTS,
} from '../features/algorithms/caseState.js';

const iconCache = new Map();

const DIM_BG = [22, 24, 27]; // #16181B
const ACCENT = '#3ECF8E';
// PLL overlay arrows: crisp dark charcoal ink with a light halo that is only
// visible over the dark gaps between stickers (via the gap mask).
const PLL_HALO = '#DCE3EA';
const PLL_HALO_WIDTH = 4.0;
const PLL_INK = '#111315';
const PLL_STROKE = 2.3;
const PLL_HEAD_LEN = 7.0;

function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [60, 66, 72];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendHex(hex, alpha, bg = DIM_BG) {
  const [r, g, b] = hexToRgb(hex);
  const mix = (c, d) => Math.round(c * alpha + d * (1 - alpha));
  const to2 = (v) => v.toString(16).padStart(2, '0');
  return `#${to2(mix(r, bg[0]))}${to2(mix(g, bg[1]))}${to2(mix(b, bg[2]))}`;
}

function roundedCell(x, y, w, h, fill, extra = '', rx = 3.2) {
  return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${rx}" fill="${fill}" ${extra}/>`;
}

function ollIconSvg(startCube) {
  const facelets = startCube ? startCube.toFacelets() : null;
  const strips = facelets ? pllSideStrips(facelets) : { top: [], right: [], bottom: [], left: [] };
  const cells = [];
  const size = 14.6;
  const gap = 1.3;
  const origin = 24.5;
  const span = size * 3 + gap * 2;
  const stripGap = 1.0;
  const stripSize = 5.2;
  const stripLeft = origin - stripGap - stripSize;
  const stripRight = origin + span + stripGap;
  const stripTop = origin - stripGap - stripSize;
  const stripBottom = origin + span + stripGap;

  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3);
    const col = i % 3;
    const x = origin + col * (size + gap);
    const y = origin + row * (size + gap);
    const oriented = facelets ? facelets[i] === 'U' : false;
    const fill = oriented ? '#F4CB1B' : '#242A30';
    const stroke = oriented ? '#FFE36A' : '#343B43';
    cells.push(roundedCell(x, y, size, size, fill, `stroke="${stroke}" stroke-width="0.8"`));
  }

  // Side strips: yellow where the last-layer sticker points sideways, dark
  // elsewhere — bars and headlights then stand out as clean colour blocks.
  const stripRect = (x, y, w, h, code) => {
    const yellow = code === 'U';
    const fill = yellow ? '#F4CB1B' : '#20252B';
    const stroke = yellow ? '#FFE36A' : '#30363E';
    return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="1.8" fill="${fill}" stroke="${stroke}" stroke-width="0.6"/>`;
  };
  if (facelets) {
    // Back (top strip), left→right
    strips.top.forEach((code, c) => {
      cells.push(stripRect(origin + c * (size + gap), stripTop, size, stripSize, code));
    });
    // Front (bottom strip), left→right
    strips.bottom.forEach((code, c) => {
      cells.push(stripRect(origin + c * (size + gap), stripBottom, size, stripSize, code));
    });
    // Right strip, back→front top→bottom
    strips.right.forEach((code, r) => {
      cells.push(stripRect(stripRight, origin + r * (size + gap), stripSize, size, code));
    });
    // Left strip, back→front top→bottom
    strips.left.forEach((code, r) => {
      cells.push(stripRect(stripLeft, origin + r * (size + gap), stripSize, size, code));
    });
  }
  return `<svg class="case-svg case-svg-oll" viewBox="0 0 96 96" role="img" aria-hidden="true" focusable="false">
    <rect x="12.5" y="12.5" width="71" height="71" rx="9" fill="#111417" stroke="#262C32" stroke-width="1.2"/>
    ${cells.join('')}
  </svg>`;
}

function clampNum(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const fmt2 = (v) => v.toFixed(2);

function quadAt(p0, c, p1, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
    u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1],
  ];
}

// Quadratic Bezier blossom: control points of the sub-curve [t0, t1] are
// B(t0,t0), B(t0,t1), B(t1,t1).
function quadBlossom(p0, c, p1, u, v) {
  const mu = 1 - u;
  const mv = 1 - v;
  const w0 = mu * mv;
  const w1 = mu * v + u * mv;
  const w2 = u * v;
  return [
    w0 * p0[0] + w1 * c[0] + w2 * p1[0],
    w0 * p0[1] + w1 * c[1] + w2 * p1[1],
  ];
}

function pllGridPoint(point) {
  return PLL_GRID_POINTS[point[1]][point[0]];
}

/**
 * Quadratic curve for one arrow, or null for a straight edge swap.
 * Cubology-style geometry:
 *  - corner swaps in an outer row/column bow outward, away from the centre;
 *  - diagonal corner swaps bow to the left of the diagram;
 *  - short edge swaps and edge swaps through the middle row/column are
 *    straight lines;
 *  - cycle arrows between adjacent ring positions bow outward, and chords
 *    through the centre bow to the right of travel (loops swirl clockwise).
 */
function pllArcFor(arrow) {
  const p1 = pllGridPoint(arrow.from);
  const p2 = pllGridPoint(arrow.to);
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  const mx = (p1[0] + p2[0]) / 2;
  const my = (p1[1] + p2[1]) / 2;
  let bend;
  if (arrow.both) {
    if (arrow.kind === 'edge') return null;
    const diagonal = Math.abs(Math.abs(dx) - Math.abs(dy)) < 1e-6;
    if (diagonal) {
      if (nx > 0) { nx = -nx; ny = -ny; }
      bend = len * 0.11;
    } else {
      const outward = nx * (mx - 48) + ny * (my - 48);
      if (outward < 0) { nx = -nx; ny = -ny; }
      bend = len * 0.097;
    }
  } else {
    const outward = nx * (mx - 48) + ny * (my - 48);
    if (Math.abs(outward) > 0.5 && outward < 0) {
      nx = -nx;
      ny = -ny;
    } else if (Math.abs(outward) <= 0.5 && Math.abs(dy) < 1e-6 && ny < 0) {
      // Centre-crossing horizontal arrows always bow downward so Ua and Ub
      // mirror cleanly instead of Ub bunching its arc up toward the top row.
      nx = -nx;
      ny = -ny;
    }
    bend = clampNum(len * 0.12, 2.8, 6.2);
  }
  return { p1, c: [mx + nx * bend, my + ny * bend], p2 };
}

function pllArcTable(p0, c, p1) {
  const steps = 48;
  const ts = [0];
  const lens = [0];
  let [px, py] = quadAt(p0, c, p1, 0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = quadAt(p0, c, p1, t);
    ts.push(t);
    lens.push(lens[i - 1] + Math.hypot(x - px, y - py));
    px = x;
    py = y;
  }
  return { ts, lens, total: lens[steps] };
}

function pllArcParamAt(table, target) {
  const d = clampNum(target, 0, table.total);
  if (d <= 0) return 0;
  if (d >= table.total) return 1;
  for (let i = 1; i < table.lens.length; i++) {
    if (table.lens[i] >= d) {
      const span = table.lens[i] - table.lens[i - 1] || 1;
      const f = (d - table.lens[i - 1]) / span;
      return table.ts[i - 1] + (table.ts[i] - table.ts[i - 1]) * f;
    }
  }
  return 1;
}

// Shorten from each sticker centre so the arrowhead (which extends backward
// from the tip by PLL_HEAD_LEN) stays inside the 18x18 cell.
function pllArrowInset(len, ux, uy) {
  const maxComponent = Math.max(Math.abs(ux), Math.abs(uy), 1e-6);
  const room = 9 / maxComponent;
  const maxInset = Math.max(2.2, room - PLL_HEAD_LEN - 0.4);
  return Math.min(len * 0.13, maxInset);
}

/**
 * Path data for one PLL arrow. Edge 2-swaps are straight double-headed
 * lines; corner 2-swaps and all cycle arrows are quadratic arcs, inset from
 * each sticker centre so the arrowheads stay inside their stickers.
 */
function pllArrowPath(arrow) {
  const p1 = pllGridPoint(arrow.from);
  const p2 = pllGridPoint(arrow.to);
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const inset = pllArrowInset(len, ux, uy);
  const arc = pllArcFor(arrow);
  if (!arc) {
    const sx = p1[0] + ux * inset;
    const sy = p1[1] + uy * inset;
    const ex = p2[0] - ux * inset;
    const ey = p2[1] - uy * inset;
    return {
      d: `M ${fmt2(sx)} ${fmt2(sy)} L ${fmt2(ex)} ${fmt2(ey)}`,
      markerStart: true,
      markerEnd: true,
    };
  }
  const { p1: a0, c, p2: a1 } = arc;
  const table = pllArcTable(a0, c, a1);
  const trim = Math.min(inset, table.total * 0.3);
  const t0 = pllArcParamAt(table, trim);
  const t1 = pllArcParamAt(table, table.total - trim);
  const start = quadBlossom(a0, c, a1, t0, t0);
  const ctrl = quadBlossom(a0, c, a1, t0, t1);
  const end = quadBlossom(a0, c, a1, t1, t1);
  return {
    d: `M ${fmt2(start[0])} ${fmt2(start[1])} Q ${fmt2(ctrl[0])} ${fmt2(ctrl[1])} ${fmt2(end[0])} ${fmt2(end[1])}`,
    markerStart: Boolean(arrow.both),
    markerEnd: true,
  };
}

const PLL_ICON_MODES = ['blocks', 'both', 'arrows'];
const PLL_GEOM = {
  origin: 20,
  cell: 18,
  gap: 1,
  pitch: 19,
  stripThick: 6.4,
  stripStart: 13, // outer edge of top/left strips
  stripEnd: 76.6, // outer edge of bottom/right strips (96 - 13 - 6.4)
  faceEnd: 76, // 20 + 3*18 + 2*1
  frameFill: '#0D1013',
  frameStroke: '#36414C',
  mutedTop: '#2B3036',
  outlineCasing: '#0B0D10',
  outlineLight: '#F4F7FB',
  blockInset: 1.6,
  blockCasing: 3,
  blockOutline: 1.6,
  headDash: '3 2.6',
  headWidth: 1.5,
};

// Legend rows for the Algorithms toolbar popover. The swatch builder below
// reuses the exact PLL stroke/dash/arrow constants so the key stays 1:1 with
// the card icons.
export const PLL_LEGEND_ROWS = [
  {
    kind: 'headlights',
    name: 'Headlights',
    tag: 'Dashed line',
    copy: 'Matching corners on a side, different middle edge — e.g. H, Z, G-Perms.',
  },
  {
    kind: 'bar',
    name: 'Solved bar',
    tag: 'Solid 3×1 outline',
    copy: 'Three matching stickers in a row — e.g. F, Ua, Ub.',
  },
  {
    kind: 'pair',
    name: 'Pair',
    tag: 'Solid 2×1 outline',
    copy: 'Two adjacent matching stickers — e.g. G-Perms, Ra, Rb, T.',
  },
  {
    kind: 'block',
    name: 'Block',
    tag: 'Solid 2×2 outline',
    copy: 'Solved corner plus two adjacent edges — e.g. Aa, Ab, V.',
  },
  {
    kind: 'arrows',
    name: 'Piece cycle / swap',
    tag: 'Arrows',
    copy: 'Arrows show where pieces move — shown in Both and Arrows modes.',
  },
];

const PLL_SWATCH = {
  width: 56,
  height: 36,
  cell: 13,
  gap: 2,
  cellRadius: 2.8,
};

function swatchFmt(value) {
  return Number(value.toFixed(2)).toString();
}

function pllSwatchOutlineSvg(kind, cols, rows) {
  // One seamless muted fill behind the casing/outline pair. No per-cell seams
  // or internal dividers: the swatch reads as the same hollow outer-perimeter
  // block outline drawn on the real PLL cards.
  const { width, height, cell, gap, cellRadius } = PLL_SWATCH;
  const boxW = cols * cell + (cols - 1) * gap;
  const boxH = rows * cell + (rows - 1) * gap;
  const x0 = (width - boxW) / 2;
  const y0 = (height - boxH) / 2;
  const fill = `<rect class="pll-legend-fill" x="${swatchFmt(x0)}" y="${swatchFmt(y0)}" width="${swatchFmt(boxW)}" height="${swatchFmt(boxH)}" rx="${cellRadius}" fill="${PLL_GEOM.mutedTop}"/>`;
  const inset = PLL_GEOM.blockInset;
  const geom = `x="${swatchFmt(x0 + inset)}" y="${swatchFmt(y0 + inset)}" width="${swatchFmt(boxW - inset * 2)}" height="${swatchFmt(boxH - inset * 2)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  return `<svg class="pll-legend-swatch" data-legend-swatch="${kind}" data-cols="${cols}" data-rows="${rows}" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">${fill}<rect class="pll-legend-casing" ${geom} stroke="${PLL_GEOM.outlineCasing}" stroke-opacity="0.82" stroke-width="${PLL_GEOM.blockCasing}"/><rect class="pll-legend-outline" ${geom} stroke="${PLL_GEOM.outlineLight}" stroke-width="${PLL_GEOM.blockOutline}"/></svg>`;
}

/**
 * Compact legend swatch for a PLL diagram cue. Uses the same stroke, dash and
 * arrow constants as pllIconSvg so the legend matches the cards 1:1.
 * @param {'headlights'|'bar'|'pair'|'block'|'arrows'} kind
 */
export function pllLegendSwatch(kind) {
  const open = (extra = '') => `<svg class="pll-legend-swatch" data-legend-swatch="${kind}"${extra} viewBox="0 0 ${PLL_SWATCH.width} ${PLL_SWATCH.height}" aria-hidden="true" focusable="false">`;
  if (kind === 'headlights') {
    const geom = `x1="10" y1="18" x2="46" y2="18" stroke-linecap="round" stroke-dasharray="${PLL_GEOM.headDash}"`;
    return `${open()}<rect x="4" y="4" width="48" height="28" rx="6" fill="${PLL_GEOM.frameFill}" stroke="${PLL_GEOM.frameStroke}" stroke-width="1"/><line class="pll-legend-headlight-casing" ${geom} stroke="${PLL_GEOM.outlineCasing}" stroke-opacity="0.72" stroke-width="${PLL_GEOM.blockCasing}"/><line class="pll-legend-headlight-line" ${geom} stroke="${PLL_GEOM.outlineLight}" stroke-width="${PLL_GEOM.headWidth}"/></svg>`;
  }
  if (kind === 'bar') return pllSwatchOutlineSvg(kind, 3, 1);
  if (kind === 'pair') return pllSwatchOutlineSvg(kind, 2, 1);
  if (kind === 'block') return pllSwatchOutlineSvg(kind, 2, 2);
  if (kind === 'arrows') {
    const markerId = 'pll-legend-arrowhead';
    const d = 'M 14 20 Q 28 4 42 20';
    return `${open()}<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="${PLL_HEAD_LEN}" markerHeight="${PLL_HEAD_LEN}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 Z" fill="${PLL_INK}"/></marker></defs><rect class="pll-legend-cell" x="8" y="10" width="16" height="16" rx="3" fill="${faceColorHex('U')}"/><rect class="pll-legend-cell" x="32" y="10" width="16" height="16" rx="3" fill="${faceColorHex('U')}"/><path d="${d}" fill="none" stroke="${PLL_HALO}" stroke-opacity="0.85" stroke-width="${PLL_HALO_WIDTH}" stroke-linecap="round"/><path d="${d}" class="pll-legend-arrow" fill="none" stroke="${PLL_INK}" stroke-width="${PLL_STROKE}" stroke-linecap="round" stroke-linejoin="round" marker-start="url(#${markerId})" marker-end="url(#${markerId})"/></svg>`;
  }
  return '';
}

function mixHexLocal(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const to2 = (v) => Math.round(v).toString(16).padStart(2, '0');
  return `#${to2(x[0] + (y[0] - x[0]) * t)}${to2(x[1] + (y[1] - x[1]) * t)}${to2(x[2] + (y[2] - x[2]) * t)}`;
}

function pllPaletteColor(code, palette) {
  return String(faceColorHex(code, palette) || '#2A2F35').trim();
}

function pllStripRect(side, idx) {
  const { origin, cell, pitch, stripThick, stripStart, stripEnd } = PLL_GEOM;
  const along = origin + idx * pitch;
  if (side === 'top') return { x: along, y: stripStart, w: cell, h: stripThick };
  if (side === 'bottom') return { x: along, y: stripEnd, w: cell, h: stripThick };
  if (side === 'left') return { x: stripStart, y: along, w: stripThick, h: cell };
  return { x: stripEnd, y: along, w: stripThick, h: cell }; // right
}

// Every block outline lives on the top face only: a side run covers the
// adjacent row/column of face cells. Pairs are slim 2x1 rectangles, bars are
// 3x1 stretches, and separate blocks never overlap or cross the centre cell.
function pllBlockRegion(side, start, len) {
  const { origin, cell, pitch } = PLL_GEOM;
  const edge = (idx) => origin + idx * pitch + cell;
  if (side === 'top') return { x1: origin + start * pitch, y1: origin, x2: edge(start + len - 1), y2: edge(0) };
  if (side === 'bottom') return { x1: origin + start * pitch, y1: origin + 2 * pitch, x2: edge(start + len - 1), y2: edge(2) };
  if (side === 'left') return { x1: origin, y1: origin + start * pitch, x2: edge(0), y2: edge(start + len - 1) };
  return { x1: origin + 2 * pitch, y1: origin + start * pitch, x2: edge(2), y2: edge(start + len - 1) };
}

// Pull each outline rectangle inward so neighbouring blocks keep a clean dark
// gap instead of their strokes colliding across the 1-unit grid gutters.
function pllInsetRects(rects, inset) {
  return rects.map((r) => ({
    x1: r.x1 + inset,
    y1: r.y1 + inset,
    x2: r.x2 - inset,
    y2: r.y2 - inset,
  }));
}

// The headlight marker runs along the outer edge of the side strip, just
// inside the icon frame. It stays clear of the face-cell block outlines, and
// the matching corner sticker colours remain readable even at small sizes.
function pllHeadlightLine(side) {
  const { origin, faceEnd, stripStart, stripEnd, stripThick } = PLL_GEOM;
  const outer = stripEnd + stripThick;
  if (side === 'top') return { x1: origin, y1: stripStart, x2: faceEnd, y2: stripStart };
  if (side === 'bottom') return { x1: origin, y1: outer, x2: faceEnd, y2: outer };
  if (side === 'left') return { x1: stripStart, y1: origin, x2: stripStart, y2: faceEnd };
  return { x1: outer, y1: origin, x2: outer, y2: faceEnd };
}

function pllRectsOverlap(a, b) {
  return Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 0.01
    && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 0.01;
}

/**
 * Derive block outlines and headlights strictly from the 12 side-sticker codes.
 * Bars = three matching stickers; pairs = two matching stickers; headlights =
 * matching corner stickers with a different edge sticker between them.
 */
export function pllOverlayModel(strips) {
  const blocks = [];
  const headlights = [];
  const sides = ['top', 'right', 'bottom', 'left'];
  for (const side of sides) {
    const codes = strips && Array.isArray(strips[side]) ? strips[side] : [];
    if (codes.length < 3) continue;
    if (codes[0] === codes[2] && codes[0] !== codes[1]) {
      headlights.push({ side, code: codes[0] });
    }
    let i = 0;
    while (i < 3) {
      let j = i + 1;
      while (j < 3 && codes[j] === codes[i]) j++;
      const len = j - i;
      if (len >= 2) {
        blocks.push({
          runs: [{ side, start: i, len, code: codes[i] }],
          rects: [pllBlockRegion(side, i, len)],
        });
      }
      i = j;
    }
  }
  const groups = blocks.map((entry) => ({ runs: entry.runs.slice(), rects: entry.rects.slice() }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        const touches = groups[a].rects.some((r1) => groups[b].rects.some((r2) => pllRectsOverlap(r1, r2)));
        if (touches) {
          groups[a].runs.push(...groups[b].runs);
          groups[a].rects.push(...groups[b].rects);
          groups.splice(b, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  const shaped = groups.map((group) => {
    const runs = group.runs;
    let rects = group.rects;
    let kind = runs[0].len === 3 ? 'bar' : 'pair';
    if (runs.length > 1) {
      const x1 = Math.min(...rects.map((r) => r.x1));
      const y1 = Math.min(...rects.map((r) => r.y1));
      const x2 = Math.max(...rects.map((r) => r.x2));
      const y2 = Math.max(...rects.map((r) => r.y2));
      const { cell, pitch } = PLL_GEOM;
      const square = Math.abs((x2 - x1) - (cell + pitch)) < 0.01 && Math.abs((y2 - y1) - (cell + pitch)) < 0.01;
      if (square && runs.length === 2 && runs.every((r) => r.len === 2)) {
        // Two adjacent pairs meeting at a corner form a 2x2 corner block:
        // fill the inner cell so the outline is a clean square, not an L
        // with a notch next to the centre sticker.
        kind = 'block';
        rects = [{ x1, y1, x2, y2 }];
      } else {
        kind = 'merged';
      }
    }
    return { kind, runs: runs.slice(), rects };
  });
  return { blocks: shaped, headlights };
}

// Trace the outer boundary of a union of axis-aligned rectangles into one
// rounded-join path (interior shared edges disappear).
function pllRectUnionPath(rects) {
  const xs = [...new Set(rects.flatMap((r) => [r.x1, r.x2]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r.y1, r.y2]))].sort((a, b) => a - b);
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  const covered = (x, y) => rects.some((r) => x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2);
  const grid = Array.from({ length: rows }, (_, j) => Array.from({ length: cols }, (_, i) => (
    covered((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)
  )));
  const ptKey = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  const edges = [];
  const addEdge = (x1, y1, x2, y2) => {
    edges.push({ x1, y1, x2, y2, used: false });
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!grid[j][i]) continue;
      const x1 = xs[i]; const x2 = xs[i + 1];
      const y1 = ys[j]; const y2 = ys[j + 1];
      if (j === 0 || !grid[j - 1][i]) addEdge(x1, y1, x2, y1); // top (L->R)
      if (i === cols - 1 || !grid[j][i + 1]) addEdge(x2, y1, x2, y2); // right (T->B)
      if (j === rows - 1 || !grid[j + 1][i]) addEdge(x2, y2, x1, y2); // bottom (R->L)
      if (i === 0 || !grid[j][i - 1]) addEdge(x1, y2, x1, y1); // left (B->T)
    }
  }
  if (!edges.length) return '';
  const fmt = (v) => {
    const n = Math.round(v * 1000) / 1000;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  };
  const starts = new Map();
  edges.forEach((e, idx) => {
    const k = ptKey(e.x1, e.y1);
    if (!starts.has(k)) starts.set(k, []);
    starts.get(k).push(idx);
  });
  // Drop collinear way-points so a merged outline (e.g. Ja/Jb's 3x1 bar joined
  // to its 2x1 pair) traces one continuous corner-to-corner loop with no
  // redundant vertices or seam points.
  const cornersOf = (pts) => {
    if (pts.length < 3) return pts;
    const kept = [];
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = pts[(i - 1 + pts.length) % pts.length];
      const [cx, cy] = pts[i];
      const [nx, ny] = pts[(i + 1) % pts.length];
      const cross = (cx - px) * (ny - cy) - (cy - py) * (nx - cx);
      if (Math.abs(cross) > 1e-6) kept.push(pts[i]);
    }
    return kept;
  };
  let d = '';
  for (let seed = 0; seed < edges.length; seed++) {
    if (edges[seed].used) continue;
    let cur = seed;
    const firstKey = ptKey(edges[seed].x1, edges[seed].y1);
    const pts = [[edges[seed].x1, edges[seed].y1]];
    let closed = false;
    let guard = 0;
    while (cur >= 0 && guard++ < edges.length + 2) {
      const e = edges[cur];
      e.used = true;
      pts.push([e.x2, e.y2]);
      const endKey = ptKey(e.x2, e.y2);
      if (endKey === firstKey) { closed = true; break; }
      const candidates = starts.get(endKey) || [];
      cur = candidates.find((idx) => !edges[idx].used) ?? -1;
    }
    if (!closed) {
      d += `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
      for (const [x, y] of pts.slice(1)) d += ` L ${fmt(x)} ${fmt(y)}`;
      continue;
    }
    pts.pop(); // closing point duplicates the start; Z closes the loop
    const corners = cornersOf(pts);
    d += `M ${fmt(corners[0][0])} ${fmt(corners[0][1])}`;
    for (const [x, y] of corners.slice(1)) d += ` L ${fmt(x)} ${fmt(y)}`;
    d += ` L ${fmt(corners[0][0])} ${fmt(corners[0][1])} Z`;
  }
  return d;
}

function pllBlockOverlaySvg(strips) {
  const model = pllOverlayModel(strips);
  const parts = [];
  if (model.blocks.length) {
    const blocks = model.blocks.map((block) => {
      const d = pllRectUnionPath(pllInsetRects(block.rects, PLL_GEOM.blockInset));
      const sides = block.runs.map((r) => r.side).join(' ');
      const lens = block.runs.map((r) => r.len).join(' ');
      return `<g class="pll-block" data-kind="${block.kind}" data-sides="${sides}" data-lens="${lens}">
        <path class="pll-block-casing" d="${d}" fill="none" stroke="${PLL_GEOM.outlineCasing}" stroke-opacity="0.82" stroke-width="${PLL_GEOM.blockCasing}" stroke-linecap="round" stroke-linejoin="round"/>
        <path class="pll-block-outline" d="${d}" fill="none" stroke="${PLL_GEOM.outlineLight}" stroke-width="${PLL_GEOM.blockOutline}" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;
    }).join('');
    parts.push(`<g class="pll-blocks">${blocks}</g>`);
  }
  if (model.headlights.length) {
    const heads = model.headlights.map(({ side, code }) => {
      const l = pllHeadlightLine(side);
      const geom = `x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke-linecap="round" stroke-dasharray="${PLL_GEOM.headDash}"`;
      return `<g class="pll-headlight" data-side="${side}" data-code="${code}">
        <line class="pll-headlight-casing" ${geom} stroke="${PLL_GEOM.outlineCasing}" stroke-opacity="0.72" stroke-width="${PLL_GEOM.blockCasing}"/>
        <line class="pll-headlight-line" ${geom} stroke="${PLL_GEOM.outlineLight}" stroke-width="${PLL_GEOM.headWidth}"/>
      </g>`;
    }).join('');
    parts.push(`<g class="pll-headlights">${heads}</g>`);
  }
  return parts.join('');
}

function pllIconSvg(item, startCube, options = {}) {
  const mode = PLL_ICON_MODES.includes(options.pllMode) ? options.pllMode : 'blocks';
  const palette = options.palette && typeof options.palette === 'object' ? options.palette : null;
  const facelets = startCube ? startCube.toFacelets() : null;
  const strips = facelets ? pllSideStrips(facelets) : { top: [], right: [], bottom: [], left: [] };
  const arrowList = mode === 'blocks' ? [] : pllArrows(startCube);
  const softArrows = mode === 'both';
  const showCues = mode === 'blocks' || mode === 'both';
  const mutedTop = showCues;
  const safeId = String(item.id).replace(/[^a-z0-9]/gi, '');
  const markerId = `pll-arrow-${safeId}`;
  const gapMaskId = `pll-gap-${safeId}`;
  const parts = [];

  // Top face 3×3 (20..76, cells 18 + 1 gap, centres 29/48/67).
  const { origin: faceOrigin, cell, gap } = PLL_GEOM;
  const topColor = mutedTop
    ? mixHexLocal(pllPaletteColor('U', palette), PLL_GEOM.mutedTop, 0.54)
    : pllPaletteColor('U', palette);
  const topExtra = mutedTop
    ? 'class="pll-top-cell is-muted" stroke="#0D1013" stroke-width="0.9"'
    : 'class="pll-top-cell"';
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    parts.push(roundedCell(faceOrigin + c * (cell + gap), faceOrigin + r * (cell + gap), cell, cell,
      topColor, topExtra, mutedTop ? 2.6 : 3.2));
  }
  if (facelets) {
    // Blocks mode gets a faint light rim so dark side bars (notably blue)
    // separate from the dark frame; Both/Arrows keep the original treatment.
    const stripStroke = showCues
      ? (mode === 'blocks'
        ? 'stroke="#DCE3EA" stroke-opacity="0.32" stroke-width="0.6"'
        : 'stroke="#0D1013" stroke-opacity="0.3" stroke-width="0.55"')
      : '';
    const stripSide = (side, codes) => {
      codes.forEach((code, idx) => {
        const r = pllStripRect(side, idx);
        parts.push(`<rect class="pll-side-strip" data-side="${side}" data-index="${idx}" x="${r.x.toFixed(2)}" y="${r.y.toFixed(2)}" width="${r.w.toFixed(2)}" height="${r.h.toFixed(2)}" rx="1.8" fill="${pllPaletteColor(code, palette)}" ${stripStroke}/>`);
      });
    };
    stripSide('top', strips.top);
    stripSide('bottom', strips.bottom);
    stripSide('right', strips.right);
    stripSide('left', strips.left);
    if (showCues) parts.push(pllBlockOverlaySvg(strips));
  }

  if (arrowList.length) {
    const maskCells = [];
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3);
      const c = i % 3;
      maskCells.push(`<rect x="${faceOrigin + c * (cell + gap)}" y="${faceOrigin + r * (cell + gap)}" width="${cell}" height="${cell}" rx="3.2" fill="#000"/>`);
    }
    const headLen = softArrows ? 6.2 : PLL_HEAD_LEN;
    const headPath = softArrows ? 'M0.6 2.2 L9.8 5 L0.6 7.8 Z' : 'M0 1 L10 5 L0 9 Z';
    const haloWidth = softArrows ? 2.6 : PLL_HALO_WIDTH;
    const haloOpacity = softArrows ? '0.55' : '0.85';
    const strokeWidth = softArrows ? 1.5 : PLL_STROKE;
    const defs = `<defs>
      <marker id="${markerId}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="${headLen}" markerHeight="${headLen}" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="${headPath}" fill="${PLL_INK}"/>
      </marker>
      <mask id="${gapMaskId}" maskUnits="userSpaceOnUse" x="20" y="20" width="56" height="56">
        <rect x="20" y="20" width="56" height="56" fill="#fff"/>
        ${maskCells.join('')}
      </mask>
    </defs>`;
    const shapes = arrowList.map(pllArrowPath);
    // Subtle light halo clipped to the dark gaps only, so the dark shaft stays
    // visible while crossing the 1-unit grid gaps.
    const halo = shapes.map((shape) => `<path d="${shape.d}" class="pll-arrow-halo" fill="none" stroke="${PLL_HALO}" stroke-opacity="${haloOpacity}" stroke-width="${haloWidth}" stroke-linecap="round" mask="url(#${gapMaskId})"/>`).join('');
    const lines = shapes.map((shape, i) => {
      const arrow = arrowList[i];
      const markers = `${shape.markerStart ? ` marker-start="url(#${markerId})"` : ''}${shape.markerEnd ? ` marker-end="url(#${markerId})"` : ''}`;
      return `<path d="${shape.d}" class="pll-arrow" data-kind="${arrow.kind}" data-from="${arrow.from[0]},${arrow.from[1]}" data-to="${arrow.to[0]},${arrow.to[1]}" data-both="${arrow.both ? 'true' : 'false'}" fill="none" stroke="${PLL_INK}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${markers}/>`;
    }).join('');
    parts.push(`<g class="pll-arrows${softArrows ? ' is-soft' : ''}"${softArrows ? ' opacity="0.55"' : ''}>${defs}${halo}${lines}</g>`);
  }

  return `<svg class="case-svg case-svg-pll" data-pll-mode="${mode}" viewBox="0 0 96 96" role="img" aria-hidden="true" focusable="false">
    <rect x="11" y="11" width="74" height="74" rx="8" fill="${PLL_GEOM.frameFill}" stroke="${PLL_GEOM.frameStroke}" stroke-width="1"/>
    ${parts.join('')}
  </svg>`;
}

// Isometric helper: point on a parallelogram face.
function facePoint(face, r, c) {
  // Each face is defined by its top-left grid corner + col/row edge vectors.
  return [
    face.a[0] + (face.col[0] * c) / 3 + (face.row[0] * r) / 3,
    face.a[1] + (face.col[1] * c) / 3 + (face.row[1] * r) / 3,
  ];
}

function insetPoly(points, cx, cy, factor) {
  return points.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
}

const polyStr = (pts) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

function f2lIconSvg(startCube) {
  const facelets = startCube ? startCube.toFacelets() : null;
  const roles = f2lFaceletRoles(startCube);
  // Hidden stickers stay recessed, but the face plate is lifted above the dark
  // card surface so the isometric silhouette and grid never melt into it.
  const HIDDEN_FILL = '#0C1014';
  const HIDDEN_STROKE = '#323C46';
  const faces = [
    { // U top
      a: [48, 8], col: [36, 20], row: [-36, 20], base: 0,
    },
    { // F front-left
      a: [12, 28], col: [36, 20], row: [0, 40], base: 18,
    },
    { // R front-right
      a: [48, 48], col: [36, -20], row: [0, 40], base: 9,
    },
  ];
  const parts = [];
  for (const face of faces) {
    const outline = [facePoint(face, 0, 0), facePoint(face, 0, 3), facePoint(face, 3, 3), facePoint(face, 3, 0)];
    parts.push(`<polygon points="${polyStr(outline)}" fill="#1B2229" stroke="#3D4854" stroke-width="0.9"/>`);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const idx = face.base + r * 3 + c;
        const role = facelets ? roles[idx] : 'hidden';
        const code = facelets ? facelets[idx] : 'U';
        const quad = [facePoint(face, r, c), facePoint(face, r, c + 1), facePoint(face, r + 1, c + 1), facePoint(face, r + 1, c)];
        const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
        const cy = quad.reduce((s, p) => s + p[1], 0) / 4;
        const pts = insetPoly(quad, cx, cy, 0.87);
        if (role === 'hidden') {
          // Last layer and non-target F2L pairs are blacked out like a
          // tutorial diagram, so only the working pair reads in colour.
          parts.push(`<polygon points="${polyStr(pts)}" fill="${HIDDEN_FILL}" stroke="${HIDDEN_STROKE}" stroke-width="0.6" stroke-linejoin="round" class="f2l-hidden-sticker"/>`);
          continue;
        }
        const full = faceColorHex(code);
        const isPair = role === 'pair';
        // Cross pieces and centers stay dimly visible as a frame of reference.
        const fill = isPair ? full : blendHex(full, 0.72);
        const stroke = isPair ? ACCENT : 'none';
        const sw = isPair ? 1.25 : 0;
        parts.push(`<polygon points="${polyStr(pts)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" class="${isPair ? 'f2l-pair-sticker' : 'f2l-base-sticker'}"/>`);
      }
    }
  }
  return `<svg class="case-svg case-svg-f2l" viewBox="0 0 96 96" role="img" aria-hidden="true" focusable="false">
    ${parts.join('')}
  </svg>`;
}

/**
 * Render a cached SVG icon for a case.
 * @param {'f2l'|'oll'|'pll'} stage
 * @param {object} item library case
 * @param {{pllMode?: 'blocks'|'both'|'arrows', palette?: object}} [options]
 */
export function CaseSvgIcon(stage, item, options = {}) {
  const pllMode = stage === 'pll' && PLL_ICON_MODES.includes(options.pllMode) ? options.pllMode : 'blocks';
  const palette = options.palette && typeof options.palette === 'object' ? options.palette : null;
  let key = `${stage}:${item.id}`;
  if (stage === 'pll') {
    const paletteKey = palette
      ? ['U', 'D', 'F', 'B', 'L', 'R'].map((face) => pllPaletteColor(face, palette).toUpperCase()).join(',')
      : 'default';
    key = `${stage}:${item.id}:${pllMode}:${paletteKey}`;
  }
  if (iconCache.has(key)) return iconCache.get(key);
  const startCube = stage === 'pll' ? canonicalPllCube(item) : caseStartCube(item);
  let svg;
  if (stage === 'oll') svg = ollIconSvg(startCube);
  else if (stage === 'pll') svg = pllIconSvg(item, startCube, { pllMode, palette });
  else svg = f2lIconSvg(startCube);
  if (iconCache.size > 600) iconCache.clear();
  iconCache.set(key, svg);
  return svg;
}

export function clearCaseIconCache() {
  iconCache.clear();
}
