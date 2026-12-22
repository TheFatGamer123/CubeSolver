// Background storage + cubesolver-bg:// protocol (main process helpers) and
// static bridge checks for the Electron main/preload wiring.
// Run: node test/background.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const bg = require('../electron/background.cjs');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let checks = 0;
function ok(cond, label) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  checks++;
}
function eq(actual, expected, label) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
}

// -------------------------------------------------------------- name safety
{
  eq(bg.BACKGROUND_SCHEME, 'cubesolver-bg', 'scheme name');
  eq(bg.BACKGROUND_HOST, 'local', 'host name');
  eq(bg.IMAGE_EXTENSIONS, ['png', 'jpg', 'jpeg', 'webp', 'gif'], 'image extensions');

  for (const good of ['bg-abc.png', 'bg-123-abc.jpg', 'a.jpeg', 'wall.webp', 'anim.gif', 'A.B.C.PNG', 'x_1-2.webp']) {
    eq(bg.isSafeBackgroundName(good), true, `safe name: ${good}`);
  }
  for (const bad of ['', ' ', null, undefined, 42, {}, '../x.png', '..\\x.png', 'a/b.png', 'a\\b.png',
    'C:x.png', 'C:\\x.png', 'x.png.exe', 'x.svg', 'x.bmp', 'x.mp4', 'x.txt', '.png', '-x.png', '_x.png',
    'x..png', ' x.png', 'x.png ', 'my image.png', 'x.png\u0000', `${'a'.repeat(125)}.png`, 'x'.repeat(300) + '.png']) {
    eq(bg.isSafeBackgroundName(bad), false, `unsafe name rejected: ${String(bad).slice(0, 28)}`);
  }
  eq(bg.isAllowedExtension('.PNG'), true, 'allowed extension with dot + uppercase');
  eq(bg.isAllowedExtension('jpeg'), true, 'allowed jpeg');
  eq(bg.isAllowedExtension('gif'), true, 'allowed gif');
  eq(bg.isAllowedExtension('exe'), false, 'exe not allowed');
  eq(bg.isAllowedExtension(''), false, 'empty extension not allowed');
  eq(bg.isAllowedExtension(null), false, 'null extension not allowed');
}

// --------------------------------------------------------- path resolution
{
  const dir = path.join(os.tmpdir(), 'cubesolver-bg-fake');
  const resolved = bg.resolveBackgroundPath(dir, 'bg-abc.png');
  eq(resolved, path.join(path.resolve(dir), 'bg-abc.png'), 'valid name resolves inside dir');
  eq(path.dirname(resolved), path.resolve(dir), 'resolved file sits directly in dir');
  eq(bg.resolveBackgroundPath(dir, '../outside.png'), null, 'traversal rejected');
  eq(bg.resolveBackgroundPath(dir, 'sub/bg-abc.png'), null, 'sub-path rejected');
  eq(bg.resolveBackgroundPath(dir, 'bg-abc.exe'), null, 'bad extension rejected');
  eq(bg.resolveBackgroundPath('', 'bg-abc.png'), null, 'empty dir rejected');
  eq(bg.resolveBackgroundPath(null, 'bg-abc.png'), null, 'null dir rejected');
  eq(bg.resolveBackgroundPath(dir, null), null, 'null name rejected');
  // Names that resolve to the directory itself or outside it.
  eq(bg.resolveBackgroundPath(dir, '..'), null, 'dot-dot name rejected');
  eq(bg.resolveBackgroundPath(dir, '.'), null, 'dot name rejected');

  // Unique names keep the right extension and never collide.
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const name = bg.uniqueBackgroundName('png');
    ok(bg.isSafeBackgroundName(name), 'generated name is safe');
    ok(/^bg-[a-z0-9]+-[0-9a-f]{12}\.png$/.test(name), 'generated name shape');
    ok(!seen.has(name), 'generated names are unique');
    seen.add(name);
  }
  ok(bg.uniqueBackgroundName('.JPEG').endsWith('.jpg'), 'jpeg normalized to jpg');
  ok(bg.uniqueBackgroundName('GIF').endsWith('.gif'), 'gif kept');
  ok(bg.uniqueBackgroundName('WEBP').endsWith('.webp'), 'webp kept');
  ok(bg.uniqueBackgroundName('exe').endsWith('.png'), 'disallowed extension falls back to png');
  ok(bg.uniqueBackgroundName('').endsWith('.png'), 'missing extension falls back to png');
}

