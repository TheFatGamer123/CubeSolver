// CubeSolver frontend — wires the Rust/WASM solver to the 3D cube viewer,
// step player, stage explanations, case library, plans and settings.
import { initTauriShell, isTauriRuntime, toggleTauriFullscreen } from './tauri-bridge.js';
import './styles.css';
import { loadCore } from './wasm.js';
import { createScramblePrefetcher } from './scramblePrefetch.js';
import { CubeView } from './three-cube.js';
import { highlightKeysForStage as stageHighlightKeys, stageActiveMoveIndex } from './model.js';
import {
  displayAlgText, displayFaceCode, displayMove, displayMoveList, displaySlot, displayText,
} from './display.js';
import { FACE_ORDER, invertMove } from '../cube/engine.js';
import { generateScramble } from '../core/cubeState.js';
import { formatSolutionMoves, formatSolutionSummary } from './solutionCopy.js';
import { esc, fmtSec, fmtNum, nextPaint, getPath } from './format.js';
import {
  buildRequest, loadSettings, saveSettings, loadUi, saveUi, uiSpeedWasStored,
  defaultSettings, defaultUiState, renderSettingsForm, renderSettingsPanel, readSettingsForm,
  readPreferencesForm, readCustomizationForm, applyPresetToForm, detectPreset, flushSettings, flushUi,
  applySettingsSearch, SETTINGS_TABS, cubePreviewModel, timerPreviewModel, backgroundAdjustHint,
} from './settings.js';
import {
  loadPreferences, savePreferences, defaultPreferences, sanitizePreferences, flushPreferences,
} from '../core/preferences.js';
import {
  defaultCustomization, defaultBackground, sanitizeCustomization, applyCustomization as applyCustomizationDom,
  accentColor, cubeAppearanceFor, highlightColorFor, buildThemePresetExport, parseThemePresetImport,
  backgroundUrl, BACKGROUND_EXTENSIONS, WCA_PALETTE, PALETTE_PRESETS, FACE_KEYS, normalizeHex,
  refreshBackgroundContrast,
} from '../core/customization.js';
import { caseDisplay, renderCaseModal } from './library.js';
import { createTooltips } from './tooltip.js';
import { AlgorithmsView } from '../features/algorithms/AlgorithmsView.js';
import { TimerView } from '../features/timer/TimerView.js';
import { TrainerView } from '../features/trainer/TrainerView.js';
import {
  HOLD_BOUNDARY_BEAT_MS, HOLD_ENGAGE_DELAY_MS, MAX_QUEUED_STEPS, holdDurationFor,
  singleStepDurationFor, replayStepDurationFor, replayBeatMs,
  jumpSingleDurationFor, jumpSkipFinalDurationFor, planJump,
} from '../components/playbackTiming.js';

const SOLVED_FACELETS = FACE_ORDER.map((f) => f.repeat(9)).join('');
const TONE_BY_TYPE = { cross: 'cross', f2l: 'f2l', oll: 'oll', pll: 'pll' };
const GROUP_META = [
  { type: 'cross', key: 'cross', label: 'Cross', hex: '#3ECF8E' },
  { type: 'f2l', key: 'f2l', label: 'F2L', hex: '#3ECF8E' },
  { type: 'oll', key: 'oll', label: 'OLL', hex: '#3ECF8E' },
  { type: 'pll', key: 'pll', label: 'PLL', hex: '#3ECF8E' },
];
const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
};

const $ = (id) => document.getElementById(id);
const els = {
  form: $('scramble-form'), input: $('scramble-input'), btnGenerate: $('btn-generate'), btnSolve: $('btn-solve'),
  btnSettings: $('btn-settings'), btnCopyScramble: $('btn-copy-scramble'),
  cubeMount: $('cube-mount'), crossBadge: $('cross-badge'), highlightPill: $('highlight-pill'),
  btnResetView: $('btn-reset-view'), btnFlipView: $('btn-flip-view'),
  currentMove: $('current-move'),
  moveStrip: $('move-strip'),
  btnStart: $('btn-start'), btnPrev: $('btn-prev'), btnPlay: $('btn-play'), btnNext: $('btn-next'), btnEnd: $('btn-end'),
  scrub: $('scrub'), moveCounter: $('move-counter'), speedSelect: $('speed-select'),
  summaryCard: $('summary-card'),
  errorBox: $('error-box'), solvingBox: $('solving-box'),
  tabs: $('cross-tabs'), timeline: $('timeline'), timelineMeta: $('timeline-meta'),
  stageDetail: $('stage-detail'), crossOptionsCard: $('cross-options-card'), plansCard: $('plans-card'),
  settingsDrawer: $('settings-drawer'), drawerBackdrop: $('drawer-backdrop'), settingsForm: $('settings-form'),
  btnSettingsClose: $('btn-settings-close'), btnSettingsCancel: $('btn-settings-cancel'),
  btnSettingsReset: $('btn-settings-reset'), btnSettingsApply: $('btn-settings-apply'),
  settingsTabs: $('settings-tabs'),
  settingsTabThumb: document.querySelector('#settings-tabs .settings-tab-thumb'),
  settingsTabButtons: [...document.querySelectorAll('#settings-tabs [data-settings-tab]')],
  settingsSearch: $('settings-search'), btnSettingsSearchClear: $('btn-settings-search-clear'),
  settingsSearchEmpty: $('settings-search-empty'),
  settingsSearchCount: document.querySelector('#settings-foot-search [data-search-count]'),
  settingsFootSearch: $('settings-foot-search'), btnSettingsSearchReset: $('btn-settings-search-reset'),
  btnSettingsSearchDone: $('btn-settings-search-done'),
  settingsFootSolver: $('settings-foot-solver'), settingsFootLive: $('settings-foot-live'),
  settingsSolverDirty: $('settings-solver-dirty'), btnSettingsReviewSolver: $('btn-settings-review-solver'),
  settingsTabSolver: $('settings-tab-solver'),
  btnSettingsTabReset: $('btn-settings-tab-reset'), btnSettingsDone: $('btn-settings-done'),
  modal: $('modal'), modalBackdrop: $('modal-backdrop'),
  btnHelp: $('btn-help'), helpBackdrop: $('help-backdrop'), helpModal: $('help-modal'),
  modeTabs: $('mode-tabs'), solverView: $('solver-view'), algorithmsView: $('algorithms-view'), timerView: $('timer-view'), trainerView: $('trainer-view'),
  modeButtons: [...document.querySelectorAll('#mode-tabs [data-mode]')],
  updateToast: $('update-toast'),
  updateTitle: document.querySelector('#update-toast [data-update-title]'),
  updateText: document.querySelector('#update-toast [data-update-text]'),
  updateTrack: document.querySelector('#update-toast [data-update-track]'),
  updateFill: document.querySelector('#update-toast [data-update-fill]'),
  updateInstall: document.querySelector('#update-toast [data-update-install]'),
  updateLater: document.querySelector('#update-toast [data-update-later]'),
  updateClose: document.querySelector('#update-toast [data-update-dismiss]'),
};

const state = {
  settings: defaultSettings(),
  preferences: defaultPreferences(),
  customization: defaultCustomization(),
  settingsTab: 'solver',
  settingsSearch: '',
  appVersion: '',
  update: { state: 'idle', version: '', percent: 0, message: '' },
  updatePackaged: null,
  updateDismissed: false,
  restartingUpdate: false,
  manualUpdateCheck: false,
  result: null,
  resultEpoch: 0,
  selection: null, // { type:'tab', tab:'auto'|'white'|'yellow' } | { type:'plan', index }
  moveIndex: 0,
  selectedStage: 0,
  playing: false,
  speed: 1,
  highlight: true,
  solving: false,
  generating: false,
  error: null,
  renderedStageKey: null,
};

let cubeView = null;
let tooltips = null;
let algorithmsView = null;
let timerView = null;
let trainerView = null;
let pendingTimerScramble = null;
let pendingTimerSolveTimer = 0;
let playbackToken = 0;
let animTarget = null; // move index an in-flight animation lands on
let animLandingStage = null; // stage to focus when that in-flight turn lands
let animFromDiscreteStep = false; // in-flight turn is a deliberate single step
// Authoritative landed step index. Keyboard handlers, wrap checks and
// animation completion all use this ref; state.moveIndex mirrors it for the
// render functions via setMoveIndex().
const currentStepRef = { value: 0 };
let jumpJob = null; // pending click-to-jump { target, stageIdx }
let heldDirectionRef = 0; // -1 | 0 | 1 arrow key currently held
const queuedSteps = []; // discrete non-repeat step requests { dir, brisk }
let holdAfterWrap = false;
let beatWait = null;
let heldSince = 0; // performance.now() of the current arrow press
let holdWait = null;
let driverToken = null; // playbackToken of the active sequential driver
let copyResetTimer = 0;
let drawerTimer = 0;
let modalTimer = 0;
let helpTimer = 0;
let helpReturnFocus = null;
let helpInerted = [];
let moveStripKey = null;
const panels = { cross: false, plans: false };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function setMoveIndex(value) {
  const n = Math.round(Number(value) || 0);
  currentStepRef.value = n;
  state.moveIndex = n;
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const toneOf = (stage) => (stage && TONE_BY_TYPE[stage.type]) || 'cross';
// A stage with no moves (or labelled Skip) is free: never bill it for solver
// recognition time (PLL skips would otherwise show 0.01s).
const isSkipStage = (stage) => Boolean(stage)
  && ((Number(stage.moveCount) || 0) === 0 || /skip/i.test(stage.label || '') || stage.caseId === 'Skip');
function stageTimes(stage) {
  if (!stage || isSkipStage(stage)) return { exec: 0, recog: 0, total: 0 };
  const exec = Number(stage.execSec) || 0;
  const recog = Number(stage.recognitionSec) || 0;
  return { exec, recog, total: exec + recog };
}
const prefersReducedMotion = () =>
  Boolean(state.preferences && state.preferences.reduceMotion)
  || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Push the cube palette/finish/highlight and timer styling to every view. */
function applyCubeAppearance({ speedFromCustomization = false } = {}) {
  const appearance = cubeAppearanceFor(state.customization);
  try { cubeView?.applyCubeCustomization?.(appearance, appearance.accentColor); } catch (err) { console.warn('Cube appearance update failed:', err); }
  algorithmsView?.setAppearance?.(state.customization, appearance.accentColor);
  timerView?.setAppearance?.(state.customization, appearance.accentColor);
  trainerView?.setAppearance?.(state.customization, appearance.accentColor);
  if (speedFromCustomization) {
    const speed = Number(appearance.playbackSpeed);
    if (Number.isFinite(speed) && speed > 0) {
      state.speed = speed;
      if (els.speedSelect && [...els.speedSelect.options].some((o) => Number(o.value) === speed)) {
        els.speedSelect.value = String(speed);
      }
      saveUi({ speed });
    }
  }
}

/** Keep the app-wide reduced-motion class, theme and views in sync. */
function applyPreferences(next, { persist = false } = {}) {
  const clean = sanitizePreferences(next);
  state.preferences = clean;
  document.documentElement.classList.toggle('reduce-motion', clean.reduceMotion);
  applyCustomizationDom(document.documentElement, state.customization, clean);
  try { cubeView?.setCubeStyle?.(clean.cubeStyle); } catch (err) { console.warn('Cube style update failed:', err); }
  algorithmsView?.setPreferences?.(clean);
  timerView?.setPreferences?.(clean);
  trainerView?.setPreferences?.(clean);
  if (persist) {
    savePreferences(clean).then((res) => {
      if (res && res.ok === false) console.warn('Preferences were not saved:', res.error);
    });
  }
}

let pendingCustomizationSave = false;

/** Apply a customization change live and persist it inside settings.json. */
function setCustomization(next, { persist = true, prev = state.customization } = {}) {
  const clean = sanitizeCustomization(next);
  const prevImage = prev && prev.background ? prev.background.image : '';
  const speedChanged = Boolean(prev && prev.cube && prev.cube.playbackSpeed !== clean.cube.playbackSpeed);
  state.customization = clean;
  state.settings = { ...state.settings, customization: clean };
  applyCustomizationDom(document.documentElement, clean, state.preferences);
  applyCubeAppearance({ speedFromCustomization: speedChanged });
  if (activePlan() && cubeView && typeof cubeView.setHighlight === 'function') {
    try { cubeView.setHighlight(currentHighlightKeys()); } catch (err) { /* ignore */ }
  }
  // Replaced images are swapped by the main process; a cleared image is deleted here.
  if (prevImage && prevImage !== clean.background.image && !clean.background.image) {
    try {
      const p = window.cubesolver?.removeBackground?.(prevImage);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) { /* ignore */ }
  }
  if (persist) {
    pendingCustomizationSave = false;
    saveSettings(state.settings).then((res) => {
      if (res && res.ok === false) console.warn('Customization was not saved:', res.error);
    });
  } else {
    pendingCustomizationSave = true;
  }
  return clean;
}

function persistPendingCustomization() {
  if (!pendingCustomizationSave) return;
  pendingCustomizationSave = false;
  saveSettings(state.settings).then((res) => {
    if (res && res.ok === false) console.warn('Customization was not saved:', res.error);
  });
}

// ---------------------------------------------------------------------------
// Auto-update UI (renderer side; the updater itself only runs when packaged)
// ---------------------------------------------------------------------------
function devBuildUpdateLabel() {
  // The Installed version line directly below already says "development build".
  return 'Update checks run in the installed app.';
}

function updateStatusLabel(status = state.update) {
  switch (status.state) {
    case 'checking':
      return 'Checking for updates…';
    case 'available':
      return `Update${status.version ? ` v${status.version}` : ''} found. Downloading in the background…`;
    case 'downloading':
      return `Downloading update${status.version ? ` v${status.version}` : ''}… ${Math.round(status.percent || 0)}%`;
    case 'downloaded':
      return `Update${status.version ? ` v${status.version}` : ''} is ready. Restart to install it.`;
    case 'applying':
      return 'Applying update and restarting…';
    case 'not-available':
      if (state.updatePackaged === false) return devBuildUpdateLabel();
      // The Installed version line directly below already shows the version.
      return "You're up to date.";
    case 'error':
      return status.errorWasManual ? "Couldn't check for updates. Make sure you’re connected to the internet." : 'Updates are checked automatically on launch.';
    case 'unavailable':
      return state.updatePackaged === false
        ? devBuildUpdateLabel()
        : 'Updates are only available in the installed desktop app.';
    default:
      return state.updatePackaged === false
        ? devBuildUpdateLabel()
        : 'Updates are checked automatically on launch.';
  }
}

function renderUpdateToast() {
  const toast = els.updateToast;
  if (!toast) return;
  const u = state.update;
  const applying = u.state === 'applying';
  const eligible = u.state === 'available' || u.state === 'downloading' || u.state === 'downloaded' || applying;
  if (!eligible || (state.updateDismissed && u.state !== 'downloaded' && !applying)) {
    toast.hidden = true;
    return;
  }
  if (u.state === 'downloaded' || applying) state.updateDismissed = false;
  const pct = Math.max(0, Math.min(100, Number(u.percent) || 0));
  const versionLabel = u.version ? `CubeSolver v${u.version}` : 'A new version of CubeSolver';
  if (els.updateTitle) {
    els.updateTitle.textContent = applying ? 'Applying update'
      : u.state === 'downloaded' ? 'Update ready'
        : u.state === 'downloading' ? 'Downloading update' : 'Update available';
  }
  if (els.updateText) {
    els.updateText.textContent = applying ? 'Applying update and restarting…'
      : u.state === 'downloaded'
        ? `${versionLabel} is ready to install. Restart to finish updating.`
        : u.state === 'downloading'
          ? `${versionLabel} is downloading in the background — ${Math.round(pct)}%.`
          : `${versionLabel} is available. It will download in the background.`;
  }
  if (els.updateTrack) {
    els.updateTrack.hidden = u.state === 'available';
    els.updateTrack.setAttribute('aria-hidden', 'true');
  }
  if (els.updateFill) els.updateFill.style.width = `${u.state === 'downloaded' || applying ? 100 : pct}%`;
  if (els.updateInstall) {
    els.updateInstall.hidden = u.state !== 'downloaded';
    if (u.state === 'downloaded' && !state.restartingUpdate) {
      els.updateInstall.disabled = false;
      els.updateInstall.textContent = 'Restart & Update';
    }
  }
  if (els.updateLater) els.updateLater.disabled = applying;
  if (els.updateClose) els.updateClose.disabled = applying;
  toast.hidden = false;
}

function syncUpdateUi() {
  renderUpdateToast();
  const btn = els.settingsForm?.querySelector('[data-action="check-updates"]');
  const statusEl = els.settingsForm?.querySelector('[data-update-status]');
  if (btn) {
    btn.disabled = state.update.state === 'checking';
    btn.textContent = state.update.state === 'checking' ? 'Checking…' : 'Check for updates';
  }
  if (statusEl) {
    statusEl.textContent = updateStatusLabel();
    statusEl.classList.toggle('is-ok', state.update.state === 'not-available' && state.updatePackaged !== false);
    statusEl.classList.toggle('is-error', state.update.state === 'error' && Boolean(state.update.errorWasManual));
  }
  const versionEl = els.settingsForm?.querySelector('[data-app-version]');
  if (versionEl) {
    versionEl.textContent = state.appVersion
      ? `Installed version: v${state.appVersion}`
      : 'Installed version: development build';
  }
}

function applyUpdateStatus(status) {
  if (!status || typeof status !== 'object') return;
  const nextState = typeof status.state === 'string' ? status.state : 'idle';
  const percent = Number(status.percent);
  const wasManual = state.manualUpdateCheck;
  state.update = {
    state: nextState,
    version: typeof status.version === 'string' ? status.version : '',
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
    message: typeof status.message === 'string' ? status.message : '',
    errorWasManual: nextState === 'error' && wasManual,
  };
  if (nextState === 'downloaded') state.updateDismissed = false;
  if (['available', 'downloading', 'downloaded', 'not-available', 'error', 'unavailable'].includes(nextState)) {
    state.manualUpdateCheck = false;
  }
  // Offline/network errors stay quiet: no toast, just a short settings hint.
  syncUpdateUi();
}

function dismissUpdateToast() {
  state.updateDismissed = true;
  if (els.updateToast) els.updateToast.hidden = true;
}

async function flushAllSaves() {
  const jobs = [flushPreferences(), flushSettings(), flushUi()];
  if (algorithmsView && typeof algorithmsView.flush === 'function') jobs.push(algorithmsView.flush());
  if (timerView && typeof timerView.flush === 'function') jobs.push(timerView.flush());
  if (trainerView && typeof trainerView.flush === 'function') jobs.push(trainerView.flush());
  try { await Promise.allSettled(jobs); } catch { /* each queue handles its own errors */ }
  try { await window.cubesolver?.flushStorage?.(); } catch (err) { console.warn('Storage flush failed:', err); }
}

async function restartAndInstallUpdate() {
  if (state.restartingUpdate) return;
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.restartAndInstall !== 'function') return;
  state.restartingUpdate = true;
  if (els.updateInstall) {
    els.updateInstall.disabled = true;
    els.updateInstall.textContent = 'Applying update…';
  }
  // Let the brief applying label paint before the stores are flushed.
  await nextPaint();
  await flushAllSaves();
  try {
    const res = await bridge.restartAndInstall();
    if (!res || res.ok === false) throw new Error(res?.error || 'Update restart is unavailable.');
  } catch (err) {
    console.warn('Could not restart for update:', err);
    state.restartingUpdate = false;
    if (els.updateInstall) {
      els.updateInstall.disabled = false;
      els.updateInstall.textContent = 'Restart & Update';
    }
    if (state.update.state === 'applying') {
      applyUpdateStatus({
        state: 'error', version: state.update.version, percent: 100, message: err?.message || String(err),
      });
    }
  }
}

async function checkForUpdatesManually() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.checkForUpdates !== 'function') {
    state.update = { state: 'unavailable', version: '', percent: 0, message: '' };
    state.updatePackaged = false;
    syncUpdateUi();
    return;
  }
  state.manualUpdateCheck = true;
  state.update = { ...state.update, state: 'checking', message: '', errorWasManual: false };
  syncUpdateUi();
  // Keep "Checking for updates." readable even when the backend answers
  // immediately (development builds report unavailable right away).
  const minWait = new Promise((resolve) => setTimeout(resolve, 450));
  const [res] = await Promise.all([
    Promise.resolve()
      .then(() => bridge.checkForUpdates())
      .catch((err) => ({ ok: false, error: err?.message || String(err) })),
    minWait,
  ]);
  if (!res || res.ok === false) {
    state.manualUpdateCheck = false;
    if (res && res.unavailable) {
      state.updatePackaged = false;
      state.update = { state: 'unavailable', version: '', percent: 0, message: '', errorWasManual: false };
    } else {
      state.update = { state: 'error', version: '', percent: 0, message: res && res.error ? res.error : 'Update check failed.', errorWasManual: true };
    }
    syncUpdateUi();
    return;
  }
  // Status events normally arrive while the check runs. If the event was
  // missed (or the backend returned early), pull the current snapshot so the
  // button never stays stuck on "Checking.".
  if (state.update.state === 'checking' && typeof bridge.getUpdateState === 'function') {
    try {
      const snapshot = await bridge.getUpdateState();
      if (snapshot && snapshot.ok) {
        if (snapshot.packaged === false) state.updatePackaged = false;
        else if (snapshot.packaged === true) state.updatePackaged = true;
        if (typeof snapshot.version === 'string' && snapshot.version) state.appVersion = snapshot.version;
        if (snapshot.state && typeof snapshot.state === 'object') {
          const nextState = typeof snapshot.state.state === 'string' ? snapshot.state.state : 'idle';
          if (nextState !== 'checking' && nextState !== 'idle') {
            applyUpdateStatus(snapshot.state);
            return;
          }
          state.manualUpdateCheck = false;
          state.update = {
            state: nextState,
            version: typeof snapshot.state.version === 'string' ? snapshot.state.version : '',
            percent: 0,
            message: '',
            errorWasManual: false,
          };
        }
      }
    } catch (err) {
      console.warn('Could not read update state:', err);
    }
  }
  if (state.update.state === 'checking') {
    state.manualUpdateCheck = false;
    state.update = { state: 'error', version: '', percent: 0, message: 'Update check did not return a result.', errorWasManual: true };
  }
  syncUpdateUi();
}

function bindUpdateUi() {
  els.updateInstall?.addEventListener('click', restartAndInstallUpdate);
  els.updateLater?.addEventListener('click', dismissUpdateToast);
  els.updateClose?.addEventListener('click', dismissUpdateToast);
}

