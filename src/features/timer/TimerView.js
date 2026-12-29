// Speedcubing Timer view: scramble bar + 3D preview, low-latency clock,
// WCA inspection, manual entry, session stats/history, solve details and
// durable sessions through timer.json.
import { CubeView } from '../../app/three-cube.js';
import { sanitizePreferences } from '../../core/preferences.js';
import {
  defaultCustomization, sanitizeCustomization, cubeAppearanceFor,
} from '../../core/customization.js';
import {
  loadTimerStore, saveTimerStore, sanitizeTimerStore, emptyTimerStore, flushTimerStore,
  timerStoreHydrated, MAX_TIMER_SESSIONS, MAX_SOLVES_PER_SESSION,
} from '../../core/storage.js';
import { generateScramble } from '../../core/cubeState.js';
import {
  DEJA_VU_COOLDOWN_SCRAMBLES, maybeDejaVuScramble, buildDejaVuComparison, normalizeScramble,
} from './dejaVu.js';
import {
  captureSolvedScramble, dejaVuRematchForSolve, shouldAutoAdvanceScramble,
} from './solveScrambleFlow.js';
import {
  TimerEngine, TIMER_STATES as S, formatTime, formatSolveResult, parseManualTime,
  scrambleFacelets, solveEffectiveMs, DEFAULT_HOLD_DELAY_MS, MIN_HOLD_DELAY_MS, MAX_HOLD_DELAY_MS,
} from './timerEngine.js';
import { createAudioAlerts } from './audioAlerts.js';
import { escapeHtml, blurOnPointer, makeId, formatTimestamp, prefersReducedMotion } from './util.js';
import { StatsPanel, TrendPanel } from './components/StatsPanel.js';
import { SolveHistory } from './components/SolveHistory.js';
import { SessionControls } from './components/SessionControls.js';
import { SolveDetailModal } from './components/SolveDetailModal.js';
import { DejaVuCard } from './components/DejaVuCard.js';
import './timer.css';

const MAX_UNDO = 30;
const MAX_COMMENT_LENGTH = 1000;
const MAX_TIME_MS = 24 * 60 * 60 * 1000;
const HOLD_DELAY_OPTIONS = [0, 150, 300, 550];
const RESET_VIEW_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.6 15a8 8 0 1 0 2.2-8.4L4 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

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
  return Boolean(target.closest('button, a, [role="button"], [role="link"]'));
}

function penaltyFromButton(penalty) {
  return penalty === '+2' || penalty === 'DNF' ? penalty : 'none';
}

export class TimerView {
  constructor(container, options = {}) {
    this.container = container;
    this.tooltips = options.tooltips || null;
    this.generateScramble = typeof options.generateScramble === 'function' ? options.generateScramble : null;
    this.onOpenInSolver = typeof options.onOpenInSolver === 'function' ? options.onOpenInSolver : null;
    this.onHoldDelayChange = typeof options.onHoldDelayChange === 'function' ? options.onHoldDelayChange : null;
    this.onInspectionChange = typeof options.onInspectionChange === 'function' ? options.onInspectionChange : null;
    this._pendingAudioAlerts = null;
    this.preferences = sanitizePreferences(options.preferences);
    this.customization = sanitizeCustomization(options.customization || defaultCustomization());
    this.accentColor = options.accentColor || null;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor);

    this.active = false;
    this.destroyed = false;
    this.hydrated = false;
    this.store = emptyTimerStore();
    this.engine = new TimerEngine({
      now: () => performance.now(),
      inspection: this.store.settings.inspection,
      holdDelayMs: this.store.settings.holdDelayMs,
    });
    this.audio = createAudioAlerts();
    this.audio.setVolume(this.customization.audio.volume);

    this.lastShownSolveId = null;
    this.undoStack = [];
    this._saveChain = Promise.resolve();
    this._persistDelay = 0;
    this._saveErrorShown = false;
    this._statusTimer = 0;
    this._copyTimer = 0;
    this._allCloseTimer = 0;
    this._expandCloseTimer = 0;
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

    this.currentScramble = '';
    this.currentRematch = null;
    this.scrambles = [];
    this.scrambleRematches = [];
    this.scramblePos = -1;
    this._scrambleBusy = false;
    this._scrambleSeq = 0;
    this._dejaVuCooldown = 0;
    this._recentDejaVuKeys = [];

    this.previewCube = null;
    this.previewFailed = false;
    this.expandedCube = null;
    this.expandEl = null;
    this.allSolvesEl = null;
    this.detailHost = null;
    this.dejaVuHost = null;
    this.overlayHost = null;
    this.detailSolve = null;
    this.manualOpen = false;

    this._buildShell();
    this._buildOverlays();
    this._bindUi();

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
    this._onPointerUp = () => this._handlePointerUp();
    this._onPointerCancel = () => this._handlePointerCancel();
    this._onWindowBlur = () => this._handleWindowBlur();
    this._onDocPointerDown = (e) => {
      if (!this.settingsOpen) return;
      if (e.target instanceof Element
        && (e.target.closest('[data-settings-pop]') || e.target.closest('[data-timer-settings]'))) return;
      this._closeTimerSettings();
    };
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
    this.container.innerHTML = `<div class="timer-shell" data-shell>
      <header class="timer-header timer-fade" data-header>
        <div class="timer-scramble-panel">
          <div class="timer-scramble-head">
            <span class="timer-eyebrow">Scramble</span>
          </div>
          <div class="timer-scramble is-empty" data-scramble aria-live="polite">Generating scramble…</div>
          <div class="timer-scramble-actions">
            <button class="timer-text-btn" data-scramble-copy type="button" data-tooltip="Copy scramble">Copy</button>
            <button class="timer-text-btn" data-scramble-new type="button" data-tooltip="Generate a new WCA scramble">New scramble</button>
            <button class="timer-text-btn" data-scramble-prev type="button" data-tooltip="Go back to the previous scramble">Previous scramble</button>
          </div>
        </div>
        <div class="timer-preview-panel">
          <div class="timer-preview-mount" data-preview-mount></div>
          <button class="timer-cube-overlay-btn timer-expand-btn" data-expand-preview type="button" aria-label="Expand cube preview" data-tooltip="Expand cube preview">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </header>

      <section class="timer-stage" data-stage aria-label="Timer. Hold Space or press and hold the timer to start.">
        <div class="timer-stage-inner">
          <div class="timer-clock-slot"><div class="timer-clock" data-clock>0.00</div></div>
          <div class="timer-hint" data-hint>Hold Space to start</div>
        </div>
      </section>

      <div class="timer-controls timer-fade" data-controls>
        <button class="timer-chip" data-toggle="inspection" type="button" aria-pressed="false" data-tooltip="WCA 15-second inspection with warnings at 8 s and 12 s"><span class="timer-chip-dot" aria-hidden="true"></span>Inspection</button>
        <button class="timer-chip" data-toggle="hideTime" type="button" aria-pressed="false" data-tooltip="Hide the running clock while solving"><span class="timer-chip-dot" aria-hidden="true"></span>Hide time</button>
        <span class="timer-sep" aria-hidden="true"></span>
        <button class="timer-chip" data-action="manual" type="button" aria-expanded="false" aria-controls="timer-manual-form" data-tooltip="Enter a solve time by hand (12.34 or 1:05.21)">Manual</button>
        <span class="timer-sep timer-solve-sep" data-solve-sep aria-hidden="true" hidden></span>
        <button class="timer-chip timer-chip-plus" data-solve-action="+2" type="button" data-tooltip="Add a +2 penalty to the latest solve" hidden>+2</button>
        <button class="timer-chip timer-chip-dnf" data-solve-action="DNF" type="button" data-tooltip="Mark the latest solve as DNF" hidden>DNF</button>
        <button class="timer-chip timer-chip-danger" data-solve-action="delete" type="button" data-tooltip="Delete the latest solve" hidden>Delete</button>
        <span class="timer-sep timer-gear-sep" aria-hidden="true"></span>
        <button class="timer-gear-btn" data-timer-settings type="button" aria-label="Timer settings" aria-haspopup="true" aria-expanded="false" aria-controls="timer-settings-pop" data-tooltip="Timer settings">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm9 3.8-.1-1.2 2-1.5-2-3.4-2.3 1a8.7 8.7 0 0 0-2-1.2L16.2 3h-4l-.4 2.5a8.7 8.7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5-.1 1.2.1 1.2-2 1.5 2 3.4 2.3-1a8.7 8.7 0 0 0 2 1.2l.4 2.5h4l.4-2.5a8.7 8.7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5.1-1.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
        </button>
        <div class="timer-settings-pop" id="timer-settings-pop" data-settings-pop role="group" aria-label="Timer settings" hidden>
          <div class="timer-settings-pop-title">Timer settings</div>
          <button class="timer-chip timer-settings-audio" data-toggle="audioAlerts" type="button" aria-pressed="true" data-tooltip="Play beeps at 8 s and 12 s of inspection"><span class="timer-chip-dot" aria-hidden="true"></span>Audio alerts</button>
          <label class="timer-hold-wrap" data-tooltip="How long Space or the pointer must be held before the timer is ready">Hold
            <select class="timer-hold-select" data-hold-delay aria-label="Hold delay"></select>
          </label>
        </div>
      </div>

      <form class="timer-manual-row timer-fade" id="timer-manual-form" data-manual-form autocomplete="off" hidden>
        <label class="sr-only" for="timer-manual-input">Manual time</label>
        <input class="timer-manual-input" id="timer-manual-input" data-manual-input type="text" inputmode="decimal" spellcheck="false" placeholder="12.34 or 1:05.21" aria-describedby="timer-manual-error" />
        <button class="btn btn-ghost btn-sm" data-manual-add type="submit">Add solve</button>
        <button class="btn btn-ghost btn-sm" data-manual-cancel type="button">Cancel</button>
        <span class="timer-manual-error" id="timer-manual-error" data-manual-error role="alert"></span>
      </form>

      <div class="timer-status" data-status role="status" aria-live="polite"></div>

      <div class="timer-session-bar timer-fade" data-session-mount></div>

      <div class="timer-bottom timer-fade" data-bottom>
        <div class="timer-stats-col" data-stats-mount></div>
        <div class="timer-right-col">
          <div data-history-mount></div>
          <div data-trend-mount></div>
        </div>
      </div>
    </div>`;

