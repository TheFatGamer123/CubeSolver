// Generates the CubeSolver app icon (src-tauri/icons/icon.png + icon.ico)
// from a tiny vector description, with no image libraries needed.
//
//   node scripts/make-icon.mjs
//
// The design is the single program logo used everywhere (header brand mark,
// favicon and app icon): a dark rounded tile carrying a 3x3 grid of rounded
// green cells with a darker centre cell.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src-tauri', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const SS = 4; // supersampling per axis

// Same 3x3 palette as the inline SVG logo in index.html.
const GRID_COLORS = [
  ['#58da8c', '#54d889', '#5bda8d'],
  ['#55d488', '#2f9465', '#43a86e'],
  ['#51cf83', '#55d187', '#53cd84'],
];

// ---------- colour helpers ----------
function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const k = Math.min(1, Math.max(0, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- rasteriser (premultiplied float RGBA, coordinates in 0..256) ----------
function render(size) {
  const W = size * SS;
  const k = W / 256;
  const buf = new Float64Array(W * W * 4);

  function over(x, y, r, g, b, a) {
    if (a <= 0) return;
    const i = (y * W + x) * 4;
    const inv = 1 - a;
    buf[i] = r * a + buf[i] * inv;
    buf[i + 1] = g * a + buf[i + 1] * inv;
    buf[i + 2] = b * a + buf[i + 2] * inv;
    buf[i + 3] = a + buf[i + 3] * inv;
  }

  function fillWhere(inside, colorFn, bbox) {
    const X0 = Math.max(0, Math.floor(bbox[0] * k));
    const Y0 = Math.max(0, Math.floor(bbox[1] * k));
    const X1 = Math.min(W, Math.ceil(bbox[2] * k));
    const Y1 = Math.min(W, Math.ceil(bbox[3] * k));
    for (let y = Y0; y < Y1; y++) {
      const sy = (y + 0.5) / k;
      for (let x = X0; x < X1; x++) {
        const sx = (x + 0.5) / k;
        if (!inside(sx, sy)) continue;
        const c = colorFn(sx, sy);
        if (c) over(x, y, c[0], c[1], c[2], c[3] === undefined ? 1 : c[3]);
      }
    }
  }

  function fillRoundRect(x0, y0, x1, y1, r, colorFn) {
    const inside = (x, y) => {
      const cx = clamp(x, x0 + r, x1 - r);
      const cy = clamp(y, y0 + r, y1 - r);
      const dx = x - cx;
      const dy = y - cy;
      return dx * dx + dy * dy <= r * r;
    };
    fillWhere(inside, colorFn, [x0, y0, x1, y1]);
  }

  const gradY = (top, bottom, y0, y1) => {
    const a = hex(top);
    const b = hex(bottom);
    return (_x, y) => mix(a, b, (y - y0) / (y1 - y0));
  };

  // ---------- rounded tile ----------
  fillRoundRect(3, 3, 253, 253, 58, () => hex('#2a343c'));
  fillRoundRect(5, 5, 251, 251, 56, gradY('#1c252b', '#0e1316', 5, 251));

  // ---------- 3x3 grid of rounded cells ----------
  const gap = 11.5;
  const cell = (176 - gap * 2) / 3;
  const start = (256 - 176) / 2;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x0 = start + col * (cell + gap);
      const y0 = start + row * (cell + gap);
      const base = hex(GRID_COLORS[row][col]);
      const top = mix(base, [255, 255, 255], 0.08);
      const bottom = mix(base, [0, 0, 0], 0.08);
      fillRoundRect(x0, y0, x0 + cell, y0 + cell, 12.5, (_x, y) => {
        const t = (y - y0) / cell;
        return mix(top, bottom, t);
      });
    }
  }

  // ---------- downsample to straight RGBA ----------
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
        }
      }
      const n = SS * SS;
      a /= n;
      const o = (y * size + x) * 4;
      if (a > 0) {
        out[o] = Math.round(clamp(r / n / a, 0, 255));
        out[o + 1] = Math.round(clamp(g / n / a, 0, 255));
        out[o + 2] = Math.round(clamp(b / n / a, 0, 255));
        out[o + 3] = Math.round(clamp(a, 0, 1) * 255);
      }
    }
  }
  return out;
}

// ---------- PNG + ICO encoders ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed), 0);
  return Buffer.concat([len, typed, crc]);
}
function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0;
    e[3] = 0;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    entries.push(e);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

// ---------- output ----------
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map((size) => ({ size, png: encodePng(size, render(size)) }));
const png256 = images[images.length - 1].png;
fs.writeFileSync(path.join(outDir, 'icon.png'), png256);
fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(images));
console.log(`Wrote icon.png (${png256.length} bytes) and icon.ico (${sizes.join(', ')} px) to ${path.relative(root, outDir)}`);