async function initUpdateUi() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.getUpdateState !== 'function') {
    state.updatePackaged = false;
    syncUpdateUi();
    return;
  }
  if (typeof bridge.onUpdateStatus === 'function') bridge.onUpdateStatus((status) => applyUpdateStatus(status));
  try {
    const res = await bridge.getUpdateState();
    if (res && res.ok) {
      if (res.packaged === false) state.updatePackaged = false;
      else if (res.packaged === true) state.updatePackaged = true;
      if (typeof res.version === 'string' && res.version) state.appVersion = res.version;
      if (res.state) applyUpdateStatus(res.state);
    }
  } catch (err) {
    console.warn('Could not read update state:', err);
  }
  syncUpdateUi();
}

const scramblePrefetcher = createScramblePrefetcher();

async function requestTnoodleScramble() {
  return scramblePrefetcher.next();
}

function scheduleSolverWarmup() {
  const run = () => {
    loadCore()
      .then((core) => {
        try { core.warm?.(); } catch (err) { console.warn('Solver warm-up failed:', err); }
      })
      .catch(() => { /* loadCore errors surface on the first real solve */ });
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    setTimeout(run, 350);
  }
}

function eventMap(plan) {
  const map = new Map();
  for (const e of plan.events || []) map.set(e.index, e);
  return map;
}

function eventPill(ev) {
  if (!ev) return '';
  const reason = String(ev.reason || '');
  const amount = Number(ev.amount);
  const hasAmount = Number.isFinite(amount);
  let cls = 'ev-info';
  let label = reason;
  if (hasAmount && amount < 0) {
    cls = 'ev-good';
    label = `${reason} −${Math.abs(amount).toFixed(2)}`;
  } else if (reason === 'grip change' || reason === 'long one-hand run') {
    cls = 'ev-warn';
    if (hasAmount && amount > 0) label = `${reason} +${amount.toFixed(2)}`;
  } else if (reason === 'awkward turn' || reason === 'cube rotation') {
    cls = 'ev-bad';
    if (hasAmount && amount > 0) label = `${reason} +${amount.toFixed(2)}`;
  } else if (hasAmount && amount > 0) {
    cls = 'ev-warn';
    label = `${reason} +${amount.toFixed(2)}`;
  }
  return `<span class="ev-pill ${cls}">${esc(label)}</span>`;
}

function cleanNote(note, _move, crossColor = null) {
  const raw = displayText(String(note || '').trim(), crossColor);
  if (!raw) return '';
  // Rust notes read "MOVE (cost detail) — explanation."; show the explanation.
  const sep = raw.indexOf(' — ');
  let text = (sep >= 0 ? raw.slice(sep + 3).trim() || raw : raw).replace(/->/g, '→');
  if (text) text = text[0].toUpperCase() + text.slice(1);
  return text;
}

// ---------------------------------------------------------------------------
// Plan / selection helpers
// ---------------------------------------------------------------------------
function resolveSelection(sel) {
  const r = state.result;
  if (!r || !sel) return null;
  if (sel.type === 'tab') return r.crossTabs?.[sel.tab] || null;
  if (sel.type === 'plan') return r.plans?.[sel.index] || null;
  return null;
}

function activePlan() {
  return resolveSelection(state.selection);
}

function selectionKey() {
  if (!state.selection) return 'none';
  return state.selection.type === 'plan' ? `p${state.selection.index}` : `t${state.selection.tab}`;
}

function samePlan(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.crossColor !== b.crossColor) return false;
  const ma = a.moves || [];
  const mb = b.moves || [];
  if (ma.length !== mb.length) return false;
  for (let i = 0; i < ma.length; i++) if (ma[i] !== mb[i]) return false;
  return true;
}

function stageIndexOfMove(plan, moveIdx) {
  const stages = plan.stages || [];
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    if (moveIdx >= s.moveStart && moveIdx < s.moveStart + s.moveCount) return i;
  }
  return Math.max(0, stages.length - 1);
}

// Stage to focus when sitting at state `moveIndex` (after that many moves),
// i.e. the stage of the next move to play.
function stageForBoundary(plan, moveIndex) {
  const stages = plan.stages || [];
  if (!stages.length) return 0;
  if (moveIndex < (plan.moves || []).length) {
    const s = plan.states?.[moveIndex + 1]?.stage;
    if (Number.isInteger(s) && s >= 0 && s < stages.length) return s;
  }
  return stages.length - 1;
}

function highlightKeysForStage(stageIdx, activeMove = null) {
  const p = activePlan();
  if (!p || !state.highlight) return [];
  const mode = state.customization?.cube?.highlight?.mode || 'remaining';
  return stageHighlightKeys(p, stageIdx, state.moveIndex, mode, activeMove);
}

function currentHighlightKeys() {
  const activeMove = animTarget !== null ? activeMoveIndex() : null;
  return highlightKeysForStage(state.selectedStage, activeMove);
}

// What move is the UI currently talking about?
function focusMove() {
  const p = activePlan();
  if (!p || !p.stages?.length) return null;
  const N = p.moves.length;
  const m = clamp(state.moveIndex, 0, N);
  const sIdx = clamp(state.selectedStage, 0, p.stages.length - 1);
  const st = p.stages[sIdx];
  if (!st || st.moveCount === 0) return null;
  let g;
  let mode;
  if (m === 0 || m === st.moveStart) {
    g = st.moveStart;
    mode = 'next';
  } else {
    g = m - 1;
    mode = 'done';
  }
  if (g < 0 || g >= N) return null;
  const stageIdx = stageIndexOfMove(p, g);
  const stage = p.stages[stageIdx];
  const i = g - stage.moveStart;
  return {
    g, mode, stageIdx, stage, i,
    move: stage.moves?.[i] ?? p.moves[g] ?? '',
    note: stage.notes?.[i] ?? '',
  };
}

// ---------------------------------------------------------------------------
// Rendering: labels
// ---------------------------------------------------------------------------
function stageKicker(stage, crossColor = null) {
  if (!stage) return '';
  if (stage.type === 'cross') return 'Cross';
  if (stage.type === 'f2l') {
    const m = /^Pair\s+(\d+)/.exec(stage.label || '');
    return `Pair ${m ? m[1] : '?'}${stage.slot ? ` · ${displaySlot(stage.slot, crossColor)}` : ''}`;
  }
  if (stage.type === 'oll') return /^2-look/.test(stage.label || '') ? 'OLL · 2-look' : 'OLL';
  if (stage.type === 'pll') return /^2-look/.test(stage.label || '') ? 'PLL · 2-look' : 'PLL';
  return stage.group || '';
}

function stageTitle(stage, plan) {
  if (!stage) return '';
  if (stage.type === 'cross') return `${cap(plan?.crossColor || '')} cross`;
  if (stage.type === 'f2l') return /^F2L \d+$/.test(stage.caseId || '') ? stage.caseId : 'Intuitive';
  let s = stage.label || '';
  if (stage.type === 'oll' && /^2-look OLL: /.test(s)) return cap(s.replace(/^2-look OLL: /, ''));
  if (stage.type === 'pll' && /^2-look PLL: /.test(s)) return cap(s.replace(/^2-look PLL: /, ''));
  return s;
}

// ---------------------------------------------------------------------------
// Rendering: viewer-side panels
// ---------------------------------------------------------------------------
function renderBadge(plan) {
  if (!els.crossBadge) return;
  if (!plan) {
    els.crossBadge.innerHTML = '';
    return;
  }
  els.crossBadge.innerHTML = `<i class="dot ${plan.crossColor}"></i>Solving on ${esc(plan.crossColor)}`;
}

