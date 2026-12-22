// Pack the unpacked Electron app folder into Velopack release artifacts.
//
//   node scripts/pack-velopack.mjs [extra vpk pack options]
//
// Run through `npm run pack:win` (which runs `npm run build:dir` first), or
// directly after `npm run build:dir`. Requires the Velopack CLI (`vpk`) on
// PATH; set VPK_BIN to its full path if it is installed elsewhere.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const packDir = path.join(root, 'dist', 'win-unpacked');
const icon = path.join(root, 'electron', 'assets', 'icon.ico');
const outDir = path.join(root, 'releases');

if (!fs.existsSync(path.join(packDir, 'CubeSolver.exe'))) {
  console.error(`Missing ${path.join(packDir, 'CubeSolver.exe')}. Run "npm run build:dir" first.`);
  process.exit(1);
}

const vpk = process.env.VPK_BIN || (process.platform === 'win32' ? 'vpk.exe' : 'vpk');
const args = [
  'pack',
  '--packId', 'CubeSolver',
  '--packVersion', pkg.version,
  '--packDir', packDir,
  '--mainExe', 'CubeSolver.exe',
  '--outputDir', outDir,
  '--channel', 'win',
  '--runtime', 'win-x64',
  '--packTitle', 'CubeSolver',
  '--packAuthors', 'TheFatGamer123',
  '--icon', icon,
  '--delta', 'BestSpeed',
  ...process.argv.slice(2),
];

console.log(`Running ${vpk} ${args.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg)).join(' ')}`);
const result = spawnSync(vpk, args, { cwd: root, stdio: 'inherit' });
if (result.error) {
  console.error(`Could not run vpk (${result.error.message}). Install the Velopack CLI or set VPK_BIN.`);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
