# CubeSolver

A Windows desktop app that turns a 3×3 scramble into an efficient **pure CFOP** solve and explains every move: a 3D walkthrough, per-move notes, stage stats, and the alternatives the planner considered. It optimizes **estimated human execution time** (fingertricks, grip changes, rotations, pauses, recognition) instead of move count. It also includes a WCA-style speedcubing **timer** with inspection, sessions, solve notes and trimmed averages, a searchable **algorithm library** with 3D follow-along, and a **Cross & F2L Trainer** with optimal cross scrambles, Cross + 1 pair planning, 41 F2L drills and blind-cross ratings.

## Run it

Download the latest **CubeSolver-win-Setup.exe** from the [GitHub Releases page](https://github.com/TheFatGamer123/CubeSolver/releases) and run it. It installs per-user without an admin prompt, and installed builds check GitHub Releases for updates automatically using [Velopack](https://velopack.io/) (fast delta downloads, no setup wizard on updates). If you are upgrading from an old NSIS build (`v0.2.x` or `v0.3.0`), run the new `CubeSolver-win-Setup.exe` once; your data in `%APPDATA%\CubeSolver` is kept.

For a no-install copy, download **CubeSolver-win-Portable.zip** from the same release, extract it, and run `CubeSolver.exe`. Locally built artifacts land in `releases\` (`CubeSolver-win-Setup.exe`, `CubeSolver-win-Portable.zip`, `CubeSolver-<version>-full.nupkg`, `releases.win.json`); the unpacked app folder is `dist\win-unpacked\`.

- Durable data lives in `%APPDATA%\CubeSolver`: `library-progress.json` (learned F2L/OLL/PLL cases and custom algorithms), `timer.json` (timer sessions, solves, notes and timer settings), `trainerData.json` (Cross, Cross + 1 and F2L trainer settings, reps, blind accuracy and per-case stats; kept separate from `timer.json`), `settings.json`, `preferences.json` (cube style, library preview and reduced motion), `ui-state.json` and `window-state.json`. Velopack installs the program under `%LocalAppData%\CubeSolver` (or the per-user location you pick at install time) and never stores app data there; updates and uninstalls leave `%APPDATA%\CubeSolver` intact. Loading is additive/schema-versioned so updating or uninstalling never resets progress. Older builds' localStorage data is migrated once on first launch.
- Update diagnostics are written to `%APPDATA%\CubeSolver\updater.log` (rotated at 512 KB).
- Develop from source with `npm start` (runs Electron against the repo; needs `npm install`).

## Using the app

- Type a scramble (supports wide turns, slice moves, cube rotations and `'` / `2` suffixes) or press **Generate** and **Solve**. **Generate** asks the official WCA scrambler, [TNoodle](https://github.com/thewca/tnoodle) 1.3.0, for a fresh random-state 3×3 scramble and solves it; it runs offline from a bundled jar and trimmed Java runtime (no Java install needed). The copy icon inside the scramble field copies the current scramble.
- **Auto-best / White cross / Yellow cross** tabs show the best solve for each cross choice. Auto picks the fastest estimated plan; the headline time is shown once above the timeline.
- **Solve timeline**: seven stage chips stay on one row with a sliding active indicator. Click a stage to inspect it; the detail panel fades and slides gently when you switch stage or plan. The breakdown below adapts to the stage: **Cross** keeps a move-by-move list with compact color-swatch piece chips, the cross-distance change (`5 → 4`) right-aligned in its own column, and grip / awkward-turn badges; **F2L** replaces the wordy list with a grouped algorithm (triggers in parentheses), concise `setup` / `pair` / `insert` sub-step labels and the effect badges for the pair; **OLL & PLL** drop the table entirely and show a short recognition note plus the algorithm as large move tokens grouped into triggers. **Click any row or move token** to jump the cube to that move; the active move token is filled in mint and completed moves dim as you step or play.
- **Move strip**: under the cube, a scrollable horizontal strip lists every move in the solve grouped by stage. The current move is underlined in mint and kept centred; click any move to jump to the cube position right after it.
- **Transport**: play/pause, jump to start, jump to end, scrub and speed (0.5×–4×). Turns glide smoothly and their duration scales with the speed setting; a double turn such as `R2` is one continuous 180° rotation, and the scrub bar moves with the animation as it plays. Step forward and backward with the `←` / `→` keys (the cube animates either way, and stepping back plays the inverse turn). `Space` plays/pauses, `Home` / `End` jump to start/end, `R` resets the camera view, `Esc` closes dialogs, and the move strip and scrub bar stay in sync with the cube animation throughout.
- **Plan summary** card shows the headline time and six key stats; expand **Time split & cost model** under it for the bar chart, legend and cost notes.
- **Viewer**: drag to orbit, scroll to zoom, double-click or press `R` to reset; the top-right buttons flip top ↔ bottom or reset the camera. The cube is a classic **stickered black-body** 3×3 with bright rounded stickers and matte black seams, lit by a camera-following rig with subtle per-face directional falloff so every orbit angle stays readable without bright glints in the seams. It opens in a speedcuber's three-quarter view from above-right so the top, front and right faces are visible, starting from the standard scramble orientation — white on top, green facing you. Yellow-cross solves stay white-up with green facing you. White-cross solves are turned 180° around the front-back axis so yellow is on top, green faces you, orange is on the right and the white cross is underneath — the standard speedcubing orientation used by OLL/PLL diagrams, so the displayed permutation and the standard algorithm text line up. The move labels, positions, slots and notes shown for the solve are conjugated to that view, so every displayed turn matches the face that visibly moves (for example `R2` turns the right face and algorithms read in standard right-handed notation). `R` / reset returns to the orientation for the active cross. The **Highlight active pieces** switch (top-left of the cube view) outlines the pieces the current step is about in mint and dims the rest of the cube; OLL and PLL also highlight the last-layer center (yellow for white cross, white for yellow cross). There is only this one switch. **Settings → Appearance → Cube style** switches every cube view - solver, follow-along, library previews, the Timer preview and the Trainer preview - between the stickered black-body cube and a stickerless colored-plastic cube.
- **LIBRARY →** on a stage opens the stored algorithms for that F2L / OLL / PLL case, with the algorithm used in this solve and the alternatives ordered by usage weight.
- **Algorithm Library**: the F2L / OLL / PLL tabs, search and All / Learned / To Learn filters sit on one toolbar row above a responsive card grid with enlarged isometric F2L icons and collapsible groups. A completed subgroup shows a checkmark on its learned counter, and learned OLL / PLL cases keep their green border and corner dot without recoloring the nickname. Hovering an OLL or PLL card pops out a shared 3D cube showing that case's setup: the grid tile stays flat while the popout follows the pointer and tilts toward it. Turn **3D hover preview on OLL / PLL** on or off and choose **Cursor tilt** or **Static 3/4 angle** under **Settings → Appearance**; the preview respects both the app's **Reduce motion** switch and Windows' reduced-motion setting. Click a card to open follow-along and mark it learned (saved immediately).
- **Timer**: open the **Timer** tab for a low-latency speedcubing timer. Hold `Space` (or press and hold the timer area) until the clock turns mint, release to start, and press any key or click the timer area to stop; `Esc` cancels a run. **Inspection** adds the WCA 15-second countdown with warnings at 8 s and 12 s, `+2` from 15-17 s and DNF after 17 s. **Hide time** shows `Solving...` while the clock runs. A small gear next to **Manual** opens **Audio alerts** (inspection beeps) and **Hold** (start delay, default 300 ms). Results appear in the **Last 6** strip and **Session stats** (single, ao5, ao12, ao50, ao100 and mean, each Now / Best) using WCA trimmed averages - the best and worst 5% are dropped (rounded up), a DNF counts as the worst result, and two or more DNFs in the dropped window make the average DNF. Click a solve for its scramble, editable note, `+2` / `DNF` / `Delete` and **Open in Solver**; the `+2` / `DNF` / `Delete` shortcuts in the control row and **All solves** stay hidden or muted until the session has a solve, and `Ctrl+Z` undoes the last penalty or delete. Sessions can be created, renamed and deleted from the session row above the stats, times can be typed under **Manual** (`12.34` or `1:05.21`), and the scramble preview expands to a full 3D viewer. Every solve and timer setting is saved to `timer.json`.
- **Trainer**: open the **Trainer** tab in the top bar for focused practice in three sub-tabs: **Cross**, **Cross + 1** and **F2L**. A slim config bar sits above the scramble, an optional 3D preview, the timer (it reuses the Timer hold delay, precision, state colors, inspection and audio settings) and a one-line hint. `Space` inspects / holds / starts / stops, `N` loads the next scramble, `R` reveals or replays, `Ctrl+Z` removes the last rep, `Esc` cancels inspection or closes the case selector, and `←` / `→` step through a 3D replay; shortcuts only act on the Trainer tab and are ignored while typing or when a dialog or Settings drawer is open. Solutions stay hidden until you stop the timer or press `R`.
  - **Cross**: WCA-valid scrambles matched to an exact optimal cross depth `1`–`8` or the presets Easy 2–4 / Medium 5–6 / Hard 7–8 / Any, with White, Yellow or Dual (White / Yellow) cross, a 2–3 scramble lookahead cache, and **Blind** mode (hides the 3D preview as soon as the timer starts and adds a one-click Clean / Paused / Missed rating plus blind accuracy). The reveal lists the top human-scored route and 2–3 alternatives with move count, cost and estimated time, **Play in 3D** and **Open in Solver**.
  - **Cross + 1**: reuses the Cross depth/color/lookahead/Blind options and tracks a pair — Auto (easiest, the solver's Pair 1), Random pair, or a specific FR/FL/BL/BR pair with a color badge — with an optional toggle that highlights only the pair and four cross edges. The reveal plans the cross moves, where the pair lands after the cross, the Pair 1 insert, the full plan, **Play in 3D** and **Open in Solver**.
  - **F2L**: drills the 41 Algorithm Library F2L cases with a **Cases** selector (All / Learned / To Learn / Weakest 5 filters, subgroup pills, per-case checkboxes and a clear warning at 0 active), Random / Weighted / Recap drill order with `x / y` progress, 3D preview / Scramble only / Both display, FR/FL/BR/BL/Random slot, random pre-AUF (`U`, `U'`, `U2`) and `y` rotation, White or Yellow cross, hidden case name until you stop (default on) and optional masking of non-target pieces. The reveal shows the case ID and name, active/recommended algorithm, pre-AUF and slot notes, per-case Best / Avg / Attempts, **Play in 3D** and **Open in Follow-Along**; **Mark as learned** syncs both ways with the Algorithm Library's `library-progress.json`.
  - Collapsible **Reveal**, **History** and **Breakdown** panels hold the spoiler-free solution, recent reps (click a row to inspect, delete, or rate a blind rep), per-mode stats (Best, ao5, ao12, Session avg, OK / +2 / DNF, blind accuracy or learned count), the Cross depth breakdown and a sortable 41-case F2L stats table with **Drill slowest 5**. Trainer settings, selected modes, filters, toggles, reps and case stats are saved to `trainerData.json` and restored on relaunch.
- **Settings**: the Settings gear stays in the top bar on every tab, while the scramble toolbar appears only on Solver. The drawer holds speed (TPS) and search effort presets, beam/search tuning, **2-look OLL / 2-look PLL** switches, recognition & lookahead model, execution cost model and appearance preferences. **Apply** stores them and, when you are on Solver, solves the current scramble again. The settings drawer and case-library dialog slide/fade in and out. **Settings → Updates** has a manual **Check for updates** button.
- **Auto-updates**: installed builds check GitHub Releases on launch with Velopack and download the smaller delta package when one is available. A dark in-app toast shows when an update is available, tracks download progress, and offers **Restart & Update** once ready; saves for learned cases, custom algorithms, timer sessions, settings and preferences are flushed before restarting. CubeSolver then shows “Applying update and restarting…”, hands off to the Velopack updater (which swaps the app folder after the process exits), and relaunches the new version. Offline or failed automatic checks stay quiet and are only noted in `updater.log`. Upgrading from an old NSIS build (`v0.2.x` / `v0.3.0`) requires running the Velopack `CubeSolver-win-Setup.exe` once; later updates install themselves.
- **Cross alternatives** and **Other solves found** list the alternatives behind the chosen plan; both start collapsed, and clicking their headers expands or collapses them (the state is remembered while you work).
- **Window chrome & finish**: the app uses a frameless dark title bar with the native minimize / maximize / close controls blended into it. Dragging empty header space moves the window; every control stays clickable. The interface is flat matte charcoal (`#0F1113`) with 1px dividers, one mint accent (`#3ECF8E`) and 150–220 ms ease-out transitions on hover, tabs, drawers and collapsible sections.
- **Tooltips**: native browser `title` popups are not used. A reusable dark tooltip (matching the charcoal, 1px border and 12px text) appears after a short hover or on keyboard focus, flips to stay inside the window and cube viewer, and never blocks clicks. Transport and camera buttons include their real shortcut as a muted badge (`Space`, `←`, `→`, `Home`, `End`, `R`). Tooltips hide immediately on click, scroll, Escape or when the cube is orbited.
- **Reduced motion**: when Windows has *Show animations* turned off (`prefers-reduced-motion`) or **Settings → Appearance → Reduce motion** is on, UI transitions/panel animations are skipped, cube turns snap to their final position instead of rotating, and the OLL/PLL hover popout stays still at a fixed 3/4 angle.

## How it works

1. **Cross**: candidates for white, yellow or both centers are searched (cost-aware IDA* with a cross pattern database), keeping several routes per color and scoring each by execution cost plus how well it sets up the first F2L pair (Cross+1, transition, ending grip).
2. **F2L**: beam search over pair choices, pair orders and solution routes. Each pair is solved by a cost-aware IDA* that uses the F2L algorithm database when the state matches a known case, and otherwise falls back to an intuitive extraction + insertion; solved pairs and the cross are protected. All four pair slots stay in the search so later pairs influence earlier choices.
3. **Last layer**: OLL solutions (standard algorithm table or 2-look: orient edges → orient corners) followed by PLL solutions (full PLL table or 2-look: permute corners → permute edges), each with its AUF, chosen from several algorithm options per case by estimated execution time plus recognition.
4. **Human time estimate**: `estimatedSec = moveCost / TPS + recognitionSec`.

### What the cost model is

- Every move has a base cost (triggers and favorites such as `R U R' U'` get a bonus; `F`, `B`, slices and wide turns cost more), a double-turn multiplier, and a transition cost depending on the hand/finger context left by the previous move.
- Grip changes, awkward turns, cube rotations and long one-handed runs add penalties; smooth trigger flow reduces cost. Per-stage stats count regrips, awkward moves, rotations, wide/slice moves and bonus events.
- Recognition time is added per stage (cross, F2L pair, OLL, PLL, and 2-look steps) and adjusted for case familiarity, hidden/back-or-bottom stickers, whether an AUF is needed, whether the next case is recognizable early, and how much of it can be overlapped with the previous moves' execution (lookahead). That overlap is why recognition for later stages is often reported as less than its raw value.

These are heuristics meant to rank solutions sensibly, **not** a guarantee of how a particular cuber would perform.

## Performance notes

Measured on this PC with the default settings:

| Item | Measured |
| --- | --- |
| Full search (10 candidate plans, standard OLL/PLL), 8 random 22-move test scrambles | 76–251 ms, average ~150 ms |
| Same with 2-look OLL + 2-look PLL | ~165–276 ms per scramble |
| TNoodle scramble (offline, bundled worker) | ~0.6 s for the first request at launch (JVM start-up), ~0.2 s for each later request |
| Solver response JSON | ~255 KB, parsed in 0.7–1.4 ms (in memory only, never written to disk) |
| Packaged app launch → first solved result on screen | ~1.6 s warm start (includes TNoodle start-up + scramble) |
| Packaged app footprint | ~436 MB unpacked folder (Velopack Setup EXE ~230 MB, Portable ZIP ~222 MB, full `.nupkg` ~222 MB; `resources/tnoodle` ~73.5 MB for the official jar + Java runtime) |
| Memory while in use | 4 processes, ~380 MB working set |

Where the time goes: the solver is Rust compiled to WebAssembly (461 KB), so solving is native-speed code, not JavaScript. JavaScript only runs the UI and Three.js (WebGL) cube, and JSON is used solely to pass the finished solve from Rust to the UI in memory. The heavy part of the package is Electron's Chromium runtime.

**Why Electron, and the leaner alternative:** Electron is the only desktop shell that builds on this machine as-is, and it guarantees the WebGL viewer behaves the same everywhere. A Tauri build (system WebView2 + the Rust core compiled natively) would shrink the folder to roughly 10–20 MB and start faster, and it would still use the same JS/WebGL UI. It could not be built here because Rust's native Windows target needs the MSVC linker/Windows SDK, and Visual Studio Build Tools are not installed. Installing them would be the first step if a smaller footprint matters enough.

## Building from source

Prerequisites: Node 24+ (tested on Node 26), Rust with the `wasm32-unknown-unknown` target, .NET SDK 8+ with the Velopack CLI installed (`dotnet tool install -g vpk --version 1.3.39-g8d2844f`), PowerShell (Windows).

```powershell
# 0. install JS dependencies exactly as locked
npm ci

# 1. (only after changing Rust code) compile the solver core
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown --manifest-path rust/Cargo.toml

# 2. bundle frontend + embed the WASM as base64
npm run build

# 3. build the unpacked app in dist\win-unpacked and Velopack packages in releases\
npm run pack:win
```

`npm run build:dir` bundles the frontend and runs `electron-builder --win --dir --publish never` to produce `dist\win-unpacked\CubeSolver.exe` (no signing, no NSIS/portable targets). `npm run pack:win` then invokes `vpk pack` through `scripts/pack-velopack.mjs` and writes `releases\CubeSolver-win-Setup.exe`, `releases\CubeSolver-win-Portable.zip`, `releases\CubeSolver-<version>-full.nupkg`, `releases\CubeSolver-<version>-delta.nupkg` (when an earlier full package is present in `releases\`), `releases\releases.win.json`, `releases\assets.win.json` and the legacy `releases\RELEASES`. If `vpk` is not on `PATH`, set `VPK_BIN` to its full path. The Velopack native binaries are unpacked outside `app.asar` (`resources\app.asar.unpacked\node_modules\velopack\`).

### Releasing an update

1. Bump `"version"` in `package.json` and refresh `package-lock.json` (`npm install --package-lock-only`).
2. Commit the change and push to `main`.
3. Create and push an annotated matching tag, for example `v0.4.1`:

   ```powershell
   git tag -a v0.4.1 -m "Release 0.4.1"
   git push origin v0.4.1
   ```

Pushing a `v*` tag runs `.github/workflows/release.yml` on `windows-latest`. The workflow installs Node 24 and the Velopack CLI, builds the Rust WASM target, runs `npm ci` / `npm run build` / the Node test suites, looks for the newest published GitHub release with Velopack feed assets and runs `vpk download github` into `releases\` so the new release gets a delta package (on the first Velopack release there is no previous feed, so this step is skipped gracefully), builds with `npm run build:dir`, packs with `vpk pack --releaseNotes release-notes.md` via `scripts/pack-velopack.mjs`, and uploads with `vpk upload github --publish` using `GH_TOKEN=${{ secrets.GITHUB_TOKEN }}` (`contents: write`). Release notes tell users upgrading from old NSIS builds to run `CubeSolver-win-Setup.exe` once. The old electron-builder `latest.yml`, `.blockmap` and NSIS Setup/Portable EXE naming are no longer produced; installed Velopack builds pick up the published release on their next launch.

To publish from this PC instead, build with `npm run pack:win`, then run `vpk upload github --outputDir releases --channel win --repoUrl https://github.com/TheFatGamer123/CubeSolver --token <token> --publish --tag v<version> --releaseName <version>`. Prefer the tag workflow so deltas and release notes are built consistently.

Other scripts:

- `npm start` — run the desktop app from the repo without packaging.
- `npm run icon` — regenerate `electron/assets/icon.ico` and `icon.png` (`scripts/make-icon.mjs`, no image tools needed).
- `npm run build` — bundle UI + WASM into `dist/` (unminified; `node build.mjs --minify` for minified).
- `npm run build:dir` — minified frontend bundle + unpacked Windows app folder in `dist\win-unpacked\`.
- `npm run pack:win` — `build:dir` plus Velopack setup/portable/nupkg/feed output in `releases\`.
- `npm run package` — legacy `@electron/packager` folder build (`scripts/package.mjs`) kept for old unpacked-folder workflows; it also packages Velopack and its native module. `npm run pack:win` is the supported release build.
- Tests:
  - `node --test test/*.test.mjs` - run every Node test suite (`engine`, `display`, `library`, `model`, `playback`, `preferences`, `persistence`, `timer`, `trainer`, `trainerData`, `background`, `customization`, `format`).
  - `npm test` - engine geometry/move tables only.
  - `node test/playback.test.mjs` - manual hold/step pacing, boundary beat, click-to-jump plans and double-turn animation direction.
  - `node test/preferences.test.mjs` - preview/reduced-motion/cube-style preferences, migration and hydration guards.
  - `node test/persistence.test.mjs` - atomic userData stores, malformed-JSON `.bak` quarantine, legacy migration, packaging config and workflow checks.
  - `node test/timer.test.mjs` - timer state machine, inspection penalties, formatting, manual parsing, WCA averages, timer-store sanitising and browser/IPC persistence fallbacks.
  - Legacy/manual helpers remain in `test/` (`test-basic.mjs`, `validate.mjs`, `test-random.mjs`).

## Project layout

| Path | What it is |
| --- | --- |
| `electron/main.cjs` | Desktop shell: Velopack startup hook and update manager, frameless window with integrated title-bar controls, icon, single-instance lock, window state, external links to browser, context menu, shortcut blocking in packaged builds, TNoodle and durable-storage IPC. |
| `electron/preload.cjs` | Sandboxed preload bridge exposing TNoodle scramble requests, timer/settings/library/trainer store load/save calls and updater status/check/restart methods. |
| `electron/storage.cjs` | Atomic, size-capped JSON stores under `app.getPath('userData')`, including `timer.json`, `trainerData.json` and legacy migration. |
| `electron/scramble-service.cjs` | Runs the bundled TNoodle jar in a persistent Java worker and serves scramble requests. |
| `electron/assets/` | Generated app icon (`icon.ico`, `icon.png`). |
| `tnoodle/` | Official TNoodle 1.3.0 jar (GPLv3, see `tnoodle/LICENSE`), the tiny `ScrambleWorker` wrapper and a trimmed Java runtime created with `jlink --add-modules java.base,java.logging`; copied to `resources/tnoodle` when packaged. |
| `scripts/package.mjs` | Legacy Windows x64 app folder build with `@electron/packager` (app packed into `resources/app.asar`, Velopack native module unpacked, TNoodle in `resources/tnoodle`; unused locales removed). |
| `scripts/pack-velopack.mjs` | Runs `vpk pack` on `dist/win-unpacked` to build the Velopack Setup EXE, portable ZIP, nupkg packages and feed files in `releases/`. |
| `scripts/make-icon.mjs` | Generates the icon files. |
| `index.html` | The UI page loaded by the desktop shell. Opened bare in a browser it can still solve typed scrambles, but **Generate** needs the desktop bridge. |
| `src/app/` | Frontend: `main.js` (controller, rendering, playback), `three-cube.js` (Three.js viewer, animations, highlighting, orbit), `display.js` (display-frame orientation and notation conjugation), `settings.js` (defaults, presets, drawer, request builder), `library.js` (case library dialogs), `tooltip.js` (custom tooltip portal), `model.js`, `wasm.js`, `format.js`, `styles.css`. |
| `src/features/timer/` | Speedcubing timer: `TimerView.js`, pure `timerEngine.js` (state machine, inspection, formatting, WCA averages), session controls, stats, history, solve-detail modal, audio alerts and `timer.css`. |
| `src/features/trainer/` | Cross & F2L Trainer: `TrainerView.js` (config bar, focal timer/scramble/3D preview, blind rating, replay, reveal, case selector, history/stats panels, shortcuts), pure `trainerEngine.js` (cross scramble generation and analysis, Cross + 1 pair planning, F2L drill builder, selector, stats, replay states, F2L case table), and `trainer.css`. |
| `src/core/storage.js` | Renderer-side durable storage helpers, timer-store sanitising, legacy migration and browser localStorage fallbacks. |
| `src/core/trainerData.js` | Trainer store (`trainerData.json`): schema-versioned defaults, additive settings merge, rep/case-stat sanitising, F2L case-stat computation and atomic save/flush helpers. |
| `src/features/trainer/` | Cross & F2L Trainer: `TrainerView.js` (views, CubeView preview, timer, replay, selector), pure `trainerEngine.js` (optimal cross scramble generation, human-scored cross routes, Cross + 1 planning, F2L drills, stats and sorting) and `trainer.css`. |
| `src/core/trainerData.js` | Trainer-store defaults, additive/migrating sanitisers, per-case F2L stats and atomic `trainerData.json` load/save through the existing storage IPC. |
| `src/cube/engine.js`, `src/algs/data.js` | JS cube move tables, scramble generator, and the OLL/PLL/F2L case + algorithm data used by the UI and tests. |
| `rust/src/` | Solver core: `cube.rs`, `moves_gen.rs`, `tables.rs` (F2L cases, OLL/PLL tables, pattern databases), `search.rs` (beam search, cost-aware IDA*, PDBs), `cost.rs` (execution cost model), `config.rs` (defaults), `planner.rs` (stage planning, recognition/overlap, notes, alternatives, JSON output), `json.rs`, `lib.rs` (C ABI for WASM), `algs_gen.rs`. |
| `build.mjs` | Bundles the frontend with esbuild (classic IIFE) and embeds the WASM binary as base64. |
| `dist/` | Generated frontend bundle (`app.js`, `app.css`) and unpacked Windows app folder (`dist/win-unpacked/`). |
| `releases/` | Generated Velopack release artifacts (Setup EXE, portable ZIP, `.nupkg`, feed JSON); ignored by git. |
| `test/` | Node test harness that loads the compiled WASM, plus engine/model/random tests. |
| `tools/` | Helper generators for algorithm tables/data. |

## Data credits

Case data and algorithm usage weights come from [reco.nz](https://reco.nz/); F2L reference algorithms come from [Cubology](https://cubology.app/3x3/cfop/f2l/). The cube engine, pattern databases, search, cost model, planner and timer are original to this project. The solver, scramble generator and timer work offline; the only network access is the optional GitHub Releases update check.

## Known limitations

- Pure CFOP only: cross, four F2L pairs, OLL, PLL. No X-cross, freeFOP or Roux.
- The search is time-budgeted, so the same scramble can occasionally produce a slightly different move list between runs at default limits.
- Recognition and execution estimates are approximations; all knobs are exposed in Settings if the defaults do not match how you solve.
- Packaged for Windows x64 only.