function renderSummary() {
  const el = els.summaryCard;
  const plan = activePlan();
  if (!plan) {
    el.innerHTML = `<div class="eyebrow">Plan summary</div><div class="summary-title">No solve yet</div>
      <p class="fineprint">Enter a scramble and press Solve to generate a pure CFOP plan with estimated human timing.</p>`;
    return;
  }
  let title;
  if (state.selection?.type === 'tab') {
    title = state.selection.tab === 'auto'
      ? `Best overall · ${plan.crossColor} cross`
      : `Best ${plan.crossColor}-cross solve`;
  } else {
    title = `Candidate #${(state.selection?.index ?? 0) + 1} · ${plan.crossColor} cross`;
  }

  const totals = new Map(GROUP_META.map((g) => [g.key, 0]));
  for (const st of plan.stages || []) {
    const key = TONE_BY_TYPE[st.type] || 'cross';
    totals.set(key, (totals.get(key) || 0) + stageTimes(st).total);
  }
  const grand = GROUP_META.reduce((sum, g) => sum + (totals.get(g.key) || 0), 0);
  const segments = GROUP_META.map((g) => {
    const v = totals.get(g.key) || 0;
    if (v <= 0 || grand <= 0) return '';
    return `<span class="time-seg tone-${g.key}" style="width:${((v / grand) * 100).toFixed(2)}%" data-tooltip="${esc(`${g.label}: ${fmtSec(v)}`)}"></span>`;
  }).join('');
  const legend = GROUP_META.map((g) =>
    `<span><i class="tone-${g.key}"></i>${g.label} ${fmtSec(totals.get(g.key) || 0)}</span>`).join('');

  const metrics = [
    ['Moves', String(plan.moveCount)],
    ['Execution', fmtSec(plan.execSec)],
    ['Recognition', fmtSec(plan.recognitionSec)],
    ['Move cost', fmtNum(plan.moveCost, 1)],
    ['Regrips', String(plan.regrips ?? 0)],
    ['Rotations', String(plan.rotations ?? 0)],
  ].map(([label, value]) => `<div class="metric"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');

  const optRecog = state.result?.options?.recog;
  const modelOff = optRecog && (optRecog.enabled === false || Number(optRecog.scale) === 0);
  const raw = plan.recognitionRawSec || 0;
  const rec = plan.recognitionSec || 0;
  let recLine;
  if (modelOff) {
    recLine = 'Recognition model is off: only execution time is counted.';
  } else if (raw > 0) {
    const hidden = Math.round((1 - rec / raw) * 100);
    recLine = `Recognition: ${fmtSec(rec)} counted after lookahead (raw ${fmtSec(raw)}${hidden > 0 ? `, ${hidden}% hidden behind earlier moves` : ''}).`;
  } else {
    recLine = 'Recognition: none counted for this solve.';
  }
  const tps = plan.tps || planMoveTps(plan) || state.settings.tps;
  const bonus = Number(plan.bonuses) || 0;
  const bonusTxt = bonus !== 0 ? `, ${fmtNum(Math.abs(bonus), 2)} fingertrick-flow bonus` : '';
  const fine = `${recLine} Execution = move cost ${fmtNum(plan.moveCost, 2)} ÷ ${fmtNum(tps, 1)} TPS. ${plan.awkward ?? 0} awkward-flagged move${plan.awkward === 1 ? '' : 's'}, ${plan.wideSlice ?? 0} wide/slice move${plan.wideSlice === 1 ? '' : 's'}${bonusTxt}.`;

  const hasMoves = Boolean(formatSolutionMoves(plan));

  el.innerHTML = `<div class="summary-head">
      <div>
        <div class="summary-eyebrow-row">
          <div class="eyebrow">Plan summary</div>
        </div>
        <div class="summary-title">${esc(title)}</div>
        <div class="summary-actions">
          <button class="btn btn-ghost btn-sm summary-copy-btn" type="button" data-copy-action="solution" data-tooltip="Copy the solution moves" aria-label="Copy solution"${hasMoves ? '' : ' disabled'}>
            <svg class="ic-copy" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7" /><path d="M15.5 8.5V6.7A2.2 2.2 0 0 0 13.3 4.5H6.7A2.2 2.2 0 0 0 4.5 6.7v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
            <svg class="ic-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.8 17.3 19 7.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /></svg>
            <span>Copy solution</span>
          </button>
          <button class="btn btn-ghost btn-sm summary-copy-btn" type="button" data-copy-action="summary" data-tooltip="Copy plan, moves and stage breakdown" aria-label="Copy summary">
            <svg class="ic-copy" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7" /><path d="M15.5 8.5V6.7A2.2 2.2 0 0 0 13.3 4.5H6.7A2.2 2.2 0 0 0 4.5 6.7v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
            <svg class="ic-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.8 17.3 19 7.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /></svg>
            <span>Copy summary</span>
          </button>
        </div>
      </div>
      <div>
        <div class="est-big">${esc((plan.estimatedSec ?? 0).toFixed(2))}<small>s</small></div>
        <div class="est-caption">est. human time</div>
      </div>
    </div>
    <div class="metric-grid">${metrics}</div>
    <details class="summary-details">
      <summary>Time split &amp; cost model</summary>
      <div class="time-bar" role="img" aria-label="Estimated time split by stage group">${segments}</div>
      <div class="time-legend">${legend}</div>
      <p class="fineprint">${esc(fine)}</p>
    </details>`;
}

function planMoveTps(plan) {
  return Number.isFinite(plan.tps) && plan.tps > 0 ? plan.tps : 0;
}

// ---------------------------------------------------------------------------
// Rendering: analysis panels
// ---------------------------------------------------------------------------
function crossTabTiming(r) {
  const centisFor = (id) => {
    const raw = r?.crossTabs?.[id]?.estimatedSec;
    if (raw === null || raw === undefined || raw === '') return null;
    const sec = Number(raw);
    if (!Number.isFinite(sec) || sec < 0) return null;
    // Compare the rounded 2-decimal values shown in PLAN SUMMARY so a tab
    // never reads "12.36s" next to "+0.00s" (or a delta that disagrees with
    // the value the user can subtract by eye).
    return Math.round(sec * 100);
  };
  const white = centisFor('white');
  const yellow = centisFor('yellow');
  const available = [white, yellow].filter((cs) => cs !== null);
  const best = available.length ? Math.min(...available) : null;
  const timingFor = (cs) => {
    if (cs === null) return null;
    const shown = (cs / 100).toFixed(2);
    const delta = best === null ? 0 : cs - best;
    if (available.length > 1 && delta > 0) {
      const rounded = (delta / 100).toFixed(2);
      return { text: `+${rounded}s`, delta: true, aria: `${rounded} seconds slower than the fastest cross` };
    }
    return { text: `${shown}s`, delta: false, aria: `estimated ${shown} seconds` };
  };
  return { white: timingFor(white), yellow: timingFor(yellow) };
}

function renderTabs() {
  const r = state.result;
  const defs = [
    { id: 'auto', name: 'Auto-best', star: true },
    { id: 'white', name: 'White cross', dot: 'white' },
    { id: 'yellow', name: 'Yellow cross', dot: 'yellow' },
  ];
  const timings = crossTabTiming(r);
  let thumb = els.tabs.querySelector('.seg-thumb');
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    els.tabs.appendChild(thumb);
  }
  els.tabs.querySelectorAll('.cross-tab').forEach((b) => b.remove());
  const html = defs.map((d) => {
    const plan = r?.crossTabs?.[d.id] || null;
    const active = state.selection?.type === 'tab' && state.selection.tab === d.id;
    const timing = d.dot ? timings[d.id] : null;
    const marker = d.star
      ? '<span class="tab-star" aria-hidden="true">★</span>'
      : `<i class="dot ${d.dot}" aria-hidden="true"></i>`;
    const time = timing
      ? `<span class="tab-time${timing.delta ? ' is-delta' : ''}" aria-hidden="true">· ${esc(timing.text)}</span>`
      : '';
    const ariaLabel = timing ? `${d.name}, ${timing.aria}` : d.name;
    return `<button class="cross-tab${active ? ' is-active' : ''}" type="button" role="tab" aria-selected="${active}" data-tab="${d.id}" aria-label="${esc(ariaLabel)}"${plan ? '' : ' disabled'}>
      ${marker}<span class="tab-label">${esc(d.name)}</span>${time}
    </button>`;
  }).join('');
  els.tabs.insertAdjacentHTML('afterbegin', html);
  positionTabThumb();
}

function positionTabThumb() {
  const thumb = els.tabs.querySelector('.seg-thumb');
  if (!thumb) return;
  const active = els.tabs.querySelector('.cross-tab.is-active');
  if (!active) {
    thumb.style.opacity = '0';
    return;
  }
  thumb.style.opacity = '1';
  thumb.style.width = `${active.offsetWidth}px`;
  thumb.style.height = `${active.offsetHeight}px`;
  thumb.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
}

function renderTimeline() {
  const el = els.timeline;
  const p = activePlan();
  if (!p) {
    if (els.timelineMeta) els.timelineMeta.textContent = '';
    el.style.gridTemplateColumns = '';
    el.innerHTML = '<div class="empty">The step-by-step timeline appears after a solve.</div>';
    return;
  }
  const stages = p.stages || [];
  if (els.timelineMeta) {
    els.timelineMeta.textContent = stages.length
      ? `${stages.length} steps · ${p.moves.length} moves`
      : '';
  }
  el.style.gridTemplateColumns = `repeat(${Math.max(1, stages.length)}, minmax(0, 1fr))`;
  let ind = el.querySelector('.timeline-indicator');
  el.querySelectorAll('.stage-chip, .empty').forEach((n) => n.remove());
  const visual = animTarget ?? state.moveIndex;
  const html = stages.map((st, i) => {
    const tone = toneOf(st);
    const start = st.moveStart;
    const end = st.moveStart + st.moveCount;
    const done = visual >= end;
    const active = i === state.selectedStage;
    const times = stageTimes(st);
    const skip = isSkipStage(st);
    const total = times.total;
    const cls = ['stage-chip', `tone-${tone}`, active ? 'is-active' : '', done ? 'is-done' : '', skip ? 'is-skip' : ''].filter(Boolean).join(' ');
    const kicker = stageKicker(st, p.crossColor);
    const fullTitle = stageTitle(st, p);
    // Skip stages often call themselves "PLL skip"; don't print "PLL / PLL skip".
    const bareTitle = fullTitle.toLowerCase().startsWith(kicker.toLowerCase() + ' ')
      ? fullTitle.slice(kicker.length + 1).trim()
      : fullTitle;
    let skipLabel = /skip/i.test(st.label || '') ? String(st.label).trim() : 'Skip';
    if (skipLabel.toLowerCase().startsWith(kicker.toLowerCase() + ' ')) {
      skipLabel = skipLabel.slice(kicker.length + 1).trim() || 'Skip';
    }
    const meta = skip
      ? `${cap(skipLabel)} · ${fmtSec(total)}`
      : `${st.moveCount} move${st.moveCount === 1 ? '' : 's'} · ${fmtSec(total)}`;
    const tip = `${kicker} — ${/skip/i.test(bareTitle) ? bareTitle : fullTitle}`;
    const aria = skip ? `${kicker} — ${meta}` : `${tip} · ${meta}`;
    return `<button class="${cls}" type="button" data-stage="${i}" data-tooltip="Jump to the start of ${esc(tip)}" aria-label="${esc(aria)}">
      <span class="chip-kicker">${esc(kicker)}</span>
      <span class="chip-meta">${esc(meta)}</span>
    </button>`;
  }).join('');
  el.insertAdjacentHTML('afterbegin', html);
  if (!ind) {
    ind = document.createElement('span');
    ind.className = 'timeline-indicator';
    ind.setAttribute('aria-hidden', 'true');
    el.appendChild(ind);
  }
  positionTimelineIndicator(ind);
}

function positionTimelineIndicator(ind) {
  const active = els.timeline.querySelector('.stage-chip.is-active');
  if (!active) {
    if (ind) ind.style.opacity = '0';
    return;
  }
  if (!ind) return;
  ind.style.opacity = '1';
  // Compact underline marks the selected stage; playback progress belongs to
  // the scrubber so a full-width bar can never read as 100% at Move 0.
  const width = Math.max(10, Math.min(24, active.offsetWidth - 16));
  ind.style.width = `${width}px`;
  const x = active.offsetLeft - els.timeline.clientLeft + (active.offsetWidth - width) / 2;
  const y = active.offsetTop - els.timeline.clientTop + active.offsetHeight - 7;
  ind.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

// ---------------------------------------------------------------------------
// Stage detail: stage-aware breakdown (cross rows, F2L route, OLL/PLL notation)
// ---------------------------------------------------------------------------
const COLOR_CODE = { white: 'W', yellow: 'Y', red: 'R', orange: 'O', green: 'G', blue: 'B' };
const COLOR_CLASSES = new Set(Object.keys(COLOR_CODE));

function colorDot(color) {
  return COLOR_CLASSES.has(color) ? `<i class="dot ${color}" aria-hidden="true"></i>` : '';
}

/** Parse "cross distance 5 -> 4 (progress). detail" from a cross note.
 *  Distance is the exact PDB minimum moves needed to solve the cross. */
function parseCrossNote(note, crossColor = null) {
  const raw = String(note || '');
  const m = /cross distance (\d+) -> (\d+) \(([^)]+)\)\.\s*(.*)$/.exec(raw);
  if (!m) return null;
  const d0 = Number(m[1]);
  const d1 = Number(m[2]);
  const detail = m[4] || '';
  const pieces = [];
  if (detail && !/does not touch/i.test(detail)) {
    for (const rawPart of detail.split(/;\s*/)) {
      const pm = /^([a-z]+)-([a-z]+) edge ([A-Z]{2}) -> ([A-Z]{2})(,\s*flipped)?$/i.exec(rawPart.trim());
      if (!pm) continue;
      const c1 = pm[1].toLowerCase();
      const c2 = pm[2].toLowerCase();
      pieces.push({
        c1,
        c2,
        code: `${COLOR_CODE[c1] || c1.charAt(0).toUpperCase()}${COLOR_CODE[c2] || c2.charAt(0).toUpperCase()}`,
        from: displayFaceCode(pm[3].toUpperCase(), crossColor),
        to: displayFaceCode(pm[4].toUpperCase(), crossColor),
        flipped: Boolean(pm[5]),
      });
    }
  }
  return { d0, d1, pieces };
}

function crossPieceChip(pc) {
  const full = `${cap(pc.c1)}–${cap(pc.c2)} ${pc.from} → ${pc.to}${pc.flipped ? ' · flipped' : ''}`;
  return `<span class="xc-piece" data-tooltip="${esc(full)}">
    <span class="xc-dots" aria-hidden="true">${colorDot(pc.c1)}${colorDot(pc.c2)}</span>
    <span class="xc-code">${esc(pc.code)}</span>
    <span class="xc-pos">${esc(pc.from)} → ${esc(pc.to)}</span>
    ${pc.flipped ? '<span class="xc-flip">flipped</span>' : ''}
  </span>`;
}

function crossBreakdownRow(st, i, g, p, evMap) {
  const rawMv = st.moves?.[i] ?? p.moves?.[g] ?? '';
  const mv = displayMove(rawMv, p.crossColor);
  const rawNote = st.notes?.[i] ?? '';
  const info = parseCrossNote(rawNote, p.crossColor);
  let mainHtml;
  let distHtml = '';
  if (info) {
    const dir = info.d1 < info.d0 ? 'down' : info.d1 > info.d0 ? 'up' : 'same';
    const distTip = `Cross distance (minimum moves to solve the cross): ${info.d0} → ${info.d1}`;
    distHtml = `<span class="xc-dist is-${dir}" data-tooltip="${esc(distTip)}" aria-label="${esc(distTip)}">${info.d0} → ${info.d1}</span>`;
    const setup = info.d1 >= info.d0 || !info.pieces.length;
    const piecesHtml = info.pieces.length
      ? `<span class="xc-pieces">${info.pieces.map(crossPieceChip).join('')}</span>`
      : '';
    mainHtml = `<span class="xc-main">${setup ? '<span class="xc-action">Setup</span>' : ''}${piecesHtml}</span>`;
  } else {
    mainHtml = `<span class="xc-main"><span class="xc-fallback">${esc(cleanNote(rawNote, rawMv, p.crossColor) || '-')}</span></span>`;
  }
  const tip = `Jump to the cube right after move ${g + 1}`;
  return `<li><button class="note-row cross-row" type="button" data-jump="${g + 1}" data-g="${g}" data-tooltip="${esc(tip)}">
    <span class="note-idx">${g + 1}</span>
    <span class="note-move">${esc(mv)}</span>
    ${mainHtml}
    <span class="xc-distcol">${distHtml}</span>
    <span class="note-tags">${eventPill(evMap.get(g))}</span>
  </button></li>`;
}

function f2lStepOf(rawNote) {
  const raw = String(rawNote || '');
  const sep = raw.indexOf(' — ');
  const body = sep >= 0 ? raw.slice(sep + 3) : raw;
  if (/INSERTS the pair/i.test(body)) return 'insert';
  if (/\(setup\)/i.test(body)) return 'setup';
  return 'pair';
}

// Common multi-move triggers, matched before the structural 4/3-move rules.
// Each pattern is registered for both U-layer (yellow cross) and D-layer (white cross) last layers.
const SUNE_SEEDS = [
  "R U R' U R U2 R'", "R U2 R' U' R U' R'", "R' U' R U' R' U2 R", "R' U2 R U R' U R",
  "L' U' L U' L' U2 L", "L' U2 L U L' U L", "L U L' U L U2 L'", "L U2 L' U' L U' L'",
  "r U R' U R U2 r'", "r U2 R' U' R U' r'", "l' U' L U' L' U2 l", "l' U2 L U L' U l",
];
const WRAPPED_SEEDS = [
  "F R U R' U' F'", "F U R U' R' F'", "f R U R' U' f'", "f U R U' R' f'",
  "F' L' U' L U F", "F' U' L' U L F", "f' L' U' L U f'", "f' U' L' U L f'",
];
function swapUD(pattern) {
  return pattern.map((m) => m.replace(/^U/, '#').replace(/^D/, 'U').replace(/^#/, 'D'));
}
function triggerVariants(seeds) {
  const out = [];
  for (const seed of seeds) {
    const pat = seed.split(' ');
    out.push(pat, swapUD(pat));
  }
  return out;
}
const SUNE_TRIGGERS = triggerVariants(SUNE_SEEDS);
const WRAPPED_TRIGGERS = triggerVariants(WRAPPED_SEEDS);
const OPPOSITE_FACE = { R: 'L', L: 'R', U: 'D', D: 'U', F: 'B', B: 'F' };

function moveInverse(mv) {
  if (mv.endsWith('2')) return mv;
  return mv.endsWith("'") ? mv.slice(0, -1) : `${mv}'`;
}

function sameAxis(a, b) {
  const A = a.toUpperCase();
  const B = b.toUpperCase();
  return A === B || OPPOSITE_FACE[A] === B;
}

function matchesMovesAt(moves, i, pat) {
  if (i + pat.length > moves.length) return false;
  for (let k = 0; k < pat.length; k++) if (moves[i + k] !== pat[k]) return false;
  return true;
}

function triggerLengthAt(moves, i) {
  for (const pat of SUNE_TRIGGERS) if (matchesMovesAt(moves, i, pat)) return pat.length;
  for (const pat of WRAPPED_TRIGGERS) if (matchesMovesAt(moves, i, pat)) return pat.length;
  const tok = (idx) => {
    const m = /^([A-Za-z])(2|')?$/.exec(moves[idx] || '');
    return m ? { face: m[1] } : null;
  };
  // 4-move trigger: X Y X' Y' — sexy moves, sledgehammers and adjacent-face pairs.
  if (i + 3 < moves.length) {
    const a = tok(i);
    const b = tok(i + 1);
    if (a && b
      && moves[i + 2] === moveInverse(moves[i])
      && moves[i + 3] === moveInverse(moves[i + 1])) {
      const aSide = 'RLFBrlfb'.includes(a.face);
      const bFace = b.face.toUpperCase();
      const bLayer = 'UD'.includes(bFace);
      const bSide = 'RLFB'.includes(bFace);
      if (aSide && !sameAxis(a.face, b.face) && (bLayer || bSide)) return 4;
    }
  }
  // 3-move trigger: X Y X' with Y a last-layer turn (pair insertion shape).
  if (i + 2 < moves.length) {
    const a = tok(i);
    const b = tok(i + 1);
    if (a && b
      && moves[i + 2] === moveInverse(moves[i])
      && 'RLFBrlfb'.includes(a.face)
      && 'UDud'.includes(b.face)) return 3;
  }
  return 0;
}

function algFlowHtml(moves, opts = {}) {
  const list = moves.map((m) => m.mv);
  const tokenHtml = (m) => {
    const tip = `Jump to the cube right after move ${m.g + 1}`;
    const aria = `Move ${m.g + 1}: ${m.mv}${m.cap ? `, ${m.cap}` : ''}. Jump to after this move.`;
    return `<button class="alg-token" type="button" data-jump="${m.g + 1}" data-g="${m.g}"${m.step ? ` data-step="${esc(m.step)}"` : ''} data-tooltip="${esc(tip)}" aria-label="${esc(aria)}">
      <span class="alg-mv">${esc(m.mv)}</span>${m.cap ? `<span class="alg-cap">${esc(m.cap)}</span>` : ''}
    </button>`;
  };
  const out = [];
  let i = 0;
  while (i < moves.length) {
    const len = triggerLengthAt(list, i);
    if (len > 1) {
      out.push(`<span class="alg-group">${moves.slice(i, i + len).map(tokenHtml).join('')}</span>`);
      i += len;
    } else {
      out.push(tokenHtml(moves[i]));
      i += 1;
    }
  }
  const cls = ['alg-flow', opts.large ? 'is-large' : '', opts.variant ? `is-${opts.variant}` : ''].filter(Boolean).join(' ');
  return `<div class="${cls}">${out.join('')}</div>`;
}

function fxBadge(ev, mv) {
  const reason = String(ev.reason || '');
  const amount = Number(ev.amount);
  const hasAmount = Number.isFinite(amount);
  let cls = 'ev-info';
  let label = reason;
  if (reason === 'grip change' || reason === 'long one-hand run') {
    cls = 'ev-warn';
    if (hasAmount && amount > 0) label = `${reason} +${amount.toFixed(2)}`;
  } else if (reason === 'awkward turn' || reason === 'cube rotation') {
    cls = 'ev-bad';
    if (hasAmount && amount > 0) label = `${reason} +${amount.toFixed(2)}`;
  } else if (hasAmount && amount > 0) {
    cls = 'ev-warn';
    label = `${reason} +${amount.toFixed(2)}`;
  }
  return `<span class="ev-pill fx-badge ${cls}"><span class="fx-mv">${esc(mv)}</span>${esc(label)}</span>`;
}

function f2lDetailHtml(st, p, evMap) {
  const moves = [];
  for (let i = 0; i < st.moveCount; i++) {
    const g = st.moveStart + i;
    moves.push({ mv: displayMove(st.moves?.[i] ?? p.moves?.[g] ?? '', p.crossColor), g });
  }
  const labels = moves.map((_, i) => f2lStepOf(st.notes?.[i] ?? ''));
  const items = moves.map((m, i) => ({
    ...m,
    step: labels[i],
    cap: i === 0 || labels[i] !== labels[i - 1] ? labels[i] : '',
  }));
  const badges = [];
  for (let i = 0; i < st.moveCount; i++) {
    const ev = evMap.get(st.moveStart + i);
    if (ev && ev.reason !== 'smooth fingertrick flow') badges.push(fxBadge(ev, moves[i].mv));
  }
  const legend = ['setup', 'pair', 'insert']
    .filter((step) => labels.includes(step))
    .map((step) => `<span class="fx-k" data-step="${step}">${step}</span>`)
    .join(' <span class="fx-arrow" aria-hidden="true">→</span> ');
  return `<div class="fx-panel">
    <div class="fx-head">
      <h3>Grouped algorithm</h3>
      <span class="fx-hint">${legend}</span>
    </div>
    ${algFlowHtml(items, { variant: 'f2l' })}
    ${badges.length ? `<div class="fx-badges" aria-label="Grip and rotation notes">${badges.join('')}</div>` : ''}
  </div>`;
}

function countPhrase(n, noun) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function llCountsPhrase(corners, edges) {
  const bits = [];
  if (corners > 0) bits.push(countPhrase(corners, 'corner'));
  if (edges > 0) bits.push(countPhrase(edges, 'edge'));
  return bits.join(' + ');
}

function llRecognitionInfo(st) {
  const summary = String(st.summary || '');
  const label = String(st.label || '');
  const isOll = st.type === 'oll';
  const twoLook = /^2-look/i.test(label);
  const main = [];
  let hint = '';
  if (isOll) {
    const m = /Before: (\d+) corner\(s\) and (\d+) edge\(s\) unoriented on the last layer; after: (\d+) \/ (\d+)\./.exec(summary);
    if (m) {
      const cu0 = Number(m[1]);
      const eu0 = Number(m[2]);
      const cu1 = Number(m[3]);
      const eu1 = Number(m[4]);
      const before = llCountsPhrase(cu0, eu0);
      main.push(before
        ? `<b>${esc(before)}</b> unoriented`
        : '<b>All last-layer pieces already oriented</b>');
      const after = llCountsPhrase(cu1, eu1);
      main.push(`<span class="recog-arrow" aria-hidden="true">→</span> ${after ? `leaves ${esc(after)} unoriented` : 'all oriented'}`);
    }
    if (twoLook) {
      if (st.caseId === 'EOLL' || /orient edges/i.test(label)) hint = '2-look step 1 · orient all edges first; corners come next';
      else hint = '2-look step 2 · orient the corners (edges already oriented)';
    }
  } else {
    const isSkip = /skip/i.test(label) || st.caseId === 'Skip';
    const m = /Before: (\d+) corner\(s\) and (\d+) edge\(s\) are not in their final home positions\.\s*(.*)$/.exec(summary);
    if (isSkip) {
      main.push(st.moveCount === 0
        ? '<b>Permutation solved</b> — no moves needed'
        : '<b>No permutation case</b> — just align the last layer');
    } else if (m) {
      const before = llCountsPhrase(Number(m[1]), Number(m[2]));
      main.push(before ? `<b>${esc(before)}</b> out of place` : '<b>Everything in place</b>');
      const tail = m[3] || '';
      let after = 'next step finishes the last layer';
      if (/All six faces become uniform/i.test(tail)) after = 'cube solved';
      else if (/corners are now in their final spots/i.test(tail)) after = 'corners placed, edges still to permute';
      else if (/edges are now in their final spots/i.test(tail)) after = 'edges placed';
      main.push(`<span class="recog-arrow" aria-hidden="true">→</span> ${esc(after)}`);
      if (twoLook) {
        if (/permute corners/i.test(label)) hint = '2-look step 1 · place the corners first';
        else if (/permute edges/i.test(label)) hint = '2-look step 2 · cycle the edges home';
      }
    }
  }
  return { main: main.join(' '), hint };
}

function llRecognitionHtml(st) {
  const info = llRecognitionInfo(st);
  return `<div class="sd-summary ll-recog">
    <span class="ll-recog-label">Recognition</span>
    <div class="ll-recog-copy">
      ${info.main ? `<p class="ll-recog-main">${info.main}</p>` : ''}
      ${info.hint ? `<p class="ll-recog-hint">${esc(info.hint)}</p>` : ''}
    </div>
  </div>`;
}

function llDetailHtml(st, p) {
  const moves = [];
  for (let i = 0; i < st.moveCount; i++) {
    const g = st.moveStart + i;
    const isAuf = / — AUF:/.test(st.notes?.[i] ?? '');
    moves.push({
      mv: displayMove(st.moves?.[i] ?? p.moves?.[g] ?? '', p.crossColor),
      g,
      cap: isAuf ? 'AUF' : '',
      step: isAuf ? 'auf' : '',
    });
  }
  return `<div class="ll-alg">
    <div class="ll-alg-head">
      <h3>Algorithm</h3>
      <span class="ll-alg-hint">Parentheses group triggers · click a move to jump</span>
    </div>
    ${algFlowHtml(moves, { large: true, variant: 'll' })}
  </div>`;
}

/** Condense the long F2L summary into start positions and the target slot. */
function f2lSummaryHtml(st, crossColor = null) {
  const summary = displayText(String(st.summary || ''), crossColor);
  if (!summary) return '';
  const m = /Corner starts at ([A-Z]{3}) \(orientation \d+\), edge at ([A-Z]{2,3}) \(orientation \d+\)/.exec(summary);
  const slotM = /into the ([A-Z]{2}) \([^)]*\) slot/.exec(summary);
  if (!m || !slotM) return `<p class="sd-summary">${esc(summary)}</p>`;
  return `<p class="sd-summary fx-summary">
    <span class="fx-pos"><span class="fx-pos-k">Corner</span> <b>${esc(m[1])}</b></span>
    <span class="fx-pos-sep" aria-hidden="true">·</span>
    <span class="fx-pos"><span class="fx-pos-k">Edge</span> <b>${esc(m[2])}</b></span>
    <span class="fx-pos-arrow" aria-hidden="true">→</span>
    <span class="fx-pos"><span class="fx-pos-k">Slot</span> <b>${esc(slotM[1])}</b></span>
  </p>`;
}

function renderStageDetail() {
  const el = els.stageDetail;
  const p = activePlan();
  if (!p || !p.stages?.length) {
    state.renderedStageKey = null;
    el.innerHTML = '<div class="empty">Stage details and move-by-move explanations will appear here.</div>';
    return;
  }
  const sIdx = clamp(state.selectedStage, 0, p.stages.length - 1);
  const key = `${state.resultEpoch}|${selectionKey()}|${sIdx}`;
  if (state.renderedStageKey === key) return;
  state.renderedStageKey = key;

  const st = p.stages[sIdx];
  const tone = toneOf(st);
  const times = stageTimes(st);
  const total = times.total;
  const disp = caseDisplay(st);
  const isLL = st.type === 'oll' || st.type === 'pll';

  let caseHtml = '';
  if (disp) {
    if (disp.info) {
      caseHtml = `<button class="case-chip" type="button" data-case-open="${sIdx}" data-tooltip="Open the case and algorithm library" aria-label="Open the ${esc(disp.text)} case and algorithm library"><span class="case-label">${esc(disp.text)}</span><span class="case-cta">Library →</span></button>`;
    } else {
      caseHtml = `<span class="pill">${esc(disp.text)}</span>`;
    }
  }
  const slotPill = st.slot ? `<span class="pill">Slot ${esc(displaySlot(st.slot, p.crossColor))}</span>` : '';

  const statRows = isLL
    ? [
      ['Moves', String(st.moveCount)],
      ['Exec', fmtSec(times.exec)],
      ['Recog', fmtSec(times.recog)],
      ['Total', fmtSec(total)],
    ]
    : [
      ['Moves', String(st.moveCount)],
      ['Cost', fmtNum(st.moveCost, 1)],
      ['Exec', fmtSec(times.exec)],
      ['Recog', fmtSec(times.recog)],
      ['Total', fmtSec(total)],
    ];
  const stats = statRows.map(([label, value]) => `<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');

  const evMap = eventMap(p);
  let summaryHtml = '';
  let bodyHtml = '';
  if (isLL) {
    summaryHtml = llRecognitionHtml(st);
    bodyHtml = st.moveCount === 0
      ? '<div class="no-moves ll-nomoves">No moves in this step — the case is already solved.</div>'
      : llDetailHtml(st, p);
  } else if (st.type === 'cross') {
    summaryHtml = st.summary ? `<p class="sd-summary">${esc(displayText(st.summary, p.crossColor))}</p>` : '';
    if (st.moveCount === 0) {
      bodyHtml = '<div class="no-moves">No moves in this step — the cross is already solved.</div>';
    } else {
      const rows = [];
      for (let i = 0; i < st.moveCount; i++) rows.push(crossBreakdownRow(st, i, st.moveStart + i, p, evMap));
      bodyHtml = `<div class="notes-head"><h3>Why each move is played</h3><span class="hint">Right badge: minimum moves to solve the cross, before → after · Click a row to jump</span></div>
        <ol class="notes-list cross-list">${rows.join('')}</ol>`;
    }
  } else {
    summaryHtml = f2lSummaryHtml(st, p.crossColor);
    bodyHtml = st.moveCount === 0
      ? '<div class="no-moves">No moves in this step — the pair is already solved.</div>'
      : f2lDetailHtml(st, p, evMap);
  }

  let altsHtml = '';
  const alts = st.alternatives || [];
  if (alts.length) {
    const rows = alts.map((a) => `<li>
        <div class="alt-head"><b>${esc(displayText(a.label || 'Alternative', p.crossColor))}</b><span class="alt-meta">${a.moveCount} move${a.moveCount === 1 ? '' : 's'} · cost ${esc(fmtNum(a.cost, 2))}</span></div>
        <code class="alg">${esc(displayAlgText(a.moves, p.crossColor) || '—')}</code>
        ${a.note ? `<p class="alt-note">${esc(displayText(a.note, p.crossColor))}</p>` : ''}
      </li>`).join('');
    altsHtml = `<details class="alts">
      <summary>Alternative routes considered <span class="pill">${alts.length}</span></summary>
      <ul class="alts-list">${rows}</ul>
    </details>`;
  }

  const groupLabel = (st.group || '').includes('Last layer') ? '' : (st.group || '');
  const eyebrowParts = [`Step ${sIdx + 1} of ${p.stages.length}`, stageKicker(st, p.crossColor)];
  if (groupLabel && groupLabel.toLowerCase() !== stageKicker(st, p.crossColor).toLowerCase()) eyebrowParts.push(groupLabel);
  const eyebrow = eyebrowParts.join(' · ');

  el.innerHTML = `<div class="sd-anim"><div class="tone-${tone}">
    <div class="sd-head">
      <div class="sd-title-wrap">
        <div class="eyebrow"><i class="tone-dot"></i>${esc(eyebrow)}</div>
        <h2 class="sd-title">${esc(st.label || stageTitle(st, p))}</h2>
        <div class="sd-chips">${caseHtml}${slotPill}</div>
      </div>
      <div class="sd-stats${isLL ? ' is-four' : ''}">${stats}</div>
    </div>
    ${summaryHtml}
    ${bodyHtml}
    ${altsHtml}
  </div></div>`;
}

function updateNoteStates(focusOverride = null) {
  const p = activePlan();
  if (!p) return;
  const rows = els.stageDetail.querySelectorAll('.note-row, .alg-token');
  if (!rows.length) return;
  let g = null;
  let mode = null;
  if (focusOverride) {
    g = focusOverride.g;
    mode = focusOverride.mode === 'playing' ? 'current' : focusOverride.mode;
  } else {
    const f = focusMove();
    if (f && f.stageIdx === state.selectedStage) {
      g = f.g;
      mode = f.mode;
    }
  }
  rows.forEach((row) => {
    const rowG = Number(row.dataset.g);
    const isCurrent = g !== null && rowG === g && mode !== 'next';
    const isNext = g !== null && rowG === g && mode === 'next';
    row.classList.toggle('is-done', g !== null && rowG < g);
    row.classList.toggle('is-current', isCurrent);
    row.classList.toggle('is-next', isNext);
  });
}

function renderCurrentMove(override = null) {
  const el = els.currentMove;
  const p = activePlan();
  if (!p) {
    el.className = 'current-move';
    el.innerHTML = '<div class="cm-placeholder">Enter a scramble and press Solve to see a complete CFOP plan and why every move is played.</div>';
    return;
  }
  const N = p.moves.length;
  const sIdx = clamp(state.selectedStage, 0, p.stages.length - 1);
  const st = p.stages[sIdx];

  if (st && st.moveCount === 0) {
    const tone = toneOf(st);
    const summary = st.summary
      ? displayText(st.summary, p.crossColor)
      : 'No moves in this step — the case is already solved.';
    el.className = `current-move tone-${tone}`;
    el.innerHTML = `<div class="cm-move-col"><span class="cm-status">${esc(stageKicker(st, p.crossColor))}</span><span class="cm-move">0</span></div>
      <div class="cm-body">
        <div class="cm-meta"><i class="tone-dot"></i>Step ${sIdx + 1} of ${p.stages.length} · ${esc(stageTitle(st, p))}</div>
        <p class="cm-note">${esc(summary)}</p>
      </div>`;
    return;
  }

  let g;
  let mode;
  let stageIdx;
  if (override) {
    g = override.g;
    mode = override.mode || 'done';
    stageIdx = override.stageIdx;
  } else {
    const f = focusMove();
    if (!f) {
      el.className = 'current-move';
      el.innerHTML = '<div class="cm-placeholder">Scrub or press play to step through the solve.</div>';
      return;
    }
    g = f.g;
    mode = f.mode;
    stageIdx = f.stageIdx;
  }
  const stage = p.stages[stageIdx];
  if (!stage || g < 0 || g >= N) {
    el.className = 'current-move';
    el.innerHTML = '<div class="cm-placeholder">Scrub or press play to step through the solve.</div>';
    return;
  }
  const i = g - stage.moveStart;
  const rawMv = stage.moves?.[i] ?? p.moves[g] ?? '';
  const mv = displayMove(rawMv, p.crossColor);
  const note = cleanNote(stage.notes?.[i] ?? '', rawMv, p.crossColor);
  const ev = eventMap(p).get(g);
  const tone = toneOf(stage);
  const isPlaying = mode === 'playing' || mode === 'current';
  const cls = ['current-move', `tone-${tone}`, mode === 'next' ? 'is-next' : '', isPlaying ? 'is-playing' : ''].filter(Boolean).join(' ');
  el.className = cls;
  const status = mode === 'next' ? 'Up next' : isPlaying ? 'Playing' : `Move ${g + 1} / ${N}`;
  const disp = caseDisplay(stage);
  const meta = [`Step ${stageIdx + 1} of ${p.stages.length}`, stageKicker(stage, p.crossColor)];
  if (disp) meta.push(stageTitle(stage, p));

  el.innerHTML = `<div class="cm-move-col"><span class="cm-status">${esc(status)}</span><span class="cm-move">${esc(mv)}</span></div>
    <div class="cm-body">
      <div class="cm-meta"><i class="tone-dot"></i>${esc(meta.join(' · '))}</div>
      <p class="cm-note">${esc(note || '—')}</p>
      <div class="cm-tags">${eventPill(ev)}</div>
    </div>`;
}

function renderTransport() {
  const p = activePlan();
  const N = p ? p.moves.length : 0;
  const m = p ? clamp(state.moveIndex, 0, N) : 0;
  const has = Boolean(p) && N > 0;

  els.btnStart.disabled = !has || m <= 0;
  // Manual stepping is an infinite cycle: prev/next stay live at the ends so
  // ArrowLeft / ArrowRight can wrap between Move 0 / N and Move N / N.
  els.btnPrev.disabled = !has;
  els.btnNext.disabled = !has;
  els.btnEnd.disabled = !has || m >= N;
  els.btnPlay.disabled = !has;
  const playable = Boolean(p);
  els.btnPlay.innerHTML = state.playing ? ICONS.pause : ICONS.play;
  els.btnPlay.setAttribute('aria-label', state.playing ? 'Pause' : playable ? 'Play' : 'Play (no solve yet)');

  els.scrub.disabled = !has;
  els.scrub.max = String(N);
  els.scrub.value = String(m);
  els.scrub.style.setProperty('--fill', `${N > 0 ? (m / N) * 100 : 0}%`);
  els.moveCounter.textContent = p ? `Move ${m} / ${N}` : 'No solve';
}

function collapsibleHead(kind, eyebrow, title) {
  const open = panels[kind] !== false;
  return `<button class="mini-toggle" type="button" data-toggle-panel="${kind}" aria-expanded="${open}" aria-controls="${kind}-body">
      <span class="mini-toggle-text">
        <span class="eyebrow">${esc(eyebrow)}</span>
        <span class="mini-title">${esc(title)}</span>
      </span>
      <span class="chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg></span>
    </button>`;
}

function setPanelOpen(kind, open) {
  const next = Boolean(open);
  panels[kind] = next;
  const card = kind === 'cross' ? els.crossOptionsCard : els.plansCard;
  const btn = card.querySelector(`[data-toggle-panel="${kind}"]`);
  const body = card.querySelector('.collapse');
  if (!btn || !body) return;
  btn.setAttribute('aria-expanded', String(next));
  card.classList.toggle('is-collapsed', !next);
  clearTimeout(body._hideTimer || 0);
  clearTimeout(body._openTimer || 0);
  if (body._collapseEnd) {
    body.removeEventListener('transitionend', body._collapseEnd);
    body._collapseEnd = null;
  }
  const instant = prefersReducedMotion();
  if (next) {
    body.hidden = false;
    if (instant || body.classList.contains('is-open')) {
      body.classList.add('is-open');
      return;
    }
    body.classList.remove('is-open');
    void body.offsetWidth;
    body.classList.add('is-open');
  } else if (!body.classList.contains('is-open')) {
    body.hidden = true;
  } else {
    body.classList.remove('is-open');
    if (instant) {
      body.hidden = true;
      return;
    }
    let finished = false;
    const finish = () => {
      if (finished || body.classList.contains('is-open')) return;
      finished = true;
      body.hidden = true;
      if (body._collapseEnd) {
        body.removeEventListener('transitionend', body._collapseEnd);
        body._collapseEnd = null;
      }
    };
    const onEnd = (event) => {
      if (event.target !== body || event.propertyName !== 'grid-template-rows') return;
      finish();
    };
    body._collapseEnd = onEnd;
    body.addEventListener('transitionend', onEnd);
    body._hideTimer = setTimeout(finish, 220);
  }
}

function renderPlans() {
  const el = els.plansCard;
  const r = state.result;
  const plans = r?.plans || [];
  if (!plans.length) {
    el.classList.toggle('is-collapsed', panels.plans === false);
    el.innerHTML = `<div class="mini-head"><div class="mini-heading"><div class="eyebrow">Candidates</div><h2 class="mini-title">Other solves found</h2></div></div><div class="empty">No candidate plans to compare yet.</div>`;
    return;
  }
  const current = activePlan();
  const rows = plans.map((plan, i) => {
    const isSel = state.selection?.type === 'plan' && state.selection.index === i;
    const isCur = !isSel && samePlan(plan, current);
    const cls = ['plan-row', isSel ? 'is-active' : '', isCur ? 'is-current' : ''].filter(Boolean).join(' ');
    return `<li><button class="${cls}" type="button" data-plan="${i}" data-tooltip="Walk through this solve">
      <span class="plan-rank">${i + 1}</span>
      <i class="dot ${esc(plan.crossColor)}"></i>
      <span class="plan-main">
        <span class="plan-time">${esc(fmtSec(plan.estimatedSec))}</span>
        <span class="plan-sub">${plan.moveCount} moves · ${esc(fmtNum(plan.moveCost, 1))} cost</span>
        ${i === 0 ? '<span class="plan-tag">best</span>' : ''}
      </span>
      <span class="plan-color">${esc(plan.crossColor)}</span>
    </button></li>`;
  }).join('');
  const open = panels.plans !== false;
  el.classList.toggle('is-collapsed', !open);
  el.innerHTML = `<div class="mini-head">
      ${collapsibleHead('plans', 'Candidates', 'Other solves found')}
      <span class="count">${plans.length} plan${plans.length === 1 ? '' : 's'}</span>
    </div>
    <div id="plans-body" class="collapse${open ? ' is-open' : ''}"${open ? '' : ' hidden'}>
      <div class="collapse-inner">
        <p class="mini-sub">Ranked by estimated human time (execution + recognition), not by move count. Pick one to walk through it.</p>
        <ol class="mini-list">${rows}</ol>
      </div>
    </div>`;
}

function crossRow(moves, cost, isChosen, idxLabel, crossColor = null) {
  const rawArr = Array.isArray(moves) ? moves : String(moves || '').trim().split(/\s+/).filter(Boolean);
  const arr = displayMoveList(rawArr, crossColor);
  const text = arr.length ? arr.join(' ') : '(cross already solved)';
  return `<li class="cross-item${isChosen ? ' is-chosen' : ''}">
    <span class="cross-idx">${esc(String(idxLabel))}</span>
    <code class="cross-alg" data-tooltip="${esc(text)}">${esc(text)}</code>
    <span class="cross-meta">${isChosen ? '<span class="chosen-tag">chosen</span>' : ''}${arr.length} mv · ${esc(fmtNum(cost, 2))}</span>
  </li>`;
}

function renderCrossOptions() {
  const el = els.crossOptionsCard;
  const p = activePlan();
  if (!p) {
    el.classList.toggle('is-collapsed', panels.cross === false);
    el.innerHTML = `<div class="mini-head"><div class="mini-heading"><div class="eyebrow">Cross alternatives</div><h2 class="mini-title">Cross routes</h2></div></div><div class="empty">Cross builds considered by the planner will be listed here.</div>`;
    return;
  }
  const color = p.crossColor;
  const info = state.result?.layerInfo?.[color];
  const opts = info?.crossOptions || [];
  const crossStage = p.stages?.[0];
  const chosenMoves = crossStage?.moves || [];
  // Cross and Pair 1 can merge/cancel a boundary turn, so the displayed Cross
  // stage may be shorter than the route the planner actually chose. Match the
  // pre-merge route metadata first (and the returned route index as a fallback).
  const preMergeMoves = Array.isArray(crossStage?.preMergeMoves) ? crossStage.preMergeMoves : null;
  const preMergeKey = preMergeMoves ? preMergeMoves.join(' ') : '';
  const routeIndex = Number.isInteger(crossStage?.crossRouteIndex) ? crossStage.crossRouteIndex : -1;
  const chosenKey = chosenMoves.join(' ');
  const optMoves = opts.map((opt) => (Array.isArray(opt.moves) ? opt.moves : String(opt.moves || '').split(/\s+/).filter(Boolean)));
  let chosenIndex = preMergeKey ? optMoves.findIndex((moves) => moves.join(' ') === preMergeKey) : -1;
  if (chosenIndex < 0 && routeIndex >= 0 && routeIndex < opts.length) chosenIndex = routeIndex;
  if (chosenIndex < 0) chosenIndex = optMoves.findIndex((moves) => moves.join(' ') === chosenKey);
  const rows = opts.map((opt, i) => crossRow(optMoves[i], opt.cost, i === chosenIndex, i + 1, color));
  if (chosenIndex < 0) {
    rows.unshift(crossRow(preMergeMoves || chosenMoves, crossStage?.moveCost ?? 0, true, '★', color));
  }
  const open = panels.cross !== false;
  el.classList.toggle('is-collapsed', !open);
  el.innerHTML = `<div class="mini-head">
      ${collapsibleHead('cross', 'Cross alternatives', `${cap(color)} cross routes`)}
      <span class="count">${opts.length} explored</span>
    </div>
    <div id="cross-body" class="collapse${open ? ' is-open' : ''}"${open ? '' : ' hidden'}>
      <div class="collapse-inner">
        <p class="mini-sub">Cross builds found for the ${esc(color)} center, cheapest first. The planner also weighs what each cross leaves for F2L, so the route chosen for this solve is not always the cheapest cross on its own.</p>
        <ol class="mini-list">${rows.join('')}</ol>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Horizontal move strip
// ---------------------------------------------------------------------------
function activeMoveIndex() {
  const p = activePlan();
  if (!p || !p.moves?.length) return -1;
  const N = p.moves.length;
  if (animTarget !== null) {
    return animTarget > state.moveIndex
      ? clamp(animTarget - 1, 0, N - 1)
      : clamp(animTarget, 0, N - 1);
  }
  if (state.moveIndex >= N) return N - 1;
  const f = focusMove();
  if (f) return f.g;
  return clamp(state.moveIndex, 0, N - 1);
}

function updateMoveStripOverflow() {
  const el = els.moveStrip;
  if (!el) return;
  const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
  el.classList.toggle('can-scroll-left', el.scrollLeft > 0);
  el.classList.toggle('can-scroll-right', maxScroll > 0 && el.scrollLeft < maxScroll - 0.5);
}

function renderMoveStrip() {
  const el = els.moveStrip;
  if (!el) return;
  const p = activePlan();
  if (!p || !p.moves?.length) {
    moveStripKey = null;
    el.classList.remove('can-scroll-left', 'can-scroll-right');
    el.innerHTML = '<div class="ms-empty">Moves will appear after a solve.</div>';
    return;
  }
  const key = `${state.resultEpoch}|${selectionKey()}`;
  if (moveStripKey !== key) {
    moveStripKey = key;
    const groups = (p.stages || []).map((st, si) => {
      const tokens = [];
      for (let i = 0; i < st.moveCount; i++) {
        const g = st.moveStart + i;
        const rawMv = st.moves?.[i] ?? p.moves[g] ?? '';
        const mv = displayMove(rawMv, p.crossColor);
        const tip = `Move ${g + 1} · ${stageKicker(st, p.crossColor)} · ${mv}`;
        tokens.push(`<button class="move-token tone-${toneOf(st)}" type="button" data-move="${g}" data-stage="${si}" data-tooltip="${esc(tip)}" aria-label="${esc(tip)}">${esc(mv)}</button>`);
      }
      return tokens.length ? `<span class="ms-group">${tokens.join('')}</span>` : '';
    }).join('');
    el.innerHTML = `<div class="move-strip-track">${groups}<span class="ms-indicator" aria-hidden="true"></span></div>`;
    el.scrollLeft = 0;
  }
  updateMoveStrip();
}

function updateMoveStrip() {
  const el = els.moveStrip;
  const p = activePlan();
  if (!el || !p || !p.moves?.length) {
    updateMoveStripOverflow();
    return;
  }
  const active = activeMoveIndex();
  const doneTo = animTarget !== null ? Math.min(state.moveIndex, animTarget) : state.moveIndex;
  const tokens = el.querySelectorAll('.move-token');
  let activeEl = null;
  tokens.forEach((t) => {
    const g = Number(t.dataset.move);
    const isActive = g === active;
    t.classList.toggle('is-active', isActive);
    t.classList.toggle('is-done', g < doneTo);
    if (isActive) {
      activeEl = t;
      t.setAttribute('aria-current', 'step');
    } else {
      t.removeAttribute('aria-current');
    }
  });
  const ind = el.querySelector('.ms-indicator');
  const track = el.querySelector('.move-strip-track');
  if (ind && activeEl && track) {
    const trackRect = track.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    ind.style.opacity = '1';
    ind.style.width = `${Math.max(8, activeRect.width - 14)}px`;
    // Positions are measured against the scroll track, so they stay right
    // whichever stage group the move belongs to and wherever the strip is scrolled.
    const x = activeRect.left - trackRect.left + 7;
    const y = activeRect.top - trackRect.top + activeRect.height + 2;
    ind.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    const stripRect = el.getBoundingClientRect();
    const contentLeft = activeRect.left - stripRect.left + el.scrollLeft;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const target = clamp(contentLeft - (el.clientWidth - activeRect.width) / 2, 0, maxScroll);
    if (Math.abs(el.scrollLeft - target) > 2) {
      const smooth = !state.playing && !prefersReducedMotion();
      el.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
    }
  } else if (ind) {
    ind.style.opacity = '0';
  }
  updateMoveStripOverflow();
}

function renderError() {
  els.errorBox.hidden = !state.error;
  els.errorBox.textContent = state.error || '';
}

function renderAll() {
  const p = activePlan();
  renderBadge(p);
  renderTabs();
  renderSummary();
  renderTimeline();
  renderStageDetail();
  renderCurrentMove();
  renderTransport();
  renderMoveStrip();
  renderPlans();
  renderCrossOptions();
  updateNoteStates();
  renderError();
}

function renderPlaybackUI() {
  renderTimeline();
  renderStageDetail();
  renderCurrentMove();
  renderMoveStrip();
  renderTransport();
  updateNoteStates();
}

// ---------------------------------------------------------------------------
// Playback & navigation
// ---------------------------------------------------------------------------
function syncHighlightControls() {
  if (els.highlightPill) els.highlightPill.setAttribute('aria-checked', String(state.highlight));
}

function setHighlight(on) {
  const next = Boolean(on);
  if (state.highlight === next) {
    syncHighlightControls();
    return;
  }
  state.highlight = next;
  syncHighlightControls();
  saveUi({ highlight: state.highlight });
  if (activePlan()) cubeView.setHighlight(currentHighlightKeys());
}

async function writeClipboardText(text) {
  const value = String(text ?? '');
  if (!value) return false;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (copied) return true;
  const ta = document.createElement('textarea');
  ta.value = value;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  try { copied = document.execCommand('copy'); } catch { copied = false; }
  ta.remove();
  return copied;
}

async function copyScramble() {
  const text = String(els.input.value || '').trim();
  if (!text) return;
  const copied = await writeClipboardText(text);
  if (!copied || !els.btnCopyScramble) return;
  const btn = els.btnCopyScramble;
  btn.classList.add('is-copied');
  btn.dataset.tooltip = 'Copied!';
  btn.setAttribute('aria-label', 'Copied');
  tooltips?.refresh(btn);
  clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    btn.classList.remove('is-copied');
    btn.dataset.tooltip = 'Copy scramble';
    btn.setAttribute('aria-label', 'Copy scramble');
    tooltips?.refresh(btn);
  }, 1200);
}

async function copyPlanAction(kind, btn) {
  const plan = activePlan();
  if (!plan || !btn || btn.disabled) return;
  const text = kind === 'solution'
    ? formatSolutionMoves(plan)
    : formatSolutionSummary(plan, {
      scramble: els.input?.value || '',
    });
  if (!text) return;
  const copied = await writeClipboardText(text);
  if (!btn.isConnected) return;
  const label = btn.querySelector('span');
  const originalLabel = kind === 'solution' ? 'Copy solution' : 'Copy summary';
  const originalTip = btn.dataset.tooltip || '';
  const originalAria = btn.getAttribute('aria-label') || originalLabel;
  clearTimeout(btn._copyResetTimer);
  if (!copied) {
    btn.classList.add('is-copy-failed');
    btn.dataset.tooltip = 'Could not access the clipboard';
    tooltips?.refresh(btn);
    btn._copyResetTimer = setTimeout(() => {
      btn.classList.remove('is-copy-failed');
      if (originalTip) btn.dataset.tooltip = originalTip; else delete btn.dataset.tooltip;
      tooltips?.refresh(btn);
    }, 1400);
    return;
  }
  btn.classList.add('is-copied');
  if (label) label.textContent = 'Copied';
  btn.dataset.tooltip = kind === 'solution' ? 'Solution copied!' : 'Summary copied!';
  btn.setAttribute('aria-label', kind === 'solution' ? 'Solution copied' : 'Summary copied');
  tooltips?.refresh(btn);
  btn._copyResetTimer = setTimeout(() => {
    if (!btn.isConnected) return;
    btn.classList.remove('is-copied');
    if (label) label.textContent = originalLabel;
    if (originalTip) btn.dataset.tooltip = originalTip; else delete btn.dataset.tooltip;
    btn.setAttribute('aria-label', originalAria);
    tooltips?.refresh(btn);
  }, 1400);
}

// Deliberate single-step duration (400 ms quarter turn / 550 ms half turn at
// 1x), scaled by the playback-speed setting.
function moveDuration(moveName = '') {
  return singleStepDurationFor(moveName, state.speed || 1);
}

// Move name for adjacent plan states `from -> to`: forward plays the move that
// leads to `to`, backward undoes the move at index `to`.
function moveForStep(plan, from, to) {
  return to > from ? plan.moves[from] : invertMove(plan.moves[to]);
}

function setScrubProgress(value) {
  const p = activePlan();
  const N = p ? p.moves.length : 0;
  const v = clamp(value, 0, N);
  els.scrub.value = String(v);
  els.scrub.style.setProperty('--fill', `${N > 0 ? (v / N) * 100 : 0}%`);
}

// Run one animated turn while keeping the scrub bar moving with it. The
// highlight callback is resolved when the turn lands, so flipping the
// highlight preference mid-turn still lands on the right pieces.
function animateTurn(from, to, moveName, facelets, token, duration, highlightKeys) {
  const onProgress = (eased) => {
    if (token !== playbackToken) return;
    setScrubProgress(from + (to - from) * eased);
  };
  const resolveKeys = typeof highlightKeys === 'function' ? highlightKeys : () => highlightKeys;
  return cubeView.animateMove(moveName, facelets, duration, resolveKeys, onProgress);
}

// Snap any in-flight animation to the state it was heading to.
function flushAnim() {
  if (animTarget === null) return;
  const to = animTarget;
  animTarget = null;
  animLandingStage = null;
  animFromDiscreteStep = false;
  cubeView.finishAnimation();
  setMoveIndex(to);
}

function hasMotionIntent() {
  return state.playing
    || jumpJob !== null
    || queuedSteps.length > 0
    || heldDirectionRef !== 0;
}

function cancelBeatWait() {
  const wait = beatWait;
  if (!wait) return;
  beatWait = null;
  clearTimeout(wait.timer);
  wait.resolve(false);
}

// Cancellable pause: the boundary beat while an arrow is held, or the short
// beat between continuous-replay moves. Cancelled by pause, stepping, jumps,
// holds, keyup or any newer playback action.
function waitBeat(ms = HOLD_BOUNDARY_BEAT_MS) {
  cancelBeatWait();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (beatWait && beatWait.timer === timer) beatWait = null;
      resolve(true);
    }, Math.max(0, ms));
    beatWait = { timer, resolve };
  });
}

