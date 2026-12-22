// Stage the Tauri release build and bundled TNoodle runtime for Velopack.
//
//   node scripts/stage-tauri.mjs
//
// Run through `npm run build:dir` (which runs the minified frontend build and
// `cargo build --release --manifest-path src-tauri/Cargo.toml` first). The
// output folder dist/tauri-unpacked mirrors what Velopack installs: the main
// executable with tnoodle/ next to it (resolved at runtime via resource_dir).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(root, 'src-tauri', 'target', 'release', 'CubeSolver.exe');
const tnoodle = path.join(root, 'tnoodle');
const outDir = path.join(root, 'dist', 'tauri-unpacked');

if (!fs.existsSync(exe)) {
  console.error(`Missing ${exe}. Run "cargo build --release --manifest-path src-tauri/Cargo.toml" first.`);
  process.exit(1);
}

const required = [
  'TNoodle-WCA-1.3.0.jar',
  'ScrambleWorker.class',
  path.join('runtime', 'bin', 'java.exe'),
];
const missing = required.filter((rel) => !fs.existsSync(path.join(tnoodle, rel)));
if (missing.length) {
  console.error(`Missing TNoodle file(s): ${missing.join(', ')}.`);
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(exe, path.join(outDir, 'CubeSolver.exe'));
fs.cpSync(tnoodle, path.join(outDir, 'tnoodle'), { recursive: true });

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

console.log(
  `Staged ${path.relative(root, outDir)}: CubeSolver.exe ${(fs.statSync(exe).size / 1024).toFixed(0)} KB + tnoodle/ ${(dirSize(path.join(outDir, 'tnoodle')) / (1024 * 1024)).toFixed(1)} MB`,
);
