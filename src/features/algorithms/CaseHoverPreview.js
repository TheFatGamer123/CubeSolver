// Single shared 3D hover preview for OLL / PLL cards in the Algorithm Library.
//
// One floating card (mounted on document.body) and one WebGL CubeView are
// reused for every hovered card. Hovering swaps the cube to the setup pose
// (inverse of the recommended algorithm, exactly like FollowAlongView) instead
// of creating a renderer per card, so browsing 57 OLL + 21 PLL cards never
// touches the browser's WebGL context limit.
//
// The card is pointer-events:none and fixed at 0,0; a rAF loop only translates
// it with translate3d to follow the cursor, flipping near the right/bottom
// edges and staying clear of the 48 px frameless titlebar. In cursor-tilt
// mode the same loop also leans the card and turns the cube toward the pointer
// (Marvel-Rivals-style look-at-cursor), while the grid tile stays flat 2D.
import { CubeView } from '../../components/CubeViewport3D.js';
import { LIBRARY_COLOR_MAP, buildAlgorithmStates } from './caseState.js';
import { LIBRARY_STAGE_BY_KEY, primaryAlgorithm } from './data/index.js';
import { sanitizePreferences } from '../../core/preferences.js';
import { defaultCustomization, cubeAppearanceFor } from '../../core/customization.js';

const REVEAL_DELAY_MS = 150;
const HANDOFF_GRACE_MS = 110;
const CURSOR_OFFSET = 20;
const EDGE_MARGIN = 12;
const TITLEBAR_CLEARANCE = 56; // 48 px titlebar + 8 px breathing room
const CARD_FALLBACK_W = 216;
const CARD_FALLBACK_H = 264;
// Pointer tilt: card rotation in degrees at the edges of the hovered tile.
const CARD_TILT_MAX_X = 4.5;
const CARD_TILT_MAX_Y = 6.5;
const CARD_TILT_EASE = 0.22;