// Cancellable pause before a held arrow starts scrubbing continuously.
// Keyup cancels it, so a short tap leaves only its single brisk turn.
function waitHoldEngage(ms) {
  cancelHoldWait();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (holdWait && holdWait.timer === timer) holdWait = null;
      resolve(true);
    }, Math.max(0, ms));
    holdWait = { timer, resolve };
  });
}

function cancelHoldWait() {
  const wait = holdWait;
  if (!wait) return;
  holdWait = null;
  clearTimeout(wait.timer);
  wait.resolve(false);
}

// Clear the held arrow and discard every unstarted queued move; the driver
// lets only the single in-flight turn settle and then stops.
function clearArrowHold() {
  heldDirectionRef = 0;
  heldSince = 0;
  holdAfterWrap = false;
  queuedSteps.length = 0;
  cancelBeatWait();
  cancelHoldWait();
}

function cancelMotion() {
  playbackToken++;
  state.playing = false;
  jumpJob = null;
  clearArrowHold();
  animFromDiscreteStep = false;
  flushAnim();
}

// Land on a state with no turn animation (boundary cycles and the skipped
// portion of a long chip jump).
function applyJumpInstant(moveIndex, stageIdx = null) {
  const p = activePlan();
  if (!p) return;
  const N = p.moves.length;
  const m = clamp(Math.round(Number(moveIndex) || 0), 0, N);
  setMoveIndex(m);
  animTarget = null;
  animFromDiscreteStep = false;
  state.selectedStage = stageIdx === null || stageIdx === undefined
    ? stageForBoundary(p, m)
    : clamp(Math.round(Number(stageIdx) || 0), 0, p.stages.length - 1);
  cubeView.setFacelets(p.states[m].facelets, currentHighlightKeys());
}

function jumpToState(moveIndex, stageIdx = null) {
  const p = activePlan();
  if (!p) return;
  cancelMotion();
  applyJumpInstant(moveIndex, stageIdx);
  renderPlaybackUI();
}

function selectStage(i) {
  const p = activePlan();
  const st = p?.stages?.[i];
  if (!st) return;
  jumpToState(st.moveStart, i);
}

// ---------------------------------------------------------------------------
// Playback driver
// ---------------------------------------------------------------------------
// Play, discrete/held stepping and click jumps share one sequential loop.
// Holds are driven from here (never from raw keydown repeats), so the cube
// only wraps when it is actually settled at 0/N or N/N and keyup leaves at
// most the single in-flight turn to finish.
function startDriver() {
  if (!activePlan()) return;
  const token = playbackToken;
  if (driverToken === token) return;
  driverToken = token;
  drive(token)
    .catch((err) => {
      console.warn('Playback failed:', err);
      if (token !== playbackToken) return;
      state.playing = false;
      jumpJob = null;
      clearArrowHold();
      try { flushAnim(); } catch (flushErr) { /* ignore */ }
      renderPlaybackUI();
    })
    .finally(() => {
      if (driverToken !== token) return;
      driverToken = null;
      if (token !== playbackToken) return;
      if (hasMotionIntent()) startDriver();
    });
}