    const q = (sel) => this.container.querySelector(sel);
    this.shellEl = q('[data-shell]');
    this.headerEl = q('[data-header]');
    this.controlsEl = q('[data-controls]');
    this.bottomEl = q('[data-bottom]');
    this.scrambleEl = q('[data-scramble]');
    this.copyBtn = q('[data-scramble-copy]');
    this.newBtn = q('[data-scramble-new]');
    this.prevBtn = q('[data-scramble-prev]');
    this.previewMount = q('[data-preview-mount]');
    this.expandBtn = q('[data-expand-preview]');
    this.stageEl = q('[data-stage]');
    this.clockEl = q('[data-clock]');
    this.hintEl = q('[data-hint]');
    this.holdSelect = q('[data-hold-delay]');
    this.manualBtn = q('[data-action="manual"]');
    this.manualForm = q('[data-manual-form]');
    this.manualInput = q('[data-manual-input]');
    this.manualError = q('[data-manual-error]');
    this.manualCancel = q('[data-manual-cancel]');
    this.statusEl = q('[data-status]');
    this.sessionBarEl = q('[data-session-mount]');
    this.plusBtn = q('[data-solve-action="+2"]');
    this.dnfBtn = q('[data-solve-action="DNF"]');
    this.deleteSolveBtn = q('[data-solve-action="delete"]');
    this.solveSep = q('[data-solve-sep]');
    this.gearBtn = q('[data-timer-settings]');
    this.settingsPop = q('[data-settings-pop]');
    this.settingsOpen = false;
    this.fadeRegions = [this.headerEl, this.controlsEl, this.manualForm, this.sessionBarEl, this.bottomEl];
    this.toggleBtns = new Map([
      ['inspection', q('[data-toggle="inspection"]')],
      ['hideTime', q('[data-toggle="hideTime"]')],
      ['audioAlerts', q('[data-toggle="audioAlerts"]')],
    ]);
    this._holdOptionsSig = '';

