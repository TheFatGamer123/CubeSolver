// Follow-along view for one Algorithm Library case.
//
// The cube starts from the inverse of the selected algorithm, so pressing Play
// (or stepping forward) executes the real algorithm and ends solved. Reuses
// CubeViewport3D, MoveStrip and PlaybackBar. Keyboard shortcuts are routed by
// AlgorithmsView so they only fire while this view is open in Algorithms mode.
import { CubeView } from './CubeViewport3D.js';
import { MoveStrip } from './MoveStrip.js';
import { PlaybackBar } from './PlaybackBar.js';
import {
  HOLD_BOUNDARY_BEAT_MS, HOLD_ENGAGE_DELAY_MS, MAX_QUEUED_STEPS, holdDurationFor,
  singleStepDurationFor, replayStepDurationFor, replayBeatMs,
  jumpSingleDurationFor, jumpSkipFinalDurationFor, planJump,
} from './playbackTiming.js';
import { invertMove, parseAlg } from '../core/cubeState.js';
import { F2L_CASES, caseAlgorithms, caseLabel } from '../features/algorithms/data/index.js';
import {
  LIBRARY_COLOR_MAP, buildAlgorithmStates, f2lSlotCubieKeys,
} from '../features/algorithms/caseState.js';
import {
  F2L_SLOTS, EO_PILL_TEXT, liveEoPillState, normalizeSlot, resolveSlotAlg,
} from '../features/algorithms/f2lTools.js';
import { willMoveCubieIds } from '../app/model.js';
import { sanitizePreferences } from '../core/preferences.js';
import { defaultCustomization, cubeAppearanceFor } from '../core/customization.js';
import { blurOnPointer, clamp, escapeHtml } from '../features/algorithms/util.js';

