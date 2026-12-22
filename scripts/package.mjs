// Package CubeSolver as a standalone Windows desktop program.
//
//   node scripts/package.mjs        (or: npm run package)
//
// Output: release/CubeSolver-win32-x64/CubeSolver.exe (+ runtime files).
// The app is packed into resources/app.asar; the WASM core is already embedded
// in dist/app.js, so the folder is fully self-contained and needs no network.
import { packager } from '@electron/packager';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const required = [
  'index.html',
  'dist/app.js',
  'dist/app.css',
  'electron/main.cjs',
  'electron/preload.cjs',
  'electron/scramble-service.cjs',
  'electron/assets/icon.ico',
  'tnoodle/TNoodle-WCA-1.3.0.jar',
  'tnoodle/ScrambleWorker.class',
  'tnoodle/runtime/bin/java.exe',
];
const missing = required.filter((rel) => !fs.existsSync(path.join(root, rel)));
if (missing.length) {
  console.error(`Missing build output: ${missing.join(', ')}. Run "npm run build" first.`);
  process.exit(1);
}

const outDir = path.join(root, 'release');
const started = Date.now();
console.log('Packaging CubeSolver for Windows x64…');

const appPaths = await packager({
  dir: root,
  out: outDir,
  overwrite: true,
  platform: 'win32',
  arch: 'x64',
  name: 'CubeSolver',
  executableName: 'CubeSolver',
  appVersion: pkg.version,
  buildVersion: pkg.version,
  icon: path.join(root, 'electron', 'assets', 'icon.ico'),
  asar: { unpack: '**/*.node' },
  // Only production dependencies are needed at runtime (velopack and its
  // native loader); prune drops the build-only devDependencies.
  prune: true,
  // The official TNoodle jar + trimmed Java runtime live next to app.asar
  // (resources/tnoodle) so the child process can run them directly.
  extraResource: [path.join(root, 'tnoodle')],
  // Keep the English locale only; Chromium falls back to it. The other 50+
  // locale packs are ~48 MB of dead weight for this app.
  afterComplete: [
    ({ buildPath }) => {
      const locales = path.join(buildPath, 'locales');
      if (!fs.existsSync(locales)) return;
      for (const name of fs.readdirSync(locales)) {
        if (name !== 'en-US.pak') fs.rmSync(path.join(locales, name), { force: true });
      }
    },
  ],
  // Only the runtime needs to ship: package.json, the desktop shell, the
  // renderer page and the built bundle. Everything else is build-time only.
  ignore: [
    /[\\/]rust([\\/]|$)/,
    /[\\/]src([\\/]|$)/,
    /[\\/]test([\\/]|$)/,
    /[\\/]tools([\\/]|$)/,
    /[\\/]scripts([\\/]|$)/,
    /[\\/]release([\\/]|$)/,
    /[\\/]releases([\\/]|$)/,
    /[\\/]dist[\\/]win-unpacked([\\/]|$)/,
    /[\\/]tnoodle([\\/]|$)/,
    /[\\/]build\.mjs$/,
    /[\\/]package-lock\.json$/,
    /[\\/]README\.md$/,
  ],
  win32metadata: {
    CompanyName: 'CubeSolver',
    FileDescription: 'CubeSolver - CFOP execution planner',
    ProductName: 'CubeSolver',
    InternalName: 'CubeSolver',
    OriginalFilename: 'CubeSolver.exe',
    'requested-execution-level': 'asInvoker',
  },
});

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

for (const appPath of appPaths) {
  const exe = path.join(appPath, 'CubeSolver.exe');
  const asar = path.join(appPath, 'resources', 'app.asar');
  console.log(`Packaged: ${exe} (exists: ${fs.existsSync(exe)})`);
  console.log(`app.asar: ${fs.existsSync(asar) ? `${(fs.statSync(asar).size / 1024).toFixed(0)} KB` : 'missing'}`);
  const tnoodle = path.join(appPath, 'resources', 'tnoodle');
  if (fs.existsSync(tnoodle)) {
    console.log(`resources/tnoodle: ${(dirSize(tnoodle) / (1024 * 1024)).toFixed(1)} MB`);
  }
  console.log(`Folder size: ${(dirSize(appPath) / (1024 * 1024)).toFixed(1)} MB`);
}
console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
