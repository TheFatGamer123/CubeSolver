// Cross & F2L Trainer view: Cross, Cross + 1 and F2L drills with the shared
// timer (hold-to-ready, WCA inspection, audio alerts), exact-depth cross
// scrambles, pair plans, F2L case selection, post-solve reveal/replay, session
// history and per-case statistics persisted in trainerData.json.
//
// Scramble generation and Cross + 1 pair planning run in short slices or async
// chains so hard depth filters never block input.
import { CubeView } from '../../app/three-cube.js';
import {
  displayAlgText, displayMove, displaySlot, displayText,
} from '../../app/display.js';
import { loadCore } from '../../app/wasm.js';
import { invertMove } from '../../core/cubeState.js';
import {
  singleStepDurationFor, replayStepDurationFor, replayBeatMs,
} from '../../components/playbackTiming.js';
import { sanitizePreferences } from '../../core/preferences.js';
import {
  defaultCustomization, sanitizeCustomization, cubeAppearanceFor,
} from '../../core/customization.js';
import {
  loadTrainerStore, saveTrainerStore, sanitizeTrainerStore, sanitizeTrainerSettings,
  emptyTrainerStore, flushTrainerStore, computeF2LCaseStats, computeF2LSlotStats, F2L_SLOT_KEYS,
  MAX_TRAINER_REPS,
} from '../../core/trainerData.js';
import { LIBRARY_COLOR_MAP } from '../algorithms/caseState.js';
import {
  TimerEngine, TIMER_STATES as S, formatTime, formatSolveResult, formatMetric,
  solveEffectiveMs, scrambleFacelets,
} from '../timer/timerEngine.js';
import { createAudioAlerts } from '../timer/audioAlerts.js';
import { escapeHtml, blurOnPointer, makeId, formatTimestamp, prefersReducedMotion } from '../timer/util.js';
import {
  CROSS_COLOR_LABELS, F2L_GROUP_LABELS, F2L_TRAINER_CASE_IDS, F2L_SLOT_LABELS,
  generateCrossScramble, analyzeCrossSolve, buildReplayStates, analyzeCrossPlus1,
  crossOnlyMaskKeys, crossOnlyOrientationHint,
  pairBadgeFor, buildF2LDrill, activeF2LCaseIds, f2lSelectorRows, weakestCaseIds,
  f2lSlotPool, pickRandomCaseId, pickWeightedCaseId, nextRecapCase, nextMirrorPairCase,
  pickWeakestSlotDrill, buildF2LRouteComparison, computeModeStats,
  computeBlindAccuracy, computeDepthBreakdown, buildF2LCaseTable, sortF2LCaseRows,
  makeTrainerRep, formatAlg, replayTokenState, f2lCaseSummary,
} from './trainerEngine.js';
import './trainer.css';

const MODES = ['cross', 'crossPlus1', 'f2l'];
const MODE_LABELS = { cross: 'Cross', crossPlus1: 'Cross + 1', f2l: 'F2L' };
const LOOKAHEAD = 3;
const PUMP_SLICE_MS = 12;
const MAX_HISTORY_ROWS = 150;
const REPLAY_PLAY_ICON = '<svg class="trainer-replay-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6L19 12z" fill="currentColor"/></svg>';
const REPLAY_PAUSE_ICON = '<svg class="trainer-replay-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.6" y="5.2" width="3.8" height="13.6" rx="1.1" fill="currentColor"/><rect x="13.6" y="5.2" width="3.8" height="13.6" rx="1.1" fill="currentColor"/></svg>';
const RESET_VIEW_ICON = '<svg class="trainer-cube-reset-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.6 15a8 8 0 1 0 2.2-8.4L4 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CUBE_EYE_ICON = '<svg class="trainer-cube-toggle-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.4 12S6 5.8 12 5.8 21.6 12 21.6 12 18 18.2 12 18.2 2.4 12 2.4 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const CUBE_EYE_OFF_ICON = '<svg class="trainer-cube-toggle-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 3.2l17.6 17.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10.4 6.1c.5-.1 1-.2 1.6-.2 6 0 9.6 6.1 9.6 6.1a17.6 17.6 0 0 1-3 3.5M6.5 7.7A17.2 17.2 0 0 0 2.4 12s3.6 6.2 9.6 6.2c1.4 0 2.6-.3 3.8-.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEVRON_DOWN_ICON = '<svg class="trainer-config-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEVRON_RIGHT_ICON = '<svg class="trainer-config-btn-cue" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PAIR_TARGETS = ['auto', 'random', 'FR', 'FL', 'BL', 'BR'];
const PAIR_COLOR_HEX = {
  White: '#e9ecef', Yellow: '#f4cb1b', Red: '#d22328', Green: '#1a9e4f',
  Blue: '#1f50c4', Orange: '#e5801b',
};
const RATING_LABELS = { clean: 'Clean', paused: 'Paused', missed: 'Missed' };
const DEPTH_MODE_OPTIONS = [
  ['any', 'Any depth'], ['easy', 'Easy (2–4)'], ['medium', 'Medium (5–6)'],
  ['hard', 'Hard (7–8)'], ['exact', 'Exact'],
];
const CROSS_COLOR_OPTIONS = [['white', 'White'], ['yellow', 'Yellow'], ['dual', 'Dual (White / Yellow)']];
const casesActiveLabel = (count) => `${count} ${count === 1 ? 'case' : 'cases'} active`;
const F2L_ORDER_OPTIONS = [
  ['random', 'Random'], ['weighted', 'Weighted'], ['recap', 'Recap'],
  ['mirrorPairs', 'Mirror pairs'], ['weakestSlot', 'Weakest slot'],
];
// Seven visible SLOT presets; legacy saved 'random' still loads and behaves like 'all'.
const F2L_SLOT_OPTIONS = [
  ['FR', F2L_SLOT_LABELS.FR], ['FL', F2L_SLOT_LABELS.FL], ['BR', F2L_SLOT_LABELS.BR], ['BL', F2L_SLOT_LABELS.BL],
  ['front', F2L_SLOT_LABELS.front], ['back', F2L_SLOT_LABELS.back], ['all', F2L_SLOT_LABELS.all],
];
const F2L_DISPLAY_OPTIONS = [['both', 'Scramble + 3D'], ['3d', '3D preview only'], ['scramble', 'Scramble text only']];
const F2L_FILTER_DEFAULTS = { preAuf: 'none', rotateY: 'none', crossColor: 'white', displayMode: 'both', eo: 'all' };
const F2L_PRE_AUF_OPTIONS = [['none', 'None'], ['random', 'Random'], ['U', 'U'], ["U'", "U'"], ['U2', 'U2']];
const F2L_ROTATE_OPTIONS = [['none', 'None'], ['random', 'Random'], ['y', 'y'], ["y'", "y'"], ['y2', 'y2']];
const F2L_FILTER_OPTIONS = [['all', 'All'], ['learned', 'Learned'], ['toLearn', 'To learn'], ['weakest', 'Weakest 5']];
const F2L_EO_OPTIONS = [['all', 'All EO'], ['good', 'Good EO'], ['bad', 'Bad EO']];

function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName ? target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return Boolean(target.isContentEditable);
}

function isModifierKeyEvent(e) {
  const key = e.key;
  return key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta'
    || key === 'CapsLock' || key === 'AltGraph' || key === 'OS' || key === 'Super';
}

function isButtonLikeTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest('button, a, [role="button"], [role="link"], input, select, textarea, label'));
}

function normalizePairTarget(value) {
  return PAIR_TARGETS.includes(value) ? value : 'auto';
}

function optionList(options, current) {
  return options.map(([value, label]) => (
    `<option value="${escapeHtml(value)}"${String(current) === String(value) ? ' selected' : ''}>${escapeHtml(label)}</option>`
  )).join('');
}

function selectField(setting, label, options, current, tip = '') {
  return `<label class="trainer-field"${tip ? ` data-tooltip="${escapeHtml(tip)}"` : ''}><span class="trainer-field-label">${escapeHtml(label)}</span>`
    + `<select class="trainer-select" data-setting="${escapeHtml(setting)}">${optionList(options, current)}</select></label>`;
}

function toggleChip(setting, label, on, tooltip) {
  return `<button class="timer-chip${on ? ' is-active' : ''}" type="button" data-toggle="${escapeHtml(setting)}"`
    + ` aria-pressed="${on ? 'true' : 'false'}"`
    + `${tooltip ? ` data-tooltip="${escapeHtml(tooltip)}"` : ''}>`
    + `<span class="timer-chip-dot" aria-hidden="true"></span>${escapeHtml(label)}</button>`;
}