const LOOP_RESTART_DELAY = 650;
const DIFFICULTY_LABELS = ['Easy', 'Approachable', 'Intermediate', 'Advanced', 'Expert'];
const ICONS = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.8 17.3 19 7.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  flip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.5a8 8 0 0 1 13.6-3.2M19.5 14.5a8 8 0 0 1-13.6 3.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M18 2.8v3.8h-3.8M6 21.2v-3.8h3.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 2.3 6.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function nullCubeView() {
  return {
    setFacelets() {}, setHighlight() {}, setDimMode() {},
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

function difficultyLabel(value) {
  const n = clamp(Math.round(Number(value) || 3), 1, 5);
  return DIFFICULTY_LABELS[n - 1];
}

function difficultyDots(value) {
  const n = clamp(Math.round(Number(value) || 3), 1, 5);
  let out = '';
  for (let i = 1; i <= 5; i++) out += `<i class="${i <= n ? 'is-on' : ''}"></i>`;
  return out;
}

export class FollowAlongView {
  constructor(container, options = {}) {
    this.container = container;
    this.stage = options.stage;
    this.stageLabel = options.stageLabel || String(options.stage || '').toUpperCase();
    this.item = options.item;
    this.caseKey = options.caseKey || `${this.stage}:${this.item?.id}`;
    this.tooltips = options.tooltips || null;
    this.onBack = typeof options.onBack === 'function' ? options.onBack : () => {};
    this.isLearned = typeof options.isLearned === 'function' ? options.isLearned : () => false;
    this.setLearned = typeof options.setLearned === 'function' ? options.setLearned : () => {};
    this.getCustomAlgs = typeof options.getCustomAlgs === 'function' ? options.getCustomAlgs : () => [];
    this.addCustomAlg = typeof options.addCustomAlg === 'function' ? options.addCustomAlg : () => ({ ok: false, error: 'Saving is unavailable.' });
    this.onOrbit = typeof options.onOrbit === 'function' ? options.onOrbit : () => {};
    this.onOpenCase = typeof options.onOpenCase === 'function' ? options.onOpenCase : null;
    this.preferences = sanitizePreferences(options.preferences);
    this.customization = options.customization || defaultCustomization();
    this.accentColor = options.accentColor || null;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });
    this.highlightMode = this._cubeAppearance.highlight.mode;

    this.destroyed = false;
    this.moves = [];
    this.states = [];
    this.stepHighlights = [];
    this.moveHighlights = [];
    // F2L cases are pure pair drills: keep only the target front-right pair
    // (DFR corner c4, white-blue-red + FR edge e8, blue-red) coloured and
    // black out every other cubie, so the case reads like a textbook F2L
    // diagram while it turns.
    this.isF2L = String(options.stage || '').toLowerCase() === 'f2l';
    this.f2lSlot = 'FR';
    this.f2lSetup = [];
    this.f2lPairKeys = this.isF2L ? f2lSlotCubieKeys(this.f2lSlot) : null;
    this.f2lResolved = null;
    this.f2lInfo = null;
    this.activeAlgText = '';
    const mirrorId = this.isF2L ? String(this.item?.mirrorOf || '') : '';
    this.f2lSelfSymmetric = Boolean(mirrorId && mirrorId === this.item?.id);
    this.f2lMirrorItem = this.isF2L && mirrorId && !this.f2lSelfSymmetric
      ? (F2L_CASES.find((c) => c.id === mirrorId) || null)
      : null;
    // Shared with the solver's "Highlight active pieces" preference (main.js
    // persists it in UI settings), so the toggle stays in sync across modes.
    this.isHighlighted = typeof options.isHighlighted === 'function' ? options.isHighlighted : () => true;
    this.setHighlighted = typeof options.setHighlighted === 'function' ? options.setHighlighted : () => {};
    this.highlightEnabled = this.isHighlighted() !== false;
    this.algs = [];
    this.selectedAlg = 0;
    // Authoritative landed step index. Keyboard handlers, boundary wraps and
    // animation callbacks all read/write this ref (the `index` accessor below)
    // so they can never act on a stale render snapshot.
    this.currentStepRef = { value: 0 };
    this.animTarget = null;
    this._animFromDiscrete = false; // in-flight turn is a deliberate single step
    this.jumpJob = null; // pending click-to-jump { target }
    this.heldDirectionRef = 0; // -1 | 0 | 1 arrow key currently held
    this._queuedSteps = []; // discrete non-repeat step requests { dir, brisk }
    this._holdAfterWrap = false;
    this._beatWait = null;
    this._heldSince = 0; // performance.now() of the current arrow press
    this._holdWait = null;
    this.playing = false;
    this.loop = false;
    this.speed = this._cubeAppearance.playbackSpeed || 1;
    this.token = 0;
    this._driverToken = null;
    this._loopWait = null;
    this._learned = Boolean(this.isLearned());

    this._onWindowBlur = () => { if (!this.destroyed) this._releaseHeldDirection(); };
    this._onVisibilityChange = () => {
      if (!this.destroyed && typeof document !== 'undefined' && document.hidden) this._releaseHeldDirection();
    };

    this._buildDom();
    this._bind();
    this._initCube();
    this._loadAlgorithms(0);
    this._syncLearned();
    this._syncHighlightPill();
    if (typeof this.root.focus === 'function') this.root.focus({ preventScroll: true });
  }

  get index() { return this.currentStepRef.value; }
  set index(value) { this.currentStepRef.value = Math.max(0, Math.round(Number(value) || 0)); }

  /** Apply new app preferences (cube style / reduced motion) while following. */
  setPreferences(preferences) {
    const next = sanitizePreferences(preferences);
    const prev = this.preferences;
    this.preferences = next;
    if (next.cubeStyle !== prev.cubeStyle) this.cubeView?.setCubeStyle?.(next.cubeStyle);
  }

  /** Apply live cube palette/finish/highlight customization and playback speed. */
  setAppearance(customization, accentColor = null) {
    this.customization = customization || defaultCustomization();
    if (accentColor) this.accentColor = accentColor;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });
    this.highlightMode = this._cubeAppearance.highlight.mode;
    const nextSpeed = this._cubeAppearance.playbackSpeed || 1;
    if (nextSpeed !== this.speed) this.speed = nextSpeed;
    this.cubeView?.applyCubeCustomization?.(this._cubeAppearance, this._cubeAppearance.accentColor);
    this._refreshHighlightVisual();
    this._syncUI();
  }

  _subgroupText() {
    const item = this.item;
    if (!item) return '';
    if (item.subgroup && item.subgroup !== item.group) return item.subgroup;
    return item.group || '';
  }

  _buildDom() {
    const stage = this.stageLabel;
    const item = this.item || { id: '', name: 'Case', group: '', recognition: '' };
    const label = caseLabel(item);
    const nickname = String(item.nickname || '').trim();
    const cue = item.recognition || 'Look at the top-layer pattern and match it to the diagram.';
    const subgroup = this._subgroupText();
    let f2lControls = '';
    if (this.isF2L) {
      const slotButtons = F2L_SLOTS.map((slot) => `<button class="f2l-slot-btn${slot === this.f2lSlot ? ' is-active' : ''}" type="button" data-f2l-slot="${slot}" aria-pressed="${slot === this.f2lSlot ? 'true' : 'false'}">${slot}</button>`).join('');
      const setupButtons = [['y', 'y'], ["y'", "y'"]].map(([value, label]) => `<button class="f2l-slot-btn" type="button" data-f2l-setup="${value}" aria-pressed="false" title="Apply a ${label} setup rotation to test edge orientation">${label}</button>`).join('');
      const mirrorControl = this.f2lSelfSymmetric
        ? '<span class="f2l-self-chip" data-f2l-self-chip title="Mirrors onto itself under the FR diagonal mirror">Self-symmetric</span>'
        : (this.f2lMirrorItem
          ? `<button class="f2l-mirror-jump" type="button" data-action="mirror-jump" data-mirror-case="${escapeHtml(this.f2lMirrorItem.id)}">Mirror: ${escapeHtml(caseLabel(this.f2lMirrorItem))}</button>`
          : '');
      f2lControls = `
        <div class="f2l-controls card" data-f2l-controls>
          <div class="f2l-control-group">
            <span class="f2l-control-label">Slot</span>
            <div class="f2l-slot-switch" role="group" aria-label="F2L slot">${slotButtons}</div>
          </div>
          <div class="f2l-control-group">
            <span class="f2l-control-label">Setup</span>
            <div class="f2l-slot-switch f2l-setup-switch" role="group" aria-label="Setup rotation for edge orientation">${setupButtons}</div>
          </div>
          <div class="f2l-live-group">
            <span class="f2l-eo-pill is-good" data-f2l-eo-pill role="status" aria-live="polite">${escapeHtml(EO_PILL_TEXT.good)}</span>
            <span class="f2l-b-note" data-f2l-b-note hidden>Mirror contains B moves</span>
          </div>
          <span class="f2l-controls-spacer"></span>
          ${mirrorControl}
        </div>`;
    }
    this.container.innerHTML = `
      <section class="follow-view" tabindex="-1" aria-label="Follow along: ${escapeHtml(label)}">
        <div class="follow-top">
          <button class="btn btn-ghost btn-sm follow-back" type="button" data-action="back" aria-label="Back to library">${ICONS.back}<span>Back to library</span></button>
          <div class="follow-crumb">
            <span class="follow-crumb-stage">${escapeHtml(stage)}</span>
            <span class="follow-crumb-sep" aria-hidden="true">/</span>
            <span>${escapeHtml(item.group || '')}</span>
          </div>
          <span class="spacer"></span>
          <button class="btn btn-ghost btn-sm follow-learned" type="button" data-action="learned" aria-pressed="false" data-tooltip="Mark this case as learned">
            <span class="follow-learned-check" aria-hidden="true">${ICONS.check}</span>
            <span class="follow-learned-label">Mark as learned</span>
          </button>
        </div>
        ${f2lControls}

        <div class="follow-grid">
          <div class="follow-stage-col">
            <div class="follow-viewer card">
              <div class="follow-cube-stage">
                <div class="follow-cube-mount" data-cube-mount></div>
                <div class="follow-cube-badge">${escapeHtml(label)}</div>
                <button class="hl-pill follow-hl-pill" type="button" role="switch" aria-checked="${this.highlightEnabled}" data-action="toggle-highlight" data-tooltip="Highlight the pieces this case is solving" aria-label="Highlight active pieces">
                  <span>Highlight active pieces</span><i class="hl-switch" aria-hidden="true"></i>
                </button>
                <div class="follow-cube-overlay">
                  <button class="icon-btn glass" type="button" data-action="flip-view" data-tooltip="Flip view (top ↔ bottom)" aria-label="Flip view">${ICONS.flip}</button>
                  <button class="icon-btn glass" type="button" data-action="reset-view" data-tooltip="Reset camera" aria-label="Reset camera">${ICONS.reset}</button>
                </div>
                <div class="follow-cube-fallback" data-cube-fallback hidden>3D viewer unavailable (WebGL could not start). Use the move strip and playback controls below.</div>
              </div>
              <div class="follow-strip-wrap">
                <div data-move-strip></div>
              </div>
              <div data-playback-bar></div>
              <div class="follow-orbit-hint">Drag to orbit · Scroll to zoom · Space play/pause · ← → step · Esc back to library</div>
            </div>
          </div>

          <aside class="follow-info">
            <div class="follow-head card">
              <div class="eyebrow">${escapeHtml(stage)} case</div>
              <h2 class="follow-title">${escapeHtml(item.name || item.id)}${nickname ? ` <span class="follow-title-nick"><span class="follow-title-sep" aria-hidden="true">/</span> ${escapeHtml(nickname)}</span>` : ''}</h2>
              <div class="follow-tags">
                <span class="follow-tag">${escapeHtml(item.group || 'Case')}</span>
                ${subgroup && subgroup !== item.group ? `<span class="follow-tag follow-tag-sub">${escapeHtml(subgroup)}</span>` : ''}
              </div>
              <div class="follow-cue-wrap">
                <div class="eyebrow">Recognition</div>
                <p class="follow-cue">${escapeHtml(cue)}</p>
              </div>
            </div>

            <div class="follow-algs card">
              <div class="follow-algs-head">
                <div>
                  <div class="eyebrow">Algorithms</div>
                  <div class="follow-algs-sub">One recommended line, plus alternatives only where they add something.</div>
                </div>
                <span class="follow-algs-count" data-alg-count></span>
              </div>
              <div class="alg-options" data-alg-options role="radiogroup" aria-label="Algorithms for ${escapeHtml(label || 'case')}"></div>
              <div class="alg-detail" data-alg-detail></div>
              <div class="follow-alg-actions">
                <button class="btn btn-ghost btn-sm" type="button" data-action="copy-alg" data-tooltip="Copy the selected algorithm">Copy alg</button>
                <span class="follow-alg-actions-spacer"></span>
              </div>
              <form class="follow-add-alg" data-add-alg-form novalidate autocomplete="off">
                <label class="follow-add-label" for="alg-add-input">Add custom alg</label>
                <div class="follow-add-row">
                  <input id="alg-add-input" class="follow-add-input" name="customAlg" type="text" placeholder="R U R' U R U2 R'" spellcheck="false" maxlength="400" aria-label="Add custom algorithm" />
                  <button class="btn btn-ghost btn-sm" type="submit">Add</button>
                </div>
                <div class="follow-form-error" data-add-error role="alert" hidden></div>
              </form>
            </div>
          </aside>
        </div>
      </section>
    `;
    const q = (sel) => this.container.querySelector(sel);
    this.root = q('.follow-view');
    this.backBtn = q('[data-action="back"]');
    this.learnedBtn = q('[data-action="learned"]');
    this.learnedLabel = q('.follow-learned-label');
    this.flipBtn = q('[data-action="flip-view"]');
    this.resetBtn = q('[data-action="reset-view"]');
    this.cubeMount = q('[data-cube-mount]');
    this.highlightPill = q('[data-action="toggle-highlight"]');
    this.cubeFallback = q('[data-cube-fallback]');
    this.stripEl = q('[data-move-strip]');
    this.playbackEl = q('[data-playback-bar]');
    this.algsEl = q('[data-alg-options]');
    this.algCountEl = q('[data-alg-count]');
    this.algDetailEl = q('[data-alg-detail]');
    this.copyBtn = q('[data-action="copy-alg"]');
    this.addForm = q('[data-add-alg-form]');
    this.addInput = q('#alg-add-input');
    this.addError = q('[data-add-error]');
    this.f2lSlotButtons = this.isF2L ? [...this.container.querySelectorAll('[data-f2l-slot]')] : [];
    this.f2lSetupButtons = this.isF2L ? [...this.container.querySelectorAll('[data-f2l-setup]')] : [];
    this.f2lEoPill = q('[data-f2l-eo-pill]');
    this.f2lBNote = q('[data-f2l-b-note]');
    this.f2lMirrorJump = q('[data-action="mirror-jump"]');
  }

  _bind() {
    this._onRootClick = (e) => {
      if (e.target.closest('[data-action="back"]')) {
        blurOnPointer(e, this.backBtn);
        this.onBack();
        return;
      }
      const learned = e.target.closest('[data-action="learned"]');
      if (learned) {
        blurOnPointer(e, learned);
        this._learned = !this._learned;
        this.setLearned(this._learned);
        this._syncLearned();
        return;
      }
      const flip = e.target.closest('[data-action="flip-view"]');
      if (flip) {
        blurOnPointer(e, flip);
        this.cubeView?.flipView?.();
        return;
      }
      const reset = e.target.closest('[data-action="reset-view"]');
      if (reset) {
        blurOnPointer(e, reset);
        this.cubeView?.resetView?.();
        return;
      }
      const highlightToggle = e.target.closest('[data-action="toggle-highlight"]');
      if (highlightToggle) {
        blurOnPointer(e, highlightToggle);
        this.setHighlightEnabled(!this.highlightEnabled);
        return;
      }
      const copy = e.target.closest('[data-action="copy-alg"]');
      if (copy) {
        blurOnPointer(e, copy);
        this._copyAlg();
        return;
      }
      const slotBtn = e.target.closest('[data-f2l-slot]');
      if (slotBtn) {
        blurOnPointer(e, slotBtn);
        this._setF2lSlot(slotBtn.dataset.f2lSlot);
        return;
      }
      const setupBtn = e.target.closest('[data-f2l-setup]');
      if (setupBtn) {
        blurOnPointer(e, setupBtn);
        const value = setupBtn.dataset.f2lSetup;
        const current = this.f2lSetup.length === 1 ? this.f2lSetup[0] : '';
        this.setF2lSetup(current === value ? [] : [value]);
        return;
      }
      const mirrorJump = e.target.closest('[data-action="mirror-jump"]');
      if (mirrorJump) {
        blurOnPointer(e, mirrorJump);
        const targetId = mirrorJump.dataset.mirrorCase;
        if (targetId) this.onOpenCase?.('f2l', targetId);
        return;
      }
      const algBtn = e.target.closest('[data-alg-index]');
      if (algBtn) {
        const index = Number(algBtn.dataset.algIndex);
        blurOnPointer(e, algBtn);
        if (Number.isFinite(index) && index !== this.selectedAlg) this._loadAlgorithms(index);
      }
    };
    this.root.addEventListener('click', this._onRootClick);

    this._onSubmit = (e) => {
      e.preventDefault();
      this._submitCustomAlg();
    };
    this.addForm.addEventListener('submit', this._onSubmit);
    window.addEventListener('blur', this._onWindowBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _initCube() {
    try {
      this.cubeView = new CubeView(this.cubeMount, {
        colorMap: LIBRARY_COLOR_MAP,
        // Library frame: yellow U / white D, so the white cross faces down by
        // default (or up when the Cube setting flips it).
        baseColor: 'yellow',
        crossColor: 'white',
        crossFaceDown: this._cubeAppearance.crossFaceDown,
        cubeStyle: this.preferences.cubeStyle,
        palette: this._cubeAppearance.palette,
        finish: this._cubeAppearance.finish,
        highlight: this._cubeAppearance.highlight,
        accentColor: this._cubeAppearance.accentColor,
        onOrbit: () => {
          this.tooltips?.hideNow?.();
          this.onOrbit();
        },
      });
    } catch (err) {
      console.warn('3D cube viewer unavailable in follow-along:', err);
      this.cubeView = nullCubeView();
      this.cubeMount.innerHTML = '';
      if (this.cubeFallback) this.cubeFallback.hidden = false;
    }
    // Full blackout is exclusive to F2L cases; every other surface (solver,
    // OLL/PLL follow-along) keeps the softer colour dim.
    this.cubeView.setDimMode?.(this.isF2L ? 'blackout' : 'dim');
    this.moveStrip = new MoveStrip(this.stripEl, {
      // MoveStrip reports the 0-based token index; state index = moves done,
      // so token N jumps to the state *after* move N (animated smoothly).
      onSeek: (moveIndex) => this.goToStep(moveIndex + 1),
    });
    this.playbackBar = new PlaybackBar(this.playbackEl, {
      speed: this.speed,
      onTogglePlay: () => this.togglePlay(),
      onStepBack: () => { this.stepBack(); },
      onStepForward: () => { this.stepForward(); },
      onJumpStart: () => this.jumpToStart(),
      onJumpEnd: () => this.jumpToEnd(),
      onLoopToggle: () => { this.loop = !this.loop; this._syncUI(); },
      onSpeedChange: (value) => { this.speed = value; this._syncUI(); },
    });
  }

  // ------------------------------------------------------------------ algs
  _loadAlgorithms(preferIndex = 0) {
    this._settle();
    this.algs = caseAlgorithms(this.item, this.getCustomAlgs());
    this.selectedAlg = clamp(Number(preferIndex) || 0, 0, Math.max(0, this.algs.length - 1));
    this._applyAlgorithm();
  }

  _resolvedForAlg(alg) {
    if (!this.isF2L || !alg) return null;
    const resolved = resolveSlotAlg(this.item, this.f2lSlot, alg.moves);
    if (resolved && resolved.alg) return resolved;
    return {
      ...(resolved || {}),
      ok: false,
      moves: parseAlg(alg.moves),
      alg: alg.moves,
      containsB: false,
      autoMirrored: false,
      bMoveFlag: false,
    };
  }

  _applyAlgorithm() {
    this._settle();
    const alg = this.algs[this.selectedAlg];
    this.f2lResolved = this._resolvedForAlg(alg);
    this.activeAlgText = this.f2lResolved ? this.f2lResolved.alg : (alg ? alg.moves : '');
    let info;
    try {
      info = buildAlgorithmStates(this.activeAlgText);
    } catch (err) {
      console.warn('Could not prepare algorithm state:', err);
      this.activeAlgText = "R U R' U'";
      info = buildAlgorithmStates(parseAlg(this.activeAlgText));
    }
    this.f2lInfo = this.isF2L ? info : null;
    this.f2lPairKeys = this.isF2L ? f2lSlotCubieKeys(this.f2lSlot) : null;
    this.moves = info.moves.slice();
    this.states = info.states.slice();
    // OLL/PLL highlight only the pieces moved by the single active notation
    // (the move the strip currently points at), plus the white cross centre
    // in the library frame. F2L stays pair-only (+ centre) at every step so
    // the case is easy to read. moveHighlights[i] is the cubies moving in that
    // single turn, kept attached to the rotating layer while the turn plays;
    // stepHighlights[i] is the active-notation set for landed state i.
    const libraryCrossCenter = 'm3';
    if (this.f2lPairKeys) {
      const keys = [...this.f2lPairKeys, libraryCrossCenter];
      this.stepHighlights = this.states.map(() => keys.slice());
      this.moveHighlights = this.moves.map(() => keys.slice());
    } else {
      this.moveHighlights = this.moves.map((move, i) => {
        const keys = willMoveCubieIds(this.states[i], [move]);
        if (!keys.includes(libraryCrossCenter)) keys.push(libraryCrossCenter);
        return keys;
      });
      this.stepHighlights = this.states.map((_, i) => {
        if (!this.moves.length) return [];
        const moveIdx = i > 0 ? Math.min(this.moves.length - 1, i - 1) : 0;
        return (this.moveHighlights[moveIdx] || []).slice();
      });
    }
    this.index = 0;
    this.cubeView?.setFacelets(this.states[0]);
    this.cubeView?.setHighlight(this._highlightKeysAt(0), { immediate: true });
    this.moveStrip?.setMoves(this.moves);
    this._renderAlgOptions();
    this._renderAlgDetail();
    this._syncF2lControls();
    this._syncUI();
  }

  _renderAlgOptions() {
    const total = this.algs.length;
    this.algCountEl.textContent = total === 1 ? '1 line' : `${total} lines`;
    this.algsEl.innerHTML = this.algs.map((alg, index) => {
      const selected = index === this.selectedAlg;
      const tag = alg.custom
        ? (alg.label || `Custom ${index + 1}`)
        : (index === 0 ? 'Recommended' : (alg.label || `Alternative ${index}`));
      const resolved = this.isF2L ? this._resolvedForAlg(alg) : null;
      const displayMoves = resolved ? resolved.alg : alg.moves;
      const moveCount = resolved && resolved.moves.length ? resolved.moves.length : alg.moveCount;
      const count = moveCount ? `${moveCount} moves` : '';
      return `<button class="alg-option${selected ? ' is-selected' : ''}${alg.recommended ? ' is-recommended' : ''}${alg.custom ? ' is-custom' : ''}" type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" data-alg-index="${index}">
        <span class="alg-option-tag${index === 0 && !alg.custom ? ' is-rec' : ''}">${escapeHtml(tag)}</span>
        <span class="alg-option-main">
          <span class="alg-option-text">${escapeHtml(displayMoves)}</span>
          <span class="alg-option-meta">${count ? `${count}${alg.difficultyLabel ? ` · ${escapeHtml(alg.difficultyLabel)}` : ''}` : (alg.difficultyLabel ? escapeHtml(alg.difficultyLabel) : 'Custom line')}</span>
        </span>
        <span class="alg-option-mark" aria-hidden="true"></span>
      </button>`;
    }).join('');
  }

  _renderAlgDetail() {
    const alg = this.algs[this.selectedAlg];
    if (!alg) { this.algDetailEl.innerHTML = ''; return; }
    const resolved = this.isF2L ? this._resolvedForAlg(alg) : null;
    const nonFrSlot = this.isF2L && this.f2lSlot !== 'FR';
    const effectiveMoves = resolved ? resolved.alg : alg.moves;
    const parsedCount = resolved && resolved.moves.length ? resolved.moves.length : parseAlg(effectiveMoves).length;
    const count = Number.isFinite(alg.moveCount) && !this.isF2L ? alg.moveCount : parsedCount;
    const difficulty = clamp(Math.round(Number(alg.difficulty) || 3), 1, 5);
    const triggers = Array.isArray(alg.triggers) ? alg.triggers : [];
    const pros = Array.isArray(alg.pros) ? alg.pros : [];
    const cons = Array.isArray(alg.cons) ? alg.cons : [];
    const fingertricks = alg.fingertricks || '';
    const note = alg.note || '';
    const list = (items, cls) => items.length
      ? `<ul class="alg-points ${cls}">${items.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`
      : '';
    const showFrCues = !nonFrSlot;
    const frOnlyNote = nonFrSlot
      ? `<div class="alg-detail-block f2l-fr-cue-note"><div class="alg-detail-k">Fingertricks</div><p class="alg-fingertricks">FR-only fingertrick and trigger cues are hidden for the ${escapeHtml(this.f2lSlot)} slot. Follow the mirrored notation above.</p></div>`
      : '';
    this.algDetailEl.innerHTML = `
      <div class="alg-detail-stats">
        <div class="alg-stat"><span class="alg-stat-k">Moves</span><span class="alg-stat-v">${count}</span></div>
        <div class="alg-stat"><span class="alg-stat-k">Difficulty</span><span class="alg-stat-v alg-diff">${escapeHtml(alg.difficultyLabel || difficultyLabel(difficulty))}<span class="diff-dots" aria-hidden="true">${difficultyDots(difficulty)}</span></span></div>
      </div>
      ${showFrCues && triggers.length ? `<div class="alg-detail-block"><div class="alg-detail-k">Trigger recipe</div><div class="trigger-chips">${triggers.map((t) => `<span class="trigger-chip">${escapeHtml(t)}</span>`).join('')}</div></div>` : ''}
      ${showFrCues && fingertricks ? `<div class="alg-detail-block"><div class="alg-detail-k">Fingertricks</div><p class="alg-fingertricks">${escapeHtml(fingertricks)}</p></div>` : ''}
      ${frOnlyNote}
      ${(pros.length || cons.length) ? `<div class="alg-detail-block alg-proscons">
        ${pros.length ? `<div><div class="alg-detail-k is-pro">Advantages</div>${list(pros, 'is-pro')}</div>` : ''}
        ${cons.length ? `<div><div class="alg-detail-k is-con">Trade-offs</div>${list(cons, 'is-con')}</div>` : ''}
      </div>` : ''}
      ${note ? `<div class="alg-detail-block"><div class="alg-detail-k">Recognition note</div><p class="alg-note-text">${escapeHtml(note)}</p></div>` : ''}
    `;
  }

  _syncF2lControls() {
    if (!this.isF2L) return;
    for (const btn of this.f2lSlotButtons) {
      const active = btn.dataset.f2lSlot === this.f2lSlot;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const btn of this.f2lSetupButtons) {
      const active = this.f2lSetup.length === 1 && this.f2lSetup[0] === btn.dataset.f2lSetup;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (this.f2lEoPill) {
      const startCube = this.f2lInfo && this.f2lInfo.startCube;
      const live = startCube ? liveEoPillState(startCube, this.f2lSetup) : null;
      const eo = live && live.eo === 'bad' ? 'bad' : 'good';
      const text = live ? live.text : EO_PILL_TEXT[eo];
      this.f2lEoPill.textContent = text;
      this.f2lEoPill.dataset.eo = eo;
      this.f2lEoPill.classList.toggle('is-good', eo === 'good');
      this.f2lEoPill.classList.toggle('is-bad', eo === 'bad');
    }
    if (this.f2lBNote) {
      const show = Boolean(this.f2lResolved && this.f2lResolved.bMoveFlag);
      this.f2lBNote.hidden = !show;
      if (show) this.f2lBNote.textContent = 'Mirror contains B moves';
    }
  }

  /** Optional setup rotations (for example ["y'"]); refreshes the live EO pill. */
  setF2lSetup(moves = []) {
    if (!this.isF2L) return;
    const parsed = [];
    try {
      const entries = Array.isArray(moves) ? moves : [moves];
      for (const entry of entries) {
        if (typeof entry !== 'string' || !entry.trim()) continue;
        parsed.push(...parseAlg(entry));
      }
    } catch (err) {
      parsed.length = 0;
    }
    this.f2lSetup = parsed;
    this._syncF2lControls();
  }

  _setF2lSlot(slot) {
    if (!this.isF2L) return;
    const next = normalizeSlot(slot);
    if (!next) return;
    if (next === this.f2lSlot) {
      this._syncF2lControls();
      return;
    }
    this.f2lSlot = next;
    this.f2lPairKeys = f2lSlotCubieKeys(next);
    this._applyAlgorithm();
  }

  _syncLearned() {
    const on = Boolean(this._learned);
    this.learnedBtn.classList.toggle('is-learned', on);
    this.root?.classList.toggle('is-learned', on);
    this.learnedBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.learnedBtn.setAttribute('data-tooltip', on ? 'Learned — click to mark as not learned' : 'Mark this case as learned');
    this.learnedLabel.textContent = on ? 'Learned' : 'Mark as learned';
  }

  _showAddError(message) {
    if (!this.addError) return;
    this.addError.textContent = message || '';
    this.addError.hidden = !message;
  }

  _copyAlg() {
    const alg = this.algs[this.selectedAlg];
    if (!alg) return;
    const text = this.activeAlgText || alg.moves;
    const done = () => {
      if (!this.copyBtn) return;
      const old = this.copyBtn.textContent;
      this.copyBtn.textContent = 'Copied';
      setTimeout(() => { if (this.copyBtn && !this.destroyed) this.copyBtn.textContent = old; }, 1100);
    };
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => {});
      }
    } catch (err) { /* clipboard is optional */ }
  }

  _submitCustomAlg() {
    const raw = String(this.addInput.value || '').trim();
    if (!raw) {
      this._showAddError("Type an algorithm first, e.g. R U R' U'.");
      this.addInput.focus();
      return;
    }
    if (raw.length > 400) {
      this._showAddError('That algorithm is too long (400 characters max).');
      return;
    }
    const res = this.addCustomAlg(raw);
    if (!res || !res.ok) {
      this._showAddError((res && res.error) || 'Could not save that algorithm.');
      return;
    }
    this.addInput.value = '';
    this._showAddError('');
    const index = Number.isFinite(res.index) ? res.index : this.algs.length;
    this._loadAlgorithms(index);
  }

  // --------------------------------------------------------------- playback
  // Deliberate single-step turns (~400 ms quarter / ~550 ms double at 1x),
  // scaled by the playback-speed setting. Continuous replay uses the shorter
  // replayStepDurationFor() pacing plus a ~120 ms beat between moves.
  _durationFor(move) {
    return singleStepDurationFor(move, this.speed);
  }

  // Move name for adjacent states `from -> to`: forward plays moves[from],
  // backward undoes moves[to]. Both are always one step apart.
  _moveForStep(from, to) {
    return to > from ? this.moves[from] : invertMove(this.moves[to]);
  }

  _highlightKeysAt(index) {
    if (!this.highlightEnabled || this.highlightMode === 'off') return [];
    const i = Math.max(0, Math.min(this.states.length - 1, Math.round(Number(index) || 0)));
    return this.stepHighlights[i] || [];
  }

  _movingKeysAt(index) {
    if (this.highlightMode === 'off') return [];
    return this.highlightEnabled ? (this.moveHighlights[index] || []) : [];
  }

  _refreshHighlightVisual() {
    let keys;
    if (this.animTarget != null) {
      const movingIndex = this.animTarget > this.index ? this.index : this.animTarget;
      keys = this._movingKeysAt(movingIndex);
    } else {
      keys = this._highlightKeysAt(this.index);
    }
    this.cubeView?.setHighlight?.(keys);
  }

  _syncHighlightPill() {
    if (this.highlightPill) {
      this.highlightPill.setAttribute('aria-checked', String(this.highlightEnabled));
    }
  }

  setHighlightEnabled(on) {
    const next = Boolean(on);
    if (this.highlightEnabled === next) {
      this._syncHighlightPill();
      return;
    }
    this.highlightEnabled = next;
    this.setHighlighted(next);
    this._syncHighlightPill();
    // While a turn is in flight keep only that turn's moving layer live; the
    // landing highlight is resolved from the current toggle by animateMove.
    this._refreshHighlightVisual();
  }

  // The counter, next-move readout and move strip all follow the last state
  // the cube has actually landed on (`this.index`). While a turn is animating
  // the strip keeps the completed move active and `Next` names the turn in
  // progress; everything advances together when the animation finishes.
  _activeIndex() {
    return this.index > 0 ? this.index - 1 : -1;
  }

  _doneCount() {
    return Math.max(0, this.index - 1);
  }

  _syncUI() {
    if (this.destroyed) return;
    this.moveStrip?.update({ active: this._activeIndex(), done: this._doneCount(), playing: this.playing });
    this.playbackBar?.update({
      playing: this.playing,
      index: this.index,
      total: this.moves.length,
      loop: this.loop,
      speed: this.speed,
      nextMove: this.index < this.moves.length ? this.moves[this.index] : null,
    });
  }

  _waitLoopDelay() {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._loopWait && this._loopWait.timer === timer) this._loopWait = null;
        resolve(true);
      }, LOOP_RESTART_DELAY);
      this._loopWait = { timer, resolve };
    });
  }

  _cancelLoopWait() {
    const wait = this._loopWait;
    if (!wait) return;
    this._loopWait = null;
    clearTimeout(wait.timer);
    wait.resolve(false);
  }

  // Cancellable pause: the boundary beat while an arrow is held, or the short
  // beat between continuous-replay moves.
  _waitBeat(ms = HOLD_BOUNDARY_BEAT_MS) {
    this._cancelBeatWait();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._beatWait && this._beatWait.timer === timer) this._beatWait = null;
        resolve(true);
      }, Math.max(0, ms));
      this._beatWait = { timer, resolve };
    });
  }

  _cancelBeatWait() {
    const wait = this._beatWait;
    if (!wait) return;
    this._beatWait = null;
    clearTimeout(wait.timer);
    wait.resolve(false);
  }

  // Cancellable pause before a held arrow starts scrubbing continuously.
  // Keyup cancels it, so a short tap leaves only its single brisk turn.
  _waitHoldEngage(ms) {
    this._cancelHoldWait();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._holdWait && this._holdWait.timer === timer) this._holdWait = null;
        resolve(true);
      }, Math.max(0, ms));
      this._holdWait = { timer, resolve };
    });
  }

  _cancelHoldWait() {
    const wait = this._holdWait;
    if (!wait) return;
    this._holdWait = null;
    clearTimeout(wait.timer);
    wait.resolve(false);
  }

  // Snap any in-flight turn to its landing state and cancel queued motion.
  // Used by instant navigation (Home/End/scrub, loading another algorithm) and
  // never by normal stepping, holds or click jumps (those use fast commit).
  _settle() {
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.token++;
    this.playing = false;
    this.jumpJob = null;
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    this._animFromDiscrete = false;
    if (this.animTarget != null) {
      const target = this.animTarget;
      this.index = target;
      this.animTarget = null;
      try { this.cubeView?.finishAnimation?.(); } catch (err) { /* ignore */ }
      if (this.cubeView && this.states && this.states[target]) {
        this.cubeView.setFacelets(this.states[target], this._highlightKeysAt(target));
      }
    }
  }

  _hasPendingMotion() {
    return this.playing
      || this.jumpJob != null
      || this._queuedSteps.length > 0
      || this.heldDirectionRef !== 0;
  }

  _startDriver() {
    if (this.destroyed) return;
    const token = this.token;
    if (this._driverToken === token) return;
    this._driverToken = token;
    this._drive(token)
      .catch((err) => {
        console.warn('Follow-along playback failed:', err);
        if (token === this.token && !this.destroyed) {
          this.playing = false;
          this.jumpJob = null;
          this._cancelHoldWait();
          this.heldDirectionRef = 0;
          this._heldSince = 0;
          this._queuedSteps.length = 0;
          this.animTarget = null;
          this._animDiscreteStep = false;
          this._syncUI();
        }
      })
      .finally(() => {
        if (this._driverToken !== token) return;
        this._driverToken = null;
        if (this.destroyed || token !== this.token) return;
        if (this._hasPendingMotion()) this._startDriver();
      });
  }

  // Snap the cube to a landed state with no turn animation (boundary wrap or
  // the skipped portion of a long click-to-jump).
  _applyStepInstant(next) {
    const clamped = clamp(Math.round(Number(next) || 0), 0, this.moves.length);
    this.index = clamped;
    this.animTarget = null;
    this._animFromDiscrete = false;
    this.cubeView.setFacelets(this.states[clamped], this._highlightKeysAt(clamped));
    this._syncUI();
  }

  // Animate one adjacent step. Returns false when a newer action invalidated
  // this driver while the turn was on screen.
  async _animateStep(token, to, moveName, duration, movingIndex) {
    this.animTarget = to;
    // During the turn only the moving layer is outlined; the next state's
    // remaining-piece highlights fade in once animateMove lands.
    this.cubeView.setHighlight(this._movingKeysAt(movingIndex));
    this._syncUI();
    await this.cubeView.animateMove(
      moveName,
      this.states[to],
      duration,
      () => this._highlightKeysAt(to),
      null,
    );
    if (token !== this.token || this.destroyed) return false;
    this.index = to;
    this.animTarget = null;
    this._animFromDiscrete = false;
    this._syncUI();
    return true;
  }

  // One sequential loop handles Play, discrete/held stepping and click jumps.
  // Holds and jumps are driven from here (never from raw keydown repeats), so
  // the cube only wraps when it is actually settled at 0/N or N/N and keyup
  // leaves at most the single in-flight turn to finish.
  async _drive(token) {
    while (!this.destroyed && token === this.token) {
      const N = this.moves.length;
      if (!N) {
        this.playing = false;
        this.jumpJob = null;
        this._cancelHoldWait();
        this.heldDirectionRef = 0;
        this._heldSince = 0;
        this._queuedSteps.length = 0;
        break;
      }

      if (this.playing) {
        if (this.index >= N) {
          if (this.loop) {
            const finished = await this._waitLoopDelay();
            if (this.destroyed || token !== this.token) return;
            if (!finished) continue;
            if (!this.playing || !this.loop || this.index < N) continue;
            this.index = 0;
            this.animTarget = null;
            this.cubeView.setFacelets(this.states[0], this._highlightKeysAt(0));
            this._syncUI();
            continue;
          }
          this.playing = false;
          this._syncUI();
          break;
        }
        const from = this.index;
        const moveName = this.moves[from];
        this._animFromDiscrete = false;
        const ok = await this._animateStep(
          token, from + 1, moveName, replayStepDurationFor(moveName, this.speed), from,
        );
        if (!ok) return;
        // Short beat between replay moves; pause/step/jump/hold cancels it.
        if (this.playing && this.index < N) {
          const beatDone = await this._waitBeat(replayBeatMs(this.speed));
          if (this.destroyed || token !== this.token) return;
          if (!beatDone) continue;
        }
        continue;
      }

      if (this.jumpJob != null) {
        const job = this.jumpJob;
        this.jumpJob = null;
        const target = clamp(Math.round(Number(job.target) || 0), 0, N);
        const from = this.index;
        if (target === from) {
          this.animTarget = null;
          this._syncUI();
          continue;
        }
        const plan = planJump(from, target);
        this._animFromDiscrete = false;
        if (plan.kind === 'skip') {
          // 5+ moves: snap straight to the state before the target, then show
          // only the clicked move landing. No skipped chips flash by.
          const step = plan.steps[0];
          this._applyStepInstant(step.from);
          const moveName = this._moveForStep(step.from, step.to);
          const movingIndex = step.to > step.from ? step.from : step.to;
          const ok = await this._animateStep(
            token, step.to, moveName, jumpSkipFinalDurationFor(moveName, this.speed), movingIndex,
          );
          if (!ok) return;
          continue;
        }
        if (plan.kind === 'single') {
          const step = plan.steps[0];
          const moveName = this._moveForStep(step.from, step.to);
          const movingIndex = step.to > step.from ? step.from : step.to;
          const ok = await this._animateStep(
            token, step.to, moveName, jumpSingleDurationFor(moveName, this.speed), movingIndex,
          );
          if (!ok) return;
          continue;
        }
        // 2-4 moves: chain every turn inside the renderer's rAF loop, with no
        // UI round-trip between turns and one fixed total time budget.
        const steps = plan.steps;
        const first = steps[0];
        const firstMoving = first.to > first.from ? first.from : first.to;
        this.animTarget = target;
        this.cubeView.setHighlight(this._movingKeysAt(firstMoving));
        this._syncUI();
        await this.cubeView.animateSequence(steps.map((step, i) => {
          const next = steps[i + 1];
          const nextMoving = next ? (next.to > next.from ? next.from : next.to) : -1;
          return {
            move: this._moveForStep(step.from, step.to),
            facelets: this.states[step.to],
            duration: step.duration,
            // Same highlight flow as sequential steps: when this turn lands
            // outline the next turn's moving layer (or the final remaining
            // pieces after the last turn).
            highlightKeys: () => (next
              ? this._movingKeysAt(nextMoving)
              : this._highlightKeysAt(target)),
          };
        }));
        if (token !== this.token || this.destroyed) return;
        this.index = target;
        this.animTarget = null;
        this.cubeView.setHighlight(this._highlightKeysAt(target));
        this._syncUI();
        continue;
      }

      const queued = this._queuedSteps.shift();
      if (queued) {
        const dir = queued.dir;
        const from = this.index;
        if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
          // Only wrap once the cube has settled at the boundary.
          this._applyStepInstant(dir > 0 ? 0 : N);
          if (this.heldDirectionRef !== 0) this._holdAfterWrap = true;
          continue;
        }
        const to = clamp(from + dir, 0, N);
        const moveName = this._moveForStep(from, to);
        const duration = queued.brisk ? holdDurationFor(moveName) : this._durationFor(moveName);
        const movingIndex = dir > 0 ? from : to;
        this._animFromDiscrete = !queued.brisk;
        const ok = await this._animateStep(token, to, moveName, duration, movingIndex);
        if (!ok) return;
        continue;
      }

      if (this.heldDirectionRef !== 0) {
        const dir = this.heldDirectionRef;
        if (this._holdAfterWrap) {
          // A tap past the boundary already wrapped; if the key stays down,
          // wait a beat before starting to scrub from the new end.
          this._holdAfterWrap = false;
          const beatDone = await this._waitBeat();
          if (this.destroyed || token !== this.token) return;
          if (!beatDone || this.heldDirectionRef !== dir) continue;
          continue;
        }
        const from = this.index;
        if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
          // Visibly hold at the boundary for a beat before cycling round.
          const beatDone = await this._waitBeat();
          if (this.destroyed || token !== this.token) return;
          if (!beatDone || this.heldDirectionRef !== dir) continue;
          const at = this.index;
          if ((dir > 0 && at >= N) || (dir < 0 && at <= 0)) {
            this._applyStepInstant(dir > 0 ? 0 : N);
          }
          continue;
        }
        // Only a deliberate hold scrubs continuously. A tap must stay a single
        // step even if the key is released slightly after its brisk turn lands.
        const remaining = HOLD_ENGAGE_DELAY_MS - (performance.now() - this._heldSince);
        if (remaining > 0) {
          const armed = await this._waitHoldEngage(remaining);
          if (this.destroyed || token !== this.token) return;
          if (!armed || this.heldDirectionRef !== dir) continue;
          continue;
        }
        const to = clamp(from + dir, 0, N);
        const moveName = this._moveForStep(from, to);
        const movingIndex = dir > 0 ? from : to;
        const ok = await this._animateStep(token, to, moveName, holdDurationFor(moveName), movingIndex);
        if (!ok) return;
        continue;
      }

      break;
    }
    if (token === this.token && !this.destroyed) {
      this.animTarget = null;
      this._syncUI();
    }
  }

  // Pause stops after the turn currently on screen; held keys and queued
  // manual steps are dropped without snapping the cube.
  pause() {
    if (this.destroyed) return;
    this.playing = false;
    this.jumpJob = null;
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    this._syncUI();
  }

  play() {
    if (this.destroyed || this.playing || !this.moves.length) return;
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.jumpJob = null;
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    if (this.animTarget == null && this.index >= this.moves.length) {
      this.index = 0;
      this.cubeView.setFacelets(this.states[0], this._highlightKeysAt(0));
    }
    this.playing = true;
    this._syncUI();
    this._startDriver();
  }

  togglePlay() {
    if (this.playing) this.pause();
    else this.play();
  }

  // Cancel any active hold, autoplay or previous jump and fast-commit the
  // single in-flight turn so a chip click starts toward its target at once.
  _fastCancelForJump() {
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.playing = false;
    this.jumpJob = null;
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    const target = this.animTarget;
    this._animFromDiscrete = false;
    this.token++;
    if (target != null) {
      this.animTarget = null;
      this.index = target;
      try { this.cubeView?.finishAnimation?.(); } catch (err) { /* ignore */ }
      if (this.states[target]) {
        this.cubeView.setFacelets(this.states[target], this._highlightKeysAt(target));
      }
    }
  }

  // Jump to the state after a move chip. Direction is computed from the
  // authoritative landed index; wrap-around never happens for a click.
  goToStep(stateIndex) {
    if (this.destroyed) return;
    const N = this.moves.length;
    if (!N) return;
    this._fastCancelForJump();
    const target = clamp(Math.round(Number(stateIndex) || 0), 0, N);
    if (target === this.index) {
      this.animTarget = null;
      this._syncUI();
      return;
    }
    this.jumpJob = { target };
    this._syncUI();
    this._startDriver();
  }

  // Discrete single-step requests (transport buttons and non-repeat arrow
  // presses). The driver wraps only once the cube is settled at the boundary.
  _queueDiscreteStep(dir) {
    if (this.destroyed) return;
    if (!this.moves.length) return;
    // Rapid follow-up presses retarget at once: fast-commit the in-flight
    // deliberate step to its landing state, then step from there.
    if (this._animFromDiscrete && this.animTarget != null) {
      this._fastCancelForJump();
    } else {
      this._cancelBeatWait();
      this._cancelHoldWait();
    }
    this._cancelLoopWait();
    this.playing = false;
    this.jumpJob = null;
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    this._queuedSteps.push({ dir, brisk: false });
    this._startDriver();
  }

  stepForward() { this._queueDiscreteStep(1); }
  stepBack() { this._queueDiscreteStep(-1); }

  // Instant navigation for Home/End and the scrollbar-equivalent seek paths.
  seekTo(stateIndex) {
    if (this.destroyed) return;
    this._settle();
    const next = clamp(Math.round(Number(stateIndex) || 0), 0, this.moves.length);
    if (next !== this.index) {
      this.index = next;
      this.cubeView.setFacelets(this.states[next], this._highlightKeysAt(next));
    }
    this._syncUI();
  }

  jumpToStart() { this.seekTo(0); }
  jumpToEnd() { this.seekTo(this.moves.length); }

  // First non-repeat arrow keydown arms the hold. OS auto-repeat events are
  // ignored; the driver itself advances one move at a time while the key is
  // down and stops as soon as it is released.
  _beginArrowHold(dir) {
    if (this.destroyed) return;
    const N = this.moves.length;
    if (!N) return;
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.playing = false;
    this.jumpJob = null;
    const now = performance.now();
    if (this.heldDirectionRef !== dir) {
      this._queuedSteps.length = 0;
      this._heldSince = now;
    } else if (!this._heldSince) {
      this._heldSince = now;
    }
    this.heldDirectionRef = dir;
    this._holdAfterWrap = false;
    const from = this.index;
    if (this.animTarget == null) {
      if ((dir > 0 && from >= N) || (dir < 0 && from <= 0)) {
        // A deliberate tap past the boundary wraps immediately (snappy); if
        // the key stays down, the driver waits a beat before stepping on.
        this._applyStepInstant(dir > 0 ? 0 : N);
        this._holdAfterWrap = true;
        this._startDriver();
        return;
      }
    }
    if (this._animFromDiscrete && this.animTarget != null) {
      // A new deliberate arrow press during the single-step turn retargets at
      // once: commit the turn that is on screen, then step from its landing.
      this._fastCancelForJump();
      this.heldDirectionRef = dir;
      this._heldSince = now;
      this._holdAfterWrap = false;
    }
    if (this._queuedSteps.length >= MAX_QUEUED_STEPS) this._queuedSteps.shift();
    // The first move of an arrow press is a deliberate single step; continued
    // holding switches to brisk scrubbing once the hold-engage delay passes.
    this._queuedSteps.push({ dir, brisk: false });
    this._startDriver();
  }

  // Clear the hold and discard every unstarted move; the driver lets only the
  // single in-flight turn settle smoothly and then stops.
  _releaseHeldDirection() {
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    this._cancelBeatWait();
    this._cancelHoldWait();
  }

  handleKeyUp(e) {
    if (this.destroyed) return false;
    const key = e.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return false;
    const dir = key === 'ArrowRight' ? 1 : -1;
    if (this.heldDirectionRef !== dir) return false;
    this._releaseHeldDirection();
    return true;
  }

  handleKeyDown(e) {
    if (this.destroyed) return false;
    const key = e.key;
    if (key === 'Escape') {
      e.preventDefault();
      this.onBack();
      return true;
    }
    if (key !== ' ' && key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return false;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return false;
    if (key === ' ' && e.repeat) return false;
    if (key === ' ' && t && typeof t.closest === 'function' && t.closest('button, a, [role="button"], [role="radio"]')) return false;
    if (key === ' ') {
      e.preventDefault();
      this.togglePlay();
      return true;
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      e.preventDefault();
      if (e.repeat) return true; // never queue OS auto-repeat events
      this._beginArrowHold(key === 'ArrowRight' ? 1 : -1);
      return true;
    }
    if (key === 'Home') { e.preventDefault(); this.jumpToStart(); return true; }
    if (key === 'End') { e.preventDefault(); this.jumpToEnd(); return true; }
    return false;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.token++;
    this._cancelLoopWait();
    this._cancelBeatWait();
    this._cancelHoldWait();
    this.playing = false;
    this.jumpJob = null;
    this.heldDirectionRef = 0;
    this._heldSince = 0;
    this._holdAfterWrap = false;
    this._queuedSteps.length = 0;
    this.animTarget = null;
    this._animFromDiscrete = false;
    this._driverToken = null;
    if (this.root) this.root.removeEventListener('click', this._onRootClick);
    if (this.addForm) this.addForm.removeEventListener('submit', this._onSubmit);
    window.removeEventListener('blur', this._onWindowBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    try { this.moveStrip?.destroy?.(); } catch (err) { /* ignore */ }
    try { this.playbackBar?.destroy?.(); } catch (err) { /* ignore */ }
    try {
      this.cubeView?.finishAnimation?.();
      this.cubeView?.dispose?.();
    } catch (err) { /* ignore */ }
    this.tooltips?.hideNow?.();
    this.moveStrip = null;
    this.playbackBar = null;
    this.cubeView = null;
    this.container.innerHTML = '';
  }
}