function renderTurnStart(forward, to, stageIdx) {
  animTarget = to;
  state.selectedStage = stageIdx;
  cubeView.setHighlight(currentHighlightKeys());
  renderTimeline();
  renderStageDetail();
  renderMoveStrip();
  const focusIndex = forward ? to - 1 : to;
  updateNoteStates({ g: focusIndex, mode: 'playing' });
  renderCurrentMove({ g: focusIndex, stageIdx, mode: 'playing' });
  renderTransport();
}

function renderTurnLanding() {
  renderTimeline();
  renderStageDetail();
  renderMoveStrip();
  updateNoteStates();
  renderCurrentMove();
  renderTransport();
}

// Stages to focus while turning `from -> to` and after that turn lands.
function stepStages(p, from, to) {
  if (to > from) {
    const stage = Number.isInteger(p.states?.[to]?.stage)
      ? p.states[to].stage
      : stageForBoundary(p, to);
    return { during: stage, landing: stage };
  }
  return {
    during: stageIndexOfMove(p, to), // stage of the move being undone
    landing: stageIndexOfMove(p, Math.max(0, to - 1)),
  };
}

// One adjacent animated turn with the full UI flow (turn-start highlight and
// readout, scrub progress, landing render). Returns false when a newer action
// invalidated this driver while the turn was on screen.
async function animateAdjacentTurn(token, p, from, to, moveName, facelets, duration, duringStage, landingStage) {
  const forward = to > from;
  animTarget = to;
  animLandingStage = landingStage;
  renderTurnStart(forward, to, duringStage);
  await animateTurn(
    from, to, moveName, facelets, token, duration, () => currentHighlightKeys(),
  );
  if (token !== playbackToken) return false;
  animTarget = null;
  animLandingStage = null;
  animFromDiscreteStep = false;
  setMoveIndex(to);
  state.selectedStage = landingStage;
  cubeView.setHighlight(currentHighlightKeys());
  renderTurnLanding();
  return true;
}

async function drive(token) {
  while (token === playbackToken) {
    const p = activePlan();
    const N = p ? p.moves.length : 0;
    if (!p || !N) {
      state.playing = false;
      jumpJob = null;
      clearArrowHold();
      break;
    }

    if (state.playing) {
      const from = currentStepRef.value;
      if (from >= N) {
        state.playing = false;
        renderTransport();
        break;
      }
      const to = from + 1;
      const st = p.states[to];
      const stages = stepStages(p, from, to);
      animFromDiscreteStep = false;
      const ok = await animateAdjacentTurn(
        token, p, from, to, st.move, st.facelets,
        replayStepDurationFor(st.move, state.speed || 1),
        stages.during, stages.landing,
      );
      if (!ok) return;
      // Short pause between replay moves so each turn lands and reads before
      // the next one starts. Pausing/stepping cancels the wait immediately.
      if (state.playing && currentStepRef.value < N) {
        const beatDone = await waitBeat(replayBeatMs(state.speed || 1));
        if (token !== playbackToken) return;
        if (!beatDone) continue;
      }
      continue;
    }

    if (jumpJob !== null) {
      const job = jumpJob;
      jumpJob = null;
      const target = clamp(Math.round(Number(job.target) || 0), 0, N);
      const explicitStage = job.stageIdx === null || job.stageIdx === undefined
        ? null
        : clamp(Math.round(Number(job.stageIdx) || 0), 0, p.stages.length - 1);
      const from = currentStepRef.value;
      if (target === from) {
        animTarget = null;
        animLandingStage = null;
        state.selectedStage = explicitStage === null ? stageForBoundary(p, target) : explicitStage;
        cubeView.setHighlight(currentHighlightKeys());
        renderPlaybackUI();
        continue;
      }
      const plan = planJump(from, target);
      animFromDiscreteStep = false;
      if (plan.kind === 'skip') {
        // 5+ moves: snap straight to the state before the target, then show
        // only the clicked move landing. No skipped chips flash by.
        const step = plan.steps[0];
        applyJumpInstant(step.from);
        const moveName = moveForStep(p, step.from, step.to);
        const stages = stepStages(p, step.from, step.to);
        const landingStage = explicitStage === null ? stages.landing : explicitStage;
        const ok = await animateAdjacentTurn(
          token, p, step.from, step.to, moveName, p.states[step.to].facelets,
          jumpSkipFinalDurationFor(moveName, state.speed || 1), stages.during, landingStage,
        );
        if (!ok) return;
        continue;
      }
      if (plan.kind === 'single') {
        const step = plan.steps[0];
        const moveName = moveForStep(p, step.from, step.to);
        const stages = stepStages(p, step.from, step.to);
        const landingStage = explicitStage === null ? stages.landing : explicitStage;
        const ok = await animateAdjacentTurn(
          token, p, step.from, step.to, moveName, p.states[step.to].facelets,
          jumpSingleDurationFor(moveName, state.speed || 1), stages.during, landingStage,
        );
        if (!ok) return;
        continue;
      }
      // 2-4 moves: chain the turns inside the renderer's single rAF loop on a
      // fixed total budget; no between-turn UI round-trips, no speed scaling.
      const steps = plan.steps;
      const last = steps[steps.length - 1];
      const lastStages = stepStages(p, last.from, last.to);
      const landingStage = explicitStage === null ? lastStages.landing : explicitStage;
      const focusIndex = last.to > last.from ? last.to - 1 : last.to;
      const firstStages = stepStages(p, steps[0].from, steps[0].to);
      animTarget = target;
      animLandingStage = landingStage;
      state.selectedStage = landingStage;
      cubeView.setHighlight(highlightKeysForStage(firstStages.during, Math.min(first.from, first.to)));
      renderTimeline();
      renderStageDetail();
      renderMoveStrip();
      updateNoteStates({ g: focusIndex, mode: 'playing' });
      renderCurrentMove({ g: focusIndex, stageIdx: lastStages.during, mode: 'playing' });
      renderTransport();
      const seq = steps.map((step, i) => {
        const next = steps[i + 1];
        const nextStage = next
          ? stepStages(p, next.from, next.to).during
          : landingStage;
        return {
          move: moveForStep(p, step.from, step.to),
          facelets: p.states[step.to].facelets,
          duration: step.duration,
          // Same highlight flow as sequential turns: when this turn lands
          // outline the next turn's moving notation (or the active notation
          // of the landed stage after the final turn).
          highlightKeys: () => highlightKeysForStage(
            nextStage,
            next ? Math.min(next.from, next.to) : stageActiveMoveIndex(p.stages[landingStage], target, N),
          ),
          onProgress: (eased) => {
            if (token !== playbackToken) return;
            setScrubProgress(step.from + (step.to - step.from) * eased);
          },
        };
      });
      await cubeView.animateSequence(seq);
      if (token !== playbackToken) return;
      animTarget = null;
      animLandingStage = null;
      setMoveIndex(target);
      state.selectedStage = landingStage;
      cubeView.setHighlight(currentHighlightKeys());
      renderTurnLanding();
      continue;
    }

    const queued = queuedSteps.shift();
    if (queued) {
      const dir = queued.dir;
      const from = currentStepRef.value;
      if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
        // Only wrap once the cube has settled at the boundary.
        applyJumpInstant(dir > 0 ? 0 : N);
        renderPlaybackUI();
        if (heldDirectionRef !== 0) holdAfterWrap = true;
        continue;
      }
      const to = clamp(from + dir, 0, N);
      const moveName = moveForStep(p, from, to);
      const duration = queued.brisk ? holdDurationFor(moveName) : moveDuration(moveName);
      const stages = stepStages(p, from, to);
      animFromDiscreteStep = !queued.brisk;
      const ok = await animateAdjacentTurn(
        token, p, from, to, moveName, p.states[to].facelets, duration,
        stages.during, stages.landing,
      );
      if (!ok) return;
      continue;
    }

    if (heldDirectionRef !== 0) {
      const dir = heldDirectionRef;
      if (holdAfterWrap) {
        // A tap past the boundary already wrapped; if the key stays down,
        // wait a beat before scrubbing from the new end.
        holdAfterWrap = false;
        const beatDone = await waitBeat();
        if (token !== playbackToken) return;
        if (!beatDone || heldDirectionRef !== dir) continue;
        continue;
      }
      const from = currentStepRef.value;
      if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
        // Visibly hold at the boundary for a beat before cycling round.
        const beatDone = await waitBeat();
        if (token !== playbackToken) return;
        if (!beatDone || heldDirectionRef !== dir) continue;
        const at = currentStepRef.value;
        if ((dir > 0 && at >= N) || (dir < 0 && at <= 0)) {
          applyJumpInstant(dir > 0 ? 0 : N);
          renderPlaybackUI();
        }
        continue;
      }
      // Only a deliberate hold scrubs continuously. A tap must stay a single
      // step even if the key is released slightly after its brisk turn lands.
      const remaining = HOLD_ENGAGE_DELAY_MS - (performance.now() - heldSince);
      if (remaining > 0) {
        const armed = await waitHoldEngage(remaining);
        if (token !== playbackToken) return;
        if (!armed || heldDirectionRef !== dir) continue;
        continue;
      }
      const to = clamp(from + dir, 0, N);
      const moveName = moveForStep(p, from, to);
      const stages = stepStages(p, from, to);
      const ok = await animateAdjacentTurn(
        token, p, from, to, moveName, p.states[to].facelets,
        holdDurationFor(moveName), stages.during, stages.landing,
      );
      if (!ok) return;
      continue;
    }

    break;
  }
  if (token === playbackToken) {
    animTarget = null;
    animLandingStage = null;
    renderTransport();
  }
}

// Discrete single-step requests (transport buttons and non-repeat arrow
// presses). The driver wraps only once the cube is settled at the boundary.
function queueDiscreteStep(dir) {
  const p = activePlan();
  if (!p || !p.moves.length) return;
  // A rapid follow-up press retargets at once: fast-commit the in-flight
  // deliberate step to its landing state, then start the new step from there.
  if (animFromDiscreteStep && animTarget !== null) {
    fastCancelForJump();
  } else {
    cancelBeatWait();
    cancelHoldWait();
  }
  state.playing = false;
  jumpJob = null;
  heldDirectionRef = 0;
  heldSince = 0;
  holdAfterWrap = false;
  queuedSteps.length = 0;
  queuedSteps.push({ dir, brisk: false });
  renderTransport();
  startDriver();
}

function stepForward() { queueDiscreteStep(1); }
function stepBack() { queueDiscreteStep(-1); }

// Cancel any active hold, autoplay or previous jump and fast-commit the single
// in-flight turn so a chip click starts toward its target at once.
function fastCancelForJump() {
  playbackToken++;
  cancelBeatWait();
  cancelHoldWait();
  state.playing = false;
  jumpJob = null;
  heldDirectionRef = 0;
  heldSince = 0;
  holdAfterWrap = false;
  queuedSteps.length = 0;
  animFromDiscreteStep = false;
  if (animTarget !== null) {
    const to = animTarget;
    const landing = animLandingStage;
    animTarget = null;
    animLandingStage = null;
    try { cubeView.finishAnimation(); } catch (err) { /* ignore */ }
    setMoveIndex(to);
    const p = activePlan();
    if (p) {
      state.selectedStage = landing === null
        ? stageForBoundary(p, to)
        : clamp(landing, 0, p.stages.length - 1);
      cubeView.setFacelets(p.states[to].facelets, currentHighlightKeys());
    }
  }
}

// Click-to-jump: 1 move animates at the single-step pace, 2-4 moves chain
// inside the renderer's rAF loop on a fixed budget, and 5+ moves snap to just
// before the target and animate only the final landing move. Never wraps.
function goToState(stateIndex, stageIdx = null) {
  const p = activePlan();
  if (!p || !p.moves.length) return;
  const N = p.moves.length;
  const target = clamp(Math.round(Number(stateIndex) || 0), 0, N);
  const explicitStage = stageIdx === null || stageIdx === undefined
    ? null
    : clamp(Math.round(Number(stageIdx) || 0), 0, p.stages.length - 1);
  fastCancelForJump();
  if (target === currentStepRef.value) {
    animTarget = null;
    animLandingStage = null;
    state.selectedStage = explicitStage === null ? stageForBoundary(p, target) : explicitStage;
    cubeView.setHighlight(currentHighlightKeys());
    renderPlaybackUI();
    return;
  }
  jumpJob = { target, stageIdx: explicitStage };
  renderTransport();
  startDriver();
}

// First non-repeat arrow keydown arms the hold. OS auto-repeat events are
// ignored; the driver itself advances one move at a time while the key is
// down, pauses a beat at N/N or 0/N, and stops as soon as it is released.
function beginArrowHold(dir) {
  const p = activePlan();
  if (!p || !p.moves.length) return;
  cancelBeatWait();
  cancelHoldWait();
  state.playing = false;
  jumpJob = null;
  const now = performance.now();
  if (heldDirectionRef !== dir) {
    queuedSteps.length = 0;
    heldSince = now;
  } else if (!heldSince) {
    heldSince = now;
  }
  heldDirectionRef = dir;
  holdAfterWrap = false;
  const N = p.moves.length;
  const from = currentStepRef.value;
  if (animTarget === null) {
    if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
      // A deliberate tap past the boundary wraps immediately (snappy); if
      // the key stays down, the driver waits a beat before stepping on.
      applyJumpInstant(dir > 0 ? 0 : N);
      renderPlaybackUI();
      holdAfterWrap = true;
      startDriver();
      return;
    }
  }
  if (animFromDiscreteStep && animTarget !== null) {
    // A new deliberate arrow press during the single-step turn retargets at
    // once: commit the turn that is on screen, then step from its landing.
    fastCancelForJump();
    heldDirectionRef = dir;
    heldSince = now;
    holdAfterWrap = false;
  }
  if (queuedSteps.length >= MAX_QUEUED_STEPS) queuedSteps.shift();
  // The first move of an arrow press is a deliberate single step; continued
  // holding switches to brisk scrubbing once the hold-engage delay passes.
  queuedSteps.push({ dir, brisk: false });
  startDriver();
}

function handleSolverKeyUp(e) {
  if (document.body.dataset.view !== 'solver') return;
  const key = e.key;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
  const dir = key === 'ArrowRight' ? 1 : -1;
  if (heldDirectionRef !== dir) return;
  clearArrowHold();
}

// Pause stops after the turn currently on screen and drops held keys, queued
// steps and jumps without snapping the cube.
function pause() {
  if (!activePlan()) return;
  state.playing = false;
  jumpJob = null;
  clearArrowHold();
  if (animTarget !== null) {
    renderTransport();
    renderMoveStrip();
  } else {
    renderPlaybackUI();
  }
}

function play() {
  const p0 = activePlan();
  if (!p0 || !p0.moves.length) return;
  cancelBeatWait();
  cancelHoldWait();
  jumpJob = null;
  heldDirectionRef = 0;
  heldSince = 0;
  holdAfterWrap = false;
  queuedSteps.length = 0;
  const inFlight = animTarget !== null;
  if (!inFlight && currentStepRef.value >= p0.moves.length) {
    setMoveIndex(0);
    state.selectedStage = 0;
    cubeView.setFacelets(p0.states[0].facelets, currentHighlightKeys());
  }
  state.playing = true;
  if (inFlight) {
    renderTransport();
    renderMoveStrip();
  } else {
    renderPlaybackUI();
  }
  startDriver();
}

function togglePlay() {
  if (!activePlan()) return;
  if (state.playing) pause();
  else play();
}

function loadSelection(selection) {
  const p = resolveSelection(selection);
  if (!p || !Array.isArray(p.states) || !p.states.length) return;
  cancelMotion();
  state.selection = selection;
  state.resultEpoch++;
  setMoveIndex(0);
  state.selectedStage = 0;
  state.renderedStageKey = null;
  // White-cross plans are displayed in the standard speedcuber z2 frame
  // (yellow top, green front, orange right) so the z2-conjugated move labels
  // read as standard notation and match what turns on screen. Switching cross
  // color resets the camera and roll; yellow-cross plans stay white-up with
  // green facing the viewer.
  cubeView.setCrossColor(p.crossColor);
  cubeView.setFacelets(p.states[0].facelets, currentHighlightKeys());
  renderAll();
}

function applyResult(res) {
  cancelMotion();
  state.result = res;
  state.resultEpoch++;
  const hasTab = (tab) => Array.isArray(res.crossTabs?.[tab]?.states) && res.crossTabs[tab].states.length > 0;
  if (hasTab('auto')) state.selection = { type: 'tab', tab: 'auto' };
  else if (hasTab('white')) state.selection = { type: 'tab', tab: 'white' };
  else if (hasTab('yellow')) state.selection = { type: 'tab', tab: 'yellow' };
  else state.selection = { type: 'plan', index: 0 };
  setMoveIndex(0);
  state.selectedStage = 0;
  state.renderedStageKey = null;
  const shownScramble = res.scramble || '';
  els.input.value = shownScramble;
  saveUi({ lastScramble: shownScramble });
  const p = activePlan();
  if (p) {
    cubeView.setCrossColor(p.crossColor);
    cubeView.resetView();
    cubeView.setFacelets(p.states[0].facelets, currentHighlightKeys());
  }
  renderAll();
}

// ---------------------------------------------------------------------------
// Solving
// ---------------------------------------------------------------------------
function syncScrambleButtons() {
  const solving = state.solving;
  const generating = state.generating;
  els.btnSolve.disabled = solving || generating;
  els.btnSolve.textContent = solving ? 'Solving…' : 'Solve';
  els.btnGenerate.disabled = solving || generating;
  els.btnGenerate.textContent = generating ? 'Generating…' : 'Generate';
}

function setSolvingUI(on) {
  els.solvingBox.hidden = !on;
  syncScrambleButtons();
}

// Cancel a queued Timer -> Solver request (if any) before a user-initiated solve.
function cancelQueuedSolverScramble() {
  if (pendingTimerSolveTimer) {
    clearTimeout(pendingTimerSolveTimer);
    pendingTimerSolveTimer = 0;
  }
  pendingTimerScramble = null;
}

// "Open in Solver" from the Timer: switch tabs, load the scramble and wait for
// any in-flight solver run to finish before starting the new one.
function queueScrambleInSolver(rawText) {
  const scramble = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!scramble) return;
  cancelQueuedSolverScramble();
  setAppView('solver');
  els.input.value = scramble;
  state.error = null;
  renderError();
  if (!state.solving) {
    solveScramble(scramble);
    return;
  }
  pendingTimerScramble = scramble;
  const wait = () => {
    pendingTimerSolveTimer = 0;
    if (!pendingTimerScramble) return;
    if (state.solving) {
      pendingTimerSolveTimer = setTimeout(wait, 80);
      return;
    }
    const target = pendingTimerScramble;
    pendingTimerScramble = null;
    if (String(els.input.value || '').trim() !== target) return;
    solveScramble(target);
  };
  pendingTimerSolveTimer = setTimeout(wait, 80);
}

// Generate a fresh WCA scramble with TNoodle, then solve it.
async function generateAndSolve() {
  if (state.generating || state.solving) return;
  cancelQueuedSolverScramble();
  state.generating = true;
  state.error = null;
  renderError();
  syncScrambleButtons();
  try {
    let sc = '';
    try {
      sc = String((await requestTnoodleScramble()) || '').replace(/\s+/g, ' ').trim();
    } catch (err) {
      console.warn('TNoodle scramble generation failed, using a local scramble:', err);
      sc = '';
    }
    if (!sc) sc = generateScramble(20);
    sc = sc.replace(/\s+/g, ' ').trim();
    if (!sc) sc = generateScramble(20);
    els.input.value = sc;
    state.generating = false;
    syncScrambleButtons();
    await solveScramble(sc);
  } catch (err) {
    console.error('Scramble generation failed:', err);
    state.error = err?.message ? String(err.message) : String(err);
    state.generating = false;
    syncScrambleButtons();
    renderError();
  }
}

async function solveScramble(rawText) {
  if (state.solving) return;
  const scramble = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!scramble) {
    state.error = 'Enter a scramble or press Generate.';
    renderError();
    els.input.focus();
    return;
  }
  state.solving = true;
  state.error = null;
  renderError();
  setSolvingUI(true);
  await nextPaint();
  try {
    const core = await loadCore();
    const res = core.solve(buildRequest(state.settings, scramble));
    if (!res || !res.ok) throw new Error(res?.error || 'The solver could not process that scramble.');
    if (!res.best || !Array.isArray(res.best.stages) || !Array.isArray(res.best.states)) {
      throw new Error(res.error || 'No complete CFOP solve was found within the search limits. Try a different cross color or a wider search in Settings.');
    }
    state.solving = false;
    setSolvingUI(false);
    applyResult(res);
  } catch (err) {
    console.error('Solve failed:', err);
    state.error = err?.message ? String(err.message) : String(err);
    state.solving = false;
    setSolvingUI(false);
    renderError();
  }
}

// ---------------------------------------------------------------------------
// Settings drawer
// ---------------------------------------------------------------------------
function settingsPanelEl(tab) {
  return els.settingsForm ? els.settingsForm.querySelector(`[data-settings-panel="${tab}"]`) : null;
}

function formatRangeOutput(el) {
  const unit = el.dataset.rangeUnit || '';
  const decimals = Number(el.dataset.rangeDecimals) || 0;
  const value = Number(el.value);
  return `${Number.isFinite(value) ? value.toFixed(decimals) : '0'}${unit}`;
}

function setSettingsMessage(selector, text, isError = false) {
  const el = els.settingsForm?.querySelector(selector);
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('is-error', Boolean(isError));
}

const TIMER_PREVIEW_STATE_KEYS = ['idle', 'holding', 'ready', 'running'];
let timerPreviewState = 'ready';

/** Toggle a control's disabled state plus its dimmed row and reason tooltip. */
function setControlDisabled(el, disabled, reason = '') {
  if (!el) return;
  const on = Boolean(disabled);
  el.disabled = on;
  if (on) el.setAttribute('aria-disabled', 'true');
  else el.removeAttribute('aria-disabled');
  const field = el.closest?.('.field, .switch-row');
  if (field) field.classList.toggle('is-disabled', on);
  const target = field || el.parentElement;
  if (!target) return;
  if (on && reason) target.setAttribute('data-tooltip', reason);
  else target.removeAttribute('data-tooltip');
  target.removeAttribute('title');
}

