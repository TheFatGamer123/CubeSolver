// Local background image/GIF storage + the cubesolver-bg:// protocol.
//
// Files are copied into <userData>/backgrounds under a generated basename and
// referenced from settings only by that basename. Nothing the renderer sends
// is ever treated as a path: names are validated as plain basenames and the
// resolved file must still sit directly inside the backgrounds directory.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BACKGROUND_SCHEME = 'cubesolver-bg';
const BACKGROUND_HOST = 'local';
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(png|jpe?g|webp|gif)$/i;

function isAllowedExtension(ext) {
  return IMAGE_EXTENSIONS.includes(String(ext || '').replace(/^\./, '').toLowerCase());
}

function isSafeBackgroundName(name) {
  if (typeof name !== 'string') return false;
  if (!name || name.length > 128) return false;
  if (name !== name.trim()) return false;
  if (/[\\/\0:]/.test(name) || name.includes('..')) return false;
  if (!NAME_RE.test(name)) return false;
  return isAllowedExtension(name.slice(name.lastIndexOf('.') + 1));
}

/** Resolve a stored basename to an absolute path, or null if unsafe/missing. */
function resolveBackgroundPath(dir, name) {
  if (typeof dir !== 'string' || !dir) return null;
  if (!isSafeBackgroundName(name)) return null;
  const root = path.resolve(dir);
  const candidate = path.resolve(root, name);
  const rel = path.relative(root, candidate);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.includes(path.sep)) return null;
  if (path.dirname(candidate) !== root) return null;
  return candidate;
}

function uniqueBackgroundName(ext) {
  const clean = String(ext || '').replace(/^\./, '').toLowerCase();
  const safeExt = isAllowedExtension(clean) ? (clean === 'jpeg' ? 'jpg' : clean) : 'png';
  return `bg-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${safeExt}`;
}

/** Copy a user-chosen image/GIF into the backgrounds directory. */
function copyBackgroundFile(dir, sourcePath) {
  if (typeof sourcePath !== 'string' || !sourcePath.trim()) {
    return { ok: false, error: 'No image file was selected.' };
  }
  const ext = path.extname(sourcePath);
  if (!isAllowedExtension(ext)) {
    return { ok: false, error: 'Choose a PNG, JPG, WEBP or GIF image.' };
  }
  let stat;
  try {
    stat = fs.statSync(sourcePath);
  } catch (err) {
    return { ok: false, error: 'That image file could not be read.' };
  }
  if (!stat.isFile()) return { ok: false, error: 'That image file could not be read.' };
  if (stat.size === 0) return { ok: false, error: 'That image file is empty.' };
  // Keep the folder reasonable: local wallpapers/GIFs up to 128 MB are plenty.
  if (stat.size > 128 * 1024 * 1024) return { ok: false, error: 'That image is larger than 128 MB.' };

  const name = uniqueBackgroundName(ext);
  const dest = resolveBackgroundPath(dir, name);
  if (!dest) return { ok: false, error: 'Could not prepare the background folder.' };
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(sourcePath, dest);
    return { ok: true, name, filePath: dest };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : 'Could not copy the background image.' };
  }
}

/** Delete one stored background file by basename (never follows paths). */
function removeBackgroundFile(dir, name) {
  const filePath = resolveBackgroundPath(dir, name);
  if (!filePath) return false;
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    return false;
  }
}

function notFound() {
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/**
 * Serve cubesolver-bg://local/<basename> via net.fetch(file://...). Traversal,
 * extra path segments, unknown extensions and missing files all return 404.
 */
async function handleBackgroundRequest(request, dir, net, pathToFileURL) {
  try {
    const rawUrl = request && typeof request.url === 'string' ? request.url : '';
    const url = new URL(rawUrl);
    if (url.protocol !== `${BACKGROUND_SCHEME}:`) return notFound();
    if (url.hostname !== BACKGROUND_HOST) return notFound();
    const rawPath = url.pathname || '';
    if (!rawPath.startsWith('/')) return notFound();
    let name;
    try {
      name = decodeURIComponent(rawPath.slice(1));
    } catch {
      return notFound();
    }
    if (name.includes('/')) return notFound();
    const filePath = resolveBackgroundPath(dir, name);
    if (!filePath) return notFound();
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return notFound();
    }
    if (!stat.isFile()) return notFound();
    return await net.fetch(pathToFileURL(filePath).toString());
  } catch {
    return notFound();
  }
}

function registerBackgroundProtocol(protocol, net, dir, pathToFileURL) {
  protocol.handle(BACKGROUND_SCHEME, (request) => handleBackgroundRequest(request, dir, net, pathToFileURL));
}

module.exports = {
  BACKGROUND_SCHEME,
  BACKGROUND_HOST,
  IMAGE_EXTENSIONS,
  isSafeBackgroundName,
  isAllowedExtension,
  resolveBackgroundPath,
  uniqueBackgroundName,
  copyBackgroundFile,
  removeBackgroundFile,
  handleBackgroundRequest,
  registerBackgroundProtocol,
};