// ------------------------------------------------------------- copy / remove
{
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cubesolver-bg-test-'));
  try {
    const backgroundsDir = path.join(base, 'backgrounds');
    const srcDir = path.join(base, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const gifBytes = Buffer.from('GIF89a fake gif bytes');
    const pngPath = path.join(srcDir, 'my wallpaper.PNG');
    const gifPath = path.join(srcDir, 'anim.gif');
    fs.writeFileSync(pngPath, pngBytes);
    fs.writeFileSync(gifPath, gifBytes);

    const copied = bg.copyBackgroundFile(backgroundsDir, pngPath);
    eq(copied.ok, true, 'png copied');
    ok(bg.isSafeBackgroundName(copied.name), 'copied name is safe');
    ok(copied.name.endsWith('.png'), 'extension lowercased');
    eq(path.dirname(copied.filePath), path.resolve(backgroundsDir), 'copied into backgrounds dir');
    ok(fs.existsSync(copied.filePath), 'copied file exists');
    eq(fs.readFileSync(copied.filePath), pngBytes, 'copied bytes match');
    ok(fs.existsSync(pngPath), 'source file is left untouched');

    // A second copy of the same file gets a different basename.
    const copiedAgain = bg.copyBackgroundFile(backgroundsDir, pngPath);
    eq(copiedAgain.ok, true, 'second copy ok');
    ok(copiedAgain.name !== copied.name, 'second copy uses unique name');
    ok(fs.existsSync(copiedAgain.filePath), 'second copy exists');

    const copiedGif = bg.copyBackgroundFile(backgroundsDir, gifPath);
    eq(copiedGif.ok, true, 'gif copied');
    ok(copiedGif.name.endsWith('.gif'), 'gif extension kept');

    // Rejections.
    eq(bg.copyBackgroundFile(backgroundsDir, '').ok, false, 'empty source rejected');
    eq(bg.copyBackgroundFile(backgroundsDir, null).ok, false, 'null source rejected');
    eq(bg.copyBackgroundFile(backgroundsDir, path.join(srcDir, 'missing.png')).ok, false, 'missing source rejected');
    const txtPath = path.join(srcDir, 'notes.txt');
    fs.writeFileSync(txtPath, 'hello');
    const badExt = bg.copyBackgroundFile(backgroundsDir, txtPath);
    eq(badExt.ok, false, 'non-image extension rejected');
    ok(typeof badExt.error === 'string' && badExt.error.length > 0, 'rejection has error text');
    const emptyPng = path.join(srcDir, 'empty.png');
    fs.writeFileSync(emptyPng, Buffer.alloc(0));
    eq(bg.copyBackgroundFile(backgroundsDir, emptyPng).ok, false, 'empty image rejected');
    const fakeDirPng = path.join(srcDir, 'folder.png');
    fs.mkdirSync(fakeDirPng);
    eq(bg.copyBackgroundFile(backgroundsDir, fakeDirPng).ok, false, 'directory source rejected');

    // Removing by basename deletes only that one file.
    eq(bg.removeBackgroundFile(backgroundsDir, copied.name), true, 'remove copied file');
    eq(fs.existsSync(copied.filePath), false, 'removed file is gone');
    eq(bg.removeBackgroundFile(backgroundsDir, copied.name), false, 'removing again reports false');
    ok(fs.existsSync(copiedAgain.filePath), 'other copied file untouched');
    eq(bg.removeBackgroundFile(backgroundsDir, '../my wallpaper.PNG'), false, 'traversal removal rejected');
    eq(bg.removeBackgroundFile(backgroundsDir, path.join(srcDir, 'anim.gif')), false, 'absolute path removal rejected');
    ok(fs.existsSync(gifPath), 'source gif untouched by rejected removal');

    // Protocol handler uses net.fetch with the resolved file URL.
    const fetched = [];
    const net = {
      async fetch(url) {
        fetched.push(url);
        const body = fs.readFileSync(fileURLToPath(url));
        return new Response(body, { status: 200, headers: { 'content-type': 'image/png' } });
      },
    };
    const handle = (url) => bg.handleBackgroundRequest({ url }, backgroundsDir, net, pathToFileURL);

    const okRes = await handle(`cubesolver-bg://local/${encodeURIComponent(copiedAgain.name)}`);
    eq(okRes.status, 200, 'valid background request returns net.fetch response');
    eq(Buffer.from(await okRes.arrayBuffer()), pngBytes, 'protocol response body matches file');
    eq(fetched.length, 1, 'net.fetch called once for valid request');
    const expectedUrl = pathToFileURL(copiedAgain.filePath).toString();
    ok(fetched[0].startsWith('file:///'), 'net.fetch receives a file URL');
    eq(fetched[0], expectedUrl, 'net.fetch receives the resolved file URL');

    const gifRes = await handle(`cubesolver-bg://local/${copiedGif.name}`);
    eq(gifRes.status, 200, 'gif served');
    eq(fetched.length, 2, 'second valid request fetched');

    // Everything unsafe or missing is a 404 and never reaches net.fetch.
    const badUrls = [
      `cubesolver-bg://local/${copiedAgain.name}?x=1`, // query is fine? handled below separately
    ];
    void badUrls;
    const rejected = [
      null, '', 'not a url',
      'https://local/bg-abc.png',
      'cubesolver-bg://other/bg-abc.png',
      'cubesolver-bg://local/',
      'cubesolver-bg://local/sub/bg-abc.png',
      'cubesolver-bg://local/..%2Fsecret.png',
      'cubesolver-bg://local/..%5Csecret.png',
      'cubesolver-bg://local/%2e%2e%2fsecret.png',
      'cubesolver-bg://local/C%3A%5Csecret.png',
      'cubesolver-bg://local/secret.png.exe',
      'cubesolver-bg://local/secret.svg',
      'cubesolver-bg://local/%E0%A4%A',
      'cubesolver-bg://local/bg-not-there.png',
    ];
    for (const url of rejected) {
      const res = await handle(url);
      eq(res.status, 404, `404 for ${String(url).slice(0, 48)}`);
      eq(await res.text(), 'Not found', '404 body');
    }
    eq(fetched.length, 2, 'rejected requests never call net.fetch');

    // A file that exists outside the folder but is named by traversal is never served.
    fs.writeFileSync(path.join(base, 'secret.png'), 'secret');
    eq((await handle('cubesolver-bg://local/..%2Fsecret.png')).status, 404, 'outside file blocked');

    // net.fetch failures are swallowed into a 404.
    const failingNet = { fetch: async () => { throw new Error('boom'); } };
    const failed = await bg.handleBackgroundRequest(
      { url: `cubesolver-bg://local/${copiedGif.name}` }, backgroundsDir, failingNet, pathToFileURL,
    );
    eq(failed.status, 404, 'net.fetch failure returns 404');

    // Missing backgrounds directory: valid-looking name still 404s.
    const missingDir = path.join(base, 'no-such-dir');
    const missingRes = await bg.handleBackgroundRequest(
      { url: `cubesolver-bg://local/${copiedGif.name}` }, missingDir, net, pathToFileURL,
    );
    eq(missingRes.status, 404, 'missing backgrounds dir returns 404');
    eq(fetched.length, 2, 'missing dir does not call net.fetch');

    // registerBackgroundProtocol wires protocol.handle for the scheme.
    let scheme = '';
    let handler = null;
    const fakeProtocol = { handle(s, fn) { scheme = s; handler = fn; } };
    bg.registerBackgroundProtocol(fakeProtocol, net, backgroundsDir, pathToFileURL);
    eq(scheme, 'cubesolver-bg', 'protocol scheme registered');
    ok(typeof handler === 'function', 'handler registered');
    const viaProtocol = await handler({ url: `cubesolver-bg://local/${copiedGif.name}` });
    eq(viaProtocol.status, 200, 'registered handler serves files');
  } finally {
    try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ------------------------------------------------------ Electron main/preload
{
  const mainSrc = fs.readFileSync(path.join(rootDir, 'electron', 'main.cjs'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(rootDir, 'electron', 'preload.cjs'), 'utf8');
  const storageSrc = fs.readFileSync(path.join(rootDir, 'electron', 'storage.cjs'), 'utf8');

  // The custom scheme is registered as privileged before app.whenReady().
  const privilegedIdx = mainSrc.indexOf('protocol.registerSchemesAsPrivileged');
  const readyIdx = mainSrc.indexOf('app.whenReady()');
  ok(privilegedIdx > -1, 'main registers privileged schemes');
  ok(readyIdx > -1, 'main awaits app.whenReady()');
  ok(privilegedIdx < readyIdx, 'scheme registration happens before app.whenReady()');
  ok(mainSrc.includes("scheme: BACKGROUND_SCHEME") || mainSrc.includes("scheme: 'cubesolver-bg'"), 'cubesolver-bg scheme declared privileged');
  ok(mainSrc.includes('registerBackgroundProtocol'), 'main wires the background protocol');
  ok(!/webSecurity\s*:\s*false/.test(mainSrc), 'webSecurity is never disabled');

  for (const channel of ['backgrounds:choose', 'backgrounds:import', 'backgrounds:remove', 'data:open-folder', 'preset:export', 'preset:import']) {
    ok(mainSrc.includes(channel), `main handles ${channel}`);
    ok(preloadSrc.includes(channel), `preload exposes ${channel}`);
  }
  ok(mainSrc.includes('shell.openPath'), 'open data folder uses shell.openPath');
  ok(mainSrc.includes("app.getPath('userData')"), 'data folder comes from app.getPath(userData)');
  for (const method of ['chooseBackground', 'importBackgroundFile', 'removeBackground', 'openDataFolder', 'exportThemePreset', 'importThemePreset']) {
    ok(preloadSrc.includes(method), `preload bridge method ${method}`);
  }
  ok(preloadSrc.includes('webUtils.getPathForFile'), 'dropped files resolved with webUtils.getPathForFile');
  ok(preloadSrc.includes('contextBridge.exposeInMainWorld'), 'preload uses contextBridge');
  ok(storageSrc.includes('maxBytes') && /262144|256 \* 1024/.test(storageSrc), 'settings storage size limit raised for customization');
  // Backgrounds are served by basename through the protocol; never inline data URLs.
  ok(!mainSrc.includes('data:image'), 'main process has no inline image data handling');
}

console.log(`background tests passed (${checks} checks)`);