function syncCubePreview(form, c) {
  const card = form?.querySelector('[data-cube-preview]');
  if (!card) return;
  const model = cubePreviewModel(c);
  card.dataset.gloss = model.gloss ? 'true' : 'false';
  const setText = (selector, text) => {
    const el = card.querySelector(selector);
    if (el) el.textContent = text;
  };
  setText('[data-cube-preview-finish]', `${model.gloss ? 'Glossy' : 'Matte'} · ${model.darkness}% dark`);
  setText('[data-cube-preview-highlight]', model.highlightLabel);
  setText('[data-cube-preview-dim]', `${model.dimLevel}%`);
  const body = card.querySelector('[data-cube-body]');
  if (body) {
    body.setAttribute('fill', model.body);
    body.setAttribute('stroke', model.body);
  }
  const plateFills = { U: model.bodyTop, F: model.bodyFront, R: model.bodyRight };
  for (const plate of card.querySelectorAll('[data-cube-plate]')) {
    const fill = plateFills[plate.getAttribute('data-cube-plate')];
    if (fill) plate.setAttribute('fill', fill);
  }
  const cells = new Map(model.cells.map((cell) => [cell.key, cell]));
  for (const rect of card.querySelectorAll('[data-cube-cell]')) {
    const cell = cells.get(rect.getAttribute('data-cube-cell'));
    if (cell) rect.setAttribute('fill', cell.fill);
  }
  for (const halo of card.querySelectorAll('[data-cube-halo]')) {
    const cell = cells.get(halo.getAttribute('data-cube-halo'));
    if (!cell) continue;
    halo.setAttribute('stroke', model.haloColor);
    halo.setAttribute('stroke-width', String(model.haloWidth));
    if (cell.needsHalo) halo.removeAttribute('display');
    else halo.setAttribute('display', 'none');
  }
  for (const ring of card.querySelectorAll('[data-cube-ring]')) {
    const cell = cells.get(ring.getAttribute('data-cube-ring'));
    if (!cell) continue;
    ring.setAttribute('stroke', model.highlightColor);
    ring.setAttribute('stroke-width', String(model.ringWidth));
    if (cell.outlined) ring.removeAttribute('display');
    else ring.setAttribute('display', 'none');
  }
}

function syncTimerPreview(form, c = state.customization) {
  const card = form?.querySelector('[data-timer-preview]');
  if (!card) return;
  const model = timerPreviewModel(c);
  const nextState = TIMER_PREVIEW_STATE_KEYS.includes(timerPreviewState) ? timerPreviewState : 'ready';
  card.dataset.state = nextState;
  card.style.setProperty('--timer-preview-idle', model.colors.idle);
  card.style.setProperty('--timer-preview-hold', model.colors.hold);
  card.style.setProperty('--timer-preview-ready', model.colors.ready);
  card.style.setProperty('--timer-preview-running', model.colors.running);
  const clock = card.querySelector('[data-timer-preview-clock]');
  if (clock) {
    clock.textContent = model.sample;
    clock.style.fontSize = `${model.fontSize}px`;
  }
  for (const btn of card.querySelectorAll('[data-timer-preview-state]')) {
    const active = btn.getAttribute('data-timer-preview-state') === nextState;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

/** Refresh derived labels, disabled states and active chips after a render. */
function syncCustomizationControls() {
  const form = els.settingsForm;
  if (!form) return;
  const c = state.customization;

  const themeInput = form.querySelector('input[type="hidden"][data-cust="theme"]');
  if (themeInput) themeInput.value = c.theme;
  for (const btn of form.querySelectorAll('[data-action="pick-theme"]')) {
    const active = btn.dataset.theme === c.theme;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  const accentInput = form.querySelector('input[type="hidden"][data-cust="accent"]');
  if (accentInput) accentInput.value = c.accent;
  for (const btn of form.querySelectorAll('[data-action="pick-accent"]')) {
    const active = btn.dataset.accent === c.accent;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  const customAccentInput = form.querySelector('[data-cust="customAccent"]');
  if (customAccentInput) customAccentInput.value = normalizeHex(c.customAccent);
  const customAccentWrap = form.querySelector('.accent-custom');
  if (customAccentWrap) {
    customAccentWrap.classList.toggle('is-active', c.accent === 'custom');
    const hexCode = customAccentWrap.querySelector('.color-hex');
    if (hexCode) hexCode.textContent = normalizeHex(c.customAccent);
  }

  for (const btn of form.querySelectorAll('[data-action="pick-palette"]')) {
    const preset = PALETTE_PRESETS[btn.dataset.palette];
    const active = Boolean(preset) && FACE_KEYS.every((f) => normalizeHex(c.cube.palette[f]) === normalizeHex(preset.palette[f]));
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const face of FACE_KEYS) {
    const input = form.querySelector(`[data-cust="cube.palette.${face}"]`);
    if (input && document.activeElement !== input) input.value = normalizeHex(c.cube.palette[face]);
  }
  const bg = c.background;
  for (const section of form.querySelectorAll('[data-bg-section]')) {
    section.hidden = section.dataset.bgSection !== bg.mode;
  }
  for (const btn of form.querySelectorAll('[data-action="pick-gradient"]')) {
    const active = btn.dataset.gradient === bg.gradient;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  const gradientSelect = form.querySelector('[data-cust="background.gradient"]');
  if (gradientSelect) gradientSelect.value = bg.gradient;

  const dropzone = form.querySelector('[data-bg-dropzone]');
  if (dropzone) {
    const name = bg.image || '';
    dropzone.classList.toggle('has-image', Boolean(name));
    const thumb = dropzone.querySelector('[data-bg-thumb]');
    if (thumb) {
      thumb.hidden = !name;
      thumb.style.backgroundImage = name ? `url("${backgroundUrl(name)}")` : '';
    }
    const label = dropzone.querySelector('[data-bg-file-name]');
    if (label) label.textContent = name || 'Drop an image or GIF here';
    const removeBtn = form.querySelector('[data-action="remove-background"]');
    if (removeBtn) removeBtn.disabled = !name;
  }
  const panelOpts = form.querySelector('[data-panel-opts]');
  if (panelOpts) {
    panelOpts.hidden = !bg.panelTranslucent;
    panelOpts.classList.toggle('is-disabled', !bg.panelTranslucent);
  }

  // Background controls that the active background type does not read are
  // dimmed and disabled instead of silently doing nothing.
  const themeBg = bg.mode === 'theme';
  const imageBg = bg.mode === 'image';
  const bgAdjustReason = 'Only applies to Solid, Gradient, or custom image backgrounds.';
  const imageOnlyReason = 'Only applies to a custom image or GIF background.';
  for (const path of ['background.dim', 'background.brightness']) {
    setControlDisabled(form.querySelector(`[data-cust="${path}"]`), themeBg, bgAdjustReason);
  }
  setControlDisabled(
    form.querySelector('[data-cust="background.blur"]'),
    themeBg || bg.mode === 'solid',
    'Only applies to Gradient or custom image backgrounds.',
  );
  setControlDisabled(form.querySelector('[data-cust="background.fit"]'), !imageBg, imageOnlyReason);
  setControlDisabled(form.querySelector('[data-cust="background.position"]'), !imageBg, imageOnlyReason);
  const scopeDisabled = themeBg && !bg.panelTranslucent;
  const scopeInput = form.querySelector('[data-cust="background.scope"]');
  setControlDisabled(
    scopeInput,
    scopeDisabled,
    'Available with a custom background or frosted translucent panels.',
  );
  const scopeHint = scopeInput?.closest('.field')?.querySelector('[data-field-hint]');
  if (scopeHint) {
    scopeHint.textContent = scopeDisabled
      ? 'Available with a custom background or frosted translucent panels.'
      : 'Timer only keeps Solver, Algorithms, and Trainer in the theme color.';
  }
  setControlDisabled(form.querySelector('[data-cust="background.autoTextContrast"]'), themeBg, bgAdjustReason);
  const adjustHint = form.querySelector('[data-bg-adjust-hint]');
  if (adjustHint) adjustHint.textContent = backgroundAdjustHint(bg);

  const follow = form.querySelector('[data-highlight-follow-accent]');
  if (follow) follow.checked = c.cube.highlight.color === 'accent';
  const followAccent = c.cube.highlight.color === 'accent';
  const hlColorInput = form.querySelector('[data-cust="cube.highlight.color"]');
  if (hlColorInput) {
    if (followAccent) hlColorInput.value = normalizeHex(highlightColorFor(c));
    setControlDisabled(hlColorInput, followAccent, 'Turn off Follow accent color to choose a custom outline color.');
  }

  setControlDisabled(
    form.querySelector('[data-cust="timer.colors.ready"]'),
    c.timer.colors.readyFollow,
    'Turn off Ready color follows accent to choose a custom ready color.',
  );
  setControlDisabled(
    form.querySelector('[data-cust="timer.colors.running"]'),
    c.timer.colors.runningDefault,
    'Turn off Running color uses theme text to choose a custom running color.',
  );

  const alerts = form.querySelector('[data-audio-alerts]');
  if (alerts && timerView && typeof timerView.getAudioAlerts === 'function') {
    alerts.checked = timerView.getAudioAlerts();
  }

  for (const el of form.querySelectorAll('input[type="range"][data-cust]')) {
    if (document.activeElement !== el && c) {
      const value = getPath(c, el.dataset.cust);
      if (value !== undefined && value !== null && String(value) !== el.value) el.value = String(value);
    }
    const out = form.querySelector(`[data-out="${el.dataset.cust}"]`);
    if (out) out.textContent = formatRangeOutput(el);
  }
  // Keep selects and switches in sync when state changes programmatically
  // (background import/removal, presets, timer mirrors), not only by clicking.
  if (c) {
    for (const el of form.querySelectorAll('select[data-cust]')) {
      if (document.activeElement === el) continue;
      const path = el.dataset.cust;
      if (path === 'background.gradient') continue; // handled above (kept for clarity)
      const value = getPath(c, path);
      if (value !== undefined && value !== null && String(value) !== el.value) el.value = String(value);
    }
    for (const el of form.querySelectorAll('input[type="checkbox"][data-cust]')) {
      if (document.activeElement === el) continue;
      const value = getPath(c, el.dataset.cust);
      if (value !== undefined && el.checked !== Boolean(value)) el.checked = Boolean(value);
    }
  }
  for (const field of form.querySelectorAll('.field-color')) {
    const input = field.querySelector('input[type="color"]');
    const code = field.querySelector('.color-hex');
    if (input && code) code.textContent = normalizeHex(input.value);
  }

  // Solver tab: dim Recognition scale and Lookahead overlap when recognition is off.
  const recogToggle = form.querySelector('[data-path="recog.enabled"]');
  const recogFields = form.querySelector('[data-recog-fields]');
  if (recogToggle && recogFields) {
    const on = recogToggle.checked;
    recogFields.classList.toggle('is-disabled', !on);
    for (const input of recogFields.querySelectorAll('[data-recog-dependent]')) input.disabled = !on;
  }
  syncCubePreview(form, c);
  syncTimerPreview(form, c);
  syncUpdateUi();
  if (typeof isSettingsSearching === 'function' && isSettingsSearching()) {
    applySettingsSearchState();
  }
}

function isSettingsSearching() {
  return Boolean(state.settingsSearch && state.settingsSearch.trim());
}

const SETTINGS_TAB_RESET_LABELS = {
  appearance: 'Reset appearance',
  background: 'Reset background',
  cube: 'Reset cube',
  timer: 'Reset timer',
  audio: 'Reset audio',
};

/** Which drawer footer is visible: normal tab footers, or the search footer. */
function syncSettingsFooter() {
  const searching = isSettingsSearching();
  if (els.settingsFootSolver) els.settingsFootSolver.hidden = searching || state.settingsTab !== 'solver';
  if (els.settingsFootLive) els.settingsFootLive.hidden = searching || state.settingsTab === 'solver';
  if (els.settingsFootSearch) els.settingsFootSearch.hidden = !searching;
  if (els.btnSettingsReset) {
    els.btnSettingsReset.textContent = 'Reset Solver defaults';
    els.btnSettingsReset.setAttribute('aria-label', 'Reset Solver defaults');
  }
  if (els.btnSettingsTabReset) {
    // Each live-save tab has its own reset scope; label the button for that
    // tab and leave it hidden on Solver/search and on Updates & Data (where the
    // appearance reset lives in the panel itself).
    const label = SETTINGS_TAB_RESET_LABELS[state.settingsTab] || '';
    const show = !searching && Boolean(label);
    els.btnSettingsTabReset.hidden = !show;
    if (show) {
      els.btnSettingsTabReset.textContent = label;
      els.btnSettingsTabReset.setAttribute('aria-label', label);
    } else {
      els.btnSettingsTabReset.removeAttribute('aria-label');
    }
  }
  syncSolverDirtyIndicator();
}

/** Show the tab strip's edge fade only on sides that have more tabs to scroll. */
function updateSettingsTabOverflow() {
  const host = els.settingsTabs;
  if (!host) return;
  const maxScroll = Math.max(0, host.scrollWidth - host.clientWidth);
  host.classList.toggle('can-scroll-left', host.scrollLeft > 1);
  host.classList.toggle('can-scroll-right', host.scrollLeft < maxScroll - 1);
}

/** Keep the active tab fully visible inside the horizontally scrollable strip. */
function scrollActiveSettingsTabIntoView({ animate = true } = {}) {
  const host = els.settingsTabs;
  if (!host || !host.clientWidth) return;
  const active = (els.settingsTabButtons || []).find((btn) => btn.dataset.settingsTab === state.settingsTab);
  if (!active) return;
  const pad = 28;
  const left = active.offsetLeft;
  const right = left + active.offsetWidth;
  const maxScroll = Math.max(0, host.scrollWidth - host.clientWidth);
  let target = host.scrollLeft;
  if (left - pad < host.scrollLeft) target = Math.max(0, left - pad);
  else if (right + pad > host.scrollLeft + host.clientWidth) target = Math.min(maxScroll, right + pad - host.clientWidth);
  target = Math.max(0, Math.min(maxScroll, target));
  if (Math.abs(target - host.scrollLeft) > 0.5) {
    const behavior = animate && !prefersReducedMotion() ? 'smooth' : 'auto';
    if (typeof host.scrollTo === 'function') host.scrollTo({ left: target, behavior });
    else host.scrollLeft = target;
  }
  updateSettingsTabOverflow();
}

/** True when the Solver section of the drawer has staged edits not yet applied. */
function hasPendingSolverEdits() {
  const form = els.settingsForm;
  if (!form || !form.querySelector('[data-path]')) return false;
  const draft = readSettingsForm(form, state.settings);
  return JSON.stringify(draft) !== JSON.stringify(state.settings);
}

/** Mirror pending Solver edits on the Solver tab, its footer and the Review action. */
function syncSolverDirtyIndicator() {
  const dirty = hasPendingSolverEdits();
  if (els.settingsSolverDirty) els.settingsSolverDirty.hidden = !dirty;
  if (els.btnSettingsReviewSolver) els.btnSettingsReviewSolver.hidden = !dirty;
  if (els.settingsTabSolver) els.settingsTabSolver.classList.toggle('has-pending', dirty);
}

function applySettingsSearchState() {
  const form = els.settingsForm;
  if (!form) return;
  const wasActive = Boolean(els.settingsDrawer?.classList.contains('is-searching'));
  const query = state.settingsSearch || '';
  const active = Boolean(query.trim());
  const res = applySettingsSearch(form, query);
  els.settingsDrawer?.classList.toggle('is-searching', active);
  form.classList.toggle('is-search-empty', active && res.matches === 0);
  form.dataset.searchMatches = String(res.matches);
  if (els.btnSettingsSearchClear) els.btnSettingsSearchClear.hidden = !active;
  if (els.settingsSearchEmpty) {
    els.settingsSearchEmpty.hidden = !active || res.matches > 0;
    if (active && res.matches === 0) {
      els.settingsSearchEmpty.textContent = `No settings match \u201c${query.trim()}\u201d.`;
    }
  }
  if (els.settingsSearchCount) {
    els.settingsSearchCount.textContent = active
      ? (res.matches === 1 ? '1 setting matches' : `${res.matches} settings match`)
      : '';
  }
  syncSettingsFooter();
  if (active || wasActive) {
    positionSettingsTabThumb({ animate: false });
    // The tab strip is display:none while searching, which can reset its
    // scroll position; restore the active tab and edge fades when it returns.
    if (!active) scrollActiveSettingsTabIntoView({ animate: false });
  }
}

function setSettingsSearch(query) {
  state.settingsSearch = String(query ?? '');
  if (els.settingsSearch && els.settingsSearch.value !== state.settingsSearch) {
    els.settingsSearch.value = state.settingsSearch;
  }
  applySettingsSearchState();
}

function clearSettingsSearch({ focus = false } = {}) {
  setSettingsSearch('');
  if (focus) els.settingsSearch?.focus({ preventScroll: true });
}

function setSettingsTab(tab, options = {}) {
  const next = SETTINGS_TABS.includes(tab) ? tab : 'solver';
  state.settingsTab = next;
  for (const btn of els.settingsTabButtons || []) {
    const active = btn.dataset.settingsTab === next;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
  }
  for (const panel of els.settingsForm.querySelectorAll('[data-settings-panel]')) {
    panel.hidden = panel.dataset.settingsPanel !== next;
  }
  syncSettingsFooter();
  els.settingsForm.scrollTop = 0;
  positionSettingsTabThumb({ animate: options.animate !== false });
  scrollActiveSettingsTabIntoView({ animate: options.animate !== false });
  syncCustomizationControls();
  applySettingsSearchState();
}

function rerenderSettingsPanel(tab) {
  const panel = settingsPanelEl(tab);
  if (!panel) return;
  panel.innerHTML = renderSettingsPanel(tab, state.settings, state.preferences, state.customization);
  syncCustomizationControls();
  applySettingsSearchState();
}

function rerenderAllSettingsPanels() {
  if (!els.settingsForm || els.settingsDrawer.hidden) return;
  els.settingsForm.innerHTML = renderSettingsForm(state.settings, state.preferences, state.customization);
  setSettingsTab(state.settingsTab);
}

/** Mirror Timer popover / store hold-delay changes into customization. */
function syncHoldDelayFromTimer(delay) {
  const value = Number(delay);
  if (!Number.isFinite(value)) return;
  const rounded = Math.min(550, Math.max(0, Math.round(value)));
  if (state.customization.timer.holdDelayMs === rounded) return;
  const clean = sanitizeCustomization({
    ...state.customization,
    timer: { ...state.customization.timer, holdDelayMs: rounded },
  });
  if (clean.timer.holdDelayMs === state.customization.timer.holdDelayMs) return;
  state.customization = clean;
  state.settings = { ...state.settings, customization: clean };
  applyCustomizationDom(document.documentElement, clean, state.preferences);
  if (els.settingsForm && !els.settingsDrawer.hidden) {
    const input = els.settingsForm.querySelector('[data-cust="timer.holdDelayMs"]');
    if (input && document.activeElement !== input) {
      input.value = String(clean.timer.holdDelayMs);
      const out = els.settingsForm.querySelector('[data-out="timer.holdDelayMs"]');
      if (out) out.textContent = formatRangeOutput(input);
    }
  }
  saveSettings(state.settings).then((res) => {
    if (res && res.ok === false) console.warn('Customization was not saved:', res.error);
  });
}

function commitCustomizationFromForm({ persist = true } = {}) {
  const next = readCustomizationForm(els.settingsForm, state.customization);
  const clean = setCustomization(next, { persist, prev: state.customization });
  syncCustomizationControls();
  return clean;
}

function applyPaletteToForm(palette) {
  if (!palette) return;
  for (const face of FACE_KEYS) {
    const input = els.settingsForm.querySelector(`[data-cust="cube.palette.${face}"]`);
    if (input && palette[face]) input.value = normalizeHex(palette[face]);
  }
  commitCustomizationFromForm({ persist: true });
}

function setResetConfirm(open) {
  const row = els.settingsForm.querySelector('[data-reset-confirm]');
  const btn = els.settingsForm.querySelector('[data-action="reset-appearance"]');
  if (row) row.hidden = !open;
  if (btn) btn.hidden = Boolean(open);
}

function handleCustomizationControlChange(el, { persist = true } = {}) {
  const form = els.settingsForm;
  if (el && el.matches?.('[data-cust="customAccent"]')) {
    const accentInput = form.querySelector('input[type="hidden"][data-cust="accent"]');
    if (accentInput) accentInput.value = 'custom';
  }
  const next = readCustomizationForm(form, state.customization);
  const clean = setCustomization(next, { persist, prev: state.customization });
  syncCustomizationControls();
  return clean;
}

function setBackgroundMessage(text, isError = false) {
  setSettingsMessage('[data-bg-error]', text, isError);
}

function applyBackgroundResult(name) {
  setBackgroundMessage('');
  const next = sanitizeCustomization({
    ...state.customization,
    background: { ...state.customization.background, mode: 'image', image: name },
  });
  setCustomization(next, { persist: true, prev: state.customization });
  syncCustomizationControls();
}

async function chooseBackgroundImage() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.chooseBackground !== 'function') {
    setBackgroundMessage('Custom backgrounds are only available in the desktop app.', true);
    return;
  }
  let res;
  try {
    res = await bridge.chooseBackground(state.customization.background.image || '');
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    if (!(res && res.canceled)) {
      setBackgroundMessage((res && res.error) || 'Could not set that background image.', true);
    }
    return;
  }
  if (res.canceled) return;
  applyBackgroundResult(res.name);
}

async function importDroppedBackground(file) {
  if (!file) return;
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  if (!BACKGROUND_EXTENSIONS.includes(ext)) {
    setBackgroundMessage('Choose a PNG, JPG, WebP or GIF image.', true);
    return;
  }
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.importBackgroundFile !== 'function') {
    setBackgroundMessage('Drop images from Explorer in the CubeSolver desktop app.', true);
    return;
  }
  let res;
  try {
    res = await bridge.importBackgroundFile(file, state.customization.background.image || '');
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    setBackgroundMessage((res && res.error) || 'Could not import that image.', true);
    return;
  }
  applyBackgroundResult(res.name);
}

// Tauri native drag-drop delivers an absolute file path instead of an HTML5
// File (WebView2 exposes no path on File objects). Only the basename is
// validated here; Rust checks the real file and copies it into backgrounds/.
async function importDroppedBackgroundPath(sourcePath) {
  const text = String(sourcePath || '');
  if (!text) return;
  const base = text.split(/[\\/]/).pop() || text;
  const ext = base.includes('.') ? base.split('.').pop().toLowerCase() : '';
  if (!BACKGROUND_EXTENSIONS.includes(ext)) {
    setBackgroundMessage('Choose a PNG, JPG, WebP or GIF image.', true);
    return;
  }
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.importBackgroundPath !== 'function') {
    setBackgroundMessage('Drop images from Explorer in the CubeSolver desktop app.', true);
    return;
  }
  let res;
  try {
    res = await bridge.importBackgroundPath(text, state.customization.background.image || '');
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    setBackgroundMessage((res && res.error) || 'Could not import that image.', true);
    return;
  }
  applyBackgroundResult(res.name);
}

function clearBackgroundImage() {
  setBackgroundMessage('');
  const bg = state.customization.background;
  const next = sanitizeCustomization({
    ...state.customization,
    background: {
      ...bg,
      image: '',
      mode: bg.mode === 'image' ? 'theme' : bg.mode,
    },
  });
  setCustomization(next, { persist: true, prev: state.customization });
  syncCustomizationControls();
}

/** Appearance-only preferences, so tab resets never touch Timer's Déjà vu switch. */
function appearancePreferences() {
  const d = defaultPreferences();
  return {
    ...state.preferences,
    libraryPreview: d.libraryPreview,
    cubeStyle: d.cubeStyle,
    reduceMotion: d.reduceMotion,
  };
}

function resetSettingsTab(tab = state.settingsTab) {
  if (!tab || tab === 'solver' || tab === 'data') return;
  const d = defaultCustomization();
  const prev = state.customization;
  let next = state.customization;
  if (tab === 'appearance') {
    next = {
      ...state.customization,
      theme: d.theme, accent: d.accent, customAccent: d.customAccent,
      monoFont: d.monoFont, density: d.density, borders: d.borders,
    };
    applyPreferences(appearancePreferences(), { persist: true });
  } else if (tab === 'background') {
    next = { ...state.customization, background: d.background };
  } else if (tab === 'cube') {
    next = { ...state.customization, cube: d.cube };
  } else if (tab === 'timer') {
    next = { ...state.customization, timer: d.timer };
    applyPreferences({
      ...state.preferences,
      dejaVuScrambles: defaultPreferences().dejaVuScrambles,
      autoNewScramble: defaultPreferences().autoNewScramble,
    }, { persist: true });
  } else if (tab === 'audio') {
    next = { ...state.customization, audio: d.audio };
    try { timerView?.setAudioAlerts?.(true); } catch { /* ignore */ }
  } else {
    return;
  }
  setCustomization(next, { persist: true, prev });
  rerenderSettingsPanel(tab);
}

function resetAllAppearance() {
  const prev = state.customization;
  setCustomization(defaultCustomization(), { persist: true, prev });
  applyPreferences(appearancePreferences(), { persist: true });
  try { timerView?.setAudioAlerts?.(true); } catch { /* ignore */ }
  rerenderAllSettingsPanels();
}

async function exportThemePreset() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.exportThemePreset !== 'function') {
    setSettingsMessage('[data-preset-message]', 'Export is only available in the desktop app.', true);
    return;
  }
  const payload = buildThemePresetExport(state.customization);
  let res;
  try {
    res = await bridge.exportThemePreset(payload);
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    setSettingsMessage('[data-preset-message]', (res && res.error) || 'Could not export the theme preset.', true);
    return;
  }
  if (res.canceled) return;
  let message = res.fileName ? `Saved ${res.fileName}.` : 'Theme preset exported.';
  if (payload.omittedBackgroundImage) {
    message += ' The custom background image is local to this PC and was not included.';
  }
  setSettingsMessage('[data-preset-message]', message, false);
}

