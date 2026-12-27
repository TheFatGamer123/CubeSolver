# CubeSolver

A Windows desktop app for speedcubers: turn a 3×3 scramble into a pure CFOP solve with a 3D walkthrough, time solves, drill Cross and F2L, and browse an algorithm library.

**[Download the latest release](https://github.com/TheFatGamer123/CubeSolver/releases/latest)** · run `CubeSolver-win-Setup.exe` to install, or extract `CubeSolver-win-Portable.zip` and run `CubeSolver.exe`.

## Features

- **Solver** — Pure CFOP (cross, four F2L pairs, OLL, PLL). Plans are scored by estimated human execution time, using fingertricks, regrips, cube rotations, pauses and recognition. Type a scramble or press **Generate** for a WCA random-state scramble from the bundled TNoodle 1.3.0. Compare **Auto-best**, **White cross** and **Yellow cross** plans, read stage-by-stage timing and move notes, copy the solution or summary, and play the solve on a draggable 3D cube with a move strip, scrubbing, speed control and stage timeline. Search is time-budgeted, so the same scramble can occasionally give a slightly different plan at default limits.
- **Timer** — Hold-to-start timer with adjustable hold delay, optional WCA 15-second inspection with 8 s/12 s warnings and `+2`/DNF penalties, sessions, solve notes, manual entry and audio alerts. Stats show single, mo3, ao5, ao12, ao50, ao100 and Mean, plus a rolling ao5 chart. The next scramble loads automatically after each solve save (can be turned off under Settings > Timer > Scrambles).
- **Trainer** — Cross, Cross + 1 and F2L drills with the shared timer and WCA inspection. Cross depth filters (Any, Easy 2–4, Medium 5–6, Hard 7–8, Exact 1–8), white/yellow/dual cross colours, blind mode, pair plans for Cross + 1, F2L case selection (synced with Algorithm Library learned progress), post-solve route reveal and 3D replay, depth breakdown, history and per-case stats. Drag the 3D preview or replay to orbit, scroll to zoom, and reset the view from the button or by double-clicking; the view also resets to the active drill when switching tabs or modes.
- **Algorithms** — 41 F2L, 57 OLL and 21 PLL cases (119 total) with a search box, All / Learned / To learn filters, learned tracking and up to 8 custom algorithms per case. Hover OLL/PLL cards for a 3D preview, or open any case for 3D follow-along playback with a move strip and alternative algorithms. PLL cases have Blocks / Both / Arrows diagram modes, short recognition cues under each case, and a `?` symbol legend explaining every diagram marker.
- **Customization & Updates** — Searchable Settings drawer below the title bar; the Settings gear toggles it open and closed. Theme and accent presets, monospace font choice, density and border style. Backgrounds can be the theme, a solid colour, a gradient preset or your own PNG/JPG/WebP/GIF (copied into `backgrounds/`) with dim, blur, brightness, fit and position controls, optional Timer-only scope, frosted translucent panels and automatic dark/light text contrast (with an optional Readability tint). Cube look: stickered or stickerless, WCA / Pastel / colourblind-friendly sticker palettes plus per-face colours, plastic/gap darkness and glossy finish. Timer and audio styling, reduced motion, and JSON theme preset export/import (local background image files are left out). Installed builds check GitHub Releases on launch, download updates in the background through Velopack, and show **Restart & Update** when ready; **Check for updates** is also in Settings.

## Data & Requirements

**Requirements:** Windows x64 with the Microsoft Edge WebView2 runtime. The Setup installer lists WebView2 and the VC++ 143 x64 runtime as required setup runtimes. Everything except update checks works offline; the only network access is checking for and downloading GitHub Releases updates.

**Your data:** All user data lives in `%APPDATA%\CubeSolver`, outside the install folder, so updates keep it. It contains seven JSON stores — `library-progress.json`, `settings.json`, `preferences.json`, `timer.json`, `trainerData.json`, `ui-state.json` and `window-state.json` — plus `backgrounds/` for custom images/GIFs and `updater.log`. Saves are written to a temp file and renamed into place; a malformed JSON store is copied to `<name>.bak` and set aside for recovery. `updater.log` rotates at 512 KB.

**Scrambles:** The official WCA 3x3 random-state scrambler is bundled in `tnoodle/`: a slimmed `TNoodle-WCA-1.3.0.jar` (keeps the scramble generators and SVG renderer, rebuilt by `scripts/slim-tnoodle.mjs`), the small `ScrambleWorker` helper and a trimmed Java runtime. It runs offline; no Java install is needed.

## Development & Build

Prerequisites: Node.js 24+ (CI uses Node 24), Rust 1.92+ with the MSVC toolchain and the `wasm32-unknown-unknown` target, MSVC Build Tools and Windows SDK, and the WebView2 runtime. For packaging, also .NET SDK 10+ (the pinned Velopack CLI targets .NET 10) and the Velopack CLI (`dotnet tool install -g vpk --version 1.3.39-g8d2844f`).

From a fresh clone in PowerShell:

```powershell
npm ci
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown --manifest-path rust/Cargo.toml
npm start
```

`npm start` runs `node build.mjs` and then `cargo run --manifest-path src-tauri/Cargo.toml`. The frontend bundle needs the WASM core built first, and rebuilt after changes in `rust/`.

| Command | What it does |
| --- | --- |
| `npm start` | Build the frontend and run the desktop app (debug). |
| `npm run build` | `node build.mjs`: bundle JS/CSS (embedding the WASM core as base64 in `dist/app.js`) into `dist/app.js`, `dist/app.css` and `dist/web/` (`npm run build -- --minify` for a minified bundle). |
| `npm test` | Run the Node test suites (`node --test` on 15 test files). |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Run the Rust/Tauri tests. |
| `npm run build:dir` | Minified frontend and release `CubeSolver.exe`, staged with `tnoodle/` into `dist/tauri-unpacked/`. |
| `npm run pack:win` | `build:dir` plus Velopack packaging into `releases/` (requires `vpk` on `PATH`, or set `VPK_BIN`). |
| `npm run icon` | Regenerate `src-tauri/icons/icon.ico` and `src-tauri/icons/icon.png` via `scripts/make-icon.mjs`. |
| `node scripts/slim-tnoodle.mjs` | Rebuild the slim `tnoodle/TNoodle-WCA-1.3.0.jar` from the official TNoodle 1.3.0 release (downloads the original jar, SHA-256 checked). |

Pushing a `v*` tag runs `.github/workflows/release.yml`: it builds the WASM core and frontend, runs the Node and Rust tests, packs the Velopack release, and publishes the GitHub Release using `.github/release-notes.md`.

## Credits & License

- OLL/PLL algorithm usage weights come from [reco.nz](https://reco.nz/).
- Canonical case numbering, F2L case names and groups, and reference algorithms come from [Cubology](https://cubology.app/3x3/cfop/f2l/) and are used under its attribution terms (https://cubology.app/attribution.md).
- The bundled scramble generator is [TNoodle](https://github.com/thewca/tnoodle) 1.3.0, modified/trimmed for CubeSolver by `scripts/slim-tnoodle.mjs` (keeps all puzzle scramblers and SVG rendering) and licensed under the GNU Affero General Public License v3.0; see `tnoodle/LICENSE`.
- 3D rendering uses [Three.js](https://threejs.org/) (MIT).
- The Rust solver core (cube engine, pattern databases, search, cost model, planner), timer logic and application code are original to this project.

No license is declared for CubeSolver's own source code (there is no root `LICENSE` file and no `license` field in `package.json` or the Cargo manifests). Third-party components keep their own licenses.
