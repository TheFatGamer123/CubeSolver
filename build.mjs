// Build the offline frontend bundle.
//
//   node build.mjs            unminified bundle + sourcemap-less CSS
//   node build.mjs --minify   minified bundle
//
// - Rust core must already be compiled to
//   rust/target/wasm32-unknown-unknown/release/cubesolver_core.wasm
//   (cargo build --release --target wasm32-unknown-unknown).
// - The wasm is embedded as base64 in the JS bundle so index.html works
//   straight from file:// (classic script, no fetch, no ES modules).
// - Output: dist/app.js + dist/app.css.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.join(root, 'rust', 'target', 'wasm32-unknown-unknown', 'release', 'cubesolver_core.wasm');
if (!fs.existsSync(wasmPath)) {
  console.error(`Missing WASM core at ${wasmPath}\nBuild it first: cargo build --release --target wasm32-unknown-unknown (inside rust/).`);
  process.exit(1);
}
const wasm = fs.readFileSync(wasmPath);
const base64 = wasm.toString('base64');
const minify = process.argv.includes('--minify');

const started = Date.now();
await build({
  entryPoints: [path.join(root, 'src', 'app', 'main.js')],
  outfile: path.join(root, 'dist', 'app.js'),
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  charset: 'utf8',
  legalComments: 'none',
  minify,
  define: { __WASM_BASE64__: JSON.stringify(base64) },
  logLevel: 'info',
});

const js = fs.statSync(path.join(root, 'dist', 'app.js')).size;
const cssPath = path.join(root, 'dist', 'app.css');
const css = fs.existsSync(cssPath) ? fs.statSync(cssPath).size : 0;
console.log(`WASM ${(wasm.length / 1024).toFixed(0)} KB -> base64 ${(base64.length / 1024).toFixed(0)} KB`);
console.log(`Built dist/app.js (${(js / 1024).toFixed(0)} KB) + dist/app.css (${(css / 1024).toFixed(1)} KB) in ${Date.now() - started} ms${minify ? ' [minified]' : ''}`);