async function importThemePreset() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.importThemePreset !== 'function') {
    setSettingsMessage('[data-preset-message]', 'Import is only available in the desktop app.', true);
    return;
  }
  let res;
  try {
    res = await bridge.importThemePreset();
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    setSettingsMessage('[data-preset-message]', (res && res.error) || 'Could not read that theme preset.', true);
    return;
  }
  if (res.canceled) return;
  const parsed = parseThemePresetImport(res.text);
  if (!parsed.ok) {
    setSettingsMessage('[data-preset-message]', parsed.error, true);
    return;
  }
  setCustomization(parsed.customization, { persist: true, prev: state.customization });
  els.settingsForm.innerHTML = renderSettingsForm(state.settings, state.preferences, state.customization);
  setSettingsTab(state.settingsTab);
  let message = 'Theme preset imported.';
  if (parsed.omittedBackgroundImage) {
    message += ' The custom background image was not part of the file, so the background switched to the theme color.';
  }
  setSettingsMessage('[data-preset-message]', message, false);
}

async function openDataFolder() {
  const bridge = window.cubesolver;
  if (!bridge || typeof bridge.openDataFolder !== 'function') {
    setSettingsMessage('[data-data-message]', 'The data folder is only available in the desktop app.', true);
    return;
  }
  let res;
  try {
    res = await bridge.openDataFolder();
  } catch (err) {
    res = { ok: false, error: err?.message || String(err) };
  }
  if (!res || res.ok === false) {
    setSettingsMessage('[data-data-message]', (res && res.error) || 'Could not open the data folder.', true);
  } else {
    setSettingsMessage('[data-data-message]', '');
  }
}

function testAudioSound(kind) {
  commitCustomizationFromForm({ persist: true });
  try { timerView?.testAudio?.(kind); } catch (err) { console.warn('Audio test failed:', err); }
}

function commitSettingsFromSearch() {
  const previewDraft = readPreferencesForm(els.settingsForm, state.preferences);
  const customizationDraft = readCustomizationForm(els.settingsForm, state.customization);
  const draft = readSettingsForm(els.settingsForm, state.settings);
  draft.customization = customizationDraft;
  if (JSON.stringify(previewDraft) !== JSON.stringify(state.preferences)) {
    applyPreferences(previewDraft, { persist: true });
  }
  if (JSON.stringify(customizationDraft) !== JSON.stringify(state.customization)) {
    setCustomization(customizationDraft, { persist: true, prev: state.customization });
  }
  const solverChanged = JSON.stringify(draft) !== JSON.stringify(state.settings);
  if (solverChanged) {
    state.settings = draft;
    saveSettings(draft);
  }
  syncSolverDirtyIndicator();
  closeSettings();
  // Only re-solve when a solver search result actually changed and the Solver
  // view is visible (no background solves from Timer or Algorithms).
  if (solverChanged && document.body.dataset.view === 'solver') {
    if (String(els.input.value || '').trim()) solveScramble(els.input.value);
    else generateAndSolve();
  }
}

function syncSettingsButton(open) {
  if (!els.btnSettings) return;
  els.btnSettings.setAttribute('aria-expanded', open ? 'true' : 'false');
  els.btnSettings.classList.toggle('is-active', open);
  document.body.classList.toggle('settings-open', Boolean(open));
}

function openSettings() {
  clearTimeout(drawerTimer);
  state.customization = sanitizeCustomization(state.settings.customization || state.customization);
  state.settingsSearch = '';
  if (els.settingsSearch) els.settingsSearch.value = '';
  els.settingsForm.innerHTML = renderSettingsForm(state.settings, state.preferences, state.customization);
  setSettingsTab(state.settingsTab || 'solver', { animate: false });
  syncSettingsButton(true);
  els.drawerBackdrop.hidden = false;
  els.settingsDrawer.hidden = false;
  els.settingsDrawer.classList.remove('is-closing');
  els.drawerBackdrop.classList.remove('is-closing');
  // Restart the slide-in transition from the off-screen position.
  void els.settingsDrawer.offsetWidth;
  els.settingsDrawer.classList.add('is-open');
  els.drawerBackdrop.classList.add('is-open');
  els.settingsDrawer.setAttribute('aria-hidden', 'false');
  scrollActiveSettingsTabIntoView({ animate: false });
  positionSettingsTabThumb({ animate: false });
  updateSettingsTabOverflow();
  els.btnSettingsClose.focus({ preventScroll: true });
}

function closeSettings() {
  if (els.settingsDrawer.hidden || els.settingsDrawer.classList.contains('is-closing')) return;
  if (isSettingsSearching()) clearSettingsSearch();
  persistPendingCustomization();
  syncSettingsButton(false);
  els.settingsDrawer.setAttribute('aria-hidden', 'true');
  els.settingsDrawer.classList.remove('is-open');
  els.drawerBackdrop.classList.remove('is-open');
  const finish = () => {
    drawerTimer = 0;
    els.settingsDrawer.hidden = true;
    els.drawerBackdrop.hidden = true;
    els.settingsDrawer.classList.remove('is-closing');
    els.drawerBackdrop.classList.remove('is-closing');
    syncSettingsButton(false);
  };
  clearTimeout(drawerTimer);
  if (prefersReducedMotion()) {
    finish();
  } else {
    els.settingsDrawer.classList.add('is-closing');
    els.drawerBackdrop.classList.add('is-closing');
    drawerTimer = setTimeout(finish, 150);
  }
  els.btnSettings.focus({ preventScroll: true });
}

function isDrawerOpen() {
  return !els.settingsDrawer.hidden && !els.settingsDrawer.classList.contains('is-closing');
}

// Header Settings button toggles the drawer through the same close path as
// Cancel / X / backdrop. Clicks that land while the drawer is still sliding
// shut are ignored so a backdrop close cannot immediately reopen it.
function toggleSettings() {
  if (!els.settingsDrawer || els.settingsDrawer.classList.contains('is-closing')) return;
  if (isDrawerOpen()) closeSettings();
  else openSettings();
}

function bindSettingsEvents() {
  els.settingsSearch?.addEventListener('input', () => {
    setSettingsSearch(els.settingsSearch.value);
  });
  els.settingsSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && isSettingsSearching()) {
      e.preventDefault();
      e.stopPropagation();
      clearSettingsSearch({ focus: true });
    }
  });
  const clearSearch = () => clearSettingsSearch({ focus: true });
  els.btnSettingsSearchClear?.addEventListener('click', clearSearch);
  els.btnSettingsSearchReset?.addEventListener('click', clearSearch);
  els.btnSettingsSearchDone?.addEventListener('click', commitSettingsFromSearch);

  // Solver tab: "Apply & re-solve" commits solver heuristics only. Other tabs
  // apply live and persist immediately, so their footer just closes.
  els.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.settingsTab !== 'solver' && !isSettingsSearching()) {
      commitCustomizationFromForm({ persist: true });
      closeSettings();
      return;
    }
    const previewDraft = readPreferencesForm(els.settingsForm, state.preferences);
    const customizationDraft = readCustomizationForm(els.settingsForm, state.customization);
    const draft = readSettingsForm(els.settingsForm, state.settings);
    draft.customization = customizationDraft;
    if (JSON.stringify(previewDraft) !== JSON.stringify(state.preferences)) {
      applyPreferences(previewDraft, { persist: true });
    }
    if (JSON.stringify(customizationDraft) !== JSON.stringify(state.customization)) {
      setCustomization(customizationDraft, { persist: true, prev: state.customization });
    }
    state.settings = draft;
    saveSettings(draft);
    syncSolverDirtyIndicator();
    closeSettings();
    // Applying settings from Timer or Algorithms saves them quietly; only
    // re-solve when the Solver view is visible (no background solves).
    if (document.body.dataset.view !== 'solver') return;
    if (String(els.input.value || '').trim()) solveScramble(els.input.value);
    else generateAndSolve();
  });

  els.settingsForm.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-path]')) syncSolverDirtyIndicator();
    if (t.matches('input[type="range"][data-cust]')) {
      const out = els.settingsForm.querySelector(`[data-out="${t.dataset.cust}"]`);
      if (out) out.textContent = formatRangeOutput(t);
      handleCustomizationControlChange(t, { persist: false });
      return;
    }
    if (t.matches('input[type="color"][data-cust]')) {
      const field = t.closest('.field-color, .accent-custom');
      const code = field?.querySelector('.color-hex');
      if (code) code.textContent = normalizeHex(t.value);
      handleCustomizationControlChange(t, { persist: false });
    }
  });

  els.settingsForm.addEventListener('change', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'settings-preset') {
      if (t.value !== 'custom') applyPresetToForm(els.settingsForm, t.value);
      syncSolverDirtyIndicator();
      return;
    }
    if (t.matches('[data-pref]')) {
      const next = readPreferencesForm(els.settingsForm, state.preferences);
      if (JSON.stringify(next) !== JSON.stringify(state.preferences)) {
        applyPreferences(next, { persist: true });
      }
      return;
    }
    if (t.matches('[data-audio-alerts]')) {
      try { timerView?.setAudioAlerts?.(Boolean(t.checked)); } catch (err) { console.warn('Audio alert toggle failed:', err); }
      return;
    }
    if (t.matches('[data-highlight-follow-accent]') || t.matches('[data-cust]')) {
      const next = readCustomizationForm(els.settingsForm, state.customization);
      if (t.matches('[data-cust="customAccent"]') || t.matches('[data-highlight-follow-accent]')) {
        return handleCustomizationControlChange(t, { persist: true });
      }
      setCustomization(next, { persist: true, prev: state.customization });
      syncCustomizationControls();
      return;
    }
    if (t.matches('[data-path]')) {
      const draft = readSettingsForm(els.settingsForm, state.settings);
      const sel = els.settingsForm.querySelector('#settings-preset');
      if (sel) sel.value = detectPreset(draft);
      syncCustomizationControls();
      syncSolverDirtyIndicator();
    }
  });

  els.settingsForm.addEventListener('click', (e) => {
    const stateBtn = e.target.closest('[data-timer-preview-state]');
    if (stateBtn) {
      const nextState = stateBtn.getAttribute('data-timer-preview-state');
      if (TIMER_PREVIEW_STATE_KEYS.includes(nextState)) {
        timerPreviewState = nextState;
        syncTimerPreview(els.settingsForm, state.customization);
      }
      blurOnPointer(e, stateBtn);
      return;
    }
    const dropzone = e.target.closest('[data-bg-dropzone]');
    if (dropzone) {
      blurOnPointer(e, dropzone);
      chooseBackgroundImage();
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'check-updates') {
      blurOnPointer(e, btn);
      checkForUpdatesManually();
      return;
    }
    if (action === 'pick-theme') {
      const hidden = els.settingsForm.querySelector('input[type="hidden"][data-cust="theme"]');
      if (hidden) hidden.value = btn.dataset.theme || 'charcoal';
      handleCustomizationControlChange(btn, { persist: true });
      blurOnPointer(e, btn);
      return;
    }
    if (action === 'pick-accent') {
      const hidden = els.settingsForm.querySelector('input[type="hidden"][data-cust="accent"]');
      if (hidden) hidden.value = btn.dataset.accent || 'mint';
      handleCustomizationControlChange(btn, { persist: true });
      blurOnPointer(e, btn);
      return;
    }
    if (action === 'pick-gradient') {
      const select = els.settingsForm.querySelector('select[data-cust="background.gradient"]');
      if (select) select.value = btn.dataset.gradient || 'midnight';
      handleCustomizationControlChange(btn, { persist: true });
      blurOnPointer(e, btn);
      return;
    }
    if (action === 'pick-palette') {
      const preset = PALETTE_PRESETS[btn.dataset.palette];
      if (preset) applyPaletteToForm(preset.palette);
      blurOnPointer(e, btn);
      return;
    }
    if (action === 'reset-palette') {
      applyPaletteToForm(WCA_PALETTE);
      blurOnPointer(e, btn);
      return;
    }
    if (action === 'choose-background') {
      blurOnPointer(e, btn);
      chooseBackgroundImage();
      return;
    }
    if (action === 'remove-background') {
      blurOnPointer(e, btn);
      clearBackgroundImage();
      return;
    }
    if (action === 'test-audio') {
      blurOnPointer(e, btn);
      testAudioSound(btn.dataset.sound || 'click');
      return;
    }
    if (action === 'export-preset') {
      blurOnPointer(e, btn);
      exportThemePreset();
      return;
    }
    if (action === 'import-preset') {
      blurOnPointer(e, btn);
      importThemePreset();
      return;
    }
    if (action === 'open-data-folder') {
      blurOnPointer(e, btn);
      openDataFolder();
      return;
    }
    if (action === 'reset-appearance') {
      blurOnPointer(e, btn);
      setResetConfirm(true);
      return;
    }
    if (action === 'confirm-reset-appearance') {
      blurOnPointer(e, btn);
      resetAllAppearance();
      return;
    }
    if (action === 'cancel-reset-appearance') {
      blurOnPointer(e, btn);
      setResetConfirm(false);
    }
  });

  els.settingsForm.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const dropzone = e.target.closest?.('[data-bg-dropzone]');
    if (dropzone) {
      e.preventDefault();
      chooseBackgroundImage();
    }
  });

  // Drag and drop an image/GIF from Explorer onto the Background panel.
  els.settingsForm.addEventListener('dragover', (e) => {
    const dropzone = e.target.closest?.('[data-bg-dropzone]');
    if (!dropzone) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    dropzone.classList.add('is-dragover');
  });
  els.settingsForm.addEventListener('dragleave', (e) => {
    const dropzone = e.target.closest?.('[data-bg-dropzone]');
    if (dropzone) dropzone.classList.remove('is-dragover');
  });
  els.settingsForm.addEventListener('drop', (e) => {
    const dropzone = e.target.closest?.('[data-bg-dropzone]');
    if (!dropzone) return;
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) importDroppedBackground(file);
  });
  // Stop an image dropped outside the drop zone from navigating the window.
  window.addEventListener('dragover', (e) => {
    if (isDrawerOpen() && e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (isDrawerOpen() && e.dataTransfer?.files?.length) e.preventDefault();
  });

  els.settingsTabs?.addEventListener('scroll', () => updateSettingsTabOverflow(), { passive: true });
  els.settingsTabs?.addEventListener('wheel', (e) => {
    const host = els.settingsTabs;
    if (!host || e.ctrlKey || host.scrollWidth <= host.clientWidth + 1) return;
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    host.scrollLeft += e.deltaY;
  }, { passive: false });
  els.settingsTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-settings-tab]');
    if (!btn) return;
    setSettingsTab(btn.dataset.settingsTab);
    blurOnPointer(e, btn);
  });
  els.settingsTabs?.addEventListener('keydown', (e) => {
    const current = e.target.closest?.('[data-settings-tab]');
    if (!current) return;
    const idx = SETTINGS_TABS.indexOf(current.dataset.settingsTab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % SETTINGS_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SETTINGS_TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setSettingsTab(SETTINGS_TABS[next]);
    const nextBtn = (els.settingsTabButtons || []).find((b) => b.dataset.settingsTab === SETTINGS_TABS[next]);
    nextBtn?.focus();
  });
  els.settingsDrawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSettings();
    }
  });

  els.btnSettingsReset.addEventListener('click', () => {
    // Reset only solver heuristics; appearance, customization and preview
    // preferences stay untouched.
    els.settingsForm.innerHTML = renderSettingsForm(defaultSettings(), state.preferences, state.customization);
    setSettingsTab('solver');
    els.settingsForm.scrollTop = 0;
  });
  els.btnSettingsTabReset?.addEventListener('click', () => resetSettingsTab(state.settingsTab));
  els.btnSettingsReviewSolver?.addEventListener('click', () => {
    setSettingsTab('solver');
    els.settingsTabSolver?.focus({ preventScroll: true });
  });
  els.btnSettingsDone?.addEventListener('click', closeSettings);
  els.btnSettingsCancel.addEventListener('click', closeSettings);
  els.btnSettingsClose.addEventListener('click', closeSettings);
  els.drawerBackdrop.addEventListener('click', closeSettings);
}

// ---------------------------------------------------------------------------
// Case modal
// ---------------------------------------------------------------------------
function isModalOpen() {
  return !els.modal.hidden && !els.modal.classList.contains('is-closing');
}

function openCaseModal(stageIdx) {
  const p = activePlan();
  const st = p?.stages?.[stageIdx];
  if (!st) return;
  const html = renderCaseModal(st, p.crossColor);
  if (!html) return;
  clearTimeout(modalTimer);
  els.modal.innerHTML = html;
  els.modal.hidden = false;
  els.modalBackdrop.hidden = false;
  els.modal.classList.remove('is-closing');
  els.modalBackdrop.classList.remove('is-closing');
  void els.modal.offsetWidth;
  els.modal.classList.add('is-open');
  els.modalBackdrop.classList.add('is-open');
  els.modal.querySelector('[data-close-modal]')?.focus({ preventScroll: true });
}

function closeModal() {
  if (els.modal.hidden || els.modal.classList.contains('is-closing')) return;
  els.modal.classList.remove('is-open');
  els.modalBackdrop.classList.remove('is-open');
  const finish = () => {
    modalTimer = 0;
    els.modal.hidden = true;
    els.modalBackdrop.hidden = true;
    els.modal.classList.remove('is-closing');
    els.modal.innerHTML = '';
  };
  clearTimeout(modalTimer);
  if (prefersReducedMotion()) {
    finish();
  } else {
    els.modal.classList.add('is-closing');
    modalTimer = setTimeout(finish, 150);
  }
}

function bindModalEvents() {
  els.modal.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-modal]')) closeModal();
  });
  els.modalBackdrop.addEventListener('click', closeModal);
}

// ---------------------------------------------------------------------------
// Help sheet
// ---------------------------------------------------------------------------
function isHelpVisible() {
  return Boolean(els.helpModal && !els.helpModal.hidden);
}

function isHelpOpen() {
  return isHelpVisible() && !els.helpModal.classList.contains('is-closing');
}

function setHelpBackgroundInert(on) {
  if (!document.body) return;
  if (!on) {
    for (const el of helpInerted) {
      try { el.inert = false; } catch { /* ignore */ }
    }
    helpInerted = [];
    return;
  }
  if (helpInerted.length) return;
  for (const el of document.body.children) {
    if (!el || el === els.helpModal || el === els.helpBackdrop) continue;
    if (el.id === 'tooltip-layer') continue;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (tag === 'script' || tag === 'style') continue;
    try {
      if (el.inert) continue;
      el.inert = true;
      helpInerted.push(el);
    } catch { /* ignore */ }
  }
}

function helpFocusable() {
  const card = els.helpModal?.querySelector('.help-card');
  if (!card) return [];
  return [...card.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.hidden && el.getClientRects().length > 0);
}

function trapHelpFocus(dir) {
  const items = helpFocusable();
  if (!items.length) return;
  const idx = items.indexOf(document.activeElement);
  const next = idx < 0
    ? items[dir > 0 ? 0 : items.length - 1]
    : items[(idx + dir + items.length) % items.length];
  next.focus({ preventScroll: true });
}

