# CubeSolver

A Windows desktop app for speedcubing: turn a 3×3 scramble into an efficient **pure CFOP** solve with a 3D walkthrough, per-move notes and stage stats, plus a WCA-style **timer**, searchable **algorithm library** with 3D follow-along, and a **Cross & F2L Trainer**.

The solver optimizes **estimated human execution time** (fingertricks, grip changes, rotations, pauses, recognition) instead of just move count.

## Install

Download **CubeSolver-win-Setup.exe** from the [GitHub Releases page](https://github.com/TheFatGamer123/CubeSolver/releases) and run it. It installs per-user without an admin prompt, and installed builds update themselves automatically through [Velopack](https://velopack.io/) (delta downloads where possible). For a no-install copy, download **CubeSolver-win-Portable.zip**, extract it, and run `CubeSolver.exe`.

Your data lives in `%APPDATA%\CubeSolver`: `library-progress.json`, `timer.json`, `trainerData.json`, `settings.json`, `preferences.json`, `ui-state.json`, `window-state.json` and `backgrounds/`. Updates and uninstalls leave it intact. Update diagnostics are written to `%APPDATA%\CubeSolver\updater.log` (rotated at 512 KB).

## Features

- **Solver** — Type a scramble or press **Generate** for an official WCA random-state scramble from [TNoodle](https://github.com/thewca/tnoodle) 1.3.0 (runs offline from a bundled jar and trimmed Java runtime). **Auto-best / White cross / Yellow cross** tabs compare plans. A stage timeline shows the move-by-move breakdown, alternatives, cost notes and a 3D cube walkthrough with move strip, scrubbing, speed control and keyboard shortcuts (`Space` play/pause, `←`/`→` step, `Home`/`End`, `R` reset view, `Esc` close dialogs).
- **Algorithm Library** — Search and filter F2L / OLL / PLL cases, mark cases learned, and open 3D follow-along. Hovering OLL/PLL cards shows a shared 3D preview (cursor tilt or static angle; respects reduced motion).
- **Timer** — Hold `Space` until the clock turns mint, release to start, press any key to stop. Includes WCA inspection with `+2`/DNF penalties, sessions, solve notes, trimmed averages (ao5/ao12/ao50/ao100), manual entry, audio alerts and hold delay.
- **Trainer** — Cross, Cross + 1 and F2L drills with exact optimal cross depth, blind ratings, 3D replay, case selector, stats and history. Shortcuts: `Space` inspect/hold/start/stop, `N` next scramble, `R` reveal/replay, `Ctrl+Z` undo rep, `Esc` cancel/close.
- **Settings & appearance** — Solver heuristics (TPS, search effort, 2-look OLL/PLL, cost model), themes and custom backgrounds, cube styles, reduced motion, timer/audio options, and manual update checks. Installed builds check GitHub Releases on launch and offer **Restart & Update** when ready.

## Build from source

Prerequisites: Node 24+, the Rust stable MSVC toolchain with the `wasm32-unknown-unknown` target, MSVC Build Tools + Windows SDK, WebView2 runtime, and .NET SDK 8+ with the Velopack CLI (`dotnet tool install -g vpk --version 1.3.39-g8d2844f`). Use PowerShell on Windows.

```powershell
npm ci
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown --manifest-path rust/Cargo.toml
npm run build
npm run pack:win
```

- `npm start` — build the frontend and run the Tauri desktop app from the repo.
- `npm run build` — bundle the UI + WASM into `dist/` (`node build.mjs --minify` for a minified build).
- `npm run build:dir` — minified frontend + Tauri release build, staged to `dist\tauri-unpacked\`.
- `npm run pack:win` — `build:dir` plus Velopack setup, portable ZIP, nupkg and feed output in `releases\`.
- Tests: `npm test` (all Node suites) and `cargo test --manifest-path src-tauri/Cargo.toml`.

### Releasing

1. Bump the version in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`.
2. Commit and push to `main`.
3. Tag and push the release:

   ```powershell
   git tag -a v0.8.0 -m "Release 0.8.0"
   git push origin v0.8.0
   ```

Pushing a `v*` tag runs `.github/workflows/release.yml`, which builds the WASM core and frontend, runs the Node and Rust tests, downloads the previous Velopack package for delta updates, packs with `scripts/pack-velopack.mjs`, and publishes the release to GitHub. Installed builds pick it up on their next launch.

## Project layout

| Path | What it is |
| --- | --- |
| `src-tauri/` | Rust desktop shell (Tauri v2): window setup, commands, paths, atomic JSON storage, `cubesolver-bg` background protocol, TNoodle Java worker, window state, Velopack updater and capabilities. |
| `src/app/` | Frontend entry (`main.js`), Tauri bridge (`tauri-bridge.js`), WASM loader (`wasm.js`), scramble prefetch cache, Three.js cube viewer, display/settings/library/tooltip modules and styles. |
| `src/features/timer/` | Timer view, pure state machine (`timerEngine.js`), audio alerts, modal components and styles. |
| `src/features/trainer/` | Cross / Cross + 1 / F2L trainer view, pure engine (`trainerEngine.js`) and styles. |
| `src/core/` | Durable storage helpers, preferences, customization, trainer data and cube state. |
| `src/cube/`, `src/algs/` | JS cube move tables, scramble generator and case/algorithm data. |
| `rust/src/` | Rust solver core compiled to WebAssembly: tables, search, cost model, planner and JSON output. |
| `index.html` | The UI page loaded by the desktop shell. |
| `build.mjs`, `scripts/` | Frontend bundling, Tauri staging, Velopack packing and icon generation. |
| `tnoodle/` | Official TNoodle 1.3.0 jar (GPLv3, see `tnoodle/LICENSE`), `ScrambleWorker` wrapper and trimmed Java runtime. |
| `test/`, `tools/` | Node test suites and algorithm/data helper generators. |
| `dist/`, `releases/` | Generated build output and Velopack release artifacts (ignored by git). |

## Data credits

Case data and algorithm usage weights come from [reco.nz](https://reco.nz/); F2L reference algorithms come from [Cubology](https://cubology.app/3x3/cfop/f2l/). The cube engine, pattern databases, search, cost model, planner and timer are original to this project. The solver, scramble generator and timer work offline; the only network access is the optional GitHub Releases update check.

## Known limitations

- Pure CFOP only: cross, four F2L pairs, OLL and PLL. No X-cross, freeFOP or Roux.
- The search is time-budgeted, so the same scramble can occasionally produce a slightly different move list between runs at default limits.
- Recognition and execution estimates are approximations; all knobs are exposed in Settings if the defaults do not match how you solve.
- Packaged for Windows x64 only.
