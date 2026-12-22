// Background storage + cubesolver-bg protocol checks for the Tauri desktop app.
// The Rust implementation is covered at runtime by `cargo test` (background.rs);
// here we verify the renderer contract and that the Rust/Tauri/config wiring
// stays in sync with it.
// Run: node test/background.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BACKGROUND_EXTENSIONS,
  BACKGROUND_HOST,
  BACKGROUND_SCHEME,
  backgroundUrl,
  isSafeBackgroundName,
} from '../src/core/customization.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(rootDir, ...parts), 'utf8');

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
  eq(BACKGROUND_SCHEME, 'cubesolver-bg', 'scheme name');
  eq(BACKGROUND_HOST, 'local', 'host name');
  eq(BACKGROUND_EXTENSIONS, ['png', 'jpg', 'jpeg', 'webp', 'gif'], 'image extensions');

  for (const good of ['bg-abc.png', 'bg-123-abc.jpg', 'a.jpeg', 'wall.webp', 'anim.gif', 'A.B.C.PNG', 'x_1-2.webp']) {
    eq(isSafeBackgroundName(good), true, `safe name: ${good}`);
  }
  for (const bad of ['', ' ', null, undefined, 42, {}, '../x.png', '..\\x.png', 'a/b.png', 'a\\b.png',
    'C:x.png', 'C:\\x.png', 'x.png.exe', 'x.svg', 'x.bmp', 'x.mp4', 'x.txt', '.png', '-x.png', '_x.png',
    'x..png', ' x.png', 'x.png ', 'my image.png', 'x.png\u0000', `${'a'.repeat(125)}.png`, 'x'.repeat(300) + '.png']) {
    eq(isSafeBackgroundName(bad), false, `unsafe name rejected: ${String(bad).slice(0, 28)}`);
  }
}

// ------------------------------------------------------------- backgroundUrl
{
  eq(backgroundUrl('bg-abc.png'), 'http://cubesolver-bg.localhost/local/bg-abc.png', 'valid basename uses the Windows scheme origin');
  eq(backgroundUrl('bg-123-abc.jpg'), 'http://cubesolver-bg.localhost/local/bg-123-abc.jpg', 'jpg url');
  eq(backgroundUrl('../secret.png'), '', 'traversal never produces a url');
  eq(backgroundUrl('sub/bg-abc.png'), '', 'sub-path never produces a url');
  eq(backgroundUrl('x.exe'), '', 'bad extension never produces a url');
  eq(backgroundUrl(''), '', 'empty name never produces a url');
  eq(backgroundUrl(null), '', 'null name never produces a url');
}

// --------------------------------------------------------- Rust + Tauri wiring
{
  const backgroundRs = read('src-tauri', 'src', 'background.rs');
  ok(backgroundRs.includes('pub const BACKGROUND_SCHEME: &str = "cubesolver-bg";'), 'Rust scheme constant matches renderer');
  ok(backgroundRs.includes('pub const BACKGROUND_HOST: &str = "local";'), 'Rust host constant matches renderer');
  ok(backgroundRs.includes('pub const IMAGE_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];'), 'Rust image extensions match renderer');
  ok(backgroundRs.includes('128 * 1024 * 1024'), 'Rust enforces the 128 MB background limit');
  ok(backgroundRs.includes('("http", Some("cubesolver-bg.localhost"))'), 'Rust accepts the http://cubesolver-bg.localhost origin');
  ok(backgroundRs.includes('(BACKGROUND_SCHEME, Some("localhost"))'), 'Rust accepts cubesolver-bg://localhost/local/...');
  ok(backgroundRs.includes('(BACKGROUND_SCHEME, Some(BACKGROUND_HOST))'), 'Rust accepts cubesolver-bg://local/...');
  ok(backgroundRs.includes('"Not found"'), 'Rust protocol returns a plain Not found body');
  const rustTests = backgroundRs.split('#[cfg(test)]').pop();
  ok(rustTests.includes('fn protocol_serves_only_safe_existing_files'), 'Rust background protocol has unit tests');
  ok(rustTests.includes('fn copy_and_remove_background_files'), 'Rust background copy/remove has unit tests');
  ok(backgroundRs.includes('..%2Fsecret.png') || rustTests.includes('..%2Fsecret.png'), 'Rust tests cover encoded traversal attempts');

  const libRs = read('src-tauri', 'src', 'lib.rs');
  ok(libRs.includes('.register_uri_scheme_protocol(background::BACKGROUND_SCHEME'), 'Tauri registers the background protocol');
  ok(libRs.includes('background::serve_background_request'), 'Tauri protocol handler calls serve_background_request');
  ok(libRs.includes('paths::backgrounds_dir(&paths::user_data_dir_from(&dir))'), 'protocol resolves backgrounds inside %APPDATA%\\CubeSolver');

  const commandsRs = read('src-tauri', 'src', 'commands.rs');
  for (const cmd of ['choose_background', 'import_background_path', 'remove_background', 'open_data_folder', 'export_theme_preset', 'import_theme_preset']) {
    ok(commandsRs.includes(`pub async fn ${cmd}(`) || commandsRs.includes(`pub fn ${cmd}(`), `Rust command ${cmd}`);
  }
  ok(libRs.includes('commands::choose_background'), 'choose_background command registered');
  ok(libRs.includes('commands::import_background_path'), 'import_background_path command registered');
  ok(libRs.includes('commands::remove_background'), 'remove_background command registered');

  const conf = JSON.parse(read('src-tauri', 'tauri.conf.json'));
  const csp = conf.app.security.csp;
  ok(/img-src[^;]*http:\/\/cubesolver-bg\.localhost/.test(csp), 'CSP allows background images from the custom scheme origin');
  ok(!/useHttpsScheme\s*:\s*true/.test(read('src-tauri', 'tauri.conf.json')), 'useHttpsScheme stays disabled');
  ok(conf.bundle.icon.some((p) => p.endsWith('icon.ico')), 'Windows bundle icon configured');

  const bridge = read('src', 'app', 'tauri-bridge.js');
  for (const method of ['chooseBackground', 'importBackgroundFile', 'importBackgroundPath', 'removeBackground', 'openDataFolder', 'exportThemePreset', 'importThemePreset']) {
    ok(bridge.includes(method), `bridge method ${method}`);
  }
  ok(bridge.includes("invoke('choose_background'"), 'bridge invokes choose_background');
  ok(bridge.includes("invoke('import_background_path'"), 'bridge invokes import_background_path');
  ok(bridge.includes("invoke('remove_background'"), 'bridge invokes remove_background');
  ok(bridge.includes('window.cubesolver'), 'bridge exposes window.cubesolver');
  ok(!/from ['"](electron|node:)/.test(bridge) && !bridge.includes('require('), 'renderer bridge has no Electron or Node imports');

  const storageRs = read('src-tauri', 'src', 'storage.rs');
  ok(/262_144|262144|256 \* 1024/.test(storageRs), 'settings storage size limit is 256 KB in Rust');
  ok(storageRs.includes('library-progress.json'), 'Rust store maps library-progress.json');
  ok(storageRs.includes('trainerData.json'), 'Rust store maps trainerData.json');
  ok(storageRs.includes('ui-state.json'), 'Rust store maps ui-state.json');
  ok(storageRs.includes('window-state.json'), 'Rust store maps window-state.json');
}

console.log(`background tests passed (${checks} checks)`);
