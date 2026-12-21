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

function pllIconSvg(item, startCube) {
  const facelets = startCube ? startCube.toFacelets() : null;
  const strips = facelets ? pllSideStrips(facelets) : { top: [], right: [], bottom: [], left: [] };
  const arrowList = pllArrows(startCube);
  const safeId = String(item.id).replace(/[^a-z0-9]/gi, '');
  const markerId = `pll-arrow-${safeId}`;
  const gapMaskId = `pll-gap-${safeId}`;
  const parts = [];

  // Top face 3×3 (20..76, cells 18 + 1 gap, centres 29/48/67) + slim side strips.
  const cell = 18;
  const gap = 1;
  const faceOrigin = 20;
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    const code = facelets ? facelets[i] : 'U';
    parts.push(roundedCell(faceOrigin + c * (cell + gap), faceOrigin + r * (cell + gap), cell, cell,
      faceColorHex(code), 'class="pll-top-cell"'));
  }
  if (facelets) {
    const stripCell = 18;
    const stripGap = 0.7;
    // Back (top strip), left→right
    strips.top.forEach((code, c) => {
      parts.push(`<rect x="${(20 + c * (stripCell + stripGap)).toFixed(2)}" y="13" width="${stripCell}" height="5.6" rx="1.4" fill="${faceColorHex(code)}"/>`);
    });
    // Front (bottom strip), left→right
    strips.bottom.forEach((code, c) => {
      parts.push(`<rect x="${(20 + c * (stripCell + stripGap)).toFixed(2)}" y="77.4" width="${stripCell}" height="5.6" rx="1.4" fill="${faceColorHex(code)}"/>`);
    });
    // Right strip, top→bottom
    strips.right.forEach((code, r) => {
      parts.push(`<rect x="77.4" y="${(20 + r * (stripCell + stripGap)).toFixed(2)}" width="5.6" height="${stripCell}" rx="1.4" fill="${faceColorHex(code)}"/>`);
    });
    // Left strip, top→bottom
    strips.left.forEach((code, r) => {
      parts.push(`<rect x="13" y="${(20 + r * (stripCell + stripGap)).toFixed(2)}" width="5.6" height="${stripCell}" rx="1.4" fill="${faceColorHex(code)}"/>`);
    });
  }

  if (arrowList.length) {
    const maskCells = [];
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3);
      const c = i % 3;
      maskCells.push(`<rect x="${faceOrigin + c * (cell + gap)}" y="${faceOrigin + r * (cell + gap)}" width="${cell}" height="${cell}" rx="3.2" fill="#000"/>`);
    }
    const defs = `<defs>
      <marker id="${markerId}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="${PLL_HEAD_LEN}" markerHeight="${PLL_HEAD_LEN}" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0 1 L10 5 L0 9 Z" fill="${PLL_INK}"/>
      </marker>
      <mask id="${gapMaskId}" maskUnits="userSpaceOnUse" x="20" y="20" width="56" height="56">
        <rect x="20" y="20" width="56" height="56" fill="#fff"/>
        ${maskCells.join('')}
      </mask>
    </defs>`;
    const shapes = arrowList.map(pllArrowPath);
    // Subtle light halo clipped to the dark gaps only, so the dark shaft stays
    // visible while crossing the 1-unit grid gaps.
    const halo = shapes.map((shape) => `<path d="${shape.d}" class="pll-arrow-halo" fill="none" stroke="${PLL_HALO}" stroke-opacity="0.85" stroke-width="${PLL_HALO_WIDTH}" stroke-linecap="round" mask="url(#${gapMaskId})"/>`).join('');
    const lines = shapes.map((shape, i) => {
      const arrow = arrowList[i];
      const markers = `${shape.markerStart ? ` marker-start="url(#${markerId})"` : ''}${shape.markerEnd ? ` marker-end="url(#${markerId})"` : ''}`;
      return `<path d="${shape.d}" class="pll-arrow" data-kind="${arrow.kind}" data-from="${arrow.from[0]},${arrow.from[1]}" data-to="${arrow.to[0]},${arrow.to[1]}" data-both="${arrow.both ? 'true' : 'false'}" fill="none" stroke="${PLL_INK}" stroke-width="${PLL_STROKE}" stroke-linecap="round" stroke-linejoin="round"${markers}/>`;
    }).join('');
    parts.push(`<g class="pll-arrows">${defs}${halo}${lines}</g>`);
  }

  return `<svg class="case-svg case-svg-pll" viewBox="0 0 96 96" role="img" aria-hidden="true" focusable="false">
    <rect x="11" y="11" width="74" height="74" rx="8" fill="#111417" stroke="#262C32" stroke-width="1"/>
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
  const HIDDEN_FILL = '#090B0D';
  const HIDDEN_STROKE = '#14181C';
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
    parts.push(`<polygon points="${polyStr(outline)}" fill="#0F1113" stroke="#22262B" stroke-width="0.8"/>`);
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
        const fill = isPair ? full : blendHex(full, 0.62);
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
 */
export function CaseSvgIcon(stage, item) {
  const key = `${stage}:${item.id}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const startCube = stage === 'pll' ? canonicalPllCube(item) : caseStartCube(item);
  let svg;
  if (stage === 'oll') svg = ollIconSvg(startCube);
  else if (stage === 'pll') svg = pllIconSvg(item, startCube);
  else svg = f2lIconSvg(startCube);
  iconCache.set(key, svg);
  return svg;
}

export function clearCaseIconCache() {
  iconCache.clear();
}