    this.statsPanel = new StatsPanel(q('[data-stats-mount]'));
    this.trendPanel = new TrendPanel(q('[data-trend-mount]'));
    this.history = new SolveHistory(q('[data-history-mount]'), {
      onSelectSolve: (id) => this._openSolveDetail(id),
      onAllSolves: () => this._openAllSolves(),
    });
    this.sessionControls = new SessionControls(q('[data-session-mount]'), {
      onSelect: (id) => this._selectSession(id),
      onCreate: () => this._createSession(),
      onRename: (id, name) => this._renameSession(id, name),
      onDelete: (id) => this._deleteSession(id),
    });
  }

  _buildOverlays() {
    this.overlayHost = document.createElement('div');
    this.overlayHost.className = 'timer-overlay-host';

    this.allSolvesEl = document.createElement('div');
    this.allSolvesEl.className = 'timer-all-overlay';
    this.allSolvesEl.hidden = true;
    this.overlayHost.appendChild(this.allSolvesEl);

    this.expandEl = document.createElement('div');
    this.expandEl.className = 'timer-expand-overlay';
    this.expandEl.hidden = true;
    this.overlayHost.appendChild(this.expandEl);

    this.detailHost = document.createElement('div');
    this.detailHost.className = 'timer-detail-host';
    this.overlayHost.appendChild(this.detailHost);

    this.dejaVuHost = document.createElement('div');
    this.dejaVuHost.className = 'timer-dejavu-host';
    this.overlayHost.appendChild(this.dejaVuHost);
    document.body.appendChild(this.overlayHost);

    this.detailModal = new SolveDetailModal(this.detailHost, {
      onClose: () => this._closeSolveDetail(),
      onPenalty: (id, next) => this._changeSolvePenalty(id, next),
      onDelete: (id) => this._deleteSolve(id),
      onComment: (id, text) => this._setSolveComment(id, text),
      onOpenInSolver: (scramble) => this._openInSolver(scramble),
    });

    this.dejaVuCard = new DejaVuCard(this.dejaVuHost, {
      onViewOriginal: (solveId) => this._openFirstAttempt(solveId),
    });

    this.allSolvesEl.addEventListener('click', (e) => {
      if (this.allSolvesEl.hidden || this.allSolvesEl.classList.contains('is-closing')) return;
      const backdrop = this.allSolvesEl.firstElementChild;
      if (e.target === backdrop || e.target.closest('[data-all-close]')) {
        this._closeAllSolves();
        return;
      }
      const del = e.target.closest('[data-all-delete]');
      if (del) {
        e.stopPropagation();
        blurOnPointer(e, del);
        const deleteId = del.dataset.allDelete;
        if (deleteId) this._deleteSolve(deleteId);
        return;
      }
      const row = e.target.closest('[data-all-solve-id]');
      if (!row) return;
      blurOnPointer(e, row);
      this._openSolveDetail(row.dataset.allSolveId);
    });

    this.expandEl.addEventListener('click', (e) => {
      if (this.expandEl.hidden || this.expandEl.classList.contains('is-closing')) return;
      const reset = e.target.closest('[data-expand-reset]');
      if (reset) {
        if (reset.hidden) return;
        blurOnPointer(e, reset);
        try { this.expandedCube?.resetView?.(); } catch { /* ignore */ }
        return;
      }
      const backdrop = this.expandEl.firstElementChild;
      if (e.target === backdrop || e.target.closest('[data-expand-close]')) {
        this._closeExpandedPreview();
      }
    });
  }

  _bindUi() {
    this.stageEl.addEventListener('pointerdown', (e) => this._handleStagePointerDown(e));

    this.copyBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.copyBtn);
      this._copyScramble();
    });
    this.newBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.newBtn);
      this._newScramble();
    });
    this.prevBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.prevBtn);
      this._previousScramble();
    });
    this.expandBtn.addEventListener('click', (e) => {
      blurOnPointer(e, this.expandBtn);
      this._openExpandedPreview();
    });

    this.controlsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      blurOnPointer(e, btn);
      if (btn.dataset.timerSettings !== undefined) {
        this._toggleTimerSettings();
        return;
      }
      const toggle = btn.dataset.toggle;
      if (toggle) {
        this._toggleSetting(toggle);
        return;
      }
      if (btn.dataset.action === 'manual') {
        this._toggleManual();
        return;
      }
      const solveAction = btn.dataset.solveAction;
      if (solveAction) {
        this._applySolveAction(solveAction);
      }
    });

    this.holdSelect.addEventListener('change', () => {
      this._setHoldDelay(this.holdSelect.value);
      this.holdSelect.blur();
    });

    this.manualForm.addEventListener('submit', (e) => this._submitManual(e));
    this.manualCancel.addEventListener('click', (e) => {
      blurOnPointer(e, this.manualCancel);
      this._closeManual();
    });
    this.manualInput.addEventListener('input', () => {
      this.manualError.textContent = '';
      this.manualInput.removeAttribute('aria-invalid');
    });
    this.manualInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this._closeManual();
      }
    });
  }

  // --------------------------------------------------------------- lifecycle
  show() {
    if (this.destroyed) return;
    this.active = true;
    this.container.hidden = false;
    this._ensurePreview();
    try { this.previewCube?.setActive?.(true); } catch { /* preview is optional */ }
    if (!this.scrambles.length && !this._scrambleBusy) this._newScramble();
    this._setScrambleUi();
    const now = performance.now();
    this._syncVisual(now);
    requestAnimationFrame(() => {
      if (!this.active || this.destroyed) return;
      try { this.previewCube?.resize?.(); } catch { /* ignore */ }
    });
  }

  hide() {
    if (this.destroyed) return;
    this._closeAllOverlays(true);
    this._closeExpandedPreview(true);
    this._closeManual();
    this._closeTimerSettings();
    if (this.engine.state !== S.IDLE) {
      const prev = this.engine.state;
      this.engine.cancel();
      this._keyHolding = false;
      this._pointerHolding = false;
      this._afterStateChange(prev, this.engine.state, performance.now());
    }
    this._keyHolding = false;
    this._pointerHolding = false;
    this.active = false;
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    try { this.previewCube?.setActive?.(false); } catch { /* ignore */ }
    const activeEl = document.activeElement;
    if (activeEl && this.container.contains(activeEl) && typeof activeEl.blur === 'function') activeEl.blur();
    document.body.classList.remove('timer-zen-running');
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
    clearTimeout(this._copyTimer);
    this._copyTimer = 0;
    clearTimeout(this._allCloseTimer);
    this._allCloseTimer = 0;
    clearTimeout(this._expandCloseTimer);
    this._expandCloseTimer = 0;

    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('pointerdown', this._onDocPointerDown, true);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerCancel);
    window.removeEventListener('blur', this._onWindowBlur);

    document.body.classList.remove('timer-zen-running');
    this._closeAllOverlays(true);
    this._closeExpandedPreview(true);
    this.detailModal?.close(true);
    this.dejaVuCard?.destroy();
    if (this.previewCube) {
      try { this.previewCube.dispose(); } catch { /* ignore */ }
      this.previewCube = null;
    }
    try { this.audio.destroy(); } catch { /* ignore */ }
    this.sessionControls?.destroy();
    this.history?.destroy();
    this.overlayHost?.remove();
    this.overlayHost = null;
    this.container.innerHTML = '';
  }

  /** Apply app preferences (cube style for the mini/expanded previews). */
  setPreferences(preferences) {
    const next = sanitizePreferences(preferences);
    const prev = this.preferences;
    this.preferences = next;
    if (prev.dejaVuScrambles && !next.dejaVuScrambles) {
      // Turning throwback scrambles off also drops a queued rematch so the
      // next solve cannot unexpectedly open a Déjà vu card.
      this.currentRematch = null;
      if (this.scramblePos >= 0 && this.scramblePos < this.scrambleRematches.length) {
        this.scrambleRematches[this.scramblePos] = null;
      }
      this._dejaVuCooldown = 0;
      this._recentDejaVuKeys = [];
    }
    if (next.cubeStyle !== prev.cubeStyle) {
      try { this.previewCube?.setCubeStyle?.(next.cubeStyle); } catch { /* ignore */ }
      try { this.expandedCube?.setCubeStyle?.(next.cubeStyle); } catch { /* ignore */ }
    }
    this._applyCubeAppearance();
  }

  /** Apply live Timer/Audio/Cube customization sections. */
  setAppearance(customization, accentColor = null) {
    const prevDecimals = this._timerDecimals();
    this.customization = sanitizeCustomization(customization || defaultCustomization());
    if (accentColor) this.accentColor = accentColor;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor);
    this.audio.setVolume(this.customization.audio.volume);
    this._applyCubeAppearance();
    // Keep the Timer store's hold delay aligned with the saved customization.
    const delay = this.customization.timer.holdDelayMs;
    if (this.hydrated && this.store.settings.holdDelayMs !== delay) {
      this.store.settings.holdDelayMs = delay;
      this.engine.configure({ holdDelayMs: delay });
      if (!this.destroyed) this._syncControls();
      this._persist();
    }
    if (this.active && !this.destroyed) {
      this._renderSolveData();
      this._syncVisual(performance.now());
    } else if (this._timerDecimals() !== prevDecimals) {
      this._renderSolveData();
    }
  }

  _applyCubeAppearance() {
    const ap = this._cubeAppearance;
    for (const view of [this.previewCube, this.expandedCube]) {
      try { view?.applyCubeCustomization?.(ap, ap.accentColor); } catch { /* ignore */ }
    }
  }

  _timerDecimals() {
    return this.customization?.timer?.precision === 3 ? 3 : 2;
  }

  _isNewPersonalBest(timeMs, penalty) {
    if (penalty === 'DNF') return false;
    const effective = Number(timeMs) + (penalty === '+2' ? 2000 : 0);
    if (!Number.isFinite(effective)) return false;
    let best = null;
    const session = this._activeSession();
    for (const solve of session.solves) {
      const value = solveEffectiveMs(solve);
      if (value === null) continue;
      if (best === null || value < best) best = value;
    }
    return best !== null && effective < best;
  }

  /** Update the hold delay from outside (Settings > Timer). */
  setHoldDelayMs(raw) {
    if (!this.hydrated) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const delay = Math.min(MAX_HOLD_DELAY_MS, Math.max(MIN_HOLD_DELAY_MS, Math.round(value)));
    this.store.settings.holdDelayMs = delay;
    this.engine.configure({ holdDelayMs: delay });
    if (!this.destroyed) this._syncControls();
    this._persist();
  }

  /** Read the WCA inspection toggle (shared with the Trainer). */
  getInspection() {
    return Boolean(this.store.settings.inspection);
  }

  /** Change the WCA inspection toggle from outside (Settings or the Trainer). */
  setInspection(on) {
    const next = Boolean(on);
    const changed = this.store.settings.inspection !== next;
    if (changed) {
      if (!next && this.engine.state !== S.IDLE && this.engine.state !== S.STOPPED) this._cancelTimer();
      this.store.settings.inspection = next;
      this.engine.configure({ inspection: next });
      if (!this.destroyed) this._syncVisual(performance.now());
      if (this.hydrated) this._persist();
    }
    this.onInspectionChange?.(next);
    return next;
  }

  /** Read the inspection warning toggle from timer settings. */
  getAudioAlerts() {
    if (this._pendingAudioAlerts !== null && this._pendingAudioAlerts !== undefined) return Boolean(this._pendingAudioAlerts);
    return Boolean(this.store.settings.audioAlerts);
  }

  /** Toggle inspection warning beeps (Settings > Audio and the Timer popover). */
  setAudioAlerts(on) {
    const next = Boolean(on);
    this._pendingAudioAlerts = null;
    if (!this.store.settings.audioAlerts && next) this.audio.unlock();
    this.store.settings.audioAlerts = next;
    if (!this.destroyed) this._syncControls();
    if (this.hydrated) this._persist();
  }

  /** Play one of the timer sounds for the Audio tab test buttons. */
  testAudio(kind) {
    this.audio.setVolume(this.customization.audio.volume);
    this.audio.unlock();
    return this.audio.test(kind);
  }

  /** Wait for hydration and every queued/debounced timer save. */
  async flush() {
    if (this._loadPromise) {
      try { await this._loadPromise; } catch { /* load handles its own errors */ }
    }
    if (this._persistDelay) {
      clearTimeout(this._persistDelay);
      this._persistDelay = 0;
      this._persist();
    }
    try { await this._saveChain; } catch { /* handled in _persist */ }
    try { await flushTimerStore(); } catch { /* ignore */ }
    return true;
  }

  // --------------------------------------------------------------- hydration
  async _hydrate() {
    let loaded;
    try {
      loaded = await loadTimerStore();
    } catch (err) {
      console.warn('Timer data could not be loaded:', err);
      loaded = emptyTimerStore();
    }
    if (this.destroyed) return;
    this.store = sanitizeTimerStore(loaded);
    if (this._pendingAudioAlerts !== null && this._pendingAudioAlerts !== undefined) {
      this.store.settings.audioAlerts = Boolean(this._pendingAudioAlerts);
      this._pendingAudioAlerts = null;
    }
    this.hydrated = true;
    // Reconcile the timer store's hold delay with the saved customization.
    // An older timer.json value wins only when customization is still default.
    const custDelay = this.customization.timer.holdDelayMs;
    if (custDelay !== DEFAULT_HOLD_DELAY_MS) {
      if (this.store.settings.holdDelayMs !== custDelay) {
        this.store.settings.holdDelayMs = custDelay;
        this._persist();
      }
    } else if (this.store.settings.holdDelayMs !== DEFAULT_HOLD_DELAY_MS) {
      this.onHoldDelayChange?.(this.store.settings.holdDelayMs);
    }
    this.engine.configure({
      inspection: this.store.settings.inspection,
      holdDelayMs: this.store.settings.holdDelayMs,
    });
    this.onInspectionChange?.(Boolean(this.store.settings.inspection));
    this._renderAll();
    if (!timerStoreHydrated()) {
      this._saveErrorShown = true;
      this._setStatus('Timer data could not be loaded; changes may not be saved.', 'warn', 0);
    }
  }

  // ------------------------------------------------------------- persistence
  _showSaveResult(res) {
    if (res && res.ok !== false) {
      if (this._saveErrorShown) {
        this._saveErrorShown = false;
        if (this.statusEl.dataset.kind === 'warn') this._setStatus('', 'info', 0);
      }
      return;
    }
    this._saveErrorShown = true;
    const detail = res && res.error ? `: ${res.error}` : '.';
    this._setStatus(`Timer data could not be saved${detail}`, 'warn', 0);
  }

  _persist() {
    clearTimeout(this._persistDelay);
    this._persistDelay = 0;
    if (!this.hydrated) return Promise.resolve({ ok: false, error: 'Timer data is still loading.' });
    const job = saveTimerStore(this.store).then((res) => {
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

  _schedulePersist(delay = 350) {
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

  // ------------------------------------------------------------------ store
  _activeSession() {
    const sessions = this.store.sessions;
    const found = sessions.find((s) => s.id === this.store.activeSessionId);
    if (found) return found;
    this.store.activeSessionId = sessions[0].id;
    return sessions[0];
  }

  _findSolve(solveId) {
    const session = this._activeSession();
    const index = session.solves.findIndex((s) => s.id === solveId);
    if (index < 0) return null;
    return { session, index, solve: session.solves[index], number: index + 1 };
  }

  _addSolve({ timeMs, penalty = 'none', scramble = '', comment = '' }) {
    const session = this._activeSession();
    const ms = Number.isFinite(Number(timeMs)) ? Math.min(MAX_TIME_MS, Math.max(0, Math.round(Number(timeMs)))) : 0;
    const solve = {
      id: makeId('solve'),
      timeMs: ms,
      penalty: penaltyFromButton(penalty),
      scramble: String(scramble ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
      timestamp: Date.now(),
      comment: String(comment ?? '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_COMMENT_LENGTH),
    };
    if (session.solves.length >= MAX_SOLVES_PER_SESSION) session.solves.shift();
    session.solves.push(solve);
    return solve;
  }

  _pushUndo(entry) {
    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  // -------------------------------------------------------------- scrambling
  _setScrambleUi() {
    const has = Boolean(this.currentScramble);
    if (this._scrambleBusy && !has) {
      this.scrambleEl.textContent = 'Generating scramble…';
      this.scrambleEl.classList.add('is-empty');
    } else {
      this.scrambleEl.textContent = has ? this.currentScramble : 'No scramble yet';
      this.scrambleEl.classList.toggle('is-empty', !has);
    }
    this.copyBtn.disabled = !has;
    this.newBtn.disabled = this._scrambleBusy;
    this.newBtn.textContent = this._scrambleBusy ? 'Generating…' : 'New scramble';
    this.prevBtn.disabled = this._scrambleBusy || this.scramblePos <= 0;
    this._applyPreviewFacelets();
    if (this.expandEl && !this.expandEl.hidden) {
      const textEl = this.expandEl.querySelector('[data-expand-scramble]');
      if (textEl) textEl.textContent = has ? this.currentScramble : 'No scramble';
    }
  }

  async _newScramble() {
    if (this._scrambleBusy) return;
    this._scrambleBusy = true;
    const seq = ++this._scrambleSeq;
    this._setScrambleUi();
    // Occasionally bring back an old Timer scramble (two weeks or older) once
    // enough history exists. It is swapped in silently; the Déjà vu card
    // appears after the solve. A miss keeps the normal WCA generator path.
    // The Timer > Scrambles preference can turn this off completely.
    const rematch = this.preferences.dejaVuScrambles
      ? maybeDejaVuScramble(this.store, Date.now(), Math.random, {
        cooldownRemaining: this._dejaVuCooldown,
        exclude: this._recentDejaVuKeys,
      })
      : null;
    if (this.preferences.dejaVuScrambles && this._dejaVuCooldown > 0) this._dejaVuCooldown--;
    let text = '';
    if (rematch) {
      text = rematch.scramble;
    } else if (typeof this.generateScramble === 'function') {
      try {
        text = String((await this.generateScramble()) || '').trim();
      } catch (err) {
        console.warn('Timer scramble generation failed, using a local scramble:', err);
        text = '';
      }
    }
    if (this.destroyed || seq !== this._scrambleSeq) return;
    this._scrambleBusy = false;
    let rematchMeta = null;
    if (rematch) {
      const key = normalizeScramble(rematch.scramble);
      text = key;
      rematchMeta = {
        key,
        scramble: key,
        firstAttempt: { ...rematch.firstAttempt },
        consumed: false,
      };
      this._dejaVuCooldown = DEJA_VU_COOLDOWN_SCRAMBLES;
      this._recentDejaVuKeys.push(key);
      if (this._recentDejaVuKeys.length > DEJA_VU_COOLDOWN_SCRAMBLES) this._recentDejaVuKeys.shift();
    } else {
      text = String(text || generateScramble(20)).replace(/\s+/g, ' ').trim();
      if (!text) text = generateScramble(20);
    }
    this.scrambles = this.scrambles.slice(0, this.scramblePos + 1);
    this.scrambleRematches = this.scrambleRematches.slice(0, this.scramblePos + 1);
    this.scrambles.push(text);
    this.scrambleRematches.push(rematchMeta);
    this.scramblePos = this.scrambles.length - 1;
    this.currentScramble = text;
    this.currentRematch = rematchMeta;
    this._setScrambleUi();
  }

  _previousScramble() {
    if (this._scrambleBusy || this.scramblePos <= 0) return;
    this.scramblePos--;
    this.currentScramble = this.scrambles[this.scramblePos] || '';
    this.currentRematch = this.scrambleRematches[this.scramblePos] || null;
    this._setScrambleUi();
  }

  async _copyScramble() {
    const text = String(this.currentScramble || '').trim();
    if (!text) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      ta.remove();
    }
    if (!copied) {
      this._setStatus('Could not copy the scramble.', 'warn', 1800);
      return;
    }
    this.copyBtn.textContent = 'Copied';
    this.copyBtn.classList.add('is-copied');
    clearTimeout(this._copyTimer);
    this._copyTimer = setTimeout(() => {
      this._copyTimer = 0;
      if (this.destroyed) return;
      this.copyBtn.textContent = 'Copy';
      this.copyBtn.classList.remove('is-copied');
    }, 1300);
  }

  // ------------------------------------------------------------ 3D previews
  _applyPreviewFacelets() {
    // CubeView.setFacelets expects a 54-character facelet string.
    const facelets = scrambleFacelets(this.currentScramble).join('');
    try { this.previewCube?.setFacelets(facelets, []); } catch { /* ignore */ }
    try { this.expandedCube?.setFacelets(facelets, []); } catch { /* ignore */ }
  }

  _ensurePreview() {
    if (this.previewCube || this.previewFailed) return;
    try {
      this.previewCube = new CubeView(this.previewMount, {
        cubeStyle: this.preferences.cubeStyle,
        palette: this._cubeAppearance.palette,
        finish: this._cubeAppearance.finish,
        highlight: this._cubeAppearance.highlight,
        accentColor: this._cubeAppearance.accentColor,
        interactive: false,
        active: true,
        idleMotion: 'none',
        zoom: 1.45,
        fov: 34,
      });
      this.previewCube.setFacelets(scrambleFacelets(this.currentScramble).join(''), []);
      const canvas = this.previewCube.renderer?.domElement;
      canvas?.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.previewFailed = true;
        try { this.previewCube?.dispose(); } catch { /* ignore */ }
        this.previewCube = null;
        this.previewMount.innerHTML = '<div class="timer-preview-fallback">Preview unavailable</div>';
      }, { once: true });
    } catch (err) {
      console.warn('Timer cube preview unavailable:', err);
      this.previewFailed = true;
      this.previewCube = null;
      this.previewMount.innerHTML = '<div class="timer-preview-fallback">Preview unavailable</div>';
    }
  }

  _openExpandedPreview() {
    if (!this.expandEl) return;
    clearTimeout(this._expandCloseTimer);
    this._expandCloseTimer = 0;
    this.expandEl.classList.remove('is-closing');
    this._disposeExpandedCube();
    this._renderExpandedPreview({ entering: !prefersReducedMotion() });
    this.expandEl.hidden = false;
    const mount = this.expandEl.querySelector('[data-expand-mount]');
    if (!mount) return;
    try {
      this.expandedCube = new CubeView(mount, {
        cubeStyle: this.preferences.cubeStyle,
        palette: this._cubeAppearance.palette,
        finish: this._cubeAppearance.finish,
        highlight: this._cubeAppearance.highlight,
        accentColor: this._cubeAppearance.accentColor,
        interactive: true,
        active: true,
        idleMotion: 'none',
        onOrbit: () => this.tooltips?.hideNow?.(),
        zoom: 1.35,
        fov: 34,
      });
      this.expandedCube.setFacelets(scrambleFacelets(this.currentScramble).join(''), []);
      // Only expose Reset once the interactive cube actually exists, so the
      // fallback view never shows a dead camera control.
      const resetBtn = this.expandEl.querySelector('[data-expand-reset]');
      if (resetBtn) resetBtn.hidden = false;
    } catch (err) {
      console.warn('Timer expanded preview unavailable:', err);
      this.expandedCube = null;
      mount.innerHTML = '<div class="timer-expand-fallback">3D preview unavailable (WebGL could not start).</div>';
    }
    const card = this.expandEl.querySelector('.timer-expand-card');
    if (card && typeof card.focus === 'function') card.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (this.destroyed || !this.expandedCube) return;
      try { this.expandedCube.resize(); } catch { /* ignore */ }
    });
  }

  _renderExpandedPreview({ entering = false } = {}) {
    const opening = entering ? ' is-opening' : '';
    this.expandEl.innerHTML = `<div class="timer-modal-backdrop${opening}" data-expand-backdrop>
      <div class="timer-modal-card timer-expand-card${opening}" role="dialog" aria-modal="true" aria-label="Cube preview" tabindex="-1">
        <div class="timer-expand-head">
          <div class="timer-expand-copy">
            <div class="timer-modal-eyebrow">Scramble preview</div>
            <div class="timer-expand-scramble" data-expand-scramble>${escapeHtml(this.currentScramble || 'No scramble')}</div>
          </div>
          <button class="timer-modal-close timer-expand-close" data-expand-close type="button" aria-label="Close cube preview">×</button>
        </div>
        <div class="timer-expand-mount" data-expand-mount>
          <button class="timer-cube-overlay-btn timer-expand-reset" data-expand-reset type="button" aria-label="Reset camera view" data-tooltip="Reset camera view" data-tooltip-placement="bottom" hidden>${RESET_VIEW_ICON}</button>
        </div>
        <div class="timer-expand-hint">Drag to orbit · Scroll to zoom · Double-click to reset</div>
      </div>
    </div>`;
  }

  _disposeExpandedCube() {
    if (!this.expandedCube) return;
    const cube = this.expandedCube;
    this.expandedCube = null;
    try { cube.setActive(false); } catch { /* ignore */ }
    try { cube.dispose(); } catch { /* ignore */ }
  }

  _closeExpandedPreview(immediate = false) {
    if (!this.expandEl || this.expandEl.hidden) return;
    if (this.expandEl.classList.contains('is-closing')) return;
    const backdrop = this.expandEl.querySelector('.timer-modal-backdrop');
    const card = this.expandEl.querySelector('.timer-modal-card');
    const finish = () => {
      this._expandCloseTimer = 0;
      this._disposeExpandedCube();
      if (!this.expandEl) return;
      this.expandEl.hidden = true;
      this.expandEl.innerHTML = '';
      this.expandEl.classList.remove('is-closing');
    };
    clearTimeout(this._expandCloseTimer);
    this._expandCloseTimer = 0;
    if (immediate || prefersReducedMotion() || !backdrop || !card) {
      finish();
      return;
    }
    try { this.expandedCube?.setActive(false); } catch { /* ignore */ }
    this.expandEl.classList.add('is-closing');
    backdrop.classList.remove('is-opening');
    backdrop.classList.add('is-closing');
    card.classList.remove('is-opening');
    card.classList.add('is-closing');
    this._expandCloseTimer = setTimeout(finish, 140);
  }

  // ----------------------------------------------------------------- timer
  _isOverlayOpen() {
    const help = document.getElementById('help-modal');
    return Boolean(
      (help && !help.hidden)
      || (this.dejaVuCard && this.dejaVuCard.isOpen)
      || (this.detailModal && this.detailModal.isOpen)
      || (this.allSolvesEl && !this.allSolvesEl.hidden && !this.allSolvesEl.classList.contains('is-closing'))
      || (this.expandEl && !this.expandEl.hidden && !this.expandEl.classList.contains('is-closing')),
    );
  }

  _closeTopOverlay() {
    if (this.dejaVuCard?.isOpen) {
      this._closeDejaVuCard();
      return;
    }
    if (this.detailModal?.isOpen) {
      this._closeSolveDetail();
      return;
    }
    if (this.allSolvesEl && !this.allSolvesEl.hidden && !this.allSolvesEl.classList.contains('is-closing')) {
      this._closeAllSolves();
      return;
    }
    if (this.expandEl && !this.expandEl.hidden && !this.expandEl.classList.contains('is-closing')) {
      this._closeExpandedPreview();
    }
  }

  _closeAllOverlays(immediate = false) {
    if (this.dejaVuCard?.isOpen || (immediate && this.dejaVuHost?.firstElementChild)) {
      this._closeDejaVuCard(immediate);
    }
    if (this.detailModal?.isOpen || this.detailSolve
      || (immediate && this.detailModal?.host?.firstElementChild)) {
      this._closeSolveDetail(immediate);
    }
    this._closeAllSolves(immediate);
  }

  _shouldAnimate() {
    if (!this.active || this.destroyed) return false;
    const state = this.engine.state;
    if (state === S.INSPECTING || state === S.HOLDING || state === S.READY) return true;
    return state === S.RUNNING && !this.store.settings.hideTime;
  }

  _scheduleFrame() {
    if (this._raf || !this._shouldAnimate()) return;
    this._raf = requestAnimationFrame(this._frame);
  }

  _frame() {
    this._raf = 0;
    if (!this.active || this.destroyed) return;
    const t = performance.now();
    const prev = this.engine.state;
    const next = this.engine.tick(t);
    if (next !== prev) this._afterStateChange(prev, next, t);

    const info = this.engine.inspectionInfo(t);
    if (info) {
      if (info.elapsedMs >= 8000 && !this._warned8) {
        this._warned8 = true;
        if (this.store.settings.audioAlerts) this.audio.warn(8);
      }
      if (info.elapsedMs >= 12000 && !this._warned12) {
        this._warned12 = true;
        if (this.store.settings.audioAlerts) this.audio.warn(12);
      }
    }
    this._renderClock(t);
    if (this._shouldAnimate()) this._scheduleFrame();
  }

  _hintForState(state) {
    switch (state) {
      case S.INSPECTING: return 'Inspection · hold Space or pointer to start · Esc to cancel';
      case S.HOLDING: return 'Keep holding…';
      case S.READY: return 'Release to start';
      case S.RUNNING: return 'Press any key to stop · Esc to cancel';
      default: return this.store.settings.inspection ? 'Space starts inspection' : 'Hold Space to start';
    }
  }

  _syncVisual(now = performance.now()) {
    const state = this.engine.state;
    const running = state === S.RUNNING;
    this.shellEl.classList.toggle('is-running', running);
    this.shellEl.classList.toggle('is-inspecting', state === S.INSPECTING);
    this.shellEl.classList.toggle('is-holding', state === S.HOLDING);
    this.shellEl.classList.toggle('is-ready', state === S.READY);
    const zenEnabled = Boolean(this.customization?.timer?.zenMode);
    this.shellEl.classList.toggle('is-zen', zenEnabled);
    document.body.classList.toggle('timer-zen-running', Boolean(zenEnabled && running && this.active));
    for (const region of this.fadeRegions) {
      if (!region) continue;
      region.inert = running;
    }
    const hint = this._hintForState(state);
    if (hint !== this._lastHint) {
      this.hintEl.textContent = hint;
      this._lastHint = hint;
    }
    this._syncControls();
    this._renderClock(now);
  }

  _renderClock(now = performance.now()) {
    const state = this.engine.state;
    const decimals = this._timerDecimals();
    let text = formatTime(0, decimals);
    let clockClass = 'timer-clock';
    let penalty = 'none';
    let inspected = false;
    let elapsed = 0;

    if (state === S.RUNNING) {
      if (this.store.settings.hideTime) {
        text = 'Solving…';
        clockClass += ' is-hidden-time';
      } else {
        text = formatTime(this.engine.elapsed(now), decimals);
      }
    } else if (state === S.INSPECTING || ((state === S.HOLDING || state === S.READY) && this.engine.inspectionStart !== null)) {
      const info = this.engine.inspectionInfo(now);
      if (info) {
        text = info.clock;
        penalty = info.penalty;
        inspected = true;
        elapsed = info.elapsedMs;
      }
    } else if (state === S.IDLE || state === S.STOPPED) {
      const found = this.lastShownSolveId ? this._findSolve(this.lastShownSolveId) : null;
      if (found) {
        text = formatSolveResult(found.solve, decimals);
        penalty = found.solve.penalty;
      }
    }

    if (inspected) {
      if (state === S.INSPECTING) {
        clockClass += ' is-inspecting';
        if (penalty === '+2') clockClass += ' is-plus2';
        else if (penalty === 'DNF') clockClass += ' is-dnf';
        else if (elapsed >= 12000) clockClass += ' is-warning';
      }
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

  _syncHoldOptions() {
    const delay = this.store.settings.holdDelayMs;
    const opts = Array.from(new Set([...HOLD_DELAY_OPTIONS, delay])).sort((a, b) => a - b);
    const sig = opts.join(',');
    if (sig !== this._holdOptionsSig) {
      this._holdOptionsSig = sig;
      this.holdSelect.innerHTML = opts.map((ms) => `<option value="${ms}">${ms} ms</option>`).join('');
    }
    this.holdSelect.value = String(delay);
  }

  _syncControls() {
    const state = this.engine.state;
    const active = state !== S.IDLE && state !== S.STOPPED;
    const hydrated = this.hydrated;
    const settings = this.store.settings;

    for (const [key, btn] of this.toggleBtns) {
      if (!btn) continue;
      const on = Boolean(settings[key]);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
      btn.disabled = !hydrated;
    }
    this._syncHoldOptions();
    this.holdSelect.disabled = !hydrated || state === S.RUNNING;

    if (this.gearBtn) {
      this.gearBtn.disabled = !hydrated;
      if (!hydrated || active) this._closeTimerSettings();
      else this.gearBtn.setAttribute('aria-expanded', this.settingsOpen ? 'true' : 'false');
    }

    if (this.manualBtn) {
      this.manualBtn.disabled = !hydrated || active;
      this.manualBtn.classList.toggle('is-active', this.manualOpen);
      this.manualBtn.setAttribute('aria-expanded', this.manualOpen ? 'true' : 'false');
    }

    const session = this._activeSession();
    const newest = session.solves[session.solves.length - 1] || null;
    // Penalty / delete actions only make sense once the session has a solve;
    // hide them (and their separator) entirely on a fresh empty session.
    const hasSolve = Boolean(newest);
    const plusOn = Boolean(newest && newest.penalty === '+2');
    const dnfOn = Boolean(newest && newest.penalty === 'DNF');
    const newestLabel = newest
      ? `Delete #${session.solves.length} (${formatSolveResult(newest, this._timerDecimals())})`
      : 'Delete the latest solve';
    this.deleteSolveBtn.dataset.tooltip = newestLabel;
    this.deleteSolveBtn.setAttribute('aria-label', newestLabel);
    if (this.solveSep) this.solveSep.hidden = !hasSolve;
    this.plusBtn.hidden = !hasSolve;
    this.dnfBtn.hidden = !hasSolve;
    this.deleteSolveBtn.hidden = !hasSolve;
    const solveDisabled = !hydrated || active || !newest;
    this.plusBtn.disabled = solveDisabled;
    this.dnfBtn.disabled = solveDisabled;
    this.deleteSolveBtn.disabled = solveDisabled;
    this.plusBtn.classList.toggle('is-active', plusOn);
    this.plusBtn.setAttribute('aria-pressed', plusOn ? 'true' : 'false');
    this.dnfBtn.classList.toggle('is-active', dnfOn);
    this.dnfBtn.setAttribute('aria-pressed', dnfOn ? 'true' : 'false');
  }

  _afterStateChange(prev, next, now) {
    this._syncVisual(now);
    if (this._shouldAnimate()) this._scheduleFrame();
    else if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  _pressStart(source) {
    if (!this.active || !this.hydrated || this.destroyed) return false;
    if (this._isOverlayOpen()) return false;
    const prev = this.engine.state;
    if (prev === S.HOLDING || prev === S.READY || prev === S.RUNNING) return false;
    if (this.manualOpen) this._closeManual();
    const now = performance.now();
    const next = this.engine.press(now);
    if (next === prev) return false;
    if (next === S.INSPECTING) {
      this._warned8 = false;
      this._warned12 = false;
    }
    // Paint the state change first; creating/resuming AudioContext can take a
    // frame on the first press and must never sit in front of the clock UI.
    this._afterStateChange(prev, next, now);
    if (this.store.settings.audioAlerts) {
      const audio = this.audio;
      setTimeout(() => { try { audio.unlock(); } catch { /* ignore */ } }, 0);
    }
    return true;
  }

  _releaseHold() {
    const prev = this.engine.state;
    if (prev !== S.HOLDING && prev !== S.READY) return;
    const now = performance.now();
    const res = this.engine.release(now);
    const next = this.engine.state;
    this._keyHolding = false;
    this._pointerHolding = false;
    if (res && res.started) {
      this._afterStateChange(prev, next, now);
      if (this.store.settings.audioAlerts && this.customization.audio.click) {
        const audio = this.audio;
        setTimeout(() => { try { audio.click(); } catch { /* ignore */ } }, 0);
      }
    } else if (next !== prev) this._afterStateChange(prev, next, now);
  }

  _stopRun() {
    if (this.engine.state !== S.RUNNING) return;
    const now = performance.now();
    const prev = this.engine.state;
    const result = this.engine.stop(now);
    if (!result) return;
    this._keyHolding = false;
    this._pointerHolding = false;
    const solved = captureSolvedScramble(this.currentScramble, this.currentRematch);
    const isPb = this._isNewPersonalBest(result.timeMs, result.penalty);
    const solve = this._addSolve({
      timeMs: result.timeMs,
      penalty: result.penalty,
      scramble: solved.scramble,
      comment: '',
    });
    if (isPb && this.store.settings.audioAlerts && this.customization.audio.pbChime) this.audio.pbChime();
    this.lastShownSolveId = solve.id;
    this._afterStateChange(prev, this.engine.state, now);
    this._renderSolveData();
    this._persist();
    // Open the Déjà vu card from the captured rematch before loading the next
    // scramble underneath it, so the card always shows the solved scramble.
    this._maybeShowDejaVuCard(solve, solved);
    this._maybeAutoNewScramble();
  }

  _cancelTimer() {
    const prev = this.engine.state;
    if (prev === S.IDLE) return;
    this.engine.cancel();
    this._keyHolding = false;
    this._pointerHolding = false;
    this._afterStateChange(prev, this.engine.state, performance.now());
  }

  // ----------------------------------------------------------- pointer/keys
  _handleStagePointerDown(e) {
    if (this._isOverlayOpen()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!this.active || !this.hydrated || this.destroyed) return;
    // Keep keyboard focus from staying on a select/button while the user is
    // timing with the pointer, otherwise the next keydown would target it.
    const activeEl = document.activeElement;
    if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') {
      activeEl.blur();
    }
    if (this.engine.state === S.RUNNING) {
      this._stopRun();
      return;
    }
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) return;
    const started = this._pressStart('pointer');
    if (started && this.engine.state === S.HOLDING) this._pointerHolding = true;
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

  _cancelHoldOnly() {
    const prev = this.engine.state;
    if (prev !== S.HOLDING && prev !== S.READY) return;
    this.engine.cancelHold();
    this._keyHolding = false;
    this._pointerHolding = false;
    this._afterStateChange(prev, this.engine.state, performance.now());
  }

  /** Drop a held press/hold without touching a running solve. */
  cancelHeldInput() {
    this._keyHolding = false;
    this._pointerHolding = false;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) this._cancelHoldOnly();
  }

  _handleWindowBlur() {
    this._keyHolding = false;
    this._pointerHolding = false;
    if (!this.active) return;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) this._cancelHoldOnly();
  }

  _handleKeyDown(e) {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'timer') return;

    if (this._isOverlayOpen()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this._closeTopOverlay();
      }
      return;
    }

    const key = typeof e.key === 'string' ? e.key : '';
    const lower = key.toLowerCase();

    if (this.settingsOpen && key === 'Escape') {
      e.preventDefault();
      this._closeTimerSettings();
      return;
    }

    if (key === 'Escape') {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (this.engine.state !== S.IDLE && this.engine.state !== S.STOPPED) {
        e.preventDefault();
        this._cancelTimer();
      }
      return;
    }

    // While running, any non-modifier key stops the solve immediately - even
    // if focus happened to remain on an input/select from before the start.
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
      // Keyboard-focused buttons/links keep native Space activation.
      if (!this._keyHolding && isButtonLikeTarget(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      const started = this._pressStart('keyboard');
      if (started) this._keyHolding = true;
    }
  }

  _handleKeyUp(e) {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'timer') return;
    if (e.key !== ' ' && e.code !== 'Space') return;
    if (!this._keyHolding) return;
    this._keyHolding = false;
    if (this._isOverlayOpen()) return;
    if (this.engine.state === S.HOLDING || this.engine.state === S.READY) {
      e.preventDefault();
      this._releaseHold();
    }
  }

  // ------------------------------------------------------------ manual entry
  _toggleManual(force) {
    const open = force === undefined ? !this.manualOpen : Boolean(force);
    if (open && !this.hydrated) return;
    this.manualOpen = open;
    this.manualForm.hidden = !open;
    this.manualBtn.classList.toggle('is-active', open);
    this.manualBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.manualError.textContent = '';
    this.manualInput.removeAttribute('aria-invalid');
    if (open) {
      this.manualInput.focus({ preventScroll: true });
      try { this.manualInput.select(); } catch { /* ignore */ }
    } else {
      this.manualInput.value = '';
      if (document.activeElement === this.manualInput) this.manualInput.blur();
    }
  }

  _closeManual() {
    if (this.manualOpen) this._toggleManual(false);
  }

  _submitManual(e) {
    e.preventDefault();
    if (!this.hydrated) return;
    const raw = this.manualInput.value;
    const ms = parseManualTime(raw);
    if (ms === null) {
      this.manualError.textContent = 'Enter seconds like 12.34 or minutes like 1:05.21.';
      this.manualInput.setAttribute('aria-invalid', 'true');
      return;
    }
    this.manualError.textContent = '';
    this.manualInput.removeAttribute('aria-invalid');
    if (this.engine.state === S.STOPPED || this.engine.state === S.IDLE) {
      // Manual entry is only available between solves; keep the engine base
      // state untouched so the next Space press behaves normally.
    }
    const solved = captureSolvedScramble(this.currentScramble, this.currentRematch);
    const solve = this._addSolve({
      timeMs: ms,
      penalty: 'none',
      scramble: solved.scramble,
      comment: '',
    });
    this.lastShownSolveId = solve.id;
    this.manualInput.value = '';
    this._renderSolveData();
    this._renderClock(performance.now());
    this._persist();
    this._setStatus('Added manual solve', 'info', 1600);
    const cardShown = this._maybeShowDejaVuCard(solve, solved);
    this._maybeAutoNewScramble();
    if (!cardShown) this.manualInput.focus({ preventScroll: true });
  }

  /** After a saved solve, load the prefetched next scramble right away. */
  _maybeAutoNewScramble() {
    if (!shouldAutoAdvanceScramble({
      autoNewScramble: this.preferences?.autoNewScramble,
      busy: this._scrambleBusy,
      destroyed: this.destroyed,
    })) return false;
    this._newScramble();
    return true;
  }

  // ------------------------------------------------------------- settings UI
  _toggleTimerSettings(force) {
    const open = force === undefined ? !this.settingsOpen : Boolean(force);
    if (open && (!this.hydrated || !this.settingsPop)) return;
    this.settingsOpen = open && Boolean(this.settingsPop);
    if (this.settingsPop) this.settingsPop.hidden = !this.settingsOpen;
    if (this.gearBtn) {
      this.gearBtn.setAttribute('aria-expanded', this.settingsOpen ? 'true' : 'false');
      this.gearBtn.classList.toggle('is-active', this.settingsOpen);
    }
  }

  _closeTimerSettings() {
    if (!this.settingsOpen) return;
    this._toggleTimerSettings(false);
  }

  _toggleSetting(key) {
    if (!this.hydrated) return;
    if (!(key in this.store.settings)) return;
    const next = !this.store.settings[key];
    if (key === 'inspection') {
      if (!next && this.engine.state !== S.IDLE && this.engine.state !== S.STOPPED) this._cancelTimer();
      this.store.settings.inspection = next;
      this.engine.configure({ inspection: next });
      this.onInspectionChange?.(next);
    } else {
      this.store.settings[key] = next;
    }
    this._syncVisual(performance.now());
    this._persist();
  }

  _setHoldDelay(raw) {
    if (!this.hydrated) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const delay = Math.min(MAX_HOLD_DELAY_MS, Math.max(MIN_HOLD_DELAY_MS, Math.round(value)));
    this.store.settings.holdDelayMs = delay;
    this.engine.configure({ holdDelayMs: delay });
    this._syncControls();
    this._persist();
    this.onHoldDelayChange?.(delay);
  }

  // ------------------------------------------------------------- solve data
  _renderAll() {
    this._syncVisual(performance.now());
    this._setScrambleUi();
    this._renderSolveData();
  }

  _renderSolveData({ skipDetail = false } = {}) {
    const active = this._activeSession();
    const decimals = this._timerDecimals();
    this.statsPanel.update(active.solves, decimals);
    this.trendPanel.update(active.solves, decimals);
    this.history.update(active.solves, decimals);
    this.sessionControls.update(this.store.sessions, active.id);
    if (!skipDetail) this._refreshDetailModal();
    this._refreshAllSolvesList();
    this._renderClock(performance.now());
    this._syncControls();
  }

  _afterSolveMutation() {
    this._renderSolveData();
    this._persist();
  }

  _applySolveAction(action) {
    if (!this.hydrated) return;
    const active = this._activeSession();
    const newest = active.solves[active.solves.length - 1];
    if (!newest) return;
    if (action === 'delete') {
      this._deleteSolve(newest.id);
      return;
    }
    if (action === '+2' || action === 'DNF') {
      const next = newest.penalty === action ? 'none' : action;
      this._changeSolvePenalty(newest.id, next);
    }
  }

  _changeSolvePenalty(solveId, penalty) {
    if (!this.hydrated) return;
    const found = this._findSolve(solveId);
    if (!found) return;
    const next = penaltyFromButton(penalty);
    if (found.solve.penalty === next) return;
    this._pushUndo({
      type: 'penalty',
      sessionId: found.session.id,
      solveId,
      prevPenalty: found.solve.penalty,
      number: found.number,
    });
    found.solve.penalty = next;
    this._afterSolveMutation();
  }

  _setSolveComment(solveId, text) {
    if (!this.hydrated) return;
    const found = this._findSolve(solveId);
    if (!found) return;
    const clean = String(text ?? '').replace(/\r\n?/g, '\n').slice(0, MAX_COMMENT_LENGTH);
    if (found.solve.comment === clean) return;
    found.solve.comment = clean;
    this._renderSolveData({ skipDetail: true });
    this._schedulePersist();
  }

  _deleteSolve(solveId) {
    if (!this.hydrated) return;
    const found = this._findSolve(solveId);
    if (!found) return;
    const wasShown = this.lastShownSolveId === solveId;
    this._pushUndo({
      type: 'delete',
      sessionId: found.session.id,
      index: found.index,
      solve: { ...found.solve },
      wasShown,
      number: found.number,
    });
    found.session.solves.splice(found.index, 1);
    if (wasShown) this.lastShownSolveId = null;
    if (this.detailSolve && this.detailSolve.solveId === solveId) this._closeSolveDetail();
    this._afterSolveMutation();
    this._setStatus(`Deleted solve #${found.number} · Ctrl+Z to undo`, 'info', 2600);
  }

  _undo() {
    let sawEntry = false;
    while (this.undoStack.length) {
      const entry = this.undoStack.pop();
      const session = this.store.sessions.find((s) => s.id === entry.sessionId);
      if (!session) continue;
      if (entry.type === 'penalty') {
        sawEntry = true;
        const solve = session.solves.find((s) => s.id === entry.solveId);
        if (!solve) continue;
        solve.penalty = entry.prevPenalty;
        this._afterSolveMutation();
        this._setStatus(`Undid penalty on solve #${entry.number}`, 'info', 2200);
        return true;
      }
      if (entry.type === 'delete') {
        sawEntry = true;
        if (session.solves.some((s) => s.id === entry.solve.id)) continue;
        const at = Math.min(Math.max(0, entry.index), session.solves.length);
        session.solves.splice(at, 0, { ...entry.solve });
        if (entry.wasShown && this.store.activeSessionId === session.id) this.lastShownSolveId = entry.solve.id;
        this._afterSolveMutation();
        this._setStatus(`Restored solve #${at + 1}`, 'info', 2200);
        return true;
      }
    }
    this._setStatus(sawEntry ? 'Nothing to undo' : 'Nothing to undo', 'info', 1500);
    return false;
  }

  // -------------------------------------------------------------- overlays
  _openSolveDetail(solveId) {
    const found = this._findSolve(solveId);
    if (!found) return;
    this.detailSolve = { solveId, number: found.number };
    this.detailModal.decimals = this._timerDecimals();
    this.detailModal.open(found.solve, found.number);
  }

  _closeSolveDetail(immediate = false) {
    if (!this.detailModal) return;
    if (!immediate && !this.detailModal.isOpen && !this.detailSolve) return;
    this.detailModal.close(immediate);
    this.detailSolve = null;
    if (this._persistDelay) this._persist();
  }

  _refreshDetailModal() {
    if (!this.detailSolve || !this.detailModal?.isOpen) return;
    const found = this._findSolve(this.detailSolve.solveId);
    if (!found) {
      this._closeSolveDetail();
      return;
    }
    this.detailSolve.number = found.number;
    this.detailModal.updateSolve(
      found.solve,
      found.number,
      this._timerDecimals(),
    );
  }

  _openInSolver(scramble) {
    const text = String(scramble ?? '').trim();
    if (!text || !this.onOpenInSolver) return;
    this._closeAllOverlays();
    this._closeExpandedPreview();
    this.onOpenInSolver(text);
  }

  // ----------------------------------------------------------- Déjà vu card
  _findSolveAnywhere(solveId) {
    if (!solveId) return null;
    for (const session of this.store.sessions) {
      const solves = Array.isArray(session?.solves) ? session.solves : [];
      const index = solves.findIndex((s) => s.id === solveId);
      if (index < 0) continue;
      return { session, index, solve: solves[index], number: index + 1 };
    }
    return null;
  }

  _maybeShowDejaVuCard(solve, solved = null) {
    const enabled = Boolean(this.preferences.dejaVuScrambles);
    if (!enabled) return false;
    const context = solved || captureSolvedScramble(this.currentScramble, this.currentRematch);
    const rematch = dejaVuRematchForSolve(solve, context, enabled);
    if (!rematch || !this.dejaVuCard) return false;
    const comparison = buildDejaVuComparison(solve, this.store, {
      fallbackFirstAttempt: rematch.firstAttempt,
    });
    if (!comparison) return false;
    rematch.consumed = true;
    const original = this._findSolveAnywhere(comparison.firstAttempt?.id);
    this._closeManual();
    this._closeTimerSettings();
    this.dejaVuCard.open(comparison, {
      decimals: this._timerDecimals(),
      canViewOriginal: Boolean(original),
    });
    return true;
  }

  _closeDejaVuCard(immediate = false) {
    if (!this.dejaVuCard) return;
    if (!immediate && !this.dejaVuCard.isOpen && !this.dejaVuHost?.firstElementChild) return;
    this.dejaVuCard.close(immediate);
  }

  _openFirstAttempt(solveId) {
    if (!this.hydrated) return;
    this._closeDejaVuCard(true);
    const found = this._findSolveAnywhere(solveId);
    if (!found) {
      this._setStatus('That first attempt is no longer in your history.', 'info', 2400);
      return;
    }
    if (this.store.activeSessionId !== found.session.id) {
      if (this.engine.state !== S.IDLE) this._cancelTimer();
      this._closeAllOverlays(true);
      this._closeExpandedPreview(true);
      this._closeManual();
      this.store.activeSessionId = found.session.id;
      this.lastShownSolveId = null;
      this._renderAll();
      this._persist();
    }
    this._openSolveDetail(found.solve.id);
  }

  _openAllSolves() {
    if (!this.hydrated || !this.allSolvesEl) return;
    clearTimeout(this._allCloseTimer);
    this._allCloseTimer = 0;
    this.allSolvesEl.classList.remove('is-closing');
    this.allSolvesEl.hidden = false;
    this._renderAllSolves({ entering: !prefersReducedMotion() });
    const card = this.allSolvesEl.querySelector('.timer-all-card');
    if (card && typeof card.focus === 'function') card.focus({ preventScroll: true });
  }

  _closeAllSolves(immediate = false) {
    if (!this.allSolvesEl) return;
    if (this.detailModal?.isOpen && this.detailSolve) this._closeSolveDetail(immediate);
    if (this.allSolvesEl.hidden) return;
    if (this.allSolvesEl.classList.contains('is-closing')) return;
    const backdrop = this.allSolvesEl.querySelector('.timer-modal-backdrop');
    const card = this.allSolvesEl.querySelector('.timer-modal-card');
    const finish = () => {
      this._allCloseTimer = 0;
      if (!this.allSolvesEl) return;
      this.allSolvesEl.hidden = true;
      this.allSolvesEl.innerHTML = '';
      this.allSolvesEl.classList.remove('is-closing');
    };
    clearTimeout(this._allCloseTimer);
    this._allCloseTimer = 0;
    if (immediate || prefersReducedMotion() || !backdrop || !card) {
      finish();
      return;
    }
    this.allSolvesEl.classList.add('is-closing');
    backdrop.classList.remove('is-opening');
    backdrop.classList.add('is-closing');
    card.classList.remove('is-opening');
    card.classList.add('is-closing');
    this._allCloseTimer = setTimeout(finish, 140);
  }

  _refreshAllSolvesList() {
    if (!this.allSolvesEl || this.allSolvesEl.hidden || this.allSolvesEl.classList.contains('is-closing')) return;
    this._renderAllSolves();
  }

  _renderAllSolves({ entering = false } = {}) {
    if (!this.allSolvesEl || this.allSolvesEl.hidden) return;
    const opening = entering ? ' is-opening' : '';
    const active = this._activeSession();
    const oldList = this.allSolvesEl.querySelector('[data-all-list]');
    const scrollTop = oldList ? oldList.scrollTop : 0;
    const total = active.solves.length;
    const decimals = this._timerDecimals();
    const rows = active.solves.slice().reverse().map((solve, idx) => {
      const number = total - idx;
      const result = formatSolveResult(solve, decimals);
      const classes = ['timer-all-row'];
      if (solve.penalty === 'DNF') classes.push('is-dnf');
      else if (solve.penalty === '+2') classes.push('is-plus2');
      const scramble = String(solve.scramble || '').trim();
      const deleteLabel = `Delete #${number} (${result})`;
      return `<div class="timer-all-row-wrap">
        <button class="${classes.join(' ')}" data-all-solve-id="${escapeHtml(solve.id)}" type="button">
          <span class="timer-all-row-num">#${number}</span>
          <span class="timer-all-row-result">${escapeHtml(result)}</span>
          <span class="timer-all-row-scramble" title="${escapeHtml(scramble || 'No scramble recorded')}">${escapeHtml(scramble || 'No scramble recorded')}</span>
          <span class="timer-all-row-date">${escapeHtml(formatTimestamp(solve.timestamp))}</span>
        </button>
        <button class="timer-all-row-del" data-all-delete="${escapeHtml(solve.id)}" type="button" data-tooltip="${escapeHtml(deleteLabel)}" aria-label="${escapeHtml(deleteLabel)}">Delete</button>
      </div>`;
    }).join('');
    this.allSolvesEl.innerHTML = `<div class="timer-modal-backdrop${opening}" data-all-backdrop>
      <div class="timer-modal-card timer-all-card${opening}" role="dialog" aria-modal="true" aria-label="All solves" tabindex="-1">
        <div class="timer-all-head">
          <div>
            <div class="timer-modal-eyebrow">Session</div>
            <h2>All solves</h2>
            <div class="timer-all-sub">${escapeHtml(active.name)} · ${total} solve${total === 1 ? '' : 's'} · newest first</div>
          </div>
          <button class="timer-modal-close timer-all-close" data-all-close type="button" aria-label="Close all solves">×</button>
        </div>
        <div class="timer-all-list" data-all-list>
          ${rows || '<div class="timer-all-empty">No solves in this session yet.</div>'}
        </div>
      </div>
    </div>`;
    const newList = this.allSolvesEl.querySelector('[data-all-list]');
    if (newList) newList.scrollTop = scrollTop;
  }

  // --------------------------------------------------------------- sessions
  _selectSession(id) {
    if (!this.hydrated) return;
    if (!this.store.sessions.some((s) => s.id === id)) return;
    if (this.store.activeSessionId === id) {
      this.sessionControls.update(this.store.sessions, id);
      return;
    }
    if (this.engine.state !== S.IDLE) this._cancelTimer();
    this._closeAllOverlays();
    this._closeExpandedPreview();
    this._closeManual();
    this.store.activeSessionId = id;
    this.lastShownSolveId = null;
    this._renderAll();
    this._persist();
  }

  _createSession() {
    if (!this.hydrated) return;
    if (this.store.sessions.length >= MAX_TIMER_SESSIONS) {
      this._setStatus(`Session limit reached (${MAX_TIMER_SESSIONS}). Delete a session to add another.`, 'warn', 3200);
      return;
    }
    const usedIds = new Set(this.store.sessions.map((s) => s.id));
    let n = 1;
    while (usedIds.has(`session-${n}`)) n++;
    const usedNames = new Set(this.store.sessions.map((s) => s.name));
    let nameN = n;
    let name = `Session ${nameN}`;
    while (usedNames.has(name)) {
      nameN++;
      name = `Session ${nameN}`;
    }
    const session = { id: `session-${n}`, name, createdAt: Date.now(), solves: [] };
    if (this.engine.state !== S.IDLE) this._cancelTimer();
    this._closeAllOverlays();
    this._closeExpandedPreview();
    this._closeManual();
    this.store.sessions.push(session);
    this.store.activeSessionId = session.id;
    this.lastShownSolveId = null;
    this._renderAll();
    this._persist();
    this._setStatus(`Created ${name}`, 'info', 1800);
  }

  _renameSession(id, rawName) {
    if (!this.hydrated) return;
    const session = this.store.sessions.find((s) => s.id === id);
    if (!session) return;
    const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name || name === session.name) return;
    session.name = name;
    this._renderSolveData();
    this._persist();
  }

  _deleteSession(id) {
    if (!this.hydrated) return;
    if (this.store.sessions.length <= 1) {
      this._setStatus('Keep at least one session.', 'warn', 1800);
      return;
    }
    const index = this.store.sessions.findIndex((s) => s.id === id);
    if (index < 0) return;
    if (this.engine.state !== S.IDLE) this._cancelTimer();
    this._closeAllOverlays();
    this._closeExpandedPreview();
    this._closeManual();
    const [removed] = this.store.sessions.splice(index, 1);
    if (this.store.activeSessionId === id) {
      const next = this.store.sessions[Math.min(index, this.store.sessions.length - 1)];
      this.store.activeSessionId = next.id;
      this.lastShownSolveId = null;
    }
    this._renderAll();
    this._persist();
    this._setStatus(`Deleted ${removed.name}`, 'info', 2000);
  }
}
