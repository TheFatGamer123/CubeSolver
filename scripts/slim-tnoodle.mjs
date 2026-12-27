// Build the trimmed TNoodle jar bundled with CubeSolver.
//
//   node scripts/slim-tnoodle.mjs [source-jar] [output-jar]
//
// CubeSolver only calls TNoodle's scramble generators and SVG renderer. The
// official TNoodle-WCA-1.3.0.jar also contains TNoodle's web server/UI, PDF/image
// stack and native libraries. This script keeps the scramble/SVG packages, all
// WCA puzzle generators, license notices and a no-op SLF4J provider, copying
// entries without recompressing them. If no source jar is supplied, the
// official release asset is downloaded (SHA-256 checked). Default output is
// tnoodle/TNoodle-WCA-1.3.0.jar.
//
// TNoodle is licensed under GNU AGPLv3; see tnoodle/LICENSE and the license
// files kept inside the jar. Upstream source: https://github.com/thewca/tnoodle
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_URL = 'https://github.com/thewca/tnoodle/releases/download/v1.3.0/TNoodle-WCA-1.3.0.jar';
const SOURCE_SHA256 = '68ca3101905015be0e9858afb9c6ed3e10f5eeb6091217e6283b273dd359ac56';
const defaultOutput = path.join(root, 'tnoodle', 'TNoodle-WCA-1.3.0.jar');

const KEEP_PREFIXES = [
  'org/worldcubeassociation/tnoodle/scrambles/',
  'org/worldcubeassociation/tnoodle/puzzle/',
  'org/worldcubeassociation/tnoodle/svglite/',
  'cs/min2phase/',
  'cs/threephase/',
  'cs/sq12phase/',
  'levigibson/fto3phase/',
  'org/slf4j/',
];

function isKept(name) {
  if (name.endsWith('/')) return false;
  if (name === 'META-INF/MANIFEST.MF') return false;
  if (KEEP_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  // Root LICENSE/NOTICE files and third-party notices under META-INF.
  if (/^[^/]*(?:LICENSE|NOTICE)/i.test(name)) return true;
  if (/^META-INF\/[^/]*(?:LICENSE|NOTICE|AL2\.0|LGPL2\.1|DEPENDENCIES)/i.test(name)) return true;
  return false;
}

function readZipEntries(buf) {
  let eocd = -1;
  const stop = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= stop; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip/jar file (missing end of central directory).');
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('ZIP64 jars are not supported.');
  }
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < total; i += 1) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error(`Bad central directory header at ${pos}.`);
    const versionMadeBy = buf.readUInt16LE(pos + 4);
    const versionNeeded = buf.readUInt16LE(pos + 6);
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const modTime = buf.readUInt16LE(pos + 12);
    const modDate = buf.readUInt16LE(pos + 14);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const internalAttrs = buf.readUInt16LE(pos + 36);
    const externalAttrs = buf.readUInt32LE(pos + 38);
    const localOffset = buf.readUInt32LE(pos + 42);
    const nameBuf = buf.subarray(pos + 46, pos + 46 + nameLen);
    const name = nameBuf.toString('utf8');
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Bad local header for ${name}.`);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > buf.length) throw new Error(`Compressed data out of range for ${name}.`);
    entries.push({
      name, nameBuf, versionMadeBy, versionNeeded, flags, method, modTime, modDate,
      crc, compSize, uncompSize, internalAttrs, externalAttrs,
      data: buf.subarray(dataStart, dataStart + compSize),
    });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let bit = 0; bit < 8; bit += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function syntheticEntry(name, text) {
  const nameBuf = Buffer.from(name, 'utf8');
  const raw = Buffer.from(text, 'utf8');
  const data = zlib.deflateRawSync(raw, { level: 9 });
  return {
    name, nameBuf, versionMadeBy: 20, versionNeeded: 20, flags: 0x0800, method: 8,
    modTime: 0, modDate: 0x5c21, crc: crc32(raw), compSize: data.length,
    uncompSize: raw.length, internalAttrs: 0, externalAttrs: 0, data,
  };
}

function writeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const pushU16 = (b, v, o) => b.writeUInt16LE(v, o);
  const pushU32 = (b, v, o) => b.writeUInt32LE(v, o);
  for (const e of entries) {
    const flags = e.flags & ~0x0008; // sizes live in the local header; no data descriptor
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    pushU16(local, e.versionNeeded, 4);
    pushU16(local, flags, 6);
    pushU16(local, e.method, 8);
    pushU16(local, e.modTime, 10);
    pushU16(local, e.modDate, 12);
    pushU32(local, e.crc, 14);
    pushU32(local, e.compSize, 18);
    pushU32(local, e.uncompSize, 22);
    pushU16(local, e.nameBuf.length, 26);
    pushU16(local, 0, 28);
    const localOffset = offset;
    chunks.push(local, e.nameBuf, e.data);
    offset += local.length + e.nameBuf.length + e.data.length;

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    pushU16(cd, e.versionMadeBy, 4);
    pushU16(cd, e.versionNeeded, 6);
    pushU16(cd, flags, 8);
    pushU16(cd, e.method, 10);
    pushU16(cd, e.modTime, 12);
    pushU16(cd, e.modDate, 14);
    pushU32(cd, e.crc, 16);
    pushU32(cd, e.compSize, 20);
    pushU32(cd, e.uncompSize, 24);
    pushU16(cd, e.nameBuf.length, 28);
    pushU16(cd, 0, 30);
    pushU16(cd, 0, 32);
    pushU16(cd, 0, 34);
    pushU16(cd, e.internalAttrs, 36);
    pushU32(cd, e.externalAttrs, 38);
    pushU32(cd, localOffset, 42);
    central.push(cd, e.nameBuf);
  }
  const cdOffset = offset;
  for (const part of central) offset += part.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  pushU16(eocd, 0, 4);
  pushU16(eocd, 0, 6);
  pushU16(eocd, entries.length, 8);
  pushU16(eocd, entries.length, 10);
  pushU32(eocd, offset - cdOffset, 12);
  pushU32(eocd, cdOffset, 16);
  pushU16(eocd, 0, 20);
  return Buffer.concat([...chunks, ...central, eocd]);
}

const args = process.argv.slice(2);
let source;
if (args[0]) {
  source = fs.readFileSync(args[0]);
} else {
  console.log(`Downloading ${SOURCE_URL}`);
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  source = Buffer.from(await res.arrayBuffer());
}
const actualHash = crypto.createHash('sha256').update(source).digest('hex');
if (actualHash !== SOURCE_SHA256) {
  throw new Error(`Source jar is not the official TNoodle-WCA-1.3.0.jar (sha256 ${actualHash}).`);
}
const entries = readZipEntries(source);
const kept = entries.filter((e) => isKept(e.name));
const manifest = syntheticEntry(
  'META-INF/MANIFEST.MF',
  'Manifest-Version: 1.0\r\nImplementation-Title: TNoodle-WCA\r\nImplementation-Version: 1.3.0\r\n',
);
const slf4jProvider = syntheticEntry(
  'META-INF/services/org.slf4j.spi.SLF4JServiceProvider',
  'org.slf4j.helpers.NOP_FallbackServiceProvider\n',
);
const out = writeZip([manifest, slf4jProvider, ...kept]);
const outputPath = path.resolve(args[1] || defaultOutput);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, out);
console.log(
  `Trimmed ${entries.length} entries -> ${kept.length + 2} entries; ` +
  `${source.length} -> ${out.length} bytes (${(source.length / 1024 / 1024).toFixed(1)} -> ${(out.length / 1024).toFixed(1)} KB): ${outputPath}`,
);