function openHelp() {
  if (!els.helpModal || isHelpOpen()) return;
  const wasClosing = els.helpModal.classList.contains('is-closing');
  if (!wasClosing) {
    const active = document.activeElement;
    helpReturnFocus = active && active !== document.body && !els.helpModal.contains(active)
      ? active
      : null;
  }
  if (isModalOpen()) closeModal();
  if (isDrawerOpen()) closeSettings();
  // Release any held press/scrub first: keyup events are swallowed while the
  // help sheet is open, so a hold left running would get stuck behind it.
  if (document.body.dataset.view === 'solver') clearArrowHold();
  if (document.body.dataset.view === 'timer') timerView?.cancelHeldInput?.();
  if (document.body.dataset.view === 'trainer') trainerView?.cancelHeldInput?.();
  if (document.body.dataset.view === 'algorithms') algorithmsView?.follow?._releaseHeldDirection?.();
  tooltips?.hideNow?.();
  clearTimeout(helpTimer);
  helpTimer = 0;
  els.helpModal.classList.remove('is-closing');
  els.helpBackdrop.classList.remove('is-closing');
  els.helpModal.hidden = false;
  els.helpBackdrop.hidden = false;
  setHelpBackgroundInert(true);
  // Restart the scale/fade transition from the hidden state.
  void els.helpModal.offsetWidth;
  els.helpModal.classList.add('is-open');
  els.helpBackdrop.classList.add('is-open');
  const card = els.helpModal.querySelector('.help-card');
  if (card) {
    card.scrollTop = 0;
    if (typeof card.focus === 'function') card.focus({ preventScroll: true });
  }
}

function closeHelp() {
  if (!els.helpModal || els.helpModal.hidden || els.helpModal.classList.contains('is-closing')) return;
  clearTimeout(helpTimer);
  helpTimer = 0;
  els.helpModal.classList.remove('is-open');
  els.helpBackdrop.classList.remove('is-open');
  const finish = () => {
    helpTimer = 0;
    els.helpModal.hidden = true;
    els.helpBackdrop.hidden = true;
    els.helpModal.classList.remove('is-closing');
    els.helpBackdrop.classList.remove('is-closing');
    setHelpBackgroundInert(false);
    const target = helpReturnFocus;
    helpReturnFocus = null;
    if (target && target.isConnected && target.getClientRects().length > 0) {
      try { target.focus({ preventScroll: true }); return; } catch { /* ignore */ }
    }
    els.btnHelp?.focus?.({ preventScroll: true });
  };
  if (prefersReducedMotion()) {
    finish();
    return;
  }
  els.helpModal.classList.add('is-closing');
  els.helpBackdrop.classList.add('is-closing');
  helpTimer = setTimeout(finish, 150);
}

function bindHelpEvents() {
  els.btnHelp?.addEventListener('click', (e) => {
    blurOnPointer(e, els.btnHelp);
    openHelp();
  });
  els.helpBackdrop?.addEventListener('click', closeHelp);
  els.helpModal?.addEventListener('click', (e) => {
    if (e.target === els.helpModal || e.target.closest?.('[data-help-close]')) closeHelp();
  });
  // Capture-phase listener: while the help sheet is open it owns every key so
  // the workspace underneath (Solver, Timer, Trainer, Algorithms) never reacts.
  // Closed, it catches `?` / F1 globally before the views see the key.
  document.addEventListener('keydown', (e) => {
    if (isHelpVisible()) {
      if (isHelpOpen() && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeHelp();
        return;
      }
      if (isHelpOpen() && e.key === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        trapHelpFocus(e.shiftKey ? -1 : 1);
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      const interactive = isHelpOpen() && target && els.helpModal.contains(target)
        ? target.closest('button, a[href], [role="button"], [role="link"], input, select, textarea')
        : null;
      if (interactive && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) {
        // Allow native button/link activation, but keep it away from the views.
        e.stopImmediatePropagation();
        return;
      }
      if (e.key === 'F1' || e.code === 'F1') e.preventDefault();
      // Swallow workspace shortcuts; leave default actions (scrolling the help
      // card with arrows/Page keys/Space) alone.
      e.stopImmediatePropagation();
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const isF1 = e.key === 'F1' || e.code === 'F1';
    const isQuestion = e.key === '?' || (e.shiftKey && e.key === '/');
    if (!isF1 && !isQuestion) return;
    if (isQuestion) {
      const t = e.target;
      const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (t && (t.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select')) return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    openHelp();
  }, true);
  document.addEventListener('keyup', (e) => {
    if (isHelpVisible()) e.stopImmediatePropagation();
  }, true);
}

// ---------------------------------------------------------------------------
// Cube viewer
// ---------------------------------------------------------------------------
function nullView() {
  return {
    setFacelets() {}, setHighlight() {},
    animateMove(_move, _facelets, _duration, _highlightKeys, onProgress) {
      onProgress?.(1);
      return Promise.resolve();
    },
    animateSequence(steps) {
      for (const step of Array.isArray(steps) ? steps : []) {
        if (!step) continue;
        const keys = typeof step.highlightKeys === 'function' ? step.highlightKeys() : step.highlightKeys;
        this.setFacelets(step.facelets, keys);
        step.onProgress?.(1);
      }
      return Promise.resolve();
    },
    finishAnimation() {}, flipView() {}, resetView() {}, setCrossColor() {}, setBaseColor() {},
    setCrossFaceDown() {}, applyCubeCustomization() {}, resize() {}, dispose() {},
  };
}

function initCube() {
  try {
    cubeView = new CubeView(els.cubeMount, { onOrbit: () => tooltips?.hideNow() });
    cubeView.setFacelets(SOLVED_FACELETS, []);
  } catch (err) {
    console.warn('3D cube viewer unavailable:', err);
    cubeView = nullView();
    els.cubeMount.innerHTML = '<div class="cube-fallback">3D viewer unavailable (WebGL could not start). The timeline, explanations and case library still work.</div>';
  }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
function blurOnPointer(e, el) {
  if (e && e.detail > 0 && el && el.blur) el.blur();
}

function positionModeThumb({ animate = true } = {}) {
  if (!els.modeTabs) return;
  const thumb = els.modeTabs.querySelector('.mode-tab-thumb');
  if (!thumb) return;
  const active = els.modeTabs.querySelector('.mode-tab.is-active');
  if (!active) {
    thumb.style.opacity = '0';
    return;
  }
  const hostRect = els.modeTabs.getBoundingClientRect();
  const activeRect = active.getBoundingClientRect();
  if (!activeRect.width || !hostRect.width) return;
  const x = activeRect.left - hostRect.left - els.modeTabs.clientLeft + els.modeTabs.scrollLeft;
  const y = activeRect.top - hostRect.top - els.modeTabs.clientTop + els.modeTabs.scrollTop;
  if (!animate) thumb.classList.add('is-no-anim');
  thumb.style.opacity = '1';
  thumb.style.width = `${activeRect.width}px`;
  thumb.style.height = `${activeRect.height}px`;
  thumb.style.top = '0px';
  thumb.style.left = '0px';
  thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  if (!animate) {
    void thumb.offsetWidth;
    thumb.classList.remove('is-no-anim');
  }
}

// Sliding accent bar under the active Settings section. Measured in the
// scroll container's content coordinates so it tracks horizontal scrolling.
function positionSettingsTabThumb({ animate = true } = {}) {
  const host = els.settingsTabs;
  const thumb = els.settingsTabThumb || host?.querySelector('.settings-tab-thumb');
  if (!host || !thumb) return;
  const active = (els.settingsTabButtons || []).find((btn) => btn.classList.contains('is-active'));
  if (!active || els.settingsDrawer?.hidden) {
    thumb.style.opacity = '0';
    return;
  }
  const hostRect = host.getBoundingClientRect();
  const activeRect = active.getBoundingClientRect();
  if (!hostRect.width || !activeRect.width) {
    thumb.style.opacity = '0';
    return;
  }
  const inset = 10;
  const width = Math.max(0, activeRect.width - inset * 2);
  const x = activeRect.left - hostRect.left - host.clientLeft + host.scrollLeft + inset;
  const y = activeRect.bottom - hostRect.top - host.clientTop + host.scrollTop - 4;
  if (!animate) thumb.classList.add('is-no-anim');
  thumb.style.opacity = '1';
  thumb.style.width = `${width}px`;
  thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  if (!animate) {
    void thumb.offsetWidth;
    thumb.classList.remove('is-no-anim');
  }
}

// Subtle fade + 6px settle when a top-level view becomes visible.
function playViewEnter(el) {
  if (!el || prefersReducedMotion()) return;
  el.classList.remove('view-panel-enter');
  void el.offsetWidth;
  el.classList.add('view-panel-enter');
}

function setAppView(view, options = {}) {
  const next = view === 'algorithms' && algorithmsView
    ? 'algorithms'
    : view === 'timer' && timerView
      ? 'timer'
      : view === 'trainer' && trainerView
        ? 'trainer'
        : 'solver';
  if (next === state.view && !options.force) {
    positionModeThumb({ animate: false });
    return;
  }
  const prev = state.view;
  state.view = next;
  document.body.dataset.view = next;
  refreshBackgroundContrast(document.documentElement, state.customization);

  for (const btn of els.modeButtons || []) {
    const active = btn.dataset.mode === next;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
  }

  if (els.solverView) els.solverView.hidden = next !== 'solver';
  if (els.algorithmsView) els.algorithmsView.hidden = next !== 'algorithms';
  if (els.timerView) els.timerView.hidden = next !== 'timer';
  if (els.trainerView) els.trainerView.hidden = next !== 'trainer';

  if (next !== 'solver' && prev === 'solver') {
    if (isModalOpen()) closeModal();
    if (isDrawerOpen()) closeSettings();
    if (hasMotionIntent()) pause();
    tooltips?.hideNow?.();
  }

  if (next === 'algorithms') {
    timerView?.hide?.();
    trainerView?.hide?.();
    algorithmsView?.show?.();
  } else if (next === 'timer') {
    algorithmsView?.hide?.();
    trainerView?.hide?.();
    timerView?.show?.();
  } else if (next === 'trainer') {
    algorithmsView?.hide?.();
    timerView?.hide?.();
    trainerView?.show?.();
  } else {
    algorithmsView?.hide?.();
    timerView?.hide?.();
    trainerView?.hide?.();
    if ((prev === 'algorithms' || prev === 'timer' || prev === 'trainer') && cubeView && typeof cubeView.resize === 'function') {
      requestAnimationFrame(() => { try { cubeView.resize(); } catch (err) { /* ignore */ } });
    }
  }

  positionModeThumb({ animate: !options.silent });
  if (!options.silent) {
    const activeView = next === 'algorithms' ? els.algorithmsView
      : next === 'timer' ? els.timerView
        : next === 'trainer' ? els.trainerView
          : els.solverView;
    playViewEnter(activeView);
    // Each workspace view is its own scroll pane, so reset the incoming one.
    if (activeView) activeView.scrollTop = 0;
  }
}

function bindViewEvents() {
  if (!els.modeTabs) return;
  els.modeTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    setAppView(btn.dataset.mode || 'solver');
    blurOnPointer(e, btn);
  });
  positionModeThumb({ animate: false });
}

function bindEvents() {
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    blurOnPointer(e, els.btnSolve);
    cancelQueuedSolverScramble();
    solveScramble(els.input.value);
  });
  els.btnGenerate.addEventListener('click', (e) => {
    blurOnPointer(e, els.btnGenerate);
    generateAndSolve();
  });
  els.btnCopyScramble?.addEventListener('click', (e) => {
    copyScramble();
    blurOnPointer(e, els.btnCopyScramble);
  });
  els.summaryCard?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-copy-action]');
    if (!btn || btn.disabled) return;
    copyPlanAction(btn.dataset.copyAction, btn);
    blurOnPointer(e, btn);
  });
  els.highlightPill?.addEventListener('click', (e) => {
    setHighlight(!state.highlight);
    blurOnPointer(e, els.highlightPill);
  });
  els.btnSettings.addEventListener('click', toggleSettings);
  els.btnResetView.addEventListener('click', (e) => {
    cubeView.resetView();
    blurOnPointer(e, els.btnResetView);
  });
  els.btnFlipView.addEventListener('click', (e) => {
    cubeView.flipView();
    blurOnPointer(e, els.btnFlipView);
  });

  // Transport
  els.btnStart.addEventListener('click', (e) => { jumpToState(0); blurOnPointer(e, els.btnStart); });
  els.btnPrev.addEventListener('click', (e) => { stepBack(); blurOnPointer(e, els.btnPrev); });
  els.btnPlay.addEventListener('click', (e) => { togglePlay(); blurOnPointer(e, els.btnPlay); });
  els.btnNext.addEventListener('click', (e) => { stepForward(); blurOnPointer(e, els.btnNext); });
  els.btnEnd.addEventListener('click', (e) => {
    const p = activePlan();
    if (p) jumpToState(p.moves.length);
    blurOnPointer(e, els.btnEnd);
  });
  els.scrub.addEventListener('input', () => {
    const p = activePlan();
    if (!p) return;
    jumpToState(Number(els.scrub.value));
  });
  els.speedSelect.addEventListener('change', () => {
    const v = Number(els.speedSelect.value);
    state.speed = Number.isFinite(v) && v > 0 ? v : 1;
    saveUi({ speed: state.speed });
    // Keep the saved default playback speed in sync with the solver picker.
    if (state.customization.cube.playbackSpeed !== state.speed) {
      const next = sanitizeCustomization({
        ...state.customization,
        cube: { ...state.customization.cube, playbackSpeed: state.speed },
      });
      if (next.cube.playbackSpeed === state.speed) {
        state.customization = next;
        state.settings = { ...state.settings, customization: next };
        const sel = els.settingsForm?.querySelector('select[data-cust="cube.playbackSpeed"]');
        if (sel) sel.value = String(next.cube.playbackSpeed);
        saveSettings(state.settings);
      }
    }
  });

  els.moveStrip?.addEventListener('click', (e) => {
    const token = e.target.closest('[data-move]');
    if (!token) return;
    goToState(Number(token.dataset.move) + 1, Number(token.dataset.stage));
    blurOnPointer(e, token);
  });
  els.moveStrip?.addEventListener('scroll', updateMoveStripOverflow, { passive: true });

  // Cross tabs
  els.tabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn || btn.disabled) return;
    loadSelection({ type: 'tab', tab: btn.dataset.tab });
    blurOnPointer(e, btn);
  });

  // Timeline chips
  els.timeline.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-stage]');
    if (!chip) return;
    selectStage(Number(chip.dataset.stage));
    blurOnPointer(e, chip);
  });

  // Stage detail: case chip + note rows
  els.stageDetail.addEventListener('click', (e) => {
    const caseBtn = e.target.closest('[data-case-open]');
    if (caseBtn) {
      openCaseModal(Number(caseBtn.dataset.caseOpen));
      blurOnPointer(e, caseBtn);
      return;
    }
    const note = e.target.closest('[data-jump]');
    if (note) {
      const target = Number(note.dataset.jump);
      jumpToState(target, state.selectedStage);
      blurOnPointer(e, note);
    }
  });

  // Collapsible bottom cards
  const toggleCollapsible = (kind, btn) => {
    setPanelOpen(kind, panels[kind] === false);
    blurOnPointer({ detail: 1 }, btn);
  };

  // Candidate plans
  els.plansCard.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-toggle-panel]');
    if (toggle) {
      toggleCollapsible(toggle.dataset.togglePanel, toggle);
      return;
    }
    const row = e.target.closest('[data-plan]');
    if (!row) return;
    loadSelection({ type: 'plan', index: Number(row.dataset.plan) });
    blurOnPointer(e, row);
  });
  els.crossOptionsCard.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-toggle-panel]');
    if (!toggle) return;
    toggleCollapsible(toggle.dataset.togglePanel, toggle);
  });

  // Keep --topbar-h in sync with the real rendered titlebar so the drawer and
  // its backdrop stay below a wrapped two-row topbar as well as the 48px one.
  const syncTopbarHeight = () => {
    const inner = document.querySelector('.topbar-inner');
    if (!inner) return;
    const h = Math.round(inner.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--topbar-h', `${h}px`);
  };
  syncTopbarHeight();
  if (typeof ResizeObserver === 'function') {
    const topbarObserver = new ResizeObserver(syncTopbarHeight);
    const inner = document.querySelector('.topbar-inner');
    if (inner) topbarObserver.observe(inner);
  }

  bindSettingsEvents();
  bindModalEvents();
  bindViewEvents();
  bindHelpEvents();

  window.addEventListener('resize', () => {
    syncTopbarHeight();
    positionTabThumb();
    positionModeThumb({ animate: false });
    positionSettingsTabThumb({ animate: false });
    if (!els.settingsDrawer?.hidden) scrollActiveSettingsTabIntoView({ animate: false });
    updateSettingsTabOverflow();
    positionTimelineIndicator(els.timeline.querySelector('.timeline-indicator'));
    updateMoveStrip();
  });

  // F11 toggles native fullscreen in the Tauri build. Capture on window so
  // Timer/Trainer/Solver key handlers never treat it as a solve key.
  if (isTauriRuntime) {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'F11' && e.code !== 'F11') return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      toggleTauriFullscreen();
    }, true);
  }

  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'solver') return;
    if (isHelpVisible()) return;
    if (e.key === 'Escape') {
      if (isModalOpen()) { closeModal(); return; }
      if (isDrawerOpen()) { closeSettings(); return; }
      if (hasMotionIntent()) pause();
      return;
    }
    if (isModalOpen() || isDrawerOpen()) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    const tag = (t && t.tagName ? t.tagName : '').toLowerCase();
    const isRange = tag === 'input' && t.type === 'range';
    if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !isRange) || (t && t.isContentEditable)) return;
    // Let Space activate a keyboard-focused button or link natively, but Space
    // on the scrub slider toggles playback just like it does on the page.
    if (e.key === ' ' && !isRange && t && t.closest && t.closest('button, a, [role="button"]')) return;
    if (e.key === ' ' && e.repeat) return;
    if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
      e.preventDefault();
      cubeView.resetView();
      return;
    }
    if (!activePlan()) return;
    const key = e.key;
    switch (key) {
      case ' ':
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowRight':
      case 'ArrowLeft':
        e.preventDefault();
        // OS auto-repeat events must never queue steps: the driver advances
        // continuously while the direction is held and keyup stops it.
        if (e.repeat) return;
        beginArrowHold(key === 'ArrowRight' ? 1 : -1);
        break;
      case 'Home':
        e.preventDefault();
        if (!e.repeat) jumpToState(0);
        break;
      case 'End':
        e.preventDefault();
        if (!e.repeat) jumpToState(activePlan().moves.length);
        break;
      default:
        break;
    }
  });

  document.addEventListener('keyup', handleSolverKeyUp);
  // Losing focus or hiding the tab mid-hold must release the arrow like a
  // keyup so the cube settles instead of running to the boundary on its own.
  window.addEventListener('blur', () => {
    if (document.body.dataset.view === 'solver') clearArrowHold();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && document.body.dataset.view === 'solver') clearArrowHold();
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function init() {
  initTauriShell({ isDrawerOpen, onDropBackgroundPath: importDroppedBackgroundPath });
  tooltips = createTooltips();
  initCube();

  // Hydrate settings, UI state and appearance preferences from the data folder
  // before binding controls or solving, so defaults can never flash over (or
  // overwrite) what the user saved.
  let hydrated = null;
  try {
    hydrated = await Promise.all([loadSettings(), loadPreferences(), loadUi()]);
  } catch (err) {
    console.warn('Could not hydrate saved state; using defaults:', err);
    hydrated = [defaultSettings(), defaultPreferences(), defaultUiState()];
  }
  const [settings, prefs, ui] = hydrated;
  state.settings = settings;
  state.customization = sanitizeCustomization(settings.customization);
  const defaultSpeed = Number(state.customization.cube.playbackSpeed);
  const savedUiSpeed = Number(ui.speed);
  state.speed = defaultSpeed > 0 ? defaultSpeed : (savedUiSpeed > 0 ? savedUiSpeed : 1);
  state.highlight = ui.highlight !== false;
  if (![...els.speedSelect.options].some((o) => Number(o.value) === state.speed)) {
    state.speed = 1;
  }
  els.speedSelect.value = String(state.speed);
  // Startup only needs to rewrite ui-state when the saved speed is missing,
  // invalid, or differs from the effective speed chosen above.
  if (!uiSpeedWasStored() || savedUiSpeed !== state.speed) {
    saveUi({ speed: state.speed });
  }
  syncHighlightControls();
  applyPreferences(prefs);

  bindEvents();
  bindUpdateUi();
  window.addEventListener('pagehide', () => { flushAllSaves(); });
  const accent = accentColor(state.customization);
  algorithmsView = new AlgorithmsView(els.algorithmsView, {
    tooltips,
    preferences: state.preferences,
    customization: state.customization,
    accentColor: accent,
    getHighlight: () => state.highlight,
    setHighlight: (on) => setHighlight(Boolean(on)),
    onLearnedChange: (stage) => {
      if (!stage || stage === 'f2l') trainerView?.onLearnedChanged?.();
    },
    onPreferencesChange: (next) => applyPreferences(next, { persist: true }),
  });
  timerView = new TimerView(els.timerView, {
    tooltips,
    preferences: state.preferences,
    customization: state.customization,
    accentColor: accent,
    onHoldDelayChange: (delay) => syncHoldDelayFromTimer(delay),
    onInspectionChange: (on) => trainerView?.onInspectionChanged?.(on),
    generateScramble: async () => {
      try {
        return await requestTnoodleScramble();
      } catch {
        // Browser/dev fallback: TimerView generates a local 20-move scramble.
        return '';
      }
    },
    onOpenInSolver: (scramble) => queueScrambleInSolver(scramble),
  });
  trainerView = new TrainerView(els.trainerView, {
    tooltips,
    preferences: state.preferences,
    customization: state.customization,
    accentColor: accent,
    algorithmsView,
    getInspection: () => timerView?.getInspection?.() ?? false,
    setInspection: (on) => timerView?.setInspection?.(on),
    getAudioAlerts: () => timerView?.getAudioAlerts?.() ?? false,
    onOpenInSolver: (scramble) => queueScrambleInSolver(scramble),
    onOpenInFollowAlong: (caseId) => {
      if (!algorithmsView) return;
      if (algorithmsView.follow) algorithmsView.closeFollow();
      algorithmsView.setStage('f2l');
      algorithmsView.openCase('f2l', caseId);
      setAppView('algorithms');
    },
  });
  applyCubeAppearance();
  setAppView('solver', { silent: true });
  syncUpdateUi();
  renderAll();
  initUpdateUi();

  scheduleSolverWarmup();
  scramblePrefetcher.schedule();
  const last = String(ui.lastScramble || '').trim();
  if (last) {
    els.input.value = last;
    solveScramble(last);
  } else {
    generateAndSolve();
  }
}

init();