export class CaseHoverPreview {
  constructor(options = {}) {
    this.host = null;
    this._attached = false;
    this._destroyed = false;
    this.preferences = sanitizePreferences(options.preferences);
    this.customization = options.customization || defaultCustomization();
    this.accentColor = options.accentColor || null;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });
    this.getCustomAlgs = typeof options.getCustomAlgs === 'function' ? options.getCustomAlgs : () => [];
    this.isLearned = typeof options.isLearned === 'function' ? options.isLearned : () => false;
    this.onCubeError = typeof options.onCubeError === 'function' ? options.onCubeError : null;

    this.cubeView = null;
    this._cubeFailed = false;
    this.visible = false;
    this._pending = null;
    this._current = null;
    this._revealTimer = 0;
    this._hideTimer = 0;

    this._pointer = { x: 0, y: 0 };
    this._hasPointer = false;
    this._cardW = CARD_FALLBACK_W;
    this._cardH = CARD_FALLBACK_H;
    this._lastPos = { x: NaN, y: NaN };
    this._posRaf = 0;
    this._cardTiltX = 0;
    this._cardTiltY = 0;
    this._tiltCss = '';
    this._motionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

    this._onPointerOver = (e) => this._handlePointerOver(e);
    this._onPointerOut = (e) => this._handlePointerOut(e);
    this._onPointerLeave = () => this.hide();
    this._onPointerMove = (e) => this._handlePointerMove(e);
    this._onPointerDown = () => this.hideNow();
    this._onScroll = () => this.hideNow();
    this._onBlur = () => this.hideNow();
    this._onResize = () => {
      if (!this.visible) return;
      this._measure();
      this._positionNow();
    };
    this._onKeyDown = (e) => {
      if (e.key === 'Escape') this.hideNow();
    };
    this._onVisibility = () => {
      if (document.visibilityState === 'hidden') this.hideNow();
    };
    this._tickPosition = this._tickPosition.bind(this);

    this._buildDom();
  }

  // ------------------------------------------------------------------- DOM
  _buildDom() {
    const root = document.createElement('div');
    root.className = 'case-hover-preview';
    root.setAttribute('aria-hidden', 'true');
    root.dataset.stage = '';
    root.dataset.caseId = '';
    root.innerHTML = `
      <div class="case-hover-preview-tilt" data-hover-tilt>
        <div class="case-hover-preview-card">
          <div class="case-hover-cube" data-hover-cube></div>
          <div class="case-hover-foot">
            <div class="case-hover-head">
              <span class="case-hover-title" data-hover-title></span>
              <span class="case-hover-dot" data-hover-dot aria-hidden="true"></span>
            </div>
            <div class="case-hover-sub">
              <span class="case-hover-subgroup" data-hover-subgroup></span>
              <span class="case-hover-alg" data-hover-alg></span>
            </div>
          </div>
        </div>
      </div>`;
    this.root = root;
    this.tiltEl = root.querySelector('[data-hover-tilt]');
    this.cubeMount = root.querySelector('[data-hover-cube]');
    this.titleEl = root.querySelector('[data-hover-title]');
    this.dotEl = root.querySelector('[data-hover-dot]');
    this.subgroupEl = root.querySelector('[data-hover-subgroup]');
    this.algEl = root.querySelector('[data-hover-alg]');
    this._writeTilt(0, 0);
    document.body.appendChild(root);
  }

  // ---------------------------------------------------------------- wiring
  attach(host) {
    if (this._attached || this._destroyed || !host) return;
    this.host = host;
    this._attached = true;
    host.addEventListener('pointerover', this._onPointerOver);
    host.addEventListener('pointerout', this._onPointerOut);
    host.addEventListener('pointerleave', this._onPointerLeave);
    host.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('scroll', this._onScroll, { capture: true, passive: true });
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('resize', this._onResize, { passive: true });
    document.addEventListener('keydown', this._onKeyDown, true);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  _detach() {
    if (!this._attached) return;
    this._attached = false;
    const host = this.host;
    if (host) {
      host.removeEventListener('pointerover', this._onPointerOver);
      host.removeEventListener('pointerout', this._onPointerOut);
      host.removeEventListener('pointerleave', this._onPointerLeave);
      host.removeEventListener('pointerdown', this._onPointerDown);
    }
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('scroll', this._onScroll, { capture: true });
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('keydown', this._onKeyDown, true);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.host = null;
  }

  setPreferences(preferences) {
    const next = sanitizePreferences(preferences);
    const prev = this.preferences;
    this.preferences = next;
    if (!next.libraryPreview.enabled) {
      this.hideNow();
      return;
    }
    if (this.cubeView && next.libraryPreview.motion !== prev.libraryPreview.motion) {
      this.cubeView.setIdleMotion(next.libraryPreview.motion);
    }
    if (this.cubeView && next.cubeStyle !== prev.cubeStyle) {
      this.cubeView.setCubeStyle(next.cubeStyle);
    }
    if (next.libraryPreview.motion !== 'tilt' || next.reduceMotion) {
      this._resetCardTilt();
      this.cubeView?.setLookTarget(0, 0);
    }
  }

  /** Apply live cube palette/finish/highlight customization to the preview. */
  setAppearance(customization, accentColor = null) {
    this.customization = customization || defaultCustomization();
    if (accentColor) this.accentColor = accentColor;
    this._cubeAppearance = cubeAppearanceFor(this.customization, this.accentColor, { library: true });
    this.cubeView?.applyCubeCustomization?.(this._cubeAppearance, this._cubeAppearance.accentColor);
  }

  _prefersReducedMotion() {
    if (document.documentElement?.classList.contains('reduce-motion')) return true;
    return Boolean(this._motionQuery?.matches);
  }

  _resetCardTilt() {
    this._cardTiltX = 0;
    this._cardTiltY = 0;
    this._writeTilt(0, 0);
  }

  _writeTilt(rx, ry) {
    if (!this.tiltEl) return;
    const rxText = (Math.abs(rx) < 0.005 ? 0 : rx).toFixed(2);
    const ryText = (Math.abs(ry) < 0.005 ? 0 : ry).toFixed(2);
    const css = `rotateX(${rxText}deg) rotateY(${ryText}deg)`;
    if (css === this._tiltCss) return;
    this._tiltCss = css;
    this.tiltEl.style.transform = css;
  }

  // ---------------------------------------------------------------- hover
  _cardFromEvent(e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function' || !this.host) return null;
    const card = target.closest('.case-card');
    return card && this.host.contains(card) ? card : null;
  }

  _handlePointerMove(e) {
    if (e.pointerType === 'touch') return;
    const x = Number(e.clientX);
    const y = Number(e.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._pointer.x = x;
    this._pointer.y = y;
    this._hasPointer = true;
  }

  _handlePointerOver(e) {
    if (this._destroyed || e.pointerType === 'touch') return;
    const card = this._cardFromEvent(e);
    if (!card) return;
    this._handlePointerMove(e);
    this._clearHide();
    if (!this.preferences.libraryPreview.enabled) return;
    const stage = card.dataset.stage;
    const id = card.dataset.caseId;
    if (!id || (stage !== 'oll' && stage !== 'pll')) return;
    const key = `${stage}:${id}`;
    if (this.visible && this._current && this._current.key === key) return;
    if (!this.visible && this._pending && this._pending.key === key && this._revealTimer) return;

    this._pending = { key, stage, id, card };
    if (this.visible) {
      // Handoff between cards while already visible: swap state immediately.
      this._clearReveal();
      this._showCase(stage, id, card);
      return;
    }
    // Reveal from blank space: wait briefly so quick pass-through sweeps stay quiet.
    this._clearReveal();
    this._revealTimer = window.setTimeout(() => {
      this._revealTimer = 0;
      const pending = this._pending;
      if (!pending || pending.key !== key) return;
      if (!this.preferences.libraryPreview.enabled) return;
      this._showCase(stage, id, card);
    }, REVEAL_DELAY_MS);
  }

  _handlePointerOut(e) {
    const card = this._cardFromEvent(e);
    if (!card) return;
    const related = e.relatedTarget;
    if (related && card.contains(related)) return;
    if (!this.visible && this._pending && this._pending.card === card) {
      this._pending = null;
      this._clearReveal();
      return;
    }
    if (this.visible && this._current && this._current.card === card) {
      this._scheduleHide();
    }
  }

  _scheduleHide() {
    this._clearHide();
    this._hideTimer = window.setTimeout(() => {
      this._hideTimer = 0;
      this.hide();
    }, HANDOFF_GRACE_MS);
  }

  _clearReveal() {
    if (!this._revealTimer) return;
    clearTimeout(this._revealTimer);
    this._revealTimer = 0;
  }

  _clearHide() {
    if (!this._hideTimer) return;
    clearTimeout(this._hideTimer);
    this._hideTimer = 0;
  }

  // ---------------------------------------------------------------- cube
  _ensureCube() {
    if (this.cubeView) return true;
    if (this._cubeFailed) return false;
    try {
      this.cubeView = new CubeView(this.cubeMount, {
        colorMap: LIBRARY_COLOR_MAP,
        cubeStyle: this.preferences.cubeStyle,
        interactive: false,
        active: false,
        idleMotion: this.preferences.libraryPreview.motion,
        zoom: 1.32,
        fov: 34,
        palette: this._cubeAppearance.palette,
        finish: this._cubeAppearance.finish,
        highlight: this._cubeAppearance.highlight,
        accentColor: this._cubeAppearance.accentColor,
      });
      this.cubeView.setDimMode?.('dim');
      this.cubeView.setHighlight?.([], { immediate: true });
      const canvas = this.cubeView.renderer?.domElement;
      canvas?.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this._cubeFailed = true;
        this.hideNow();
        this.onCubeError?.('context-lost');
      }, { once: true });
      return true;
    } catch (err) {
      console.warn('3D hover preview unavailable:', err);
      this._cubeFailed = true;
      this.cubeView = null;
      this.cubeMount.innerHTML = '';
      this.onCubeError?.(err);
      return false;
    }
  }

  _showCase(stage, id, card) {
    if (this._destroyed) return;
    const stageData = LIBRARY_STAGE_BY_KEY[stage];
    const item = stageData && stageData.cases.find((c) => c.id === id);
    if (!item) return;
    const customAlgs = this.getCustomAlgs(stage, id) || [];
    const primary = primaryAlgorithm(item, customAlgs);
    if (!primary || !primary.moves) return;
    let state = '';
    try {
      state = buildAlgorithmStates(primary.moves).states[0];
    } catch (err) {
      console.warn(`Could not prepare hover preview for ${stage}:${id}:`, err);
      return;
    }
    if (!state) return;
    if (!this._ensureCube()) {
      this._pending = null;
      return;
    }

    // Footer content.
    let learned = false;
    try { learned = Boolean(this.isLearned(stage, id)); } catch (err) { learned = false; }
    const footer = hoverPreviewFooter(item, primary, learned);
    this.titleEl.textContent = footer.title;
    this.subgroupEl.textContent = footer.subgroup;
    this.subgroupEl.hidden = !footer.subgroup;
    this.algEl.textContent = footer.alg;
    this.algEl.hidden = !footer.alg;
    this.dotEl.classList.toggle('is-learned', footer.learned);
    this.dotEl.setAttribute('aria-label', footer.learned ? 'Learned' : 'Not learned');

    try {
      // Empty highlight + 'dim' mode keeps the whole cube at full brightness;
      // no algorithm animation runs inside the preview.
      this.cubeView.setFacelets(state, []);
      this.cubeView.setDimMode?.('dim');
      this.cubeView.setIdleMotion(this.preferences.libraryPreview.motion);
    } catch (err) {
      console.warn(`Could not display hover preview for ${stage}:${id}:`, err);
      this._pending = null;
      this.hideNow();
      return;
    }

    this._pending = null;
    this._clearHide();
    this._current = { key: `${stage}:${id}`, stage, id, card };
    this.root.dataset.stage = stage;
    this.root.dataset.caseId = id;

    if (!this._hasPointer) {
      const rect = card.getBoundingClientRect();
      this._pointer.x = rect.left + rect.width / 2;
      this._pointer.y = rect.top + rect.height / 2;
    }

    this.visible = true;
    this.root.classList.add('is-visible');
    this._resetCardTilt();
    this.cubeView.resetIdlePose();
    this.cubeView.setLookTarget(0, 0);
    this._measure();
    this._positionNow();
    this.cubeView.setActive(true);
    this._updateTilt();
    this._startPositionLoop();
  }

  // -------------------------------------------------------------- position
  _measure() {
    this._cardW = this.root.offsetWidth || CARD_FALLBACK_W;
    this._cardH = this.root.offsetHeight || CARD_FALLBACK_H;
  }

  _positionNow() {
    if (!this.visible) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const w = this._cardW;
    const h = this._cardH;
    const px = this._pointer.x;
    const py = this._pointer.y;
    const topMin = Math.max(EDGE_MARGIN, TITLEBAR_CLEARANCE);

    let x = px + CURSOR_OFFSET;
    let y = py + CURSOR_OFFSET;
    // Flip to the opposite side of the cursor near the right/bottom edges.
    if (x + w > vw - EDGE_MARGIN) x = px - w - CURSOR_OFFSET;
    if (y + h > vh - EDGE_MARGIN) y = py - h - CURSOR_OFFSET;
    const maxX = Math.max(EDGE_MARGIN, vw - w - EDGE_MARGIN);
    const maxY = Math.max(topMin, vh - h - EDGE_MARGIN);
    x = Math.min(Math.max(x, EDGE_MARGIN), maxX);
    y = Math.min(Math.max(y, topMin), maxY);
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (rx === this._lastPos.x && ry === this._lastPos.y) return;
    this._lastPos.x = rx;
    this._lastPos.y = ry;
    this.root.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
  }

  _startPositionLoop() {
    if (this._posRaf) return;
    this._posRaf = requestAnimationFrame(this._tickPosition);
  }

  _stopPositionLoop() {
    if (!this._posRaf) return;
    cancelAnimationFrame(this._posRaf);
    this._posRaf = 0;
  }

  _tickPosition() {
    this._posRaf = 0;
    if (!this.visible || this._destroyed) return;
    this._positionNow();
    this._updateTilt();
    this._posRaf = requestAnimationFrame(this._tickPosition);
  }

  // ----------------------------------------------------------- cursor tilt
  _pointerLocal() {
    const card = this._current?.card;
    if (!card || !card.isConnected || !this._hasPointer) return { x: 0, y: 0 };
    return pointerTiltFromRect(this._pointer.x, this._pointer.y, card.getBoundingClientRect());
  }

  _updateTilt() {
    if (!this.visible) return;
    const cube = this.cubeView;
    const active = this.preferences.libraryPreview.motion === 'tilt' && !this._prefersReducedMotion();
    if (!active) {
      if (this._cardTiltX !== 0 || this._cardTiltY !== 0) this._resetCardTilt();
      cube?.setLookTarget(0, 0);
      return;
    }
    // Pointer coordinates over the hovered tile drive both the card lean and
    // the cube look-at direction. Both are smoothed: the card here, the cube
    // camera inside CubeView's own rAF loop.
    const local = this._pointerLocal();
    this._cardTiltX += (-local.y * CARD_TILT_MAX_X - this._cardTiltX) * CARD_TILT_EASE;
    this._cardTiltY += (local.x * CARD_TILT_MAX_Y - this._cardTiltY) * CARD_TILT_EASE;
    if (Math.abs(this._cardTiltX) < 0.005) this._cardTiltX = 0;
    if (Math.abs(this._cardTiltY) < 0.005) this._cardTiltY = 0;
    this._writeTilt(this._cardTiltX, this._cardTiltY);
    cube?.setLookTarget(local.x, local.y);
  }

  // --------------------------------------------------------------- hide/end
  hide() {
    this._clearReveal();
    this._clearHide();
    this._pending = null;
    if (!this.visible) return;
    this.visible = false;
    this._current = null;
    this.root.classList.remove('is-visible');
    this._stopPositionLoop();
    this.cubeView?.setActive(false);
  }

  hideNow() {
    if (!this.visible) {
      this.hide();
      return;
    }
    this.root.classList.add('is-instant');
    this.hide();
    // Commit the snap to opacity 0 while the transition is disabled, then drop
    // the helper class on the next frame so the next reveal still fades in.
    // Forcing layout before hide() is not enough: rAF can remove is-instant
    // before the browser resolves the removed is-visible state.
    void this.root.offsetWidth;
    requestAnimationFrame(() => this.root?.classList.remove('is-instant'));
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this.hide();
    this._detach();
    try {
      this.cubeView?.dispose();
    } catch (err) {
      console.warn('Could not dispose hover preview cube:', err);
    }
    this.cubeView = null;
    this.root?.remove();
    this.root = null;
  }
}

export default CaseHoverPreview;

function clampUnit(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

/**
 * Normalize a pointer position inside a rect to -1..1 per axis (left/top -1,
 * right/bottom +1, clamped). Invalid or zero-size rects return the centre.
 */
export function pointerTiltFromRect(px, py, rect) {
  const width = Number(rect && rect.width);
  const height = Number(rect && rect.height);
  if (!(width > 0) || !(height > 0)) return { x: 0, y: 0 };
  return {
    x: clampUnit(((Number(px) - Number(rect.left)) / width - 0.5) * 2),
    y: clampUnit(((Number(py) - Number(rect.top)) / height - 0.5) * 2),
  };
}

// Kept here so the component is the single source of truth for footer copy.
export function hoverPreviewFooter(item, primary, learned) {
  const subgroup = item && item.subgroup && item.subgroup !== item.group ? item.subgroup : (item && item.group) || '';
  return {
    title: String((item && (item.name || item.id)) || ''),
    subgroup: String(subgroup || ''),
    alg: String((primary && primary.moves) || ''),
    learned: Boolean(learned),
  };
}