function pairBadgeHtml(badge) {
  const text = String(badge || '');
  if (!text) return '';
  const parts = text.split(/[-–]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  // Each color's dot sits directly before its own label so both dots read
  // left-to-right in the same order as the color names.
  const inner = parts.map((part) => {
    const hex = PAIR_COLOR_HEX[part] || '#8a8f98';
    return `<span class="trainer-pair-part"><span class="trainer-pair-dot" style="background:${hex}" aria-hidden="true"></span><span class="trainer-pair-name">${escapeHtml(part)}</span></span>`;
  }).join('<span class="trainer-pair-sep" aria-hidden="true">–</span>');
  return `<span class="trainer-pair-badge">${inner}</span>`;
}

function moveTokensHtml(text) {
  const source = String(text || '');
  const tokens = source.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return escapeHtml(source);
  return tokens.map((tok, i) => (
    `<span class="trainer-token" data-token-index="${i}">${escapeHtml(tok)}</span>`
  )).join(' ');
}

function crossEdgeKeys(crossColor) {
  return crossColor === 'yellow'
    ? ['e4', 'e5', 'e6', 'e7', 'm3']
    : ['e0', 'e1', 'e2', 'e3', 'm0'];
}

export class TrainerView {
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;
    this.tooltips = options.tooltips || null;
    this.algorithmsView = options.algorithmsView || null;
    this.getInspectionFn = typeof options.getInspection === 'function' ? options.getInspection : null;
    this.setInspectionFn = typeof options.setInspection === 'function' ? options.setInspection : null;
    this.getAudioAlertsFn = typeof options.getAudioAlerts === 'function' ? options.getAudioAlerts : null;
    this.onOpenInSolver = typeof options.onOpenInSolver === 'function' ? options.onOpenInSolver : null;
    this.onOpenInFollowAlong = typeof options.onOpenInFollowAlong === 'function' ? options.onOpenInFollowAlong : null;
    this._inspectionFallback = false;

    this.preferences = sanitizePreferences(options.preferences);
    this.customization = sanitizeCustomization(options.customization || defaultCustomization());
    this.accentColor = options.accentColor || null;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor);
    this._f2lWhiteAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });

    this.active = false;
    this.destroyed = false;
    this.hydrated = false;
    this.mode = 'cross';
    this.store = emptyTrainerStore();
    this.engine = new TimerEngine({
      now: () => performance.now(),
      inspection: this.getInspection(),
      holdDelayMs: this.customization.timer.holdDelayMs,
    });
    this.audio = createAudioAlerts();
    this.audio.setVolume(this.customization.audio.volume);

    this.queues = { cross: [], crossPlus1: [], f2l: [] };
    this.current = { cross: null, crossPlus1: null, f2l: null };
    this.epochs = { cross: 0, crossPlus1: 0, f2l: 0 };
    this._pumpTimer = 0;
    this._pumpMode = null;
    this._planChains = { crossPlus1: Promise.resolve() };
    this._recapState = null;
    this._mirrorPairState = null;
    this._lastF2LCaseId = null;
    this._shownRepId = { cross: null, crossPlus1: null, f2l: null };

    this.cube = null;
    this.cubeKey = '';
    this.cubeFailed = false;
    this._cubeState = { facelets: '', highlight: '', dim: '' };
    this._pendingCubeReset = false;
    this.replay = null;
    this._replayTimer = 0;
    this._replayAnimToken = 0;
    this._replayAnimating = false;
    this._replayAnimTo = -1;
    this._replayShownIndex = 0;
    this._replayLayoutOn = false;
    this._replayWait = null;
    this.playbackSpeed = Number(this._cubeAppearance.playbackSpeed) > 0
      ? this._cubeAppearance.playbackSpeed : 1;
    this._onWinResize = () => {
      if (!this.active || this.destroyed) return;
      this._positionModeThumb({ animate: false });
      if (this.filtersOpen) this._positionFiltersPop();
    };
    this._onWinScroll = () => {
      if (!this.active || this.destroyed || !this.filtersOpen) return;
      this._positionFiltersPop();
    };
    window.addEventListener('resize', this._onWinResize);
    window.addEventListener('scroll', this._onWinScroll, true);

    this._saveChain = Promise.resolve();
    this._persistDelay = 0;
    this._statusTimer = 0;
    this._saveErrorShown = false;
    this._loadPromise = null;

    this._raf = 0;
    this._frame = this._frame.bind(this);
    this._keyHolding = false;
    this._pointerHolding = false;
    this._warned8 = false;
    this._warned12 = false;
    this._lastClockText = '';
    this._lastClockClass = '';
    this._lastHint = '';

    this.caseSort = { key: 'id', dir: 'asc' };
    this.selectorOpen = false;
    this.repModalOpen = false;
    this.filtersOpen = false;
    this.detailRepId = null;
    this._selectorCloseTimer = 0;
    this._repCloseTimer = 0;
    this._panelOverrides = {};

    this._buildShell();
    this._buildOverlays();
    this._bindUi();

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
    this._onPointerUp = () => this._handlePointerUp();
    this._onPointerCancel = () => this._handlePointerCancel();
    this._onWindowBlur = () => this._handleWindowBlur();
    this._onDocPointerDown = (e) => this._handleDocPointerDown(e);
    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('pointerdown', this._onDocPointerDown, true);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerCancel);
    window.addEventListener('blur', this._onWindowBlur);

    this._renderAll();
    this._loadPromise = this._hydrate();
  }

  // ------------------------------------------------------------------ DOM
  _buildShell() {
    this.container.innerHTML = `<div class="timer-shell trainer-shell" data-shell>
      <header class="trainer-top timer-fade" data-top>
        <div class="trainer-mode-tabs" role="tablist" aria-label="Trainer mode" data-tabs>
          <span class="trainer-mode-thumb" aria-hidden="true"></span>
          <button class="trainer-mode-tab is-active" data-mode="cross" type="button" role="tab" aria-selected="true">Cross</button>
          <button class="trainer-mode-tab" data-mode="crossPlus1" type="button" role="tab" aria-selected="false">Cross + 1</button>
          <button class="trainer-mode-tab" data-mode="f2l" type="button" role="tab" aria-selected="false">F2L</button>
        </div>
        <div class="trainer-mode-info" data-mode-info></div>
      </header>

      <div class="trainer-config timer-fade" data-config></div>

      <div class="trainer-focal">
        <div class="trainer-scramble-row">
          <div class="trainer-scramble-panel">
            <div class="trainer-scramble-meta" data-scramble-meta></div>
            <div class="trainer-scramble" data-scramble aria-live="polite">Generating scramble…</div>
            <div class="timer-scramble-actions trainer-scramble-actions timer-fade" data-scramble-actions>
              <button class="timer-text-btn" data-action="copy" type="button" data-tooltip="Copy the scramble">Copy</button>
              <button class="timer-text-btn" data-action="new" type="button" data-tooltip="Next scramble (N)">Next scramble</button>
              <button class="timer-text-btn" data-action="reveal" type="button" data-tooltip="Reveal the solution for this rep (R)">Reveal</button>
            </div>
          </div>
          <div class="trainer-cube-panel" data-cube-panel>
            <div class="trainer-cube-mount" data-cube-mount></div>
            <button class="trainer-cube-reset" data-action="reset-view" type="button" aria-label="Reset 3D view" data-tooltip="Reset 3D view">${RESET_VIEW_ICON}</button>
            <button class="trainer-cube-toggle" data-action="toggle-cube" type="button" aria-label="Hide 3D preview" data-tooltip="Hide 3D preview">${CUBE_EYE_OFF_ICON}</button>
            <div class="trainer-blind-cover" aria-hidden="true">Blind · preview hidden</div>
          </div>
          <button class="trainer-cube-restore" data-action="toggle-cube-restore" type="button" data-tooltip="Show the 3D preview" hidden>Show 3D</button>
        </div>

        <section class="trainer-replay-stage" data-replay-stage hidden aria-label="3D replay">
          <div class="trainer-replay-viewport" data-replay-viewport>
            <button class="trainer-cube-reset" data-action="reset-view" type="button" aria-label="Reset 3D view" data-tooltip="Reset 3D view">${RESET_VIEW_ICON}</button>
          </div>
          <div class="trainer-replay-bar" data-replay-bar hidden>
            <div class="trainer-replay-caption">
              <span class="trainer-replay-label" data-replay-label></span>
              <span class="trainer-replay-move" data-replay-step></span>
            </div>
            <div class="trainer-replay-controls">
              <button class="trainer-replay-btn" data-action="replay-prev" type="button" aria-label="Previous step" data-tooltip="Previous step (←)">‹</button>
              <button class="trainer-replay-btn is-play" data-action="replay-play" type="button" aria-label="Play replay" data-tooltip="Play / pause">${REPLAY_PLAY_ICON}</button>
              <button class="trainer-replay-btn" data-action="replay-next" type="button" aria-label="Next step" data-tooltip="Next step (→)">›</button>
              <span class="trainer-replay-count" data-replay-count></span>
              <span class="trainer-replay-divider" aria-hidden="true"></span>
              <button class="trainer-replay-btn is-text" data-action="replay-exit" type="button" data-tooltip="Exit replay">Exit</button>
            </div>
          </div>
        </section>

        <section class="timer-stage trainer-stage" data-stage aria-label="Trainer timer. Hold Space or press and hold the timer to start.">
          <div class="timer-stage-inner">
            <div class="timer-clock-slot"><div class="timer-clock trainer-clock" data-clock>0.00</div></div>
            <div class="timer-hint" data-hint>Hold Space to start</div>
          </div>
        </section>

        <div class="trainer-blind-bar" data-blind-bar hidden></div>
      </div>

      <div class="timer-status trainer-status" data-status role="status" aria-live="polite"></div>

      <div class="trainer-stats timer-fade" data-stats></div>

      <div class="trainer-panels timer-fade" data-panels>
        <section class="trainer-panel" data-panel="reveal">
          <div class="trainer-panel-head">
            <button class="trainer-panel-toggle" type="button" data-panel-toggle="reveal" aria-expanded="true" aria-controls="trainer-panel-reveal">
              <svg class="trainer-panel-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>Post-solve reveal</span>
              <span class="trainer-panel-summary" data-reveal-summary></span>
            </button>
          </div>
          <div class="trainer-panel-collapse is-open" data-panel-collapse="reveal" data-open="true">
            <div class="trainer-panel-clip">
              <div class="trainer-panel-body" id="trainer-panel-reveal" data-panel-body="reveal"></div>
            </div>
          </div>
        </section>
        <section class="trainer-panel" data-panel="history">
          <div class="trainer-panel-head">
            <button class="trainer-panel-toggle" type="button" data-panel-toggle="history" aria-expanded="false" aria-controls="trainer-panel-history">
              <svg class="trainer-panel-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>Session history</span>
              <span class="trainer-panel-summary" data-history-summary></span>
            </button>
          </div>
          <div class="trainer-panel-collapse" data-panel-collapse="history" data-open="false" hidden>
            <div class="trainer-panel-clip">
              <div class="trainer-panel-body" id="trainer-panel-history" data-panel-body="history"></div>
            </div>
          </div>
        </section>
        <section class="trainer-panel" data-panel="breakdown">
          <div class="trainer-panel-head">
            <button class="trainer-panel-toggle" type="button" data-panel-toggle="breakdown" aria-expanded="false" aria-controls="trainer-panel-breakdown">
              <svg class="trainer-panel-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span data-breakdown-title>Case breakdown</span>
              <span class="trainer-panel-summary" data-breakdown-summary></span>
            </button>
          </div>
          <div class="trainer-panel-collapse" data-panel-collapse="breakdown" data-open="false" hidden>
            <div class="trainer-panel-clip">
              <div class="trainer-panel-body" id="trainer-panel-breakdown" data-panel-body="breakdown"></div>
            </div>
          </div>
        </section>
      </div>
    </div>`;

    const q = (sel) => this.container.querySelector(sel);
    this.shellEl = q('[data-shell]');
    this.topEl = q('[data-top]');
    this.tabsEl = q('[data-tabs]');
    this.modeThumbEl = q('.trainer-mode-thumb');
    this._modeThumbReady = false;
    this.modeTabs = Array.from(this.container.querySelectorAll('[data-mode]'));
    this.modeInfoEl = q('[data-mode-info]');
    this.configEl = q('[data-config]');
    this.scrambleMetaEl = q('[data-scramble-meta]');
    this.scrambleEl = q('[data-scramble]');
    this.scrambleActionsEl = q('[data-scramble-actions]');
    this.copyBtn = q('[data-action="copy"]');
    this.newBtn = q('[data-action="new"]');
    this.revealBtn = q('[data-action="reveal"]');
    this.cubePanelEl = q('[data-cube-panel]');
    this.cubeMountEl = q('[data-cube-mount]');
    this.cubeToggleBtn = q('[data-action="toggle-cube"]');
    this.cubeRestoreBtn = q('[data-action="toggle-cube-restore"]');
    this.replayStageEl = q('[data-replay-stage]');
    this.replayViewportEl = q('[data-replay-viewport]');
    this.replayBarEl = q('[data-replay-bar]');
    this.replayLabelEl = q('[data-replay-label]');
    this.replayStepEl = q('[data-replay-step]');
    this.replayCountEl = q('[data-replay-count]');
    this.replayPlayBtn = q('[data-action="replay-play"]');
    this.stageEl = q('[data-stage]');
    this.clockEl = q('[data-clock]');
    this.hintEl = q('[data-hint]');
    this.blindBarEl = q('[data-blind-bar]');
    this.statusEl = q('[data-status]');
    this.statsEl = q('[data-stats]');
    this.panelsEl = q('[data-panels]');
    this.panelBodies = {
      reveal: q('[data-panel-body="reveal"]'),
      history: q('[data-panel-body="history"]'),
      breakdown: q('[data-panel-body="breakdown"]'),
    };
    this.panelCollapses = {
      reveal: q('[data-panel-collapse="reveal"]'),
      history: q('[data-panel-collapse="history"]'),
      breakdown: q('[data-panel-collapse="breakdown"]'),
    };
    this.panelToggles = {
      reveal: q('[data-panel-toggle="reveal"]'),
      history: q('[data-panel-toggle="history"]'),
      breakdown: q('[data-panel-toggle="breakdown"]'),
    };
    this.panelSummaries = {
      reveal: q('[data-reveal-summary]'),
      history: q('[data-history-summary]'),
      breakdown: q('[data-breakdown-summary]'),
    };
    this.breakdownTitleEl = q('[data-breakdown-title]');
  }

  _buildOverlays() {
    this.overlayHost = document.createElement('div');
    this.overlayHost.className = 'trainer-overlay-host';
    this.overlayHost.innerHTML = `<div class="trainer-modal-backdrop" data-selector-backdrop hidden>
        <div class="timer-modal-card trainer-selector-card" role="dialog" aria-modal="true" aria-labelledby="trainer-selector-title" tabindex="-1" data-selector-card>
          <button class="timer-modal-close" data-selector-close type="button" aria-label="Close case selector">×</button>
          <div class="trainer-selector-head">
            <div>
              <div class="timer-modal-eyebrow">F2L drill pool</div>
              <div class="trainer-selector-title" id="trainer-selector-title">Choose cases to drill</div>
              <div class="trainer-selector-sub">Filters, edge orientation and subgroup pills narrow the list; checkboxes pick individual cases. Learned progress stays in sync with the Algorithm Library.</div>
            </div>
          </div>
          <div class="trainer-filter-chips" data-selector-filters></div>
          <div class="trainer-filter-chips trainer-eo-chips" data-selector-eo></div>
          <div class="trainer-group-pills" data-selector-groups></div>
          <div class="trainer-selector-tools">
            <div class="trainer-selector-tools-group">
              <button class="trainer-mini-btn" type="button" data-selector-select-shown>Select shown</button>
              <button class="trainer-mini-btn" type="button" data-selector-clear-shown>Clear shown</button>
              <button class="trainer-mini-btn" type="button" data-selector-slowest>Drill weakest 5</button>
            </div>
          </div>
          <div class="trainer-selector-list" data-selector-list></div>
          <div class="trainer-selector-warning" data-selector-warning hidden></div>
          <div class="trainer-selector-foot">
            <span class="trainer-selector-count" data-selector-count></span>
            <button class="btn btn-ghost btn-sm" type="button" data-selector-done>Done</button>
          </div>
        </div>
      </div>
      <div class="trainer-modal-backdrop" data-rep-backdrop hidden>
        <div class="timer-modal-card trainer-rep-card" role="dialog" aria-modal="true" aria-label="Rep details" tabindex="-1" data-rep-card></div>
      </div>`;
    document.body.appendChild(this.overlayHost);

    const q = (sel) => this.overlayHost.querySelector(sel);
    this.selectorEl = q('[data-selector-backdrop]');
    this.selectorCard = q('[data-selector-card]');
    this.selectorFiltersEl = q('[data-selector-filters]');
    this.selectorEoEl = q('[data-selector-eo]');
    this.selectorGroupsEl = q('[data-selector-groups]');
    this.selectorListEl = q('[data-selector-list]');
    this.selectorWarningEl = q('[data-selector-warning]');
    this.selectorCountEl = q('[data-selector-count]');
    this.repBackdropEl = q('[data-rep-backdrop]');
    this.repCardEl = q('[data-rep-card]');
  }

  _bindUi() {
    this.stageEl.addEventListener('pointerdown', (e) => this._handleStagePointerDown(e));

    this.tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._setMode(btn.dataset.mode);
    });

    this.configEl.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn && !actionBtn.disabled) {
        blurOnPointer(e, actionBtn);
        this._handleAction(actionBtn.dataset.action);
        return;
      }
      const toggle = e.target.closest('[data-toggle]');
      if (toggle && !toggle.disabled) {
        blurOnPointer(e, toggle);
        this._toggleConfig(toggle.dataset.toggle);
      }
    });
    this.configEl.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-setting]');
      if (!sel || sel.disabled) return;
      this._setConfigValue(sel.dataset.setting, sel.value);
    });

    this.scrambleActionsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._handleAction(btn.dataset.action);
    });

    this.cubePanelEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._handleAction(btn.dataset.action);
    });

    this.cubeRestoreBtn?.addEventListener('click', (e) => {
      if (this.cubeRestoreBtn.disabled) return;
      blurOnPointer(e, this.cubeRestoreBtn);
      this._handleAction('toggle-cube-restore');
    });

    this.replayStageEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._handleAction(btn.dataset.action);
    });

    this.blindBarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rating]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._setBlindRating(btn.dataset.rating, btn.dataset.repId || null);
    });

    this.panelsEl.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-panel-toggle]');
      if (toggle) {
        blurOnPointer(e, toggle);
        this._togglePanel(toggle.dataset.panelToggle);
        return;
      }
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      this._handleAction(btn.dataset.action, btn);
    });

    this.selectorEl.addEventListener('click', (e) => {
      if (this.selectorEl.classList.contains('is-closing')) return;
      if (e.target === this.selectorEl) { this._closeSelector(); return; }
      if (e.target.closest('[data-selector-close]') || e.target.closest('[data-selector-done]')) {
        this._closeSelector();
        return;
      }
      const filterBtn = e.target.closest('[data-selector-filter]');
      if (filterBtn) {
        this._patchF2L({ filter: filterBtn.dataset.selectorFilter }, true);
        this._renderSelector();
        return;
      }
      const eoBtn = e.target.closest('[data-selector-eo]');
      if (eoBtn) {
        this._patchF2L({ eo: eoBtn.dataset.selectorEo }, true);
        this._renderSelector();
        return;
      }
      const groupBtn = e.target.closest('[data-selector-group]');
      if (groupBtn) {
        this._patchF2L({ group: groupBtn.dataset.selectorGroup }, true);
        this._renderSelector();
        return;
      }
      if (e.target.closest('[data-selector-select-shown]')) {
        this._setShownSelected(true);
        return;
      }
      if (e.target.closest('[data-selector-clear-shown]')) {
        this._setShownSelected(false);
        return;
      }
      if (e.target.closest('[data-selector-slowest]')) {
        this._drillSlowestFive();
      }
    });
    this.selectorEl.addEventListener('change', (e) => {
      if (this.selectorEl.classList.contains('is-closing')) return;
      const box = e.target.closest('input[data-case-id]');
      if (!box) return;
      this._setCaseSelected(box.dataset.caseId, box.checked);
    });

    this.repBackdropEl.addEventListener('click', (e) => {
      if (this.repBackdropEl.classList.contains('is-closing')) return;
      if (e.target === this.repBackdropEl) { this._closeRepModal(); return; }
      if (e.target.closest('[data-rep-close]')) { this._closeRepModal(); return; }
      const btn = e.target.closest('[data-rep-action]');
      if (!btn) return;
      this._handleRepModalAction(btn.dataset.repAction, btn);
    });
  }

  // ------------------------------------------------------------- lifecycle
  show() {
    if (this.destroyed) return;
    this.active = true;
    this.container.hidden = false;
    // Re-entering the Trainer always starts from the active tab's default view.
    this._pendingCubeReset = true;
    this._modeThumbReady = false;
    this._syncEngineConfig();
    if (this.hydrated) {
      this._ensureCurrent(this.mode);
      if (this.mode === 'f2l') this._fillF2LQueue();
    }
    this._renderAll();
    if (this.hydrated && this.mode !== 'f2l') {
      this._pump(this.mode);
      if (this.queues[this.mode].length < LOOKAHEAD) this._schedulePump(this.mode, 16);
    }
    const now = performance.now();
    this._syncVisual(now);
    requestAnimationFrame(() => {
      if (!this.active || this.destroyed) return;
      this._positionModeThumb({ animate: false });
      this._syncCube();
      try { this.cube?.resize?.(); } catch { /* preview optional */ }
    });
  }

  hide() {
    if (this.destroyed) return;
    this._setFiltersOpen(false);
    this._closeSelector(true);
    this._closeRepModal(true);
    this._stopReplay();
    if (this._pumpTimer) { clearTimeout(this._pumpTimer); this._pumpTimer = 0; }
    if (this.engine.state !== S.IDLE) {
      const prev = this.engine.state;
      this.engine.cancel();
      this._keyHolding = false;
      this._pointerHolding = false;
      if (this.engine.state !== prev) this._afterStateChange(prev, this.engine.state, performance.now());
    }
    this._keyHolding = false;
    this._pointerHolding = false;
    this.active = false;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    this._cubeActive = false;
    try { this.cube?.setActive?.(false); } catch { /* ignore */ }
    const activeEl = document.activeElement;
    if (activeEl && this.container.contains(activeEl) && typeof activeEl.blur === 'function') activeEl.blur();
    this.container.hidden = true;
  }

  destroy() {
    if (this.destroyed) return;
    this.hide();
    this.destroyed = true;
    clearTimeout(this._persistDelay);
    this._persistDelay = 0;
    clearTimeout(this._statusTimer);
    this._statusTimer = 0;
    clearTimeout(this._pumpTimer);
    this._pumpTimer = 0;
    clearTimeout(this._selectorCloseTimer);
    this._selectorCloseTimer = 0;
    clearTimeout(this._repCloseTimer);
    this._repCloseTimer = 0;
    this._stopReplay();

    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('pointerdown', this._onDocPointerDown, true);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerCancel);
    window.removeEventListener('blur', this._onWindowBlur);
    window.removeEventListener('resize', this._onWinResize);
    window.removeEventListener('scroll', this._onWinScroll, true);

    if (this.cube) {
      const cube = this.cube;
      this.cube = null;
      this.cubeKey = '';
      this._cubeActive = false;
      try { cube.dispose(); } catch { /* ignore */ }
    }
    try { this.audio.destroy(); } catch { /* ignore */ }
    this._closeSelector();
    this._closeRepModal();
    this.overlayHost?.remove();
    this.overlayHost = null;
    this.container.innerHTML = '';
  }

  /** Apply app preferences (cube style for the 3D preview). */
  setPreferences(preferences) {
    const next = sanitizePreferences(preferences);
    const prev = this.preferences;
    this.preferences = next;
    if (next.cubeStyle !== prev.cubeStyle) {
      try { this.cube?.setCubeStyle?.(next.cubeStyle); } catch { /* ignore */ }
    }
    this._applyCubeAppearance();
  }

  /** Apply live Timer/Audio/Cube customization sections. */
  setAppearance(customization, accentColor = null) {
    this.customization = sanitizeCustomization(customization || defaultCustomization());
    if (accentColor) this.accentColor = accentColor;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor);
    this._f2lWhiteAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });
    this.playbackSpeed = Number(this._cubeAppearance.playbackSpeed) > 0
      ? this._cubeAppearance.playbackSpeed : 1;
    this.audio.setVolume(this.customization.audio.volume);
    this.engine.configure({ holdDelayMs: this.customization.timer.holdDelayMs });
    this._applyCubeAppearance();
    if (this.active && !this.destroyed) {
      this._renderScramble();
      this._renderStats();
      this._renderPanels();
      this._syncVisual(performance.now());
    }
  }

  _applyCubeAppearance() {
    if (!this.cube) return;
    const ap = this.cubeKey === 'f2l-white' ? this._f2lWhiteAppearance : this._cubeAppearance;
    try { this.cube.applyCubeCustomization?.(ap, ap.accentColor); } catch { /* ignore */ }
  }

  _timerDecimals() {
    return this.customization?.timer?.precision === 3 ? 3 : 2;
  }

  // ------------------------------------------------------- shared toggles
  getInspection() {
    if (this.getInspectionFn) return Boolean(this.getInspectionFn());
    return Boolean(this._inspectionFallback);
  }

  setInspection(on) {
    const next = Boolean(on);
    if (this.setInspectionFn) {
      this.setInspectionFn(next);
      const effective = this.getInspection();
      if (Boolean(this.engine.inspection) !== effective) this.onInspectionChanged(effective);
    } else {
      this._inspectionFallback = next;
      this.onInspectionChanged(next);
    }
    return this.getInspection();
  }

  onInspectionChanged(on) {
    const next = Boolean(on);
    const prev = this.engine.state;
    this.engine.configure({ inspection: next });
    if (this.engine.state !== prev) this._afterStateChange(prev, this.engine.state, performance.now());
    if (!this.destroyed) {
      this._syncInspectionChip();
      this._syncVisual(performance.now());
    }
  }

  onLearnedChanged() {
    if (this.destroyed) return;
    const prevSig = this._f2lPoolSignature();
    const nextPool = this._f2lPool();
    const nextSig = nextPool.join(',');
    if (nextSig !== prevSig) {
      const state = this.engine.state;
      const safe = state === S.IDLE || state === S.STOPPED;
      if (safe) this._resetMode('f2l');
      else this._f2lPoolDirty = true;
    }
    if (this.selectorOpen) this._renderSelector();
    this._syncConfig();
    this._renderStats();
    this._renderPanels();
    if (this.active) this._syncCube();
  }

  _audioAlertsOn() {
    return this.getAudioAlertsFn ? Boolean(this.getAudioAlertsFn()) : false;
  }

  // ----------------------------------------------------------- persistence
  async flush() {
    if (this._loadPromise) {
      try { await this._loadPromise; } catch { /* hydrate handles errors */ }
    }
    if (this._persistDelay) {
      clearTimeout(this._persistDelay);
      this._persistDelay = 0;
      this._persist();
    }
    try { await this._saveChain; } catch { /* handled in _persist */ }
    try { await flushTrainerStore(); } catch { /* ignore */ }
    return true;
  }

  async _hydrate() {
    let loaded;
    try {
      loaded = await loadTrainerStore();
    } catch (err) {
      console.warn('Trainer data could not be loaded:', err);
      loaded = emptyTrainerStore();
    }
    if (this.destroyed) return;
    this.store = sanitizeTrainerStore(loaded);
    this.store.modes.f2l.caseStats = computeF2LCaseStats(this.store.modes.f2l.reps);
    this.store.modes.f2l.slotStats = computeF2LSlotStats(this.store.modes.f2l.reps);
    this.mode = this.store.settings.activeMode;
    this.hydrated = true;
    if (this.cube) {
      const old = this.cube;
      this.cube = null;
      this.cubeKey = '';
      try { old.dispose(); } catch { /* ignore */ }
      if (this.cubeMountEl) this.cubeMountEl.innerHTML = '';
    }
    this._pendingCubeReset = true;
    this._syncEngineConfig();
    this._ensureCurrent(this.mode);
    this._renderAll();
    if (this.mode === 'f2l') this._fillF2LQueue();
    if (this.active) {
      this._syncCube();
      requestAnimationFrame(() => {
        if (!this.active || this.destroyed) return;
        this._syncCube();
        try { this.cube?.resize?.(); } catch { /* ignore */ }
      });
    }
    if (this.mode !== 'f2l') {
      this._pump(this.mode);
      if (this.queues[this.mode].length < LOOKAHEAD) this._schedulePump(this.mode, 16);
    }
  }

  _showSaveResult(res) {
    if (res && res.ok !== false) {
      if (this._saveErrorShown) {
        this._saveErrorShown = false;
        if (this.statusEl?.dataset.kind === 'warn') this._setStatus('', 'info', 0);
      }
      return;
    }
    this._saveErrorShown = true;
    const detail = res && res.error ? `: ${res.error}` : '.';
    this._setStatus(`Trainer data could not be saved${detail}`, 'warn', 0);
  }

  _persist() {
    clearTimeout(this._persistDelay);
    this._persistDelay = 0;
    if (!this.hydrated) return Promise.resolve({ ok: false, error: 'Trainer data is still loading.' });
    const job = saveTrainerStore(this.store).then((res) => {
      if (!this.destroyed) this._showSaveResult(res);
      return res;
    }, (err) => {
      const res = { ok: false, error: err && err.message ? err.message : String(err) };
      if (!this.destroyed) this._showSaveResult(res);
      return res;
    });
    this._saveChain = job.then(() => {}, () => {});
    return job;
  }

  _schedulePersist(delay = 300) {
    if (!this.hydrated) return;
    clearTimeout(this._persistDelay);
    this._persistDelay = setTimeout(() => {
      this._persistDelay = 0;
      this._persist();
    }, delay);
  }

  _setStatus(text, kind = 'info', timeout = 0) {
    if (!this.statusEl) return;
    clearTimeout(this._statusTimer);
    this._statusTimer = 0;
    this.statusEl.textContent = text || '';
    this.statusEl.dataset.kind = kind;
    if (timeout > 0 && text) {
      this._statusTimer = setTimeout(() => {
        this._statusTimer = 0;
        if (this.destroyed || !this.statusEl) return;
        this.statusEl.textContent = '';
        this.statusEl.dataset.kind = '';
      }, timeout);
    }
  }

  _syncEngineConfig() {
    this.engine.configure({
      inspection: this.getInspection(),
      holdDelayMs: this.customization.timer.holdDelayMs,
    });
  }

  _syncInspectionChip() {
    const btn = this.configEl?.querySelector('[data-action="toggle-inspection"]');
    if (!btn) return;
    const on = this.getInspection();
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // ----------------------------------------------------------- mode/config
  _setMode(mode) {
    if (!MODES.includes(mode) || mode === this.mode || !this.hydrated || this.destroyed) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    this._stopReplay();
    this._setFiltersOpen(false);
    this.mode = mode;
    // Switching tabs drops temporary orbit/zoom/roll state; the cube is reset
    // once the incoming tab's spec and orientation have been applied.
    this._pendingCubeReset = true;
    this.store.settings = sanitizeTrainerSettings({ ...this.store.settings, activeMode: mode });
    this._persist();
    if (this._pumpTimer) { clearTimeout(this._pumpTimer); this._pumpTimer = 0; }
    this._ensureCurrent(mode);
    this._renderAll();
    const focal = this.container.querySelector('.trainer-focal');
    if (focal) {
      focal.classList.remove('is-mode-enter');
      void focal.offsetWidth;
      focal.classList.add('is-mode-enter');
    }
    if (mode !== 'f2l') {
      this._pump(mode);
      if (this.queues[mode].length < LOOKAHEAD) this._schedulePump(mode, 16);
    }
    const now = performance.now();
    this._syncVisual(now);
    requestAnimationFrame(() => {
      if (!this.active || this.destroyed || this.mode !== mode) return;
      this._syncCube();
      try { this.cube?.resize?.(); } catch { /* ignore */ }
    });
  }

  _renderModeTabs() {
    const st = this.engine.state;
    const busy = st !== S.IDLE && st !== S.STOPPED;
    for (const tab of this.modeTabs || []) {
      const active = tab.dataset.mode === this.mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.disabled = busy || !this.hydrated;
    }
    this._positionModeThumb({ animate: this._modeThumbReady });
  }

  _positionModeThumb({ animate = true } = {}) {
    const thumb = this.modeThumbEl;
    if (!thumb || !this.tabsEl) return;
    const active = (this.modeTabs || []).find((t) => t.dataset.mode === this.mode) || this.modeTabs?.[0];
    if (!active) return;
    const host = this.tabsEl.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    if (!rect.width || !host.width) return;
    const x = rect.left - host.left - this.tabsEl.clientLeft;
    const y = rect.top - host.top - this.tabsEl.clientTop;
    const noAnim = !animate || !this._modeThumbReady;
    if (noAnim) thumb.classList.add('is-no-anim');
    thumb.style.width = `${rect.width}px`;
    thumb.style.height = `${rect.height}px`;
    thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.tabsEl.classList.add('has-thumb');
    if (noAnim) {
      void thumb.offsetWidth;
      thumb.classList.remove('is-no-anim');
    }
    this._modeThumbReady = true;
  }

  // White-cross Cross / Cross+1 visible text uses the same z2 roll as the 3D
  // preview (yellow top / green front). Stored scrambles, plans, reps, replay
  // moves and Solver handoffs stay in the raw WCA frame.
  _displayAlg(text, crossColor) {
    return crossColor === 'white' ? displayAlgText(text, 'white') : String(text ?? '');
  }

  _displayMove(move, crossColor) {
    return crossColor === 'white' ? displayMove(move, 'white') : String(move ?? '');
  }

  _displayText(text, crossColor) {
    return crossColor === 'white' ? displayText(text, 'white') : String(text ?? '');
  }

  _renderConfig() {
    if (!this.configEl) return;
    const s = this.store.settings;
    const mode = this.mode;
    const parts = [];
    if (mode === 'cross' || mode === 'crossPlus1') {
      const ms = s[mode];
      parts.push(selectField('depthMode', 'Depth', DEPTH_MODE_OPTIONS, ms.depthMode));
      parts.push(selectField('exactDepth', 'Exact', Array.from({ length: 8 }, (_, i) => [String(i + 1), `${i + 1} moves`]), String(ms.exactDepth)));
      parts.push(selectField('color', 'Cross', CROSS_COLOR_OPTIONS, ms.color));
      if (mode === 'cross') {
        parts.push(toggleChip('crossOnly', 'Cross only', Boolean(ms.crossOnly), 'Short scramble for the cross only, with everything else masked. Turn off for a full-cube scramble.'));
      }
      if (mode === 'crossPlus1') {
        const pairOpts = [['auto', 'Auto (easiest)'], ['random', 'Random pair']];
        const pairColor = (this._currentEntry()?.crossColor || ms.color) === 'yellow' ? 'yellow' : 'white';
        for (const slot of ['FR', 'FL', 'BL', 'BR']) {
          pairOpts.push([slot, `${displaySlot(slot, pairColor)} · ${pairBadgeFor(pairColor, slot, 'standard')}`]);
        }
        parts.push(selectField('targetPair', 'Pair', pairOpts, normalizePairTarget(ms.targetPair)));
      }
      parts.push(toggleChip('blind', 'Blind', ms.blind, 'Inspect freely; the 3D preview hides while timing'));
      if (mode === 'crossPlus1') {
        parts.push(toggleChip('highlightPair', 'Highlight pair', ms.highlightPair, 'Highlight only the tracked pair and cross edges'));
      }
    } else {
      const f = s.f2l;
      const poolCount = this._f2lPool().length;
      const groupedCount = this._f2lGroupedFilterCount(f);
      const filtersOpen = Boolean(this.filtersOpen);
      parts.push(`<button class="trainer-config-btn trainer-config-cases" type="button" data-action="open-selector" data-tooltip="Choose F2L cases, filter chips and subgroups">`
        + `<span>Cases</span><span class="trainer-active-count${poolCount === 0 ? ' is-warn' : ''}" data-cases-count>${casesActiveLabel(poolCount)}</span>${CHEVRON_RIGHT_ICON}</button>`);
      parts.push(selectField('drillOrder', 'Order', F2L_ORDER_OPTIONS, f.drillOrder));
      parts.push(selectField('slot', 'Slot', F2L_SLOT_OPTIONS, f.slot === 'random' ? 'all' : f.slot, 'Which slot the drill solves: one slot, Front (FR/FL), Back (BR/BL) or All 4 slots'));
      parts.push(`<div class="trainer-filter-wrap" data-filter-wrap>`
        + `<button class="trainer-config-btn trainer-filter-trigger${groupedCount ? ' has-active' : ''}" type="button" data-action="toggle-filters" aria-expanded="false" aria-haspopup="true" aria-controls="trainer-filters-pop" data-tooltip="Display mode, Pre-AUF, Rotation, EO and Cross colour">`
        + `<span>Filters</span><span class="trainer-filter-badge" data-filters-count hidden>0</span>${CHEVRON_DOWN_ICON}</button>`
        + `<div class="trainer-filters-pop" id="trainer-filters-pop" data-filters-pop hidden>`
        + selectField('displayMode', 'Display', F2L_DISPLAY_OPTIONS, f.displayMode, 'What appears with the F2L drill: scramble text and 3D preview, 3D preview only, or scramble text only')
        + selectField('preAuf', 'Pre-AUF', F2L_PRE_AUF_OPTIONS, f.preAuf, 'Apply a U-layer adjustment before the drill; the solution undoes it first')
        + selectField('rotateY', 'Rotation', F2L_ROTATE_OPTIONS, f.rotateY, 'Rotate the cube (y) before the drill; the solution starts by undoing it')
        + selectField('eo', 'EO', F2L_EO_OPTIONS, f.eo, 'Filter cases by edge orientation; synced with the EO chips in Cases')
        + selectField('crossColor', 'Cross colour', [['white', 'White'], ['yellow', 'Yellow']], f.crossColor, 'Which cross colour the F2L slots are solved around')
        + toggleChip('showEoHint', 'Show EO hint', Boolean(f.showEoHint), 'Show the live EO badge and rotation warning before you solve. EO still appears in the reveal, Cases selector and Case stats.')
        + '</div></div>');
      parts.push(toggleChip('hideCaseName', 'Hide case name', f.hideCaseName, 'Hide the case ID and name until the timer stops'));
      parts.push(toggleChip('maskPieces', 'Mask pieces', f.maskPieces, 'Isolate the active pair and solved cross edges'));
    }
    parts.push('<span class="trainer-config-sep" aria-hidden="true"></span>');
    const insp = this.getInspection();
    parts.push(`<button class="timer-chip${insp ? ' is-active' : ''}" type="button" data-action="toggle-inspection" aria-pressed="${insp ? 'true' : 'false'}" data-tooltip="WCA 15-second inspection with warnings at 8 s and 12 s"><span class="timer-chip-dot" aria-hidden="true"></span>Inspection</button>`);
    this.configEl.innerHTML = parts.join('');
    this._configMode = this.mode;
    this._syncConfig();
  }

  _f2lGroupedFilterCount(f = this.store.settings.f2l) {
    let count = 0;
    if (f.preAuf !== F2L_FILTER_DEFAULTS.preAuf) count += 1;
    if (f.rotateY !== F2L_FILTER_DEFAULTS.rotateY) count += 1;
    if (f.crossColor !== F2L_FILTER_DEFAULTS.crossColor) count += 1;
    if (f.displayMode !== F2L_FILTER_DEFAULTS.displayMode) count += 1;
    if (f.eo !== F2L_FILTER_DEFAULTS.eo) count += 1;
    return count;
  }

  _setFiltersOpen(open) {
    const next = Boolean(open) && this.hydrated && this.mode === 'f2l' && !this.destroyed;
    this.filtersOpen = next;
    const trigger = this.configEl?.querySelector('[data-action="toggle-filters"]');
    const pop = this.configEl?.querySelector('[data-filters-pop]');
    if (trigger) {
      trigger.classList.toggle('is-open', next);
      trigger.setAttribute('aria-expanded', next ? 'true' : 'false');
    }
    if (pop) pop.hidden = !next;
    if (next) this._positionFiltersPop();
  }

  _positionFiltersPop() {
    if (!this.filtersOpen) return;
    const wrap = this.configEl?.querySelector('[data-filter-wrap]');
    const trigger = this.configEl?.querySelector('[data-action="toggle-filters"]');
    const pop = this.configEl?.querySelector('[data-filters-pop]');
    if (!wrap || !trigger || !pop || pop.hidden) return;
    // The popover is absolutely positioned against its wrap: convert the
    // viewport-clamped coordinates into wrap-relative offsets.
    const wrapRect = wrap.getBoundingClientRect();
    const margin = 12;
    const rect = trigger.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const width = popRect.width || Math.min(302, window.innerWidth - margin * 2);
    const height = popRect.height || 0;
    let left = rect.left;
    if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
    if (left < margin) left = margin;
    let top = rect.bottom + 8;
    if (height && top + height > window.innerHeight - margin) {
      const above = rect.top - 8 - height;
      top = above >= margin ? above : Math.max(margin, window.innerHeight - margin - height);
    }
    pop.style.left = `${Math.round(left - wrapRect.left)}px`;
    pop.style.top = `${Math.round(top - wrapRect.top)}px`;
  }

  _handleDocPointerDown(e) {
    if (!this.active || this.destroyed || !this.filtersOpen) return;
    const wrap = this.configEl?.querySelector('[data-filter-wrap]');
    if (wrap && e.target && typeof wrap.contains === 'function' && wrap.contains(e.target)) return;
    this._setFiltersOpen(false);
  }

  _ensureConfig() {
    if (!this.configEl) return;
    if (this._configMode !== this.mode || !this.configEl.children.length) this._renderConfig();
  }

  _syncConfig() {
    if (!this.configEl) return;
    this._ensureConfig();
    const ms = this.store.settings[this.mode];
    for (const sel of this.configEl.querySelectorAll('select[data-setting]')) {
      const key = sel.dataset.setting;
      let val = ms[key];
      if (key === 'targetPair') val = normalizePairTarget(val);
      // Saved legacy 'random' behaves like 'all' and displays as All 4 slots.
      if (key === 'slot' && val === 'random') val = 'all';
      sel.value = String(val ?? '');
      if (key === 'exactDepth') {
        const hide = ms.depthMode !== 'exact';
        sel.classList.toggle('is-hidden-field', hide);
        const field = sel.closest('.trainer-field');
        if (field) {
          field.classList.toggle('is-hidden-field', hide);
          if (field.dataset) field.dataset.hidden = hide ? 'true' : 'false';
        }
      }
    }
    if (this.mode === 'crossPlus1') {
      const pairSel = this.configEl.querySelector('select[data-setting="targetPair"]');
      const pairColor = (this._currentEntry()?.crossColor || ms.color) === 'yellow' ? 'yellow' : 'white';
      if (pairSel && pairSel.dataset.pairColor !== pairColor) {
        pairSel.dataset.pairColor = pairColor;
        for (const opt of pairSel.options) {
          if (opt.value === 'FR' || opt.value === 'FL' || opt.value === 'BL' || opt.value === 'BR') {
            opt.textContent = `${displaySlot(opt.value, pairColor)} · ${pairBadgeFor(pairColor, opt.value, 'standard')}`;
          }
        }
      }
    }
    for (const btn of this.configEl.querySelectorAll('button[data-toggle]')) {
      const on = Boolean(ms[btn.dataset.toggle]);
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    this._syncInspectionChip();
    const countEl = this.configEl.querySelector('[data-cases-count]');
    if (countEl) {
      const n = this._f2lPool().length;
      countEl.textContent = casesActiveLabel(n);
      countEl.classList.toggle('is-warn', n === 0);
      const wrap = countEl.closest('.trainer-config-btn');
      if (wrap) wrap.classList.toggle('is-warn', n === 0);
    }
    const filterTrigger = this.configEl.querySelector('[data-action="toggle-filters"]');
    if (filterTrigger) {
      const grouped = this._f2lGroupedFilterCount(this.store.settings.f2l);
      const badge = filterTrigger.querySelector('[data-filters-count]');
      if (badge) {
        badge.textContent = String(grouped);
        badge.hidden = grouped === 0;
        badge.setAttribute('aria-label', `${grouped} active filter${grouped === 1 ? '' : 's'}`);
      }
      filterTrigger.classList.toggle('has-active', grouped > 0);
      filterTrigger.classList.toggle('is-open', Boolean(this.filtersOpen));
      filterTrigger.setAttribute('aria-expanded', this.filtersOpen ? 'true' : 'false');
      const pop = this.configEl.querySelector('[data-filters-pop]');
      if (pop) pop.hidden = !this.filtersOpen;
    }
    this._syncConfigDisabled();
  }

  _syncConfigDisabled() {
    if (!this.configEl) return;
    const state = this.engine.state;
    const busy = state !== S.IDLE && state !== S.STOPPED;
    const disabled = busy || !this.hydrated;
    for (const el of this.configEl.querySelectorAll('select, button[data-toggle], [data-action="open-selector"], [data-action="toggle-filters"]')) {
      el.disabled = disabled;
    }
    if (disabled && this.filtersOpen) this._setFiltersOpen(false);
    const inspBtn = this.configEl.querySelector('[data-action="toggle-inspection"]');
    if (inspBtn) inspBtn.disabled = !this.hydrated;
  }

  _setConfigValue(setting, rawValue) {
    if (!this.hydrated) return;
    const mode = this.mode;
    if (setting === 'depthMode') { this._patchMode(mode, { depthMode: rawValue }, { reset: true }); return; }
    if (setting === 'exactDepth') {
      const n = Math.min(8, Math.max(1, Math.round(Number(rawValue) || 5)));
      this._patchMode(mode, { exactDepth: n }, { reset: true });
      return;
    }
    if (setting === 'color') { this._patchMode(mode, { color: rawValue }, { reset: true }); return; }
    if (setting === 'targetPair') { this._patchMode(mode, { targetPair: normalizePairTarget(rawValue) }, { reset: true }); return; }
    if (mode !== 'f2l') return;
    if (setting === 'drillOrder') { this._patchF2L({ drillOrder: rawValue }, true); return; }
    if (setting === 'displayMode') { this._patchF2L({ displayMode: rawValue }, false); return; }
    if (setting === 'eo') { this._patchF2L({ eo: rawValue }, true); return; }
    if (setting === 'slot') { this._patchF2L({ slot: rawValue }, true); return; }
    if (setting === 'preAuf') { this._patchF2L({ preAuf: rawValue }, true); return; }
    if (setting === 'rotateY') { this._patchF2L({ rotateY: rawValue }, true); return; }
    if (setting === 'crossColor') { this._patchF2L({ crossColor: rawValue }, true); return; }
  }

  _toggleConfig(key) {
    if (!this.hydrated) return;
    const mode = this.mode;
    const current = Boolean(this.store.settings[mode][key]);
    // Cross-only changes what a scramble is, so rebuild the queue immediately.
    this._patchMode(mode, { [key]: !current }, { reset: key === 'crossOnly' });
  }

  _patchMode(mode, patch, { reset = false } = {}) {
    if (!this.hydrated) return;
    const merged = { ...this.store.settings, [mode]: { ...this.store.settings[mode], ...patch } };
    this.store.settings = sanitizeTrainerSettings(merged);
    if (reset) this._resetMode(mode);
    this._persist();
    if (this.mode === mode) {
      this._renderAll();
    } else {
      this._syncConfig();
    }
    if (this.selectorOpen) {
      this._renderSelectorHeader();
      this._renderSelectorList();
    }
  }

  _patchF2L(patch, reset = false) {
    this._patchMode('f2l', patch, { reset });
  }

  _togglePanel(name) {
    if (!name || !this.panelBodies[name] || !this.hydrated) return;
    const next = !this._panelEffectiveOpen(name);
    this._panelOverrides[name] = next;
    const sections = { ...this.store.settings.sections, [name]: next };
    this.store.settings = sanitizeTrainerSettings({ ...this.store.settings, sections });
    this._schedulePersist();
    this._renderPanels();
  }

  _panelEffectiveOpen(name, mode = this.mode, reps = null) {
    if (!this.hydrated) return false;
    if (Object.prototype.hasOwnProperty.call(this._panelOverrides, name)) {
      return Boolean(this._panelOverrides[name]);
    }
    if ((mode === 'cross' || mode === 'crossPlus1') && (name === 'history' || name === 'breakdown')) {
      const list = Array.isArray(reps) ? reps : (this.store.modes[mode]?.reps || []);
      // Cross modes: keep the history and depth cards open by default once
      // there is data, and collapsed on a fresh empty session.
      return list.length > 0;
    }
    return Boolean(this.store.settings.sections[name]);
  }

  _setPanelCollapse(collapse, open, animate) {
    const next = open ? 'true' : 'false';
    if (collapse.dataset.open === next) return;
    collapse.dataset.open = next;
    const wasOpen = collapse.classList.contains('is-open');
    clearTimeout(collapse._hideTimer || 0);
    clearTimeout(collapse._openTimer || 0);
    if (collapse._collapseEnd) {
      collapse.removeEventListener('transitionend', collapse._collapseEnd);
      collapse._collapseEnd = null;
    }
    const instant = !animate || prefersReducedMotion();
    if (open) {
      collapse.hidden = false;
      if (!wasOpen && !instant) {
        collapse.classList.remove('is-open');
        void collapse.offsetWidth;
        collapse.classList.add('is-open');
      } else {
        collapse.classList.add('is-open');
      }
      return;
    }
    if (!wasOpen) {
      collapse.hidden = true;
      return;
    }
    collapse.classList.remove('is-open');
    if (instant) {
      collapse.hidden = true;
      return;
    }
    let finished = false;
    const finish = () => {
      if (finished || collapse.classList.contains('is-open')) return;
      finished = true;
      collapse.hidden = true;
      if (collapse._collapseEnd) {
        collapse.removeEventListener('transitionend', collapse._collapseEnd);
        collapse._collapseEnd = null;
      }
    };
    const onEnd = (event) => {
      if (event.target !== collapse || event.propertyName !== 'grid-template-rows') return;
      finish();
    };
    collapse._collapseEnd = onEnd;
    collapse.addEventListener('transitionend', onEnd);
    collapse._hideTimer = setTimeout(finish, 220);
  }

  // --------------------------------------------------------------- actions
  _handleAction(action, el = null) {
    switch (action) {
      case 'copy': this._copyScramble(); break;
      case 'new': this._nextScramble(); break;
      case 'reveal': this._manualReveal(); break;
      case 'toggle-cube':
      case 'toggle-cube-restore': this._toggleCube(); break;
      case 'reset-view': this._resetCubeView(); break;
      case 'toggle-inspection':
        this.setInspection(!this.getInspection());
        this._syncConfig();
        break;
      case 'open-selector': this._openSelector(); break;
      case 'toggle-filters': this._setFiltersOpen(!this.filtersOpen); break;
      case 'rate': this._setBlindRating(el?.dataset.rating || 'clean', el?.dataset.repId || null); break;
      case 'replay-prev': this._replayStep(-1); break;
      case 'replay-next': this._replayStep(1); break;
      case 'replay-play': this._replayTogglePlay(); break;
      case 'replay-exit': this._stopReplay(); break;
      case 'play-route': this._togglePlayRoute(el); break;
      case 'open-solver': this._openCurrentInSolver(); break;
      case 'open-follow': this._openFollowAlong(el?.dataset.caseId || this._currentEntry()?.caseId || null); break;
      case 'mirror-case': this._jumpToMirrorCase(el?.dataset.mirrorCase || null); break;
      case 'toggle-learned': this._toggleLearned(el?.dataset.caseId || this._currentEntry()?.caseId || null); break;
      case 'sort-case': this._toggleCaseSort(el?.dataset.sortKey || 'id'); break;
      case 'drill-slowest': this._drillSlowestFive(); break;
      case 'open-rep': this._openRepModal(el?.dataset.repId || null); break;
      case 'delete-rep': this._deleteRep(el?.dataset.repId || null); break;
      case 'undo': this._undo(); break;
      default: break;
    }
  }

  _toggleCube() {
    if (!this.hydrated) return;
    const mode = this.mode;
    if (mode === 'f2l') {
      const cur = this.store.settings.f2l.displayMode;
      const showing = cur !== 'scramble';
      this._patchMode('f2l', { displayMode: showing ? 'scramble' : 'both' }, { reset: false });
    } else {
      this._patchMode(mode, { showCube: !this.store.settings[mode].showCube }, { reset: false });
    }
  }

  _legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }

  _copyScramble() {
    const entry = this._currentEntry();
    const raw = entry?.scramble || '';
    if (!raw) return;
    const source = this.mode === 'cross' || this.mode === 'crossPlus1'
      ? this._displayAlg(raw, entry.crossColor)
      : raw;
    const done = (ok) => this._setStatus(ok ? 'Scramble copied.' : 'Could not copy the scramble.', ok ? 'info' : 'warn', 1600);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(source).then(() => done(true), () => done(this._legacyCopy(source)));
        return;
      }
    } catch { /* fall through */ }
    done(this._legacyCopy(source));
  }

  _nextScramble() {
    if (!this.hydrated || this.destroyed) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    if (this.replay) this._stopReplay(false);
    if (this.mode === 'f2l' && this._f2lPool().length === 0) {
      this._setStatus('No F2L cases selected. Open Cases to pick at least one.', 'warn', 0);
      return;
    }
    this._advanceCurrent(this.mode);
    if (this.mode !== 'f2l') this._schedulePump(this.mode, 0);
  }

  _revealUnlocked(entry) {
    return Boolean(entry && (entry.repId || entry.revealed));
  }

  _manualReveal() {
    if (!this.hydrated) return;
    const entry = this._currentEntry();
    if (!entry || !entry.scramble) return;
    if (this.mode === 'f2l' && !entry.drill) return;
    if (this.mode === 'crossPlus1' && !entry.plan) {
      this._setStatus('The pair plan is still being prepared.', 'info', 1400);
      return;
    }
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    if (!this._revealUnlocked(entry)) entry.revealed = true;
    if (!this.store.settings.sections.reveal) {
      this.store.settings = sanitizeTrainerSettings({
        ...this.store.settings,
        sections: { ...this.store.settings.sections, reveal: true },
      });
      this._schedulePersist();
    }
    this._renderPanels();
    this._syncControls();
    this._syncCube();
  }

  // ------------------------------------------------------ pools & queueing
  _currentEntry() {
    return this.current[this.mode] || null;
  }

  _f2lLearnedSet() {
    const list = this.algorithmsView && typeof this.algorithmsView.getLearned === 'function'
      ? this.algorithmsView.getLearned('f2l')
      : [];
    return new Set(Array.isArray(list) ? list : []);
  }

  _f2lPool() {
    const f = this.store.settings.f2l;
    const pool = activeF2LCaseIds({
      selectedCaseIds: f.selectedCaseIds,
      learnedSet: this._f2lLearnedSet(),
      caseStats: this.store.modes.f2l.caseStats || {},
      filter: f.filter,
      group: f.group,
      eo: f.eo,
    });
    this._f2lPoolSig = pool.join(',');
    return pool;
  }

  _f2lPoolSignature() {
    return this._f2lPoolSig || '';
  }

  _fillF2LQueue() {
    if (!this.hydrated || this.destroyed) return;
    const pool = this._f2lPool();
    if (!pool.length) { this.queues.f2l = []; return; }
    let guard = 0;
    while (this.queues.f2l.length < LOOKAHEAD && guard++ < 8) {
      const entry = this._buildF2LEntry(pool);
      if (!entry) break;
      this.queues.f2l.push(entry);
    }
  }

  _buildF2LEntry(pool) {
    const settings = this.store.settings.f2l;
    const order = settings.drillOrder;
    let caseId = null;
    let recap = null;
    let mirrorPair = null;
    let slotOverride = null;
    if (order === 'recap') {
      const step = nextRecapCase(pool, this._recapState, Math.random);
      if (!step.caseId) return null;
      this._recapState = step.state;
      caseId = step.caseId;
      recap = { position: step.position, total: step.total, remaining: step.remaining };
    } else if (order === 'weighted') {
      caseId = pickWeightedCaseId(pool, this.store.modes.f2l.caseStats || {}, Math.random, this.store.modes.f2l.reps);
    } else if (order === 'mirrorPairs') {
      const step = nextMirrorPairCase(pool, this._mirrorPairState, Math.random);
      if (!step.caseId) return null;
      this._mirrorPairState = step.state;
      caseId = step.caseId;
      mirrorPair = { index: step.pairIndex, size: step.pairSize };
    } else if (order === 'weakestSlot') {
      const pick = pickWeakestSlotDrill({
        pool,
        slotPool: f2lSlotPool(settings.slot),
        slotStats: this.store.modes.f2l.slotStats || {},
        rng: Math.random,
      });
      if (!pick) return null;
      caseId = pick.caseId;
      slotOverride = pick.slot;
    } else {
      caseId = pickRandomCaseId(pool, Math.random, this._lastF2LCaseId);
    }
    if (!caseId) return null;
    let drill;
    try {
      drill = buildF2LDrill({
        caseId,
        crossColor: settings.crossColor,
        slot: slotOverride || settings.slot,
        preAuf: settings.preAuf,
        rotateY: settings.rotateY,
        rng: Math.random,
      });
    } catch (err) {
      console.warn('F2L drill setup failed:', err);
      return null;
    }
    this._lastF2LCaseId = caseId;
    return {
      mode: 'f2l',
      caseId,
      drill,
      scramble: drill.scrambleText,
      crossColor: drill.crossColor,
      optimalDepth: 0,
      targetDepth: null,
      repId: null,
      revealed: false,
      recap,
      mirrorPair,
      analysis: null,
      plan: null,
      planning: false,
      planError: '',
      targetPair: 'auto',
    };
  }

  _makeCrossEntry(mode, res, settings) {
    const entry = {
      mode,
      scramble: res.scramble,
      crossColor: res.crossColor,
      face: res.face,
      optimalDepth: res.optimalDepth,
      depthMode: res.depthMode,
      targetDepth: res.targetDepth ?? null,
      repId: null,
      revealed: false,
      analysis: null,
      plan: null,
      planning: false,
      planError: '',
      targetPair: 'auto',
      crossOnly: mode === 'cross' && Boolean(res.crossOnly ?? settings.crossOnly),
    };
    if (mode === 'crossPlus1') {
      entry.targetPair = normalizePairTarget(settings.targetPair);
      entry.planning = true;
    }
    return entry;
  }

  _enqueuePlan(mode, entry, epoch) {
    const previous = this._planChains[mode] || Promise.resolve();
    const task = previous.then(async () => {
      if (this.destroyed || this.epochs[mode] !== epoch) return;
      let plan;
      try {
        plan = await analyzeCrossPlus1({
          scramble: entry.scramble,
          color: entry.crossColor,
          target: normalizePairTarget(entry.targetPair),
          coreSolve: async (req) => {
            const core = await loadCore();
            return core.solve(req);
          },
        });
      } catch (err) {
        console.warn('Cross + 1 pair planning failed:', err);
        if (this.destroyed || this.epochs[mode] !== epoch) return;
        entry.planning = false;
        entry.planError = 'Pair plan unavailable';
        this._dropEntry(mode, entry);
        return;
      }
      if (this.destroyed || this.epochs[mode] !== epoch) return;
      entry.plan = plan;
      entry.planning = false;
      if (this.current[mode] === entry) this._onEntryReady(mode, entry);
    });
    this._planChains[mode] = task.catch((err) => {
      console.warn('Cross + 1 plan chain error:', err);
    });
  }

  _dropEntry(mode, entry) {
    const idx = this.queues[mode].indexOf(entry);
    if (idx >= 0) this.queues[mode].splice(idx, 1);
    if (this.current[mode] === entry) {
      this.current[mode] = null;
      this._ensureCurrent(mode);
      if (!this.current[mode]) this._schedulePump(mode, 0);
      if (this.active && this.mode === mode) this._onCurrentChanged();
    }
  }

  _onEntryReady(mode, entry) {
    if (this.destroyed || !this.active || this.mode !== mode || this.current[mode] !== entry) return;
    this._renderScramble();
    this._renderModeInfo();
    this._renderPanels();
    this._syncCube();
    this._syncControls();
    this._syncVisual(performance.now());
  }

  _onCurrentChanged() {
    if (this.destroyed || !this.active) return;
    this._stopReplay(false);
    this._renderScramble();
    this._renderModeInfo();
    this._renderBlindBar();
    this._renderPanels();
    this._syncCube();
    this._syncConfig();
    this._syncControls();
    this._syncVisual(performance.now());
    this._renderClock(performance.now());
  }

  _ensureCurrent(mode = this.mode) {
    if (!this.hydrated || this.destroyed) return;
    if (this.current[mode]) return;
    if (mode === 'f2l') this._fillF2LQueue();
    const next = this.queues[mode].shift() || null;
    if (!next) return;
    this.current[mode] = next;
    if (mode === 'f2l') {
      this._lastF2LCaseId = next.caseId;
      this._fillF2LQueue();
    }
    if (this.active && this.mode === mode) this._onCurrentChanged();
  }

  _advanceCurrent(mode = this.mode) {
    if (mode === 'f2l') {
      if (!this._f2lPool().length) {
        this.current.f2l = null;
        this._stopReplay(false);
        if (this.active && this.mode === 'f2l') this._onCurrentChanged();
        return;
      }
    }
    this.current[mode] = null;
    this._ensureCurrent(mode);
    if (!this.current[mode] && this.active && this.mode === mode) {
      this._stopReplay(false);
      this._onCurrentChanged();
      if (mode !== 'f2l') this._schedulePump(mode, 0);
    }
  }

  _schedulePump(mode, delay = 20) {
    if (this.destroyed || !this.active || !this.hydrated || this.mode !== mode) return;
    if (mode !== 'cross' && mode !== 'crossPlus1') return;
    if (this.queues[mode].length >= LOOKAHEAD) return;
    if (this._pumpTimer) return;
    this._pumpTimer = setTimeout(() => {
      this._pumpTimer = 0;
      this._pump(mode);
    }, delay);
  }

  _pump(mode) {
    if (this.destroyed || !this.hydrated || !this.active || this.mode !== mode) return;
    if (mode !== 'cross' && mode !== 'crossPlus1') return;
    if (this.queues[mode].length >= LOOKAHEAD) {
      this._ensureCurrent(mode);
      return;
    }
    const epoch = this.epochs[mode];
    const settings = this.store.settings[mode];
    const deadline = performance.now() + PUMP_SLICE_MS;
    const queue = this.queues[mode];
    while (queue.length < LOOKAHEAD) {
      const remaining = Math.floor(deadline - performance.now());
      if (remaining <= 0 && queue.length > 0) break;
      const res = generateCrossScramble({
        color: settings.color,
        depthMode: settings.depthMode,
        exactDepth: settings.exactDepth,
        crossOnly: mode === 'cross' && Boolean(settings.crossOnly),
        timeLimitMs: Math.max(6, remaining),
      });
      if (this.destroyed || !this.active || this.mode !== mode || this.epochs[mode] !== epoch) return;
      if (!res) break;
      const entry = this._makeCrossEntry(mode, res, settings);
      if (mode === 'crossPlus1') this._enqueuePlan(mode, entry, epoch);
      queue.push(entry);
    }
    if (this.destroyed || !this.active || this.mode !== mode || this.epochs[mode] !== epoch) return;
    this._ensureCurrent(mode);
    if (queue.length < LOOKAHEAD) this._schedulePump(mode, 20);
  }

  _resetMode(mode) {
    if (!MODES.includes(mode)) return;
    this.epochs[mode] += 1;
    this.queues[mode] = [];
    if (mode === 'f2l') {
      this._recapState = null;
      this._mirrorPairState = null;
      this._lastF2LCaseId = null;
    }
    if (this.engine.state === S.RUNNING && this.mode === mode) return;
    if (!this.hydrated) return;
    const state = this.engine.state;
    if (this.mode === mode) {
      this._stopReplay(false);
      if (state === S.INSPECTING || state === S.HOLDING || state === S.READY) {
        const prev = state;
        this.engine.cancel();
        this._keyHolding = false;
        this._pointerHolding = false;
        this._afterStateChange(prev, this.engine.state, performance.now());
      }
      this.current[mode] = null;
      if (mode === 'f2l') this._fillF2LQueue();
      this._ensureCurrent(mode);
      if (mode !== 'f2l') {
        this._pump(mode);
        if (!this.queues[mode].length) this._schedulePump(mode, 16);
      }
      if (this.active) this._onCurrentChanged();
    } else {
      this.current[mode] = null;
    }
  }

  _renderModeInfo() {
    if (!this.modeInfoEl) return;
    // Cross colour already lives in the config bar's Cross selector, so the
    // header no longer repeats it as a pill; :empty collapses the element.
    if (this.modeInfoEl.firstChild) this.modeInfoEl.innerHTML = '';
  }

  // ------------------------------------------------------- 3D preview
  _resetCubeView() {
    this._pendingCubeReset = false;
    try { this.cube?.resetView?.(); } catch { /* ignore */ }
  }

  _cubeSpec() {
    if (this.mode === 'f2l') {
      const cc = this.store.settings.f2l.crossColor === 'yellow' ? 'yellow' : 'white';
      if (cc === 'white') {
        return {
          key: 'f2l-white', colorMap: LIBRARY_COLOR_MAP, appearance: this._f2lWhiteAppearance,
          baseColor: 'yellow', crossColor: 'white',
        };
      }
      return {
        key: 'f2l-yellow', colorMap: null, appearance: this._cubeAppearance,
        baseColor: 'white', crossColor: 'yellow',
      };
    }
    let crossColor = null;
    if (this.mode === 'cross' || this.mode === 'crossPlus1') {
      const entry = this.current[this.mode];
      const ms = this.store.settings[this.mode];
      crossColor = entry?.crossColor || (ms.color === 'yellow' ? 'yellow' : 'white');
    }
    return { key: 'standard', colorMap: null, appearance: this._cubeAppearance, baseColor: 'white', crossColor };
  }

  _cubeShouldShow() {
    if (!this.hydrated) return false;
    if (this.replay) return true;
    if (this.mode === 'f2l') return this.store.settings.f2l.displayMode !== 'scramble';
    return Boolean(this.store.settings[this.mode].showCube);
  }

  _ensureCube() {
    if (this.cubeFailed || !this.cubeMountEl) return null;
    const spec = this._cubeSpec();
    if (this.cube && this.cubeKey === spec.key) {
      try { this.cube.setCrossColor?.(spec.crossColor || null); } catch { /* ignore */ }
      return this.cube;
    }
    if (this.cube) {
      const old = this.cube;
      this.cube = null;
      this.cubeKey = '';
      this._cubeActive = false;
      try { old.dispose(); } catch { /* ignore */ }
    }
    this.cubeKey = '';
    this._cubeActive = false;
    try { this.cubeMountEl.innerHTML = ''; } catch { /* ignore */ }
    this._cubeState = { facelets: '', highlight: '', dim: '' };
    try {
      const active = Boolean(this.active);
      const ap = spec.appearance;
      const opts = {
        cubeStyle: this.preferences.cubeStyle,
        palette: ap.palette,
        finish: ap.finish,
        highlight: ap.highlight,
        accentColor: ap.accentColor,
        baseColor: spec.baseColor || 'white',
        crossColor: spec.crossColor || null,
        crossFaceDown: ap.crossFaceDown !== false,
        interactive: true,
        active,
        idleMotion: 'none',
        // 1.03 leaves ~8% vertical margin so the whole cube stays inside the
        // preview and replay viewports from every orbit angle. Past 1.15 the
        // top and bottom corners clip when orbiting over or under the cube.
        zoom: 1.03,
        fov: 34,
      };
      if (spec.colorMap) opts.colorMap = spec.colorMap;
      this.cube = new CubeView(this.cubeMountEl, opts);
      this.cubeKey = spec.key;
      this._cubeActive = active;
      const cube = this.cube;
      const canvas = cube.renderer?.domElement;
      canvas?.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        // A context lost event from a cube we already disposed (switching the
        // F2L cross color recreates the viewer) must never tear down the new one.
        if (this.cube !== cube || this.destroyed) return;
        this.cubeFailed = true;
        try { this.cube?.dispose(); } catch { /* ignore */ }
        this.cube = null;
        this.cubeKey = '';
        this._cubeActive = false;
        if (this.cubeMountEl) {
          this.cubeMountEl.innerHTML = '<div class="trainer-preview-fallback">Preview unavailable</div>';
        }
        this._syncCubeChrome();
      }, { once: true });
      return this.cube;
    } catch (err) {
      console.warn('Trainer cube preview unavailable:', err);
      this.cubeFailed = true;
      this.cube = null;
      this.cubeKey = '';
      if (this.cubeMountEl) {
        this.cubeMountEl.innerHTML = '<div class="trainer-preview-fallback">Preview unavailable</div>';
      }
      this._syncCubeChrome();
      return null;
    }
  }

  _cubeTargetState() {
    const entry = this._currentEntry();
    const mode = this.mode;
    if (this.replay) {
      const r = this.replay;
      const idx = this._replayAnimating ? this._replayShownIndex : r.index;
      const facelets = r.states[Math.max(0, Math.min(r.states.length - 1, idx))] || '';
      return { facelets, keys: r.highlightKeys || [], dim: r.dim || 'dim' };
    }
    if (!entry) return { facelets: '', keys: [], dim: 'dim' };
    if (mode === 'f2l') {
      const drill = entry.drill;
      if (!drill) return { facelets: '', keys: [], dim: 'dim' };
      const mask = Boolean(this.store.settings.f2l.maskPieces);
      return {
        facelets: Array.isArray(drill.startFacelets) ? drill.startFacelets.join('') : String(drill.startFacelets || ''),
        keys: mask ? drill.maskKeys : [],
        dim: mask ? 'blackout' : 'dim',
      };
    }
    if (!entry.scramble) return { facelets: '', keys: [], dim: 'dim' };
    let facelets = '';
    try { facelets = scrambleFacelets(entry.scramble).join(''); } catch { facelets = ''; }
    if (mode === 'cross' && entry.crossOnly) {
      return { facelets, keys: crossOnlyMaskKeys(entry.crossColor), dim: 'blackout' };
    }
    let keys = [];
    if (mode === 'crossPlus1' && this.store.settings.crossPlus1.highlightPair && entry.plan?.highlightKeys) {
      keys = entry.plan.highlightKeys;
    }
    return { facelets, keys, dim: 'dim' };
  }

  _syncCubeChrome() {
    const hydrated = this.hydrated;
    const show = this._cubeShouldShow();
    if (this.cubeToggleBtn) {
      const label = show ? 'Hide 3D preview' : 'Show 3D preview';
      const modeKey = show ? 'hide' : 'show';
      if (this.cubeToggleBtn.dataset.cubeMode !== modeKey) {
        this.cubeToggleBtn.innerHTML = show ? CUBE_EYE_OFF_ICON : CUBE_EYE_ICON;
        this.cubeToggleBtn.dataset.cubeMode = modeKey;
      }
      this.cubeToggleBtn.setAttribute('aria-label', label);
      this.cubeToggleBtn.dataset.tooltip = label;
    }
    const canReset = hydrated && !this.cubeFailed && (show || Boolean(this.replay));
    for (const btn of this.container.querySelectorAll('.trainer-cube-reset')) {
      btn.hidden = !canReset;
      btn.disabled = !canReset;
    }
  }

  _syncCube() {
    if (!this.cubePanelEl) return;
    const replaying = Boolean(this.replay);
    const show = this._cubeShouldShow();
    const showRow = show && !replaying;
    const wasShown = Boolean(this._cubePanelShown);
    this._cubePanelShown = showRow;
    this.cubePanelEl.hidden = !showRow;
    this.cubePanelEl.classList.toggle('is-in-replay', replaying);
    if (this.replayStageEl) this.replayStageEl.hidden = !replaying;
    if (this.stageEl) this.stageEl.hidden = replaying;
    const state = this.engine.state;
    const blindRunning = (this.mode === 'cross' || this.mode === 'crossPlus1')
      && Boolean(this.store.settings[this.mode]?.blind)
      && state === S.RUNNING;
    this.cubePanelEl.classList.toggle('is-blind-running', blindRunning);
    this._syncCubeChrome();
    if (!show) {
      if (this.cube) {
        this._cubeActive = false;
        try { this.cube.setActive?.(false); } catch { /* ignore */ }
      }
      return;
    }
    const cube = this._ensureCube();
    this._syncCubeChrome();
    if (!cube) return;
    const active = Boolean(this.active);
    this._cubeActive = active;
    try { cube.setActive?.(active); } catch { /* ignore */ }
    const target = this._cubeTargetState();
    const keys = Array.isArray(target.keys) ? target.keys : [];
    const keySig = keys.join(',');
    const dim = target.dim || 'dim';
    const cache = this._cubeState;
    if (cache.dim !== dim) {
      cache.dim = dim;
      try { cube.setDimMode?.(dim); } catch { /* ignore */ }
    }
    if (target.facelets && target.facelets !== cache.facelets) {
      cache.facelets = target.facelets;
      cache.highlight = keySig;
      try { cube.setFacelets(target.facelets, keys); } catch { /* ignore */ }
    } else if (keySig !== cache.highlight && target.facelets) {
      cache.highlight = keySig;
      try { cube.setHighlight?.(keys, { immediate: true }); } catch { /* ignore */ }
    }
    if (this._pendingCubeReset) this._resetCubeView();
    if (show && !wasShown) {
      requestAnimationFrame(() => {
        if (!this.active || this.destroyed || !this._cubeShouldShow()) return;
        try { this.cube?.resize?.(); } catch { /* ignore */ }
      });
    }
  }

  // ------------------------------------------------------------- r3 replay
  _clearReplayTimer() {
    if (this._replayTimer) {
      clearTimeout(this._replayTimer);
      this._replayTimer = 0;
    }
    const wait = this._replayWait;
    if (wait) {
      this._replayWait = null;
      clearTimeout(wait.timer);
      try { wait.resolve(false); } catch { /* ignore */ }
    }
  }

  _waitReplayMs(ms) {
    this._clearReplayTimer();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._replayWait && this._replayWait.timer === timer) this._replayWait = null;
        resolve(true);
      }, Math.max(0, Math.round(Number(ms) || 0)));
      this._replayWait = { timer, resolve };
    });
  }

  _applyReplayLayout(active) {
    const on = Boolean(active);
    this._replayLayoutOn = on;
    this.shellEl?.classList.toggle('is-replaying', on);
    if (this.replayStageEl) this.replayStageEl.hidden = !on;
    if (this.stageEl) this.stageEl.hidden = on;
    if (this.replayBarEl) this.replayBarEl.hidden = !(on && this.replay);
    if (on) {
      const viewport = this.replayViewportEl;
      if (viewport && this.cubeMountEl && this.cubeMountEl.parentElement !== viewport) {
        viewport.appendChild(this.cubeMountEl);
      }
    } else if (this.cubePanelEl && this.cubeMountEl && this.cubeMountEl.parentElement !== this.cubePanelEl) {
      this.cubePanelEl.insertBefore(this.cubeMountEl, this.cubePanelEl.firstChild);
    }
    this._syncCubeChrome();
    requestAnimationFrame(() => {
      if (this.destroyed || !this.active) return;
      if (on && !this.replay) return;
      try { this.cube?.resize?.(); } catch { /* ignore */ }
    });
  }

  // Snap any in-flight replay turn to its landing state and invalidate drivers.
  _stopReplayMotion() {
    this._clearReplayTimer();
    this._replayAnimToken += 1;
    const wasAnimating = this._replayAnimating;
    const target = this._replayAnimTo;
    this._replayAnimating = false;
    this._replayAnimTo = -1;
    if (this.cube && wasAnimating) {
      try { this.cube.finishAnimation?.(); } catch { /* ignore */ }
    }
    if (wasAnimating && this.replay && target >= 0) {
      const max = this.replay.states.length - 1;
      const landed = Math.max(0, Math.min(max, target));
      this.replay.index = landed;
      this._replayShownIndex = landed;
      this._cubeState.facelets = this.replay.states[landed] || '';
      this._cubeState.highlight = (this.replay.highlightKeys || []).join(',');
    } else if (wasAnimating) {
      this._cubeState.facelets = '';
      this._cubeState.highlight = '';
    }
    return this._replayAnimToken;
  }

  _startReplay(states, moves, opts = {}) {
    if (!Array.isArray(states) || !states.length) return;
    this._stopReplayMotion();
    const maxIndex = states.length - 1;
    const index = Math.max(0, Math.min(maxIndex, Number(opts.index) || 0));
    const list = Array.isArray(moves)
      ? moves.map((m) => String(m))
      : String(moves || '').split(/\s+/).filter(Boolean);
    this.replay = {
      states: states.map((s) => (Array.isArray(s) ? s.join('') : String(s || ''))),
      moves: list,
      index,
      playing: Boolean(opts.playing) && index < maxIndex,
      highlightKeys: Array.isArray(opts.highlightKeys) ? opts.highlightKeys.slice() : [],
      dim: opts.dim === 'blackout' ? 'blackout' : 'dim',
      label: opts.label || 'Replay',
      key: opts.key || '',
      crossColor: opts.crossColor === 'white' ? 'white' : (opts.crossColor === 'yellow' ? 'yellow' : null),
    };
    this._replayShownIndex = index;
    this._replayAnimating = false;
    this._replayAnimTo = -1;
    this._cubeState.facelets = '';
    this._cubeState.highlight = '';
    this._applyReplayLayout(true);
    this._renderReplayBar();
    this._syncCube();
    this._syncControls();
    if (this.replay && this.replay.playing) this._runReplay();
  }

  _stopReplay() {
    this._stopReplayMotion();
    this.replay = null;
    this._replayAnimating = false;
    this._replayAnimTo = -1;
    this._applyReplayLayout(false);
    this._cubeState.facelets = '';
    this._cubeState.highlight = '';
    this._renderReplayBar();
    this._syncCube();
    this._syncControls();
  }

  _replayTokenState() {
    const r = this.replay;
    if (!r) return null;
    return replayTokenState({
      total: r.moves.length,
      key: r.key || '',
      index: r.index,
      animating: this._replayAnimating,
      animTo: this._replayAnimTo,
      shownIndex: this._replayShownIndex,
    });
  }

  _landReplay(r, to) {
    r.index = to;
    this._replayShownIndex = to;
    const facelets = r.states[to] || '';
    const keys = Array.isArray(r.highlightKeys) ? r.highlightKeys : [];
    this._cubeState.facelets = facelets;
    this._cubeState.highlight = keys.join(',');
    if (r.index >= r.states.length - 1 && r.playing) r.playing = false;
    this._renderReplayBar();
    if (!r.playing) this._syncControls();
  }

  async _animateReplayTo(token, to, moveName, duration) {
    const r = this.replay;
    if (!r || token !== this._replayAnimToken) return false;
    const maxIndex = r.states.length - 1;
    const clamped = Math.max(0, Math.min(maxIndex, to));
    const from = this._replayShownIndex;
    if (clamped === from) return true;
    const forward = clamped > from;
    const move = forward
      ? (r.moves[from] || moveName || 'U')
      : invertMove(r.moves[clamped] || moveName || 'U');
    const facelets = r.states[clamped] || '';
    const keys = Array.isArray(r.highlightKeys) ? r.highlightKeys : [];
    this._replayAnimating = true;
    this._replayAnimTo = clamped;
    this._renderReplayBar();
    const cube = this.cube;
    if (cube) {
      try {
        await cube.animateMove(move, facelets, duration, keys);
      } catch (err) { /* ignore and fall through to token check */ }
    } else {
      await this._waitReplayMs(duration);
    }
    if (this.destroyed || token !== this._replayAnimToken || this.replay !== r) return false;
    this._replayAnimating = false;
    this._replayAnimTo = -1;
    this._landReplay(r, clamped);
    return true;
  }

  async _runReplay() {
    const token = this._replayAnimToken;
    while (!this.destroyed && this.active && token === this._replayAnimToken) {
      const r = this.replay;
      if (!r || !r.playing) return;
      const maxIndex = r.states.length - 1;
      if (r.index >= maxIndex) {
        r.playing = false;
        this._renderReplayBar();
        this._syncControls();
        return;
      }
      const from = r.index;
      const move = r.moves[from] || 'U';
      const ok = await this._animateReplayTo(
        token, from + 1, move, replayStepDurationFor(move, this.playbackSpeed),
      );
      if (!ok || token !== this._replayAnimToken) return;
      if (!r.playing || r.index >= maxIndex) return;
      const beat = await this._waitReplayMs(replayBeatMs(this.playbackSpeed));
      if (!beat || token !== this._replayAnimToken) return;
    }
  }

  _replayStep(delta) {
    const r = this.replay;
    if (!r) return;
    const step = Number(delta) || 0;
    if (!step) return;
    r.playing = false;
    const token = this._stopReplayMotion();
    const maxIndex = r.states.length - 1;
    const from = Math.max(0, Math.min(maxIndex, this._replayShownIndex));
    const to = Math.max(0, Math.min(maxIndex, from + (step > 0 ? 1 : -1)));
    if (to === from) {
      this._renderReplayBar();
      this._syncCube();
      this._syncControls();
      return;
    }
    const move = step > 0 ? (r.moves[from] || 'U') : invertMove(r.moves[to] || 'U');
    const duration = singleStepDurationFor(move, this.playbackSpeed);
    this._animateReplayTo(token, to, move, duration).then((ok) => {
      if (!ok || this.destroyed || token !== this._replayAnimToken) return;
      this._syncCube();
      this._syncControls();
    });
  }

  _replayTogglePlay() {
    const r = this.replay;
    if (!r) return;
    if (r.playing) {
      r.playing = false;
      this._stopReplayMotion();
      this._renderReplayBar();
      this._syncCube();
      this._syncControls();
      return;
    }
    const maxIndex = r.states.length - 1;
    if (r.index >= maxIndex || this._replayShownIndex >= maxIndex) {
      this._stopReplayMotion();
      r.index = 0;
      this._replayShownIndex = 0;
      this._cubeState.facelets = '';
      this._cubeState.highlight = '';
      this._syncCube();
    }
    r.playing = true;
    this._renderReplayBar();
    this._syncControls();
    this._runReplay();
  }

  _renderReplayBar() {
    if (!this.replayBarEl) return;
    const r = this.replay;
    if (!r) {
      this.replayBarEl.hidden = true;
      if (this.replayLabelEl) this.replayLabelEl.textContent = '';
      if (this.replayStepEl) this.replayStepEl.textContent = '';
      if (this.replayCountEl) this.replayCountEl.textContent = '';
      this._syncReplayReveal();
      return;
    }
    this.replayBarEl.hidden = false;
    const total = Math.max(0, r.states.length - 1);
    const displayIndex = this._replayAnimating && this._replayAnimTo >= 0
      ? this._replayAnimTo
      : r.index;
    let move = 'Start';
    if (this._replayAnimating && this._replayAnimTo >= 0) {
      const rawMove = this._replayAnimTo < this._replayShownIndex
        ? (r.moves[this._replayAnimTo] || '—')
        : (r.moves[this._replayAnimTo - 1] || '—');
      move = this._displayMove(rawMove, r.crossColor);
    } else if (r.index > 0) {
      move = this._displayMove(r.moves[r.index - 1] || '—', r.crossColor);
    }
    if (this.replayLabelEl) this.replayLabelEl.textContent = r.label || 'Replay';
    if (this.replayStepEl) this.replayStepEl.textContent = `· ${move}`;
    if (this.replayCountEl) this.replayCountEl.textContent = `${displayIndex} / ${total}`;
    const prev = this.replayBarEl.querySelector('[data-action="replay-prev"]');
    const next = this.replayBarEl.querySelector('[data-action="replay-next"]');
    const play = this.replayBarEl.querySelector('[data-action="replay-play"]');
    const busy = Boolean(this._replayAnimating);
    if (prev) prev.disabled = r.index <= 0 && !busy;
    if (next) next.disabled = r.index >= total && !busy;
    if (play) {
      play.innerHTML = r.playing ? REPLAY_PAUSE_ICON : REPLAY_PLAY_ICON;
      play.setAttribute('aria-label', r.playing ? 'Pause replay' : 'Play replay');
      play.setAttribute('aria-pressed', r.playing ? 'true' : 'false');
      play.classList.toggle('is-playing', Boolean(r.playing));
    }
    this._syncReplayReveal();
  }

  _syncReplayReveal() {
    const reveal = this.panelBodies?.reveal;
    if (!reveal) return;
    const r = this.replay;
    const state = this._replayTokenState();
    for (const box of reveal.querySelectorAll('[data-replay-moves]')) {
      const key = box.dataset.replayKey || '';
      const on = Boolean(r && state && key && key === state.key);
      for (const tok of box.querySelectorAll('.trainer-token')) {
        const idx = Number(tok.dataset.tokenIndex) || 0;
        tok.classList.toggle('is-active', on && idx === state.active);
        tok.classList.toggle('is-done', on && idx < state.done);
      }
    }
    for (const btn of reveal.querySelectorAll('[data-action="play-route"]')) {
      const key = btn.dataset.replayKey || '';
      const active = Boolean(r && key && r.key === key);
      const playing = active && Boolean(r.playing);
      btn.classList.toggle('is-replay-active', active);
      btn.classList.toggle('is-replay-playing', playing);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      const label = active ? (playing ? 'Playing…' : 'Stop replay') : 'Play in 3D';
      if (btn.textContent !== label) btn.textContent = label;
    }
  }

  _ensureCrossAnalysis(entry) {
    if (!entry) return null;
    if (entry.analysis) return entry.analysis;
    try {
      entry.analysis = analyzeCrossSolve(entry.scramble, entry.crossColor, { maxRoutes: 4 });
    } catch (err) {
      console.warn('Cross analysis failed:', err);
      return null;
    }
    return entry.analysis;
  }

  _togglePlayRoute(el) {
    const key = el?.dataset.replayKey || '';
    if (this.replay && key && this.replay.key === key) {
      this._stopReplay();
      return;
    }
    this._playRoute(el?.dataset.route || '0');
  }

  _playRoute(routeKey = '0') {
    const entry = this._currentEntry();
    if (!entry || !this.hydrated) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    const mode = this.mode;
    try {
      if (mode === 'cross') {
        const analysis = this._ensureCrossAnalysis(entry);
        const routes = analysis?.routes || [];
        if (!routes.length) {
          this._setStatus('No cross routes are available for this scramble.', 'warn', 2200);
          return;
        }
        const idx = Math.max(0, Math.min(routes.length - 1, Number(routeKey) || 0));
        const route = routes[idx];
        const built = buildReplayStates(entry.scramble, route.moves);
        const crossOnly = Boolean(entry.crossOnly);
        this._startReplay(built.states, route.moves, {
          crossColor: entry.crossColor,
          highlightKeys: crossOnly ? crossOnlyMaskKeys(entry.crossColor) : crossEdgeKeys(entry.crossColor),
          dim: crossOnly ? 'blackout' : 'dim',
          label: idx === 0 ? 'Top route' : `Alternative ${idx}`,
          key: `cross-${idx}`,
          playing: true,
        });
      } else if (mode === 'crossPlus1') {
        const plan = entry.plan;
        if (!plan) {
          this._setStatus('The pair plan is still being prepared.', 'info', 1400);
          return;
        }
        const moves = Array.isArray(plan.plannedMoves) ? plan.plannedMoves.slice() : [];
        const built = buildReplayStates(entry.scramble, moves);
        this._startReplay(built.states, moves, {
          crossColor: entry.crossColor,
          highlightKeys: plan.highlightKeys || [],
          label: 'Cross + 1 plan',
          key: 'crossPlus1',
          playing: true,
        });
      } else {
        const drill = entry.drill;
        if (!drill) return;
        this._startReplay(drill.states, drill.solutionMoves, {
          highlightKeys: drill.maskKeys || [],
          label: 'F2L solution',
          key: `f2l-${entry.caseId}`,
          playing: true,
        });
      }
    } catch (err) {
      console.warn('Replay could not be prepared:', err);
      this._setStatus('Replay could not be prepared.', 'warn', 2200);
    }
  }

  // ------------------------------------------------------------- rendering
  _findRep(mode, id) {
    if (!id) return null;
    const reps = this.store.modes[mode]?.reps || [];
    for (let i = reps.length - 1; i >= 0; i--) {
      if (reps[i] && reps[i].id === id) return reps[i];
    }
    return null;
  }

  _renderAll() {
    if (!this.hydrated) {
      this._renderModeTabs();
      this._renderModeInfo();
      this._renderScramble();
      this._renderBlindBar();
      this._renderStats();
      this._renderPanels();
      this._syncControls();
      this._renderReplayBar();
      return;
    }
    this._renderModeTabs();
    this._ensureConfig();
    this._syncConfig();
    this._renderModeInfo();
    this._renderScramble();
    this._renderBlindBar();
    this._renderStats();
    this._renderPanels();
    this._syncControls();
    this._renderReplayBar();
    this._syncVisual(performance.now());
    this._renderClock(performance.now());
  }

  _renderScramble() {
    if (!this.scrambleEl) return;
    const mode = this.mode;
    const entry = this._currentEntry();
    const f2lDisplay = this.hydrated && mode === 'f2l' ? this.store.settings.f2l.displayMode : '';
    const hideText = Boolean(this.hydrated && entry && f2lDisplay === '3d');
    this.scrambleEl.hidden = hideText;
    if (!this.hydrated) {
      this.scrambleEl.textContent = 'Loading trainer…';
      this.scrambleEl.classList.add('is-empty');
      if (this.scrambleMetaEl) this.scrambleMetaEl.innerHTML = '';
      return;
    }
    if (!entry) {
      if (mode === 'f2l' && this._f2lPool().length === 0) {
        this.scrambleEl.textContent = 'No F2L cases selected. Open Cases to pick at least one drill.';
      } else {
        this.scrambleEl.textContent = 'Generating scramble…';
      }
      this.scrambleEl.classList.add('is-empty');
      if (this.scrambleMetaEl) {
        this.scrambleMetaEl.innerHTML = mode === 'f2l' && this._f2lPool().length === 0
          ? `<span class="trainer-info-pill is-warn">${casesActiveLabel(0)}</span>`
          : '';
      }
      return;
    }
    this.scrambleEl.classList.remove('is-empty');
    this.scrambleEl.textContent = mode === 'cross' || mode === 'crossPlus1'
      ? this._displayAlg(entry.scramble, entry.crossColor)
      : entry.scramble;
    const bits = [];
    const unlocked = this._revealUnlocked(entry);
    if (mode === 'cross' || mode === 'crossPlus1') {
      const ms = this.store.settings[mode];
      const depthLabel = mode === 'crossPlus1' ? 'Cross optimal' : 'Optimal';
      bits.push(`<span class="trainer-info-pill" data-tooltip="Optimal moves for the cross only — the pair insert is not included">${depthLabel} ${entry.optimalDepth} ${entry.optimalDepth === 1 ? 'move' : 'moves'}</span>`);
      if (mode === 'cross' && entry.crossOnly) {
        const hint = crossOnlyOrientationHint(entry.crossColor, this._cubeAppearance?.crossFaceDown !== false);
        bits.push(`<span class="trainer-info-pill trainer-orientation-hint" data-orientation-hint data-tooltip="${escapeHtml(hint.tooltip)}">${escapeHtml(hint.text)}</span>`);
      }
      if (ms.blind) bits.push('<span class="trainer-info-pill">Blind</span>');
      if (mode === 'crossPlus1') {
        if (entry.plan) bits.push(pairBadgeHtml(entry.plan.pairBadge || entry.plan.pairName));
        else if (entry.planError) bits.push(`<span class="trainer-info-pill is-warn">${escapeHtml(entry.planError)}</span>`);
        else bits.push('<span class="trainer-info-pill">Planning pair…</span>');
      }
    } else if (mode === 'f2l') {
      const drill = entry.drill;
      const f = this.store.settings.f2l;
      if (f.hideCaseName && !unlocked) {
        bits.push('<span class="trainer-info-pill">Case hidden</span>');
      } else {
        bits.push(`<span class="trainer-info-pill">${escapeHtml(entry.caseId)} · ${escapeHtml(drill.caseName)}</span>`);
        bits.push(`<span class="trainer-info-pill">${escapeHtml(drill.group)}</span>`);
      }
      bits.push(pairBadgeHtml(drill.pairName));
      bits.push(`<span class="trainer-info-pill">${escapeHtml(F2L_SLOT_LABELS[drill.slot] || drill.slot)}</span>`);
      if (drill.rotateY && drill.rotateY !== 'none') bits.push(`<span class="trainer-info-pill">Rotation ${escapeHtml(drill.rotateY)}</span>`);
      if (drill.preAuf && drill.preAuf !== 'none') bits.push(`<span class="trainer-info-pill">Pre-AUF ${escapeHtml(drill.preAuf)}</span>`);
      // Live EO hint (badge + rotation warning) is opt-in; EO still appears in
      // the post-solve reveal, Cases selector and Case stats.
      if (f.showEoHint && drill.eo) {
        const eoText = drill.eoText || (drill.eo === 'good' ? 'Good EO' : 'Bad EO');
        const eoClass = drill.eo === 'good' ? ' is-eo-good' : ' is-eo-bad';
        const eoTip = drill.eoDiffers
          ? `Live edge orientation; this case is ${drill.caseEo === 'good' ? 'Good' : 'Bad'} EO in the FR frame`
          : 'Edge orientation of the pair for this drill';
        bits.push(`<span class="trainer-info-pill${eoClass}" data-eo="${escapeHtml(drill.eo)}" data-tooltip="${escapeHtml(eoTip)}">${escapeHtml(eoText)}</span>`);
        if (drill.eoDiffers && drill.rotateY && drill.rotateY !== 'none') {
          const caseEoText = drill.caseEo === 'good' ? 'Good EO' : 'Bad EO';
          bits.push(`<span class="trainer-info-pill is-warn" data-eo-rotation-warning data-tooltip="This rotation changes the live edge orientation; the case is ${escapeHtml(caseEoText)} in the standard FR frame">Rotation ${escapeHtml(drill.rotateY)} changes EO</span>`);
        }
      }
      if (drill.bNote) bits.push(`<span class="trainer-info-pill is-warn" data-b-note data-tooltip="Back-slot mirrors can require B moves; keep to the back slot or expect a regrip">${escapeHtml(drill.bNote)}</span>`);
      if (entry.recap) bits.push(`<span class="trainer-info-pill">Recap ${entry.recap.position} / ${entry.recap.total}</span>`);
      if (entry.mirrorPair) bits.push(`<span class="trainer-info-pill" data-mirror-pair>Mirror pair ${entry.mirrorPair.index} / ${entry.mirrorPair.size}</span>`);
    }
    if (this.scrambleMetaEl) this.scrambleMetaEl.innerHTML = bits.join('');
  }

  _renderBlindBar() {
    if (!this.blindBarEl) return;
    const mode = this.mode;
    const entry = this._currentEntry();
    let rep = null;
    if ((mode === 'cross' || mode === 'crossPlus1') && entry && entry.repId) {
      rep = this._findRep(mode, entry.repId);
    }
    if (!rep || !rep.blind) {
      this.blindBarEl.hidden = true;
      this.blindBarEl.innerHTML = '';
      this._blindBarSig = '';
      return;
    }
    const state = this.engine.state;
    const busy = state !== S.IDLE && state !== S.STOPPED;
    const sig = `${rep.id}|${rep.blindRating}|${busy ? 1 : 0}|${this.hydrated ? 1 : 0}`;
    this.blindBarEl.hidden = false;
    if (sig === this._blindBarSig) return;
    this._blindBarSig = sig;
    const buttons = Object.keys(RATING_LABELS).map((value) => {
      const active = rep.blindRating === value;
      return `<button class="trainer-rating-btn${active ? ' is-active' : ''}" type="button" data-rating="${value}" data-rep-id="${escapeHtml(rep.id)}" aria-pressed="${active ? 'true' : 'false'}"${busy || !this.hydrated ? ' disabled' : ''}>${escapeHtml(RATING_LABELS[value])}</button>`;
    }).join('');
    this.blindBarEl.innerHTML = `<span class="trainer-blind-prompt">Blind result</span>${buttons}`;
  }

  _renderStats() {
    if (!this.statsEl) return;
    const mode = this.mode;
    const reps = this.store.modes[mode]?.reps || [];
    const stats = computeModeStats(reps);
    const decimals = this._timerDecimals();
    const items = [];
    const add = (label, value, opts = {}) => {
      const text = value === null || value === undefined || value === '' ? '—' : String(value);
      const muted = text === '—';
      items.push(`<div class="trainer-stat"><span class="trainer-stat-label">${escapeHtml(label)}</span>`
        + `<span class="trainer-stat-value${muted ? ' is-muted' : ''}">${escapeHtml(text)}</span>`
        + `${opts.sub ? `<span class="trainer-stat-sub">${escapeHtml(opts.sub)}</span>` : ''}</div>`);
    };
    add('Best', formatMetric(stats.best, decimals));
    add('ao5', formatMetric(stats.ao5, decimals));
    add('ao12', formatMetric(stats.ao12, decimals));
    add('Session avg', formatMetric(stats.sessionAvg, decimals));
    const repSub = mode === 'f2l'
      ? `${stats.ok} OK · ${stats.plus2} +2 · ${stats.dnf} DNF · ${stats.count} F2L reps`
      : `${stats.ok} OK · ${stats.plus2} +2 · ${stats.dnf} DNF`;
    add('Reps', String(stats.count), { sub: repSub });
    if (mode === 'cross' || mode === 'crossPlus1') {
      const acc = computeBlindAccuracy(reps);
      add('Blind clean', acc.cleanPctText, {
        sub: acc.rated ? `${acc.clean} clean · ${acc.paused} paused · ${acc.missed} missed` : 'No blind reps rated',
      });
    } else {
      const learned = this._f2lLearnedSet();
      add('Learned', `${learned.size} / ${F2L_TRAINER_CASE_IDS.length}`);
    }
    this.statsEl.innerHTML = items.join('');
  }


  _syncControls() {
    if (!this.shellEl) return;
    const state = this.engine.state;
    const hydrated = this.hydrated;
    const busy = state !== S.IDLE && state !== S.STOPPED;
    const entry = this._currentEntry();
    this._renderModeTabs();
    this._syncConfigDisabled();
    if (this.copyBtn) this.copyBtn.disabled = !hydrated || !entry || !entry.scramble;
    if (this.newBtn) this.newBtn.disabled = !hydrated || busy;
    if (this.revealBtn) {
      const unlocked = this._revealUnlocked(entry);
      const unavailable = !hydrated || !entry || busy
        || (this.mode === 'crossPlus1' && !entry.plan)
        || (this.mode === 'f2l' && !entry.drill);
      this.revealBtn.disabled = unavailable || unlocked;
      this.revealBtn.textContent = unlocked ? 'Revealed' : 'Reveal';
      this.revealBtn.classList.toggle('is-active', Boolean(unlocked && this.store.settings.sections.reveal));
    }
    if (this.cubeToggleBtn) {
      this.cubeToggleBtn.disabled = !hydrated;
      this.cubeToggleBtn.hidden = Boolean(this.replay) || !this._cubeShouldShow();
    }
    this._syncCubeChrome();
    if (this.cubeRestoreBtn) {
      const canRestore = hydrated && !busy && !this.replay && this.mode !== 'f2l' && !this._cubeShouldShow();
      this.cubeRestoreBtn.hidden = !canRestore;
      this.cubeRestoreBtn.disabled = !hydrated || busy;
    }
    const hint = this._hintForState(state);
    if (hint !== this._lastHint && this.hintEl) {
      this.hintEl.textContent = hint;
      this._lastHint = hint;
    }
    this._renderReplayBar();
  }

  _hintForState(state) {
    switch (state) {
      case S.INSPECTING: return 'Inspection · hold Space or pointer to start · Esc to cancel';
      case S.HOLDING: return 'Keep holding…';
      case S.READY: return 'Release to start';
      case S.RUNNING: {
        const blind = (this.mode === 'cross' || this.mode === 'crossPlus1') && this.store.settings[this.mode].blind;
        return blind ? 'Blind · press any key to stop · Esc to cancel' : 'Press any key to stop · Esc to cancel';
      }
      default: {
        const entry = this._currentEntry();
        if (this.mode === 'crossPlus1' && entry && !entry.plan) return 'Planning pair…';
        if (!entry) {
          if (this.mode === 'f2l') {
            return this._f2lPool().length ? 'Preparing case…' : 'Select at least one F2L case';
          }
          return 'Generating scramble…';
        }
        if (this.replay) return 'Replaying · ← → step · Space to exit';
        if (entry.repId) return 'N next scramble · Space another rep · R replay';
        return this.getInspection() ? 'Space starts inspection' : 'Hold Space to start';
      }
    }
  }

  _syncVisual(now = performance.now()) {
    if (!this.shellEl) return;
    const state = this.engine.state;
    const running = state === S.RUNNING;
    this.shellEl.classList.toggle('is-running', running);
    this.shellEl.classList.toggle('is-inspecting', state === S.INSPECTING);
    this.shellEl.classList.toggle('is-holding', state === S.HOLDING);
    this.shellEl.classList.toggle('is-ready', state === S.READY);
    const mode = this.mode;
    const blindOn = (mode === 'cross' || mode === 'crossPlus1')
      && Boolean(this.store.settings[mode]?.blind);
    if (this.cubePanelEl) this.cubePanelEl.classList.toggle('is-blind-running', blindOn && running);
    const regions = this.fadeRegions || (this.fadeRegions = [this.topEl, this.configEl, this.scrambleActionsEl, this.statsEl, this.panelsEl].filter(Boolean));
    for (const region of regions) region.inert = running;
    const hint = this._hintForState(state);
    if (hint !== this._lastHint && this.hintEl) {
      this.hintEl.textContent = hint;
      this._lastHint = hint;
    }
    this._syncCube();
    this._syncControls();
    this._renderClock(now);
  }

  _afterStateChange(prev, next, now) {
    if (next === S.INSPECTING && prev !== S.INSPECTING) {
      this._warned8 = false;
      this._warned12 = false;
    }
    if (this._f2lPoolDirty && (next === S.IDLE || next === S.STOPPED)) {
      this._f2lPoolDirty = false;
      this._resetMode('f2l');
    }
    this._syncVisual(now);
    this._syncCube();
    if (this._shouldAnimate()) this._scheduleFrame();
    else if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  _renderClock(now = performance.now()) {
    if (!this.clockEl) return;
    const state = this.engine.state;
    const decimals = this._timerDecimals();
    let text = formatTime(0, decimals);
    let clockClass = 'timer-clock trainer-clock';
    let penalty = 'none';
    let inspected = false;
    let elapsed = 0;

    if (state === S.RUNNING) {
      text = formatTime(this.engine.elapsed(now), decimals);
    } else if (state === S.INSPECTING || ((state === S.HOLDING || state === S.READY) && this.engine.inspectionStart !== null)) {
      const info = this.engine.inspectionInfo(now);
      if (info) {
        text = info.clock;
        penalty = info.penalty;
        inspected = true;
        elapsed = info.elapsedMs;
      }
    } else if (state === S.IDLE || state === S.STOPPED) {
      const entry = this._currentEntry();
      const rep = entry && entry.repId ? this._findRep(this.mode, entry.repId) : null;
      if (rep) {
        text = formatSolveResult(rep, decimals);
        penalty = rep.penalty;
      }
    }

    if (inspected && state === S.INSPECTING) {
      clockClass += ' is-inspecting';
      if (penalty === '+2') clockClass += ' is-plus2';
      else if (penalty === 'DNF') clockClass += ' is-dnf';
      else if (elapsed >= 12000) clockClass += ' is-warning';
    }
    if (state === S.HOLDING) clockClass += ' is-holding';
    else if (state === S.READY) clockClass += ' is-ready';
    else if (penalty === 'DNF' && (state === S.STOPPED || state === S.IDLE)) clockClass += ' is-dnf';
    else if (penalty === '+2' && (state === S.STOPPED || state === S.IDLE)) clockClass += ' is-plus2';

    if (text !== this._lastClockText) {
      this.clockEl.textContent = text;
      this._lastClockText = text;
    }
    if (clockClass !== this._lastClockClass) {
      this.clockEl.className = clockClass;
      this._lastClockClass = clockClass;
    }
  }

  _externalOverlayOpen() {
    const help = document.getElementById('help-modal');
    if (help && !help.hidden) return true;
    const drawer = document.getElementById('settings-drawer');
    if (drawer && !drawer.hidden && !drawer.classList.contains('is-closing')) return true;
    const drawerBackdrop = document.getElementById('drawer-backdrop');
    if (drawerBackdrop && !drawerBackdrop.hidden && !drawerBackdrop.classList.contains('is-closing')) return true;
    const modal = document.getElementById('modal');
    if (modal && !modal.hidden && !modal.classList.contains('is-closing')) return true;
    const modalBackdrop = document.getElementById('modal-backdrop');
    if (modalBackdrop && !modalBackdrop.hidden && !modalBackdrop.classList.contains('is-closing')) return true;
    return false;
  }

  _isOverlayOpen() {
    return Boolean(this.selectorOpen || this.repModalOpen || this._externalOverlayOpen());
  }

  _isNewPersonalBest(mode, timeMs, penalty) {
    if (penalty === 'DNF') return false;
    const effective = Number(timeMs) + (penalty === '+2' ? 2000 : 0);
    if (!Number.isFinite(effective)) return false;
    let best = null;
    const reps = this.store.modes[mode]?.reps || [];
    for (const rep of reps) {
      const value = solveEffectiveMs(rep);
      if (value === null) continue;
      if (best === null || value < best) best = value;
    }
    return best !== null && effective < best;
  }

  _buildRep(mode, entry, result) {
    const timeMs = Math.max(0, Math.round(Number(result.timeMs) || 0));
    const penalty = result.penalty || 'none';
    if (mode === 'cross') {
      const analysis = this._ensureCrossAnalysis(entry);
      const best = analysis?.best || null;
      const crossMoves = best ? formatAlg(best.moves || []) : '';
      return makeTrainerRep({
        timeMs,
        penalty,
        scramble: entry.scramble,
        crossColor: entry.crossColor === 'yellow' ? 'yellow' : 'white',
        optimalDepth: Math.max(0, Math.round(Number(entry.optimalDepth) || 0)),
        blind: Boolean(this.store.settings.cross.blind),
        blindRating: '',
        crossMoves,
      });
    }
    if (mode === 'crossPlus1') {
      const plan = entry.plan || {};
      const landing = plan.landing && typeof plan.landing === 'object'
        ? plan.landing.text
        : plan.landing;
      return makeTrainerRep({
        timeMs,
        penalty,
        scramble: entry.scramble,
        crossColor: entry.crossColor === 'yellow' ? 'yellow' : 'white',
        optimalDepth: Math.max(0, Math.round(Number(entry.optimalDepth) || 0)),
        blind: Boolean(this.store.settings.crossPlus1.blind),
        blindRating: '',
        targetPair: normalizePairTarget(entry.targetPair || plan.target || 'auto'),
        pairName: String(plan.pairName || ''),
        pairLanding: String(landing || ''),
        crossMoves: String(plan.crossText || ''),
        insertMoves: plan.insertOk ? String(plan.insertText || '') : '',
      });
    }
    const drill = entry.drill;
    if (!drill) return null;
    return makeTrainerRep({
      timeMs,
      penalty,
      scramble: drill.scrambleText,
      crossColor: drill.crossColor === 'yellow' ? 'yellow' : 'white',
      optimalDepth: 0,
      blind: false,
      blindRating: '',
      caseId: entry.caseId,
      caseName: drill.caseName,
      slot: drill.slot,
      preAuf: drill.preAuf,
      rotateY: drill.rotateY,
      alg: drill.algText,
      displayMode: this.store.settings.f2l.displayMode,
    });
  }

  _shouldAnimate() {
    if (!this.active || this.destroyed) return false;
    const state = this.engine.state;
    return state === S.INSPECTING || state === S.HOLDING || state === S.READY || state === S.RUNNING;
  }

  _scheduleFrame() {
    if (this._raf || !this._shouldAnimate()) return;
    this._raf = requestAnimationFrame(this._frame);
  }

  _frame() {
    this._raf = 0;
    if (!this.active || this.destroyed) return;
    const now = performance.now();
    const prev = this.engine.state;
    const next = this.engine.tick(now);
    if (next !== prev) this._afterStateChange(prev, next, now);
    const info = this.engine.inspectionInfo(now);
    if (info) {
      if (info.elapsedMs >= 8000 && !this._warned8) {
        this._warned8 = true;
        if (this._audioAlertsOn()) { try { this.audio.warn(8); } catch { /* ignore */ } }
      }
      if (info.elapsedMs >= 12000 && !this._warned12) {
        this._warned12 = true;
        if (this._audioAlertsOn()) { try { this.audio.warn(12); } catch { /* ignore */ } }
      }
    }
    this._renderClock(now);
    if (this._shouldAnimate()) this._scheduleFrame();
  }

  _pressStart(source) {
    if (!this.active || !this.hydrated || this.destroyed) return false;
    if (this._isOverlayOpen()) return false;
    const prev = this.engine.state;
    if (prev === S.HOLDING || prev === S.READY || prev === S.RUNNING) return false;
    if (this.replay) { this._stopReplay(); return false; }
    let entry = this._currentEntry();
    if (prev === S.STOPPED && entry && entry.repId) {
      this._advanceCurrent(this.mode);
      if (this.mode !== 'f2l') this._schedulePump(this.mode, 0);
      entry = this._currentEntry();
    }
    if (!entry) {
      if (this.mode === 'f2l' && this._f2lPool().length === 0) {
        this._setStatus('Select at least one F2L case to drill.', 'warn', 2400);
      } else {
        this._setStatus('The next scramble is still generating.', 'info', 1400);
        if (this.mode !== 'f2l') this._schedulePump(this.mode, 0);
      }
      return false;
    }
    if (this.mode === 'crossPlus1' && !entry.plan) {
      this._setStatus(entry.planError || 'The pair plan is still being prepared.', entry.planError ? 'warn' : 'info', 1600);
      return false;
    }
    const now = performance.now();
    const next = this.engine.press(now);
    if (next === prev) return false;
    if (next === S.INSPECTING) {
      this._warned8 = false;
      this._warned12 = false;
    }
    // Paint the state change before unlocking audio (first AudioContext can
    // cost a frame and should never delay the clock UI).
    this._afterStateChange(prev, next, now);
    if (this._audioAlertsOn()) {
      const audio = this.audio;
      setTimeout(() => { try { audio.unlock(); } catch { /* ignore */ } }, 0);
    }
    return true;
  }

  _releaseHold() {
    let prev = this.engine.state;
    if (prev !== S.HOLDING && prev !== S.READY) return;
    const now = performance.now();
    // If the frame loop was momentarily starved while holding, still honor a
    // press that has already lasted the configured delay instead of dropping it.
    if (prev === S.HOLDING && this.engine.tick(now) === S.READY) prev = S.READY;
    const res = this.engine.release(now);
    const next = this.engine.state;
    this._keyHolding = false;
    this._pointerHolding = false;
    if (res && res.started) {
      this._afterStateChange(prev, next, now);
      if (this._audioAlertsOn() && this.customization.audio.click) {
        const audio = this.audio;
        setTimeout(() => { try { audio.click(); } catch { /* ignore */ } }, 0);
      }
    } else if (next !== prev) {
      this._afterStateChange(prev, next, now);
    }
  }

  _stopRun() {
    if (this.engine.state !== S.RUNNING) return;
    const now = performance.now();
    const prev = this.engine.state;
    const result = this.engine.stop(now);
    if (!result) return;
    this._keyHolding = false;
    this._pointerHolding = false;
    const mode = this.mode;
    const entry = this._currentEntry();
    const isPb = this._isNewPersonalBest(mode, result.timeMs, result.penalty);
    let rep = null;
    if (this.hydrated && entry) {
      rep = this._buildRep(mode, entry, result);
      if (rep) {
        const bucket = this.store.modes[mode];
        bucket.reps.push(rep);
        if (bucket.reps.length > MAX_TRAINER_REPS) {
          bucket.reps.splice(0, bucket.reps.length - MAX_TRAINER_REPS);
        }
        if (mode === 'f2l') {
          bucket.caseStats = computeF2LCaseStats(bucket.reps);
          bucket.slotStats = computeF2LSlotStats(bucket.reps);
        }
        entry.repId = rep.id;
        entry.revealed = false;
        this._shownRepId[mode] = rep.id;
      }
    }
    if (rep && isPb && this._audioAlertsOn() && this.customization.audio.pbChime) {
      try { this.audio.pbChime(); } catch { /* ignore */ }
    }
    if (rep && mode === 'f2l') {
      const f = this.store.settings.f2l;
      if (f.drillOrder === 'weighted' || f.drillOrder === 'weakestSlot' || f.filter === 'weakest') {
        this.queues.f2l = [];
        this._fillF2LQueue();
      }
    }
    if (rep && (mode === 'crossPlus1')) {
      const ms = this.store.settings.crossPlus1;
      if (ms.targetPair === 'random') {
        // Keep the lookahead queue but let the next pump pick fresh targets.
      }
    }
    this._afterStateChange(prev, this.engine.state, now);
    this._renderModeInfo();
    this._renderScramble();
    this._renderStats();
    this._renderPanels();
    this._renderBlindBar();
    this._syncCube();
    this._syncControls();
    if (this.hydrated) this._persist();
  }

  _cancelTimer() {
    const prev = this.engine.state;
    if (prev === S.IDLE) return;
    if (prev === S.STOPPED) return;
    this.engine.cancel();
    this._keyHolding = false;
    this._pointerHolding = false;
    this._afterStateChange(prev, this.engine.state, performance.now());
  }

  _cancelHoldOnly() {
    const prev = this.engine.state;
    if (prev !== S.HOLDING && prev !== S.READY) return;
    this.engine.cancelHold();
    this._keyHolding = false;
    this._pointerHolding = false;
    this._afterStateChange(prev, this.engine.state, performance.now());
  }

  _handleStagePointerDown(e) {
    if (this._isOverlayOpen()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!this.active || !this.hydrated || this.destroyed) return;
    const activeEl = document.activeElement;
    if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') activeEl.blur();
    if (this.engine.state === S.RUNNING) {
      this._stopRun();
      return;
    }
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) return;
    const started = this._pressStart('pointer');
    if (started && (this.engine.state === S.HOLDING || this.engine.state === S.READY)) {
      this._pointerHolding = true;
    }
  }

  /** Drop a held press/hold without touching a running solve. */
  cancelHeldInput() {
    this._keyHolding = false;
    this._pointerHolding = false;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) this._cancelHoldOnly();
  }

  _handlePointerUp() {
    if (!this._pointerHolding) return;
    this._pointerHolding = false;
    if (!this.active || this.destroyed) return;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) this._releaseHold();
  }

  _handlePointerCancel() {
    if (!this._pointerHolding) return;
    this._pointerHolding = false;
    if (!this.active || this.destroyed) return;
    this._cancelHoldOnly();
  }

  _handleWindowBlur() {
    this._keyHolding = false;
    this._pointerHolding = false;
    if (!this.active) return;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) this._cancelHoldOnly();
  }

  _revealKey() {
    const state = this.engine.state;
    if (state !== S.IDLE && state !== S.STOPPED) return;
    if (this.replay) {
      this._stopReplay();
      return;
    }
    const entry = this._currentEntry();
    if (!entry || !entry.scramble) return;
    if (this.mode === 'crossPlus1' && !entry.plan) {
      this._setStatus(entry.planError || 'The pair plan is still being prepared.', entry.planError ? 'warn' : 'info', 1500);
      return;
    }
    if (this.mode === 'f2l' && !entry.drill) return;
    if (!this._revealUnlocked(entry)) {
      this._manualReveal();
      return;
    }
    this._playRoute(0);
  }

  _handleKeyDown(e) {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'trainer') return;
    const key = typeof e.key === 'string' ? e.key : '';
    const lower = key.toLowerCase();

    if (this.selectorOpen || this.repModalOpen) {
      if (key === 'Escape') {
        e.preventDefault();
        if (this.repModalOpen) this._closeRepModal();
        else this._closeSelector();
      }
      return;
    }
    if (this.filtersOpen && key === 'Escape') {
      e.preventDefault();
      this._setFiltersOpen(false);
      return;
    }
    if (this._externalOverlayOpen()) return;

    if (key === 'Escape') {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const st = this.engine.state;
      if (st !== S.IDLE && st !== S.STOPPED) {
        e.preventDefault();
        this._cancelTimer();
        return;
      }
      if (this.replay) {
        e.preventDefault();
        this._stopReplay();
      }
      return;
    }

    if (this.engine.state === S.RUNNING) {
      if (isModifierKeyEvent(e)) return;
      e.preventDefault();
      this._stopRun();
      return;
    }

    if (isEditableTarget(e.target)) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && lower === 'z') {
      if (this.engine.state === S.IDLE || this.engine.state === S.STOPPED) {
        e.preventDefault();
        this._undo();
      }
      return;
    }

    if (isModifierKeyEvent(e) || e.altKey || e.ctrlKey || e.metaKey) return;

    if (key === ' ' || e.code === 'Space') {
      if (this.replay) {
        e.preventDefault();
        if (!e.repeat) this._stopReplay();
        return;
      }
      if (!this._keyHolding && isButtonLikeTarget(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      const started = this._pressStart('keyboard');
      if (started) this._keyHolding = true;
      return;
    }

    if (this.replay && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      e.preventDefault();
      if (!e.repeat) this._replayStep(key === 'ArrowLeft' ? -1 : 1);
      return;
    }

    if (lower === 'n') {
      e.preventDefault();
      if (!e.repeat) this._nextScramble();
      return;
    }
    if (lower === 'r') {
      e.preventDefault();
      if (!e.repeat) this._revealKey();
    }
  }

  _handleKeyUp(e) {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'trainer') return;
    if (e.key !== ' ' && e.code !== 'Space') return;
    if (!this._keyHolding) return;
    this._keyHolding = false;
    if (this._isOverlayOpen()) return;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) {
      e.preventDefault();
      this._releaseHold();
    }
  }

  // -------------------------------------------------- panels & reveal
  _renderPanels() {
    if (!this.panelsEl) return;
    const mode = this.mode;
    const entry = this._currentEntry();
    const reps = this.store.modes[mode]?.reps || [];
    const animate = this._panelsReady === true;
    for (const name of ['reveal', 'history', 'breakdown']) {
      const body = this.panelBodies[name];
      const collapse = this.panelCollapses[name];
      const toggle = this.panelToggles[name];
      const panel = toggle ? toggle.closest('.trainer-panel') : null;
      const open = this._panelEffectiveOpen(name, mode, reps);
      if (panel) panel.classList.toggle('is-open', open);
      if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (body) body.hidden = false;
      if (collapse) this._setPanelCollapse(collapse, open, animate);
    }
    this._panelsReady = true;
    if (this.breakdownTitleEl) {
      this.breakdownTitleEl.textContent = mode === 'f2l' ? 'Case stats' : 'Depth breakdown';
    }
    if (this.panelSummaries.reveal) {
      const unlocked = this.hydrated && this._revealUnlocked(entry);
      this.panelSummaries.reveal.textContent = !this.hydrated ? '' : (unlocked ? 'Ready' : 'Hidden until you stop');
    }
    if (this.panelSummaries.history) {
      this.panelSummaries.history.textContent = this.hydrated
        ? (reps.length ? `${reps.length} ${reps.length === 1 ? 'rep' : 'reps'}` : 'No reps yet') : '';
    }
    if (this.panelSummaries.breakdown) {
      this.panelSummaries.breakdown.textContent = this.hydrated
        ? (mode === 'f2l' ? `${F2L_TRAINER_CASE_IDS.length} cases` : (reps.length ? 'Depths 1–8' : 'No reps yet')) : '';
    }
    if (this.panelBodies.reveal) this.panelBodies.reveal.innerHTML = this._revealHtml(entry);
    if (this.panelBodies.history) this.panelBodies.history.innerHTML = this._historyHtml(mode, reps);
    if (this.panelBodies.breakdown) this.panelBodies.breakdown.innerHTML = this._breakdownHtml(mode, reps);
    this._syncReplayReveal();
  }

  _revealHtml(entry) {
    if (!this.hydrated) return '<div class="trainer-panel-muted">Loading trainer…</div>';
    const mode = this.mode;
    if (!entry) {
      if (mode === 'f2l' && !this._f2lPool().length) {
        return '<div class="trainer-panel-muted">No F2L cases are active. Open <strong>Cases</strong> in the config bar to pick at least one drill.</div>';
      }
      return `<div class="trainer-panel-muted">${mode === 'f2l' ? 'Preparing case…' : 'Generating scramble…'}</div>`;
    }
    if (mode === 'crossPlus1' && !entry.plan) {
      return entry.planError
        ? `<div class="trainer-panel-muted">${escapeHtml(entry.planError)}. Use Next scramble to try another one.</div>`
        : '<div class="trainer-panel-muted">Planning the tracked pair…</div>';
    }
    if (mode === 'f2l' && !entry.drill) return '<div class="trainer-panel-muted">Preparing case…</div>';
    if (!this._revealUnlocked(entry)) {
      return '<div class="trainer-panel-muted">Solve first to unlock the solution, alternative routes, and 3D replay — or press <strong>R</strong> / Reveal to peek now.</div>';
    }
    if (mode === 'cross') return this._crossRevealHtml(entry);
    if (mode === 'crossPlus1') return this._crossPlusOneRevealHtml(entry);
    return this._f2lRevealHtml(entry);
  }

  _routeHtml(route, i, crossColor) {
    const label = i === 0 ? 'Top route' : `Alternative ${i}`;
    const key = `cross-${i}`;
    const pills = [`${route.moveCount} moves`];
    if (route.optimal) pills.push('Optimal');
    const pillHtml = pills.map((p) => `<span class="trainer-info-pill">${escapeHtml(p)}</span>`).join('');
    return `<div class="trainer-route${i === 0 ? ' is-best' : ''}">`
      + '<div class="trainer-route-main">'
      + `<div class="trainer-route-head"><span class="trainer-route-label">${escapeHtml(label)}</span>${pillHtml}</div>`
      + `<div class="trainer-route-moves" data-replay-moves data-replay-key="${key}">${moveTokensHtml(this._displayAlg(route.text || '', crossColor))}</div>`
      + `<div class="trainer-route-meta">cost ${escapeHtml(route.costText || '—')} · est ${escapeHtml(route.estText || '—')}</div>`
      + '</div>'
      + `<div class="trainer-route-actions"><button class="timer-text-btn" type="button" data-action="play-route" data-route="${i}" data-replay-key="${key}">Play in 3D</button></div>`
      + '</div>';
  }

  _crossRevealHtml(entry) {
    const analysis = this._ensureCrossAnalysis(entry);
    const colorName = CROSS_COLOR_LABELS[entry.crossColor] || 'White';
    const head = `<div class="trainer-reveal-head"><span class="trainer-reveal-title">${escapeHtml(colorName)} cross solution</span></div>`;
    const actions = '<div class="trainer-reveal-actions"><button class="timer-text-btn" type="button" data-action="open-solver">Open in Solver</button></div>';
    if (!analysis) {
      return `${head}<div class="trainer-panel-muted">The cross solution could not be analyzed for this scramble.</div>${actions}`;
    }
    const routes = Array.isArray(analysis.routes) ? analysis.routes : [];
    const body = routes.length
      ? `<div class="trainer-routes">${routes.map((route, i) => this._routeHtml(route, i, entry.crossColor)).join('')}</div>`
      : '<div class="trainer-panel-muted">No routes were found for this scramble.</div>';
    return `${head}<div class="trainer-reveal-sub">Human-scored routes · estimated times assume 6 TPS.</div>${body}${actions}`;
  }

  _crossPlusOneRevealHtml(entry) {
    const plan = entry.plan;
    const colorName = CROSS_COLOR_LABELS[entry.crossColor] || 'White';
    const landing = plan.landing && typeof plan.landing === 'object' ? plan.landing : null;
    const landingText = this._displayText(landing ? landing.text : String(plan.landing || ''), entry.crossColor);
    const crossText = plan.crossText ? this._displayAlg(plan.crossText, entry.crossColor) : '—';
    const crossSub = `${plan.crossMoveCount} moves`;
    const facts = [];
    facts.push('<div class="trainer-fact"><span class="trainer-fact-label">Planned cross</span>'
      + `<span class="trainer-fact-moves">${escapeHtml(crossText)}</span>`
      + `<span class="trainer-fact-sub">${escapeHtml(crossSub)}</span></div>`);
    facts.push('<div class="trainer-fact"><span class="trainer-fact-label">Pair after cross</span>'
      + `<span class="trainer-fact-text">${escapeHtml(landingText || 'Pair position unavailable')}</span>`
      + (landing && landing.paired ? `<span class="trainer-fact-sub">${landing.twisted ? 'Paired · twisted' : 'Paired'}</span>` : '')
      + '</div>');
    if (plan.insertOk) {
      const insertMoves = plan.insertMoveCount > 0
        ? this._displayAlg(plan.insertText || '', entry.crossColor)
        : 'Already paired — no insert needed';
      const caseBits = [];
      if (plan.caseId) {
        caseBits.push(plan.caseId);
        if (plan.caseName && plan.caseName !== plan.caseId) caseBits.push(plan.caseName);
      }
      const insertSub = [`${plan.insertMoveCount} moves`, ...caseBits].join(' · ');
      facts.push('<div class="trainer-fact"><span class="trainer-fact-label">Pair 1 insert</span>'
        + `<span class="trainer-fact-moves">${escapeHtml(insertMoves)}</span>`
        + `<span class="trainer-fact-sub">${escapeHtml(insertSub)}</span></div>`);
    } else {
      facts.push('<div class="trainer-fact"><span class="trainer-fact-label">Pair 1 insert</span>'
        + '<span class="trainer-fact-text">No short insert found — finish the pair from where it lands with your normal F2L solution.</span></div>');
    }
    const plannedTotal = Array.isArray(plan.plannedMoves) ? plan.plannedMoves.length : 0;
    const plannedText = plan.plannedText ? this._displayAlg(plan.plannedText, entry.crossColor) : '—';
    facts.push('<div class="trainer-fact"><span class="trainer-fact-label">Full plan</span>'
      + `<span class="trainer-fact-moves" data-replay-moves data-replay-key="crossPlus1">${moveTokensHtml(plannedText)}</span>`
      + `<span class="trainer-fact-sub">${plannedTotal} moves</span></div>`);
    return '<div class="trainer-reveal-head"><span class="trainer-reveal-title">Cross + 1 plan</span></div>'
      + `<div class="trainer-reveal-facts">${facts.join('')}</div>`
      + '<div class="trainer-reveal-actions"><button class="timer-text-btn" type="button" data-action="play-route" data-route="0" data-replay-key="crossPlus1">Play in 3D</button>'
      + '<button class="timer-text-btn" type="button" data-action="open-solver">Open in Solver</button></div>';
  }

  _f2lRouteCardHtml(route) {
    const pills = [`${route.moveCount} ${route.moveCount === 1 ? 'move' : 'moves'}`];
    if (route.costText) pills.push(`Cost ${route.costText}`);
    pills.push(`${route.regrips} regrip${route.regrips === 1 ? '' : 's'}`);
    if (route.awkward > 0) pills.push(`${route.awkward} awkward`);
    const sourceLabel = route.source === 'primary'
      ? 'Primary algorithm'
      : (route.source === 'library' ? 'Library algorithm' : 'Original example');
    const pillHtml = pills.map((p) => `<span class="trainer-info-pill">${escapeHtml(p)}</span>`).join('');
    return `<div class="trainer-route" data-route-kind="${escapeHtml(route.kind)}" data-route-source="${escapeHtml(route.source)}" data-route-moves="${route.moveCount}" data-route-cost="${escapeHtml(route.costText || '')}" data-route-regrips="${route.regrips}">`
      + '<div class="trainer-route-main">'
      + `<div class="trainer-route-head"><span class="trainer-route-label">${escapeHtml(route.label)}</span>${pillHtml}</div>`
      + `<div class="trainer-route-moves">${moveTokensHtml(route.text || '')}</div>`
      + `<div class="trainer-route-meta">${escapeHtml(sourceLabel)} · verified from this setup</div>`
      + '</div></div>';
  }

  _f2lRouteCompareHtml(drill) {
    const comparison = buildF2LRouteComparison(drill);
    const routes = Array.isArray(comparison.routes) ? comparison.routes : [];
    if (!routes.length) return '';
    const both = Boolean(comparison.compared) && routes.length > 1;
    const label = both ? 'Route comparison' : 'Route';
    const note = both
      ? 'Both routes solve this exact setup: rotationless F/B trigger and rotated y + <R,U,L,D>.'
      : 'Only one verified route exists for this setup.';
    return `<div class="trainer-section-label">${escapeHtml(label)}</div>`
      + `<div class="trainer-route-note" data-route-compared="${both ? 'true' : 'false'}">${escapeHtml(note)}</div>`
      + `<div class="trainer-routes trainer-route-compare" data-route-compare data-route-count="${routes.length}">${routes.map((route) => this._f2lRouteCardHtml(route)).join('')}</div>`;
  }

  _f2lSlotMasteryHtml(caseId, currentSlot = '') {
    const row = (this.store.modes.f2l.slotStats || {})[caseId] || {};
    const decimals = this._timerDecimals();
    const cells = F2L_SLOT_KEYS.map((slot) => {
      const stat = row[slot] || null;
      const reps = stat ? stat.reps : 0;
      const clean = stat ? stat.clean : 0;
      const ok = stat ? stat.ok : 0;
      const best = stat && stat.best ? formatMetric(stat.best, decimals) : '—';
      const recent = stat && stat.recentAvg ? formatMetric(stat.recentAvg, decimals) : '—';
      const main = reps
        ? `${reps} ${reps === 1 ? 'rep' : 'reps'} · ${clean} clean${ok !== clean ? ` · ${ok} OK` : ''}`
        : 'No reps yet';
      const cls = `trainer-slot-item${slot === currentSlot ? ' is-current' : ''}${reps ? '' : ' is-empty'}`;
      return `<div class="${cls}" data-slot="${slot}" data-slot-reps="${reps}" data-slot-clean="${clean}" data-slot-ok="${ok}" data-slot-best="${stat ? stat.best : 0}" data-slot-recent="${stat ? stat.recentAvg : 0}">`
        + `<span class="trainer-slot-name">${escapeHtml(slot)}</span>`
        + `<span class="trainer-slot-main">${escapeHtml(main)}</span>`
        + `<span class="trainer-slot-sub">Best ${escapeHtml(best)} · Recent avg ${escapeHtml(recent)}</span>`
        + '</div>';
    }).join('');
    return `<div class="trainer-slot-grid" data-slot-mastery="${escapeHtml(caseId)}">${cells}</div>`;
  }

  _f2lRevealHtml(entry) {
    const drill = entry.drill;
    const caseId = entry.caseId;
    const decimals = this._timerDecimals();
    const learned = this._f2lLearnedSet().has(caseId);
    const stats = (this.store.modes.f2l.caseStats || {})[caseId] || null;
    const parts = [];
    const mirrorLabel = drill.selfSymmetric ? '' : (f2lCaseSummary(drill.mirrorOf)?.label || drill.mirrorOf || '');
    const mirrorControl = drill.selfSymmetric
      ? '<span class="trainer-mirror-chip" data-self-symmetric title="Mirrors onto itself under the FR diagonal mirror">Self-symmetric</span>'
      : (mirrorLabel
        ? `<button class="timer-text-btn trainer-mirror-jump" type="button" data-action="mirror-case" data-mirror-case="${escapeHtml(drill.mirrorOf)}" title="Start a drill for the mirror case">Mirror: ${escapeHtml(mirrorLabel)}</button>`
        : '');
    const eoPill = drill.eo
      ? `<span class="trainer-info-pill${drill.eo === 'good' ? ' is-eo-good' : ' is-eo-bad'}" data-eo="${escapeHtml(drill.eo)}">${escapeHtml(drill.eoText || (drill.eo === 'good' ? 'Good EO' : 'Bad EO'))}</span>`
      : '';
    parts.push(`<div class="trainer-reveal-head"><span class="trainer-reveal-title">${escapeHtml(caseId)} · ${escapeHtml(drill.caseName || caseId)}</span>`
      + (drill.group ? `<span class="trainer-info-pill">${escapeHtml(drill.group)}</span>` : '')
      + (drill.subgroup ? `<span class="trainer-info-pill">${escapeHtml(drill.subgroup)}</span>` : '')
      + `<span class="trainer-info-pill">${escapeHtml(F2L_SLOT_LABELS[drill.slot] || drill.slot || 'FR')}</span>`
      + eoPill
      + mirrorControl
      + '</div>');
    if (drill.recognition) parts.push(`<div class="trainer-reveal-sub">${escapeHtml(drill.recognition)}</div>`);
    parts.push('<div class="trainer-section-label">Solution from this setup</div>');
    parts.push(`<div class="trainer-alg-moves" data-replay-moves data-replay-key="f2l-${escapeHtml(caseId)}">${moveTokensHtml(drill.solutionText || drill.algText || '')}</div>`);
    if (drill.preAufNote) parts.push(`<div class="trainer-fact-note">${escapeHtml(drill.preAufNote)}</div>`);
    if (drill.slotNote) parts.push(`<div class="trainer-fact-note">${escapeHtml(drill.slotNote)}</div>`);
    if (drill.bNote) parts.push(`<div class="trainer-fact-note trainer-b-note" data-b-note>${escapeHtml(drill.bNote)}</div>`);
    if (drill.adjusted) {
      parts.push('<div class="trainer-section-label">Base algorithm (FR slot)</div>');
      parts.push(`<div class="trainer-alg-moves is-sub">${escapeHtml(drill.baseAlgText || '')}</div>`);
    }
    if (drill.slotAlgText && drill.slotAlgText !== drill.baseAlgText) {
      parts.push(`<div class="trainer-section-label">Slot algorithm (${escapeHtml(drill.slot)} slot)</div>`);
      parts.push(`<div class="trainer-alg-moves is-sub">${escapeHtml(drill.slotAlgText)}</div>`);
    }
    const routeCompareHtml = this._f2lRouteCompareHtml(drill);
    if (routeCompareHtml) parts.push(routeCompareHtml);
    const alts = Array.isArray(drill.alternatives) ? drill.alternatives : [];
    if (alts.length) {
      parts.push('<div class="trainer-section-label">Library algorithms</div>');
      parts.push(alts.map((alt, i) => {
        const label = alt.recommended ? 'Recommended' : (alt.label || `Option ${i + 1}`);
        const movesText = typeof alt.slotAlgText === 'string' && alt.slotAlgText
          ? alt.slotAlgText
          : (Array.isArray(alt.moves) ? formatAlg(alt.moves) : String(alt.moves || ''));
        const metaBits = [`${alt.moveCount} moves`];
        if (alt.autoMirrored) metaBits.push('Auto-mirrored');
        if (alt.difficultyLabel) metaBits.push(alt.difficultyLabel);
        if (Array.isArray(alt.triggers) && alt.triggers.length) metaBits.push(alt.triggers.join(' · '));
        return `<div class="trainer-alt-row${alt.recommended ? ' is-recommended' : ''}">`
          + `<span class="trainer-alt-label">${escapeHtml(label)}</span>`
          + `<span class="trainer-alt-moves">${escapeHtml(movesText)}</span>`
          + `<span class="trainer-alt-meta">${escapeHtml(metaBits.join(' · '))}</span>`
          + (alt.bNote ? `<span class="trainer-alt-meta is-warn">${escapeHtml(alt.bNote)}</span>` : '')
          + (alt.note ? `<span class="trainer-alt-meta">${escapeHtml(alt.note)}</span>` : '')
          + '</div>';
      }).join(''));
    }
    const statFacts = [
      ['Best', stats && stats.best ? formatMetric(stats.best, decimals) : '—'],
      ['Avg', stats && stats.avg ? formatMetric(stats.avg, decimals) : '—'],
      ['Attempts', String((stats && stats.attempts) || 0)],
      ['Last practiced', stats && stats.lastPracticed ? formatTimestamp(stats.lastPracticed) : '—'],
    ];
    parts.push('<div class="trainer-section-label">This case</div>');
    parts.push(`<div class="trainer-reveal-facts">${statFacts.map(([label, value]) => (
      `<div class="trainer-fact"><span class="trainer-fact-label">${escapeHtml(label)}</span><span class="trainer-fact-text">${escapeHtml(value)}</span></div>`
    )).join('')}</div>`);
    parts.push('<div class="trainer-section-label">Per-slot mastery</div>');
    parts.push(this._f2lSlotMasteryHtml(caseId, drill.slot));
    const learnBtn = `<button class="timer-text-btn trainer-learn-toggle${learned ? ' is-learned' : ''}" type="button" data-action="toggle-learned" data-case-id="${escapeHtml(caseId)}" aria-pressed="${learned ? 'true' : 'false'}">${learned ? '✓ Learned' : 'Mark as learned'}</button>`;
    parts.push('<div class="trainer-reveal-actions">'
      + `<button class="timer-text-btn" type="button" data-action="play-route" data-route="0" data-replay-key="f2l-${escapeHtml(caseId)}">Play in 3D</button>`
      + `<button class="timer-text-btn" type="button" data-action="open-follow" data-case-id="${escapeHtml(caseId)}">Open in Follow-Along</button>`
      + learnBtn + '</div>');
    return parts.join('');
  }

  _historyMeta(mode, rep) {
    const bits = [formatTimestamp(rep.timestamp)];
    if (mode === 'cross' || mode === 'crossPlus1') {
      bits.push(`${CROSS_COLOR_LABELS[rep.crossColor] || 'White'} cross`);
      const depthLabel = mode === 'crossPlus1' ? 'Cross optimal' : 'Optimal';
      const moves = rep.optimalDepth === 1 ? 'move' : 'moves';
      bits.push(`${depthLabel} ${rep.optimalDepth} ${moves}`);
      if (rep.pairName) bits.push(rep.pairName);
      if (rep.blind) {
        bits.push(rep.blindRating ? `Blind · ${RATING_LABELS[rep.blindRating] || rep.blindRating}` : 'Blind');
      }
    } else {
      const name = rep.caseName && rep.caseName !== rep.caseId ? ` · ${rep.caseName}` : '';
      bits.push(`${rep.caseId}${name}`);
      bits.push(rep.slot || 'FR');
      if (rep.preAuf && rep.preAuf !== 'none') bits.push(`Pre-AUF ${rep.preAuf}`);
      if (rep.rotateY && rep.rotateY !== 'none') bits.push(`Rotation ${rep.rotateY}`);
    }
    if (rep.penalty === '+2') bits.push('+2');
    else if (rep.penalty === 'DNF') bits.push('DNF');
    return bits.filter(Boolean).join(' · ');
  }

  _historyHtml(mode, reps) {
    if (!this.hydrated) return '<div class="trainer-empty">Loading session history…</div>';
    if (!reps.length) return '<div class="trainer-empty">No reps yet. Stop the timer to log one.</div>';
    const decimals = this._timerDecimals();
    const shown = reps.slice(-MAX_HISTORY_ROWS).reverse();
    const rows = shown.map((rep) => {
      const cls = rep.penalty === 'DNF' ? ' is-dnf' : (rep.penalty === '+2' ? ' is-plus2' : '');
      const rawScramble = rep.scramble || '';
      const scramble = mode === 'cross' || mode === 'crossPlus1'
        ? this._displayAlg(rawScramble, rep.crossColor)
        : rawScramble;
      const id = escapeHtml(rep.id);
      const resultText = formatSolveResult(rep, decimals);
      const metaText = this._historyMeta(mode, rep);
      const deleteLabel = `Delete rep ${resultText} — ${metaText}`;
      return `<div class="trainer-history-row">`
        + `<button class="trainer-history-main" type="button" data-action="open-rep" data-rep-id="${id}">`
        + `<span class="trainer-history-result${cls}">${escapeHtml(resultText)}</span>`
        + '<span class="trainer-history-info">'
        + `<span class="trainer-history-meta">${escapeHtml(metaText)}</span>`
        + `<span class="trainer-history-scramble">${escapeHtml(scramble || 'No scramble recorded')}</span>`
        + '</span></button>'
        + `<button class="trainer-history-del" type="button" data-action="delete-rep" data-rep-id="${id}" aria-label="${escapeHtml(deleteLabel)}">Delete</button>`
        + '</div>';
    }).join('');
    const more = reps.length > MAX_HISTORY_ROWS
      ? `<div class="trainer-history-more">Showing the newest ${MAX_HISTORY_ROWS} of ${reps.length} reps.</div>`
      : '';
    return `<div class="trainer-history-list">${rows}</div>${more}`
      + '<div class="trainer-reveal-actions"><button class="timer-text-btn" type="button" data-action="undo">Undo last rep</button>'
      + '<span class="trainer-fact-sub">Ctrl+Z removes the most recent rep.</span></div>';
  }

  _breakdownHtml(mode, reps) {
    if (!this.hydrated) return '<div class="trainer-empty">Loading statistics…</div>';
    if (mode === 'cross' || mode === 'crossPlus1') return this._depthBreakdownHtml(reps);
    return this._caseTableHtml();
  }

  _depthBreakdownHtml(reps) {
    const breakdown = computeDepthBreakdown(reps);
    const counts = new Map(breakdown.map((row) => [row.depth, row.count]));
    let max = 1;
    for (const row of breakdown) if (row.count > max) max = row.count;
    const rows = [];
    for (let depth = 1; depth <= 8; depth++) {
      const count = counts.get(depth) || 0;
      const pct = count ? Math.max(4, Math.round((count / max) * 100)) : 0;
      rows.push('<div class="trainer-depth-row">'
        + `<span class="trainer-depth-label">Depth ${depth}</span>`
        + `<span class="trainer-depth-bar"><span class="trainer-depth-fill" style="width:${pct}%"></span></span>`
        + `<span class="trainer-depth-count">${count}</span></div>`);
    }
    const note = reps.length
      ? `Optimal cross depth across ${reps.length} ${reps.length === 1 ? 'rep' : 'reps'}.`
      : 'No reps yet — depth counts appear as you drill.';
    return `<div class="trainer-panel-muted">${escapeHtml(note)}</div><div class="trainer-depth-grid">${rows.join('')}</div>`;
  }

  _caseSlotBreakdownHtml(caseId) {
    const row = (this.store.modes.f2l.slotStats || {})[caseId] || {};
    const decimals = this._timerDecimals();
    const bits = F2L_SLOT_KEYS.map((slot) => {
      const stat = row[slot] || null;
      const reps = stat ? stat.reps : 0;
      const clean = stat ? stat.clean : 0;
      const ok = stat ? stat.ok : 0;
      const best = stat && stat.best ? formatMetric(stat.best, decimals) : '—';
      const recent = stat && stat.recentAvg ? formatMetric(stat.recentAvg, decimals) : '—';
      const tip = stat && reps
        ? `${slot}: ${reps} ${reps === 1 ? 'rep' : 'reps'} · ${clean} clean · ${ok} OK · best ${best} · recent avg ${recent}`
        : `${slot}: no reps yet`;
      const value = stat && reps ? `${reps}/${clean}` : '—';
      return `<span class="trainer-slot-mini${stat && reps ? '' : ' is-empty'}" data-slot="${slot}" data-slot-reps="${reps}" data-slot-clean="${clean}" title="${escapeHtml(tip)}">${escapeHtml(slot)} ${escapeHtml(value)}</span>`;
    }).join('<span class="trainer-slot-sep" aria-hidden="true">|</span>');
    return `<span class="trainer-slot-breakdown" data-case-slots="${escapeHtml(caseId)}">${bits}</span>`;
  }

  _caseTableHtml() {
    const caseStats = this.store.modes.f2l.caseStats || {};
    const learnedSet = this._f2lLearnedSet();
    const table = buildF2LCaseTable(caseStats, learnedSet);
    const sort = this.caseSort || { key: 'id', dir: 'asc' };
    const sorted = sortF2LCaseRows(table, sort.key, sort.dir);
    const decimals = this._timerDecimals();
    const columns = [
      ['id', 'Case'], ['name', 'Name'], ['group', 'Group'], ['attempts', 'Attempts'],
      ['best', 'Best'], ['avg', 'Avg'], ['lastTime', 'Last'], ['lastPracticed', 'Practiced'],
    ];
    const head = columns.map(([key, label]) => {
      const active = sort.key === key;
      const mark = active ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : '';
      const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th aria-sort="${ariaSort}"><button class="trainer-th-btn${active ? ' is-active' : ''}" type="button" data-action="sort-case" data-sort-key="${key}">${escapeHtml(label)}${mark}</button></th>`;
    }).join('') + '<th class="trainer-th-static">Slots</th>';
    const timeCell = (value) => {
      if (!value) return '<td class="is-num is-muted">—</td>';
      return `<td class="is-num">${escapeHtml(formatMetric(value, decimals))}</td>`;
    };
    const rows = sorted.map((row) => {
      const eoTag = row.eo === 'good'
        ? '<span class="trainer-case-tag is-eo-good">Good EO</span>'
        : (row.eo === 'bad' ? '<span class="trainer-case-tag is-eo-bad">Bad EO</span>' : '');
      const mirrorNote = row.selfSymmetric
        ? ' · Self-symmetric'
        : (row.mirrorOf && row.mirrorOf !== row.id ? ` · Mirror ${row.mirrorOf}` : '');
      return '<tr>'
        + `<td><div class="trainer-case-name-cell"><span><span class="trainer-case-id">${escapeHtml(row.id)}</span>${eoTag}${row.learned ? '<span class="trainer-case-tag">Learned</span>' : ''}</span><span class="trainer-case-sub">${escapeHtml(`${row.subgroup || ''}${mirrorNote}`)}</span></div></td>`
        + `<td>${escapeHtml(row.name || '—')}</td>`
        + `<td>${escapeHtml(row.group || '')}</td>`
        + `<td class="is-num${row.attempts ? '' : ' is-muted'}">${row.attempts}</td>`
        + timeCell(row.best) + timeCell(row.avg) + timeCell(row.lastTime)
        + `<td class="${row.lastPracticed ? 'is-mono' : 'is-muted'}">${escapeHtml(row.lastPracticed ? formatTimestamp(row.lastPracticed) : '—')}</td>`
        + `<td class="trainer-slot-td">${this._caseSlotBreakdownHtml(row.id)}</td>`
        + '</tr>';
    }).join('');
    const note = `${table.length} F2L cases · click a column to sort · times in seconds`;
    return `<div class="trainer-case-toolbar"><span class="trainer-case-note">${escapeHtml(note)}</span>`
      + '<button class="timer-text-btn" type="button" data-action="drill-slowest">Drill weakest 5</button></div>'
      + `<div class="trainer-case-table-wrap"><table class="trainer-case-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // ------------------------------------------------------------ selector
  _selectorOptions() {
    const f = this.store.settings.f2l;
    return {
      selectedCaseIds: f.selectedCaseIds,
      learnedSet: this._f2lLearnedSet(),
      caseStats: this.store.modes.f2l.caseStats || {},
      filter: f.filter,
      group: f.group,
      eo: f.eo,
    };
  }

  _playModalEnter(backdrop, card) {
    if (!backdrop || !card || prefersReducedMotion()) return;
    backdrop.classList.remove('is-opening');
    card.classList.remove('is-opening');
    void backdrop.offsetWidth;
    backdrop.classList.add('is-opening');
    card.classList.add('is-opening');
  }

  _openSelector() {
    if (!this.hydrated || this.destroyed || !this.selectorEl) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    this._setFiltersOpen(false);
    clearTimeout(this._selectorCloseTimer);
    this._selectorCloseTimer = 0;
    this.selectorOpen = true;
    this.selectorEl.hidden = false;
    this.selectorEl.classList.remove('is-closing');
    this.selectorCard?.classList.remove('is-closing');
    this._renderSelector();
    this._playModalEnter(this.selectorEl, this.selectorCard);
    requestAnimationFrame(() => {
      if (!this.selectorOpen || this.destroyed) return;
      try { this.selectorCard?.focus(); } catch { /* ignore */ }
    });
  }

  _closeSelector(immediate = false) {
    this.selectorOpen = false;
    const el = this.selectorEl;
    if (!el || el.hidden) return;
    const card = this.selectorCard;
    const finish = () => {
      this._selectorCloseTimer = 0;
      el.hidden = true;
      el.classList.remove('is-closing', 'is-opening');
      card?.classList.remove('is-closing', 'is-opening');
    };
    if (immediate || !card || prefersReducedMotion()) {
      clearTimeout(this._selectorCloseTimer);
      finish();
      return;
    }
    if (el.classList.contains('is-closing')) return;
    clearTimeout(this._selectorCloseTimer);
    this._selectorCloseTimer = 0;
    el.classList.remove('is-opening');
    card.classList.remove('is-opening');
    el.classList.add('is-closing');
    card.classList.add('is-closing');
    this._selectorCloseTimer = setTimeout(finish, 140);
  }

  _renderSelector() {
    if (!this.selectorEl || this.selectorEl.hidden) return;
    this._renderSelectorHeader();
    this._renderSelectorList();
  }

  _renderSelectorHeader() {
    if (!this.selectorFiltersEl || !this.selectorGroupsEl) return;
    const f = this.store.settings.f2l;
    const learnedSet = this._f2lLearnedSet();
    const total = F2L_TRAINER_CASE_IDS.length;
    const learnedCount = F2L_TRAINER_CASE_IDS.filter((id) => learnedSet.has(id)).length;
    const labels = {
      all: `All (${total})`,
      learned: `Learned (${learnedCount})`,
      toLearn: `To learn (${total - learnedCount})`,
      weakest: 'Weakest 5',
    };
    this.selectorFiltersEl.innerHTML = F2L_FILTER_OPTIONS.map(([value]) => {
      const active = f.filter === value;
      return `<button class="trainer-pill${active ? ' is-active' : ''}" type="button" data-selector-filter="${value}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(labels[value] || value)}</button>`;
    }).join('');
    if (this.selectorEoEl) {
      let goodCount = 0;
      let badCount = 0;
      for (const id of F2L_TRAINER_CASE_IDS) {
        const eo = f2lCaseSummary(id)?.eo;
        if (eo === 'good') goodCount++;
        else if (eo === 'bad') badCount++;
      }
      const eoLabels = {
        all: `All EO (${total})`,
        good: `Good EO (${goodCount})`,
        bad: `Bad EO (${badCount})`,
      };
      this.selectorEoEl.innerHTML = F2L_EO_OPTIONS.map(([value]) => {
        const active = f.eo === value;
        return `<button class="trainer-pill${active ? ' is-active' : ''}" type="button" data-selector-eo="${value}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(eoLabels[value] || value)}</button>`;
      }).join('');
    }
    const groups = [['all', 'All groups'], ...F2L_GROUP_LABELS.map((label) => [label, label])];
    this.selectorGroupsEl.innerHTML = groups.map(([value, label]) => {
      const active = f.group === value;
      return `<button class="trainer-pill${active ? ' is-active' : ''}" type="button" data-selector-group="${escapeHtml(value)}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(label)}</button>`;
    }).join('');
  }

  _renderSelectorList() {
    if (!this.selectorListEl) return;
    const opts = this._selectorOptions();
    const rows = f2lSelectorRows(opts);
    const decimals = this._timerDecimals();
    const listHtml = rows.length
      ? rows.map((row) => {
        const stats = row.stats || {};
        const statsText = stats.attempts > 0
          ? `Best ${formatMetric(stats.best || null, decimals)} · Avg ${formatMetric(stats.avg || null, decimals)} · ${stats.attempts} ${stats.attempts === 1 ? 'rep' : 'reps'}`
          : 'No reps yet';
        const nameExtra = row.name && row.name !== row.id ? row.name : (row.subgroup || '');
        const subText = row.name && row.name !== row.id
          ? `${row.subgroup || ''}${row.recognition ? ` — ${row.recognition}` : ''}`
          : `${row.group || ''}${row.recognition ? ` — ${row.recognition}` : ''}`;
        const eoTag = row.eo === 'good'
          ? '<span class="trainer-eo-tag is-good">Good EO</span>'
          : (row.eo === 'bad' ? '<span class="trainer-eo-tag is-bad">Bad EO</span>' : '');
        const mirrorTag = row.selfSymmetric
          ? '<span class="trainer-mirror-tag">Self-symmetric</span>'
          : (row.mirrorOf && row.mirrorOf !== row.id ? `<span class="trainer-mirror-tag">Mirror ${escapeHtml(row.mirrorOf)}</span>` : '');
        return `<label class="trainer-selector-row">`
          + `<input type="checkbox" data-case-id="${escapeHtml(row.id)}"${row.selected ? ' checked' : ''}>`
          + '<span class="trainer-selector-main">'
          + `<span class="trainer-selector-name"><span class="trainer-selector-id">${escapeHtml(row.id)}</span>${escapeHtml(nameExtra)}${eoTag}${mirrorTag}</span>`
          + `<span class="trainer-selector-sub">${escapeHtml(subText)}</span>`
          + '</span>'
          + '<span class="trainer-selector-side">'
          + `<span class="trainer-selector-stats">${escapeHtml(statsText)}</span>`
          + `<span class="trainer-selector-tag${row.learned ? '' : ' is-todo'}">${row.learned ? 'Learned' : 'To learn'}</span>`
          + '</span></label>';
      }).join('')
      : '<div class="trainer-empty">No cases match this filter.</div>';
    this.selectorListEl.innerHTML = listHtml;
    const active = activeF2LCaseIds(opts);
    const count = active.length;
    if (this.selectorCountEl) {
      this.selectorCountEl.textContent = casesActiveLabel(count);
      this.selectorCountEl.classList.toggle('is-warn', count === 0);
    }
    if (this.selectorWarningEl) {
      const warn = count === 0;
      this.selectorWarningEl.hidden = !warn;
      this.selectorWarningEl.textContent = warn
        ? 'No cases active — the drill is paused until at least one case is selected with the current filter, EO and group.'
        : '';
    }
  }

  _setCaseSelected(id, checked) {
    if (!this.hydrated || !F2L_TRAINER_CASE_IDS.includes(id)) return;
    const set = new Set(this.store.settings.f2l.selectedCaseIds);
    if (checked) set.add(id);
    else set.delete(id);
    const next = F2L_TRAINER_CASE_IDS.filter((caseId) => set.has(caseId));
    this._patchF2L({ selectedCaseIds: next }, true);
    if (this.selectorOpen && this.selectorListEl) {
      try {
        this.selectorListEl.querySelector(`input[data-case-id="${id}"]`)?.focus();
      } catch { /* ignore */ }
    }
  }

  _setShownSelected(select) {
    if (!this.hydrated) return;
    const opts = this._selectorOptions();
    const ids = f2lSelectorRows(opts).map((row) => row.id);
    if (!ids.length) return;
    const set = new Set(this.store.settings.f2l.selectedCaseIds);
    if (select) for (const id of ids) set.add(id);
    else for (const id of ids) set.delete(id);
    const next = F2L_TRAINER_CASE_IDS.filter((caseId) => set.has(caseId));
    this._patchF2L({ selectedCaseIds: next }, true);
    this._setStatus(
      select ? `Selected ${ids.length} shown ${ids.length === 1 ? 'case' : 'cases'}.` : `Cleared ${ids.length} shown ${ids.length === 1 ? 'case' : 'cases'}.`,
      'info', 1600,
    );
  }

  _drillSlowestFive() {
    if (!this.hydrated || this.destroyed) return;
    const eo = this.store.settings.f2l.eo;
    const ids = weakestCaseIds(this.store.modes.f2l.caseStats || {}, this._f2lLearnedSet(), 'all', 5, eo);
    this._patchF2L({ filter: 'weakest', group: 'all', selectedCaseIds: ids }, true);
    if (this.selectorOpen) this._closeSelector();
    this._setStatus(`Drilling the 5 weakest F2L cases: ${ids.join(', ')}.`, 'info', 2400);
  }

  _toggleCaseSort(key) {
    if (!this.hydrated) return;
    const valid = ['id', 'name', 'group', 'attempts', 'best', 'avg', 'lastTime', 'lastPracticed'];
    if (!valid.includes(key)) return;
    const cur = this.caseSort || { key: 'id', dir: 'asc' };
    if (cur.key === key) {
      this.caseSort = { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
    } else {
      const numeric = key !== 'id' && key !== 'name' && key !== 'group';
      this.caseSort = { key, dir: numeric ? 'desc' : 'asc' };
    }
    this._renderPanels();
  }

  // --------------------------------------------------- rep modal & actions
  _openRepModal(id) {
    if (!this.hydrated || this.destroyed || !this.repBackdropEl) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    const rep = this._findRep(this.mode, id);
    if (!rep) return;
    clearTimeout(this._repCloseTimer);
    this._repCloseTimer = 0;
    this.detailRepId = rep.id;
    this.repModalOpen = true;
    this.repBackdropEl.hidden = false;
    this.repBackdropEl.classList.remove('is-closing');
    this.repCardEl?.classList.remove('is-closing');
    this._renderRepModal();
    if (this.repModalOpen) this._playModalEnter(this.repBackdropEl, this.repCardEl);
    requestAnimationFrame(() => {
      if (!this.repModalOpen || this.destroyed) return;
      try { this.repCardEl?.focus(); } catch { /* ignore */ }
    });
  }

  _closeRepModal(immediate = false) {
    this.repModalOpen = false;
    this.detailRepId = null;
    const el = this.repBackdropEl;
    if (!el || el.hidden) return;
    const card = this.repCardEl;
    const finish = () => {
      this._repCloseTimer = 0;
      el.hidden = true;
      el.classList.remove('is-closing', 'is-opening');
      card?.classList.remove('is-closing', 'is-opening');
    };
    if (immediate || !card || prefersReducedMotion()) {
      clearTimeout(this._repCloseTimer);
      finish();
      return;
    }
    if (el.classList.contains('is-closing')) return;
    clearTimeout(this._repCloseTimer);
    this._repCloseTimer = 0;
    el.classList.remove('is-opening');
    card.classList.remove('is-opening');
    el.classList.add('is-closing');
    card.classList.add('is-closing');
    this._repCloseTimer = setTimeout(finish, 140);
  }

  _renderRepModal() {
    if (!this.repCardEl) return;
    const mode = this.mode;
    const rep = this._findRep(mode, this.detailRepId);
    if (!rep) {
      this._closeRepModal();
      return;
    }
    const decimals = this._timerDecimals();
    const cls = rep.penalty === 'DNF' ? ' is-dnf' : (rep.penalty === '+2' ? ' is-plus2' : '');
    const notationColor = mode === 'cross' || mode === 'crossPlus1' ? rep.crossColor : null;
    const scrambleText = mode === 'cross' || mode === 'crossPlus1'
      ? this._displayAlg(rep.scramble || '', notationColor)
      : (rep.scramble || '');
    const parts = [];
    parts.push('<button class="timer-modal-close" type="button" data-rep-close aria-label="Close rep details">×</button>');
    parts.push(`<div class="timer-modal-eyebrow">${escapeHtml(MODE_LABELS[mode])} rep</div>`);
    parts.push(`<div class="trainer-rep-big${cls}">${escapeHtml(formatSolveResult(rep, decimals))}</div>`);
    parts.push(`<div class="trainer-rep-sub">${escapeHtml(this._historyMeta(mode, rep))}</div>`);
    parts.push('<div class="trainer-detail-label">Scramble</div>');
    parts.push(rep.scramble
      ? `<div class="trainer-detail-scramble">${escapeHtml(scrambleText)}</div>`
      : '<div class="trainer-detail-scramble is-empty">No scramble recorded for this rep.</div>');
    const detail = (label, value) => {
      if (!value) return;
      parts.push(`<div class="trainer-detail-label">${escapeHtml(label)}</div><div class="trainer-detail-text">${escapeHtml(value)}</div>`);
    };
    if (mode === 'cross' || mode === 'crossPlus1') {
      detail('Cross color', CROSS_COLOR_LABELS[rep.crossColor] || 'White');
      detail('Optimal cross depth', `${rep.optimalDepth} ${rep.optimalDepth === 1 ? 'move' : 'moves'}`);
      if (mode === 'crossPlus1') {
        detail('Tracked pair', rep.pairName || '');
        detail('Pair after cross', this._displayText(rep.pairLanding || '', notationColor));
        detail('Planned cross', this._displayAlg(rep.crossMoves || '', notationColor));
        if (rep.insertMoves) detail('Pair 1 insert', this._displayAlg(rep.insertMoves, notationColor));
        else if (rep.pairLanding) detail('Pair 1 insert', 'No short insert found.');
      } else {
        detail('Cross solution', rep.crossMoves ? this._displayAlg(rep.crossMoves, notationColor) : 'Not recorded');
      }
      if (rep.blind) {
        detail('Blind', rep.blindRating ? `Rated ${RATING_LABELS[rep.blindRating] || rep.blindRating}` : 'Not rated yet');
      }
    } else {
      const name = rep.caseName && rep.caseName !== rep.caseId ? ` · ${rep.caseName}` : '';
      detail('Case', `${rep.caseId}${name}`);
      detail('Slot', F2L_SLOT_LABELS[rep.slot] || rep.slot || 'FR');
      if (rep.preAuf && rep.preAuf !== 'none') detail('Pre-AUF', rep.preAuf);
      if (rep.rotateY && rep.rotateY !== 'none') detail('Rotation', rep.rotateY);
      detail('Algorithm', rep.alg || '');
    }
    const actionBits = [];
    if (rep.scramble) actionBits.push('<button class="timer-text-btn" type="button" data-rep-action="open-solver">Open in Solver</button>');
    if (mode === 'f2l' && rep.caseId) actionBits.push('<button class="timer-text-btn" type="button" data-rep-action="open-follow">Open in Follow-Along</button>');
    if (actionBits.length) parts.push(`<div class="trainer-rep-actions">${actionBits.join('')}</div>`);
    if ((mode === 'cross' || mode === 'crossPlus1') && rep.blind) {
      parts.push('<div class="trainer-detail-label">Blind rating</div><div class="trainer-blind-bar" style="margin-top:0">');
      parts.push(Object.keys(RATING_LABELS).map((value) => {
        const active = rep.blindRating === value;
        return `<button class="trainer-rating-btn${active ? ' is-active' : ''}" type="button" data-rep-action="rate" data-rating="${value}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(RATING_LABELS[value])}</button>`;
      }).join(''));
      parts.push('</div>');
    }
    parts.push('<div class="trainer-rep-actions"><button class="timer-text-btn" type="button" data-rep-action="delete">Delete rep</button></div>');
    this.repCardEl.innerHTML = parts.join('');
  }

  _handleRepModalAction(action, btn) {
    if (!this.repModalOpen) return;
    const rep = this._findRep(this.mode, this.detailRepId);
    if (!rep) {
      this._closeRepModal();
      return;
    }
    if (action === 'open-solver') {
      const scramble = rep.scramble || '';
      this._closeRepModal();
      if (scramble) this._openSolverWith(scramble);
      return;
    }
    if (action === 'open-follow') {
      const caseId = rep.caseId || '';
      this._closeRepModal();
      if (caseId) this._openFollowAlong(caseId);
      return;
    }
    if (action === 'rate') {
      const rating = btn?.dataset?.rating || '';
      if (!Object.prototype.hasOwnProperty.call(RATING_LABELS, rating)) return;
      this._setBlindRating(rating, rep.id);
      return;
    }
    if (action === 'delete') {
      this._deleteRep(rep.id);
    }
  }

  _setBlindRating(rating, repId = null) {
    if (!this.hydrated || this.destroyed) return;
    if (!Object.prototype.hasOwnProperty.call(RATING_LABELS, rating)) return;
    const mode = this.mode;
    if (mode !== 'cross' && mode !== 'crossPlus1') return;
    if (this.repModalOpen && repId && repId !== this.detailRepId) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    let rep = repId ? this._findRep(mode, repId) : null;
    if (!rep) {
      const entry = this._currentEntry();
      if (entry && entry.repId) rep = this._findRep(mode, entry.repId);
    }
    if (!rep) return;
    if (rep.blindRating === rating) return;
    rep.blindRating = rating;
    this._persist();
    this._renderStats();
    this._renderBlindBar();
    this._renderPanels();
    if (this.repModalOpen && this.detailRepId === rep.id) this._renderRepModal();
    this._setStatus(`Blind rep marked ${RATING_LABELS[rating].toLowerCase()}.`, 'info', 1400);
  }

  _deleteRep(id) {
    if (!this.hydrated || !id) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    const mode = this.mode;
    const bucket = this.store.modes[mode];
    const idx = bucket.reps.findIndex((r) => r && r.id === id);
    if (idx < 0) return;
    bucket.reps.splice(idx, 1);
    if (mode === 'f2l') {
      bucket.caseStats = computeF2LCaseStats(bucket.reps);
      bucket.slotStats = computeF2LSlotStats(bucket.reps);
    }
    const entry = this._currentEntry();
    if (entry && entry.repId === id) {
      entry.repId = null;
      entry.revealed = false;
    }
    if (this._shownRepId[mode] === id) this._shownRepId[mode] = null;
    if (this.detailRepId === id) this._closeRepModal();
    if (mode === 'f2l') {
      const f = this.store.settings.f2l;
      if (f.drillOrder === 'weighted' || f.drillOrder === 'weakestSlot' || f.filter === 'weakest') {
        this.queues.f2l = [];
        this._fillF2LQueue();
      }
    }
    this._persist();
    this._renderAll();
    this._setStatus('Rep deleted.', 'info', 1400);
  }

  _undo() {
    if (!this.hydrated || this.destroyed) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) return;
    const mode = this.mode;
    const bucket = this.store.modes[mode];
    if (!bucket.reps.length) {
      this._setStatus('No reps to undo.', 'info', 1200);
      return;
    }
    const rep = bucket.reps.pop();
    if (mode === 'f2l') {
      bucket.caseStats = computeF2LCaseStats(bucket.reps);
      bucket.slotStats = computeF2LSlotStats(bucket.reps);
    }
    const entry = this._currentEntry();
    if (entry && entry.repId === rep.id) {
      entry.repId = null;
      entry.revealed = false;
    }
    if (this._shownRepId[mode] === rep.id) this._shownRepId[mode] = null;
    if (this.detailRepId === rep.id) this._closeRepModal();
    if (mode === 'f2l') {
      const f = this.store.settings.f2l;
      if (f.drillOrder === 'weighted' || f.drillOrder === 'weakestSlot' || f.filter === 'weakest') {
        this.queues.f2l = [];
        this._fillF2LQueue();
      }
    }
    this._persist();
    this._renderAll();
    this._setStatus('Last rep removed.', 'info', 1400);
  }

  _toggleLearned(caseId) {
    const id = caseId ? String(caseId) : '';
    if (!id || !F2L_TRAINER_CASE_IDS.includes(id)) return;
    if (!this.algorithmsView || typeof this.algorithmsView.setLearned !== 'function') {
      this._setStatus('Algorithm Library is unavailable, so learned progress could not be changed.', 'warn', 2000);
      return;
    }
    const next = !this._f2lLearnedSet().has(id);
    try {
      this.algorithmsView.setLearned('f2l', id, next);
    } catch (err) {
      console.warn('Could not update learned progress:', err);
      this._setStatus('Could not update learned progress.', 'warn', 2000);
      return;
    }
    this.onLearnedChanged();
    this._setStatus(next ? `${id} marked as learned.` : `${id} moved back to To learn.`, 'info', 1500);
  }

  _openFollowAlong(caseId) {
    const id = caseId ? String(caseId) : '';
    if (!id || !F2L_TRAINER_CASE_IDS.includes(id)) return;
    if (this.onOpenInFollowAlong) {
      try { this.onOpenInFollowAlong(id); return; } catch (err) { console.warn('Could not open Follow-Along:', err); }
    }
    const av = this.algorithmsView;
    if (!av) return;
    try {
      if (av.follow) av.closeFollow?.();
      av.setStage?.('f2l');
      av.openCase?.('f2l', id);
    } catch (err) {
      console.warn('Could not open Follow-Along:', err);
    }
  }

  _jumpToMirrorCase(caseId) {
    const id = caseId ? String(caseId) : '';
    if (!this.hydrated || this.destroyed || this.mode !== 'f2l') return;
    if (!F2L_TRAINER_CASE_IDS.includes(id)) return;
    const st = this.engine.state;
    if (st !== S.IDLE && st !== S.STOPPED) {
      this._setStatus('Finish or cancel the current attempt before switching to the mirror case.', 'warn', 1900);
      return;
    }
    const settings = this.store.settings.f2l;
    let drill;
    try {
      drill = buildF2LDrill({
        caseId: id,
        crossColor: settings.crossColor,
        slot: settings.slot,
        preAuf: settings.preAuf,
        rotateY: settings.rotateY,
        rng: Math.random,
      });
    } catch (err) {
      console.warn('Mirror drill setup failed:', err);
      this._setStatus('Could not prepare the mirror drill.', 'warn', 1900);
      return;
    }
    if (this.replay) this._stopReplay(false);
    this.queues.f2l = [];
    this.current.f2l = {
      mode: 'f2l',
      caseId: id,
      drill,
      scramble: drill.scrambleText,
      crossColor: drill.crossColor,
      optimalDepth: 0,
      targetDepth: null,
      repId: null,
      revealed: false,
      recap: null,
      analysis: null,
      plan: null,
      planning: false,
      planError: '',
      targetPair: 'auto',
    };
    this._lastF2LCaseId = id;
    this._fillF2LQueue();
    this._onCurrentChanged();
    this._setStatus(`Mirror drill: ${id}.`, 'info', 1800);
  }

  _openSolverWith(scramble) {
    const text = String(scramble || '').trim();
    if (!text) return;
    if (!this.onOpenInSolver) {
      this._setStatus('The Solver is unavailable.', 'warn', 1600);
      return;
    }
    try {
      this.onOpenInSolver(text);
    } catch (err) {
      console.warn('Could not open the Solver:', err);
      this._setStatus('Could not open the Solver.', 'warn', 1800);
    }
  }

  _openCurrentInSolver() {
    const entry = this._currentEntry();
    if (entry && entry.scramble) this._openSolverWith(entry.scramble);
  }
}
