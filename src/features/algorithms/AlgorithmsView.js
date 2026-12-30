// CFOP Algorithm Library browser.
//
// Top stage tabs (F2L / OLL / PLL), compact search + All/Learned/To learn
// filter, collapsible groups and a responsive icon grid of static SVG cards.
// Clicking a card opens FollowAlongView in place of the library. Progress
// (learned cases + custom algorithms) is saved through core/storage.js.
import {
  LIBRARY_STAGES,
  LIBRARY_STAGE_BY_KEY,
  LIBRARY_TOTAL_CASES,
  caseAlgorithms,
  caseMatchesQuery,
  normalizeQuery,
} from './data/index.js';
import { buildAlgorithmStates } from './caseState.js';
import {
  emptyLibraryProgress, loadLibraryProgress, saveLibraryProgress, sanitizeLibraryProgress,
} from '../../core/storage.js';
import { parseAlg, centersReturnHome } from '../../core/cubeState.js';
import { CaseCard } from '../../components/CaseCard.js';
import { FollowAlongView } from '../../components/FollowAlongView.js';
import { PLL_LEGEND_ROWS, pllLegendSwatch } from '../../components/CaseSvgIcon.js';
import { CaseHoverPreview } from './CaseHoverPreview.js';
import { sanitizePreferences } from '../../core/preferences.js';
import { libraryPaletteFrom } from '../../core/customization.js';
import { blurOnPointer, escapeHtml } from './util.js';
import './algorithms.css';

const MAX_CUSTOM_ALGS = 8;
const MAX_ALG_CHARS = 400;
const SEARCH_DEBOUNCE_MS = 100;
const STAGE_ORDER = LIBRARY_STAGES.map((s) => s.key);
const PLL_ICON_MODES = ['blocks', 'both', 'arrows'];
const CHEVRON = '<svg class="alg-cat-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export class AlgorithmsView {
  constructor(container, options = {}) {
    this.container = container;
    this.tooltips = options.tooltips || null;
    this.getHighlight = typeof options.getHighlight === 'function' ? options.getHighlight : () => true;
    this.setHighlight = typeof options.setHighlight === 'function' ? options.setHighlight : () => {};
    this.onLearnedChange = typeof options.onLearnedChange === 'function' ? options.onLearnedChange : null;
    this.onPreferencesChange = typeof options.onPreferencesChange === 'function' ? options.onPreferencesChange : null;
    this.active = false;
    this.destroyed = false;
    this.stage = 'f2l';
    this.query = '';
    this.filter = 'all';
    this.f2lEO = 'all'; // all | good | bad
    this.f2lLayout = 'stage'; // stage | mirror
    this.collapsed = new Set(); // "stage:group"
    this.progress = emptyLibraryProgress();
    this.loaded = false;
    this.follow = null;
    this.legendOpen = false;
    this._openedCase = null;
    this._savedScroll = 0;
    this._saveChain = Promise.resolve();
    this._loadPromise = null;
    this._pendingOps = [];
    this._searchTimer = 0;
    this._composing = false;
    this._renderedQueryKey = '';
    this.preferences = sanitizePreferences(options.preferences);
    this.customization = options.customization || null;
    this.accentColor = options.accentColor || null;
    this._pllPaletteKey = this._paletteSignature();

    this._renderShell();
    // One shared preview viewer for the whole library. It creates its WebGL
    // cube lazily on the first OLL/PLL hover and reuses it for every case.
    this.hoverPreview = new CaseHoverPreview({
      preferences: this.preferences,
      customization: this.customization,
      accentColor: this.accentColor,
      getCustomAlgs: (stage, id) => this._customAlgs(stage, id),
      isLearned: (stage, id) => this._isLearned(stage, id),
    });
    this.hoverPreview.attach(this.groupsEl);
    this._bind();
    this._renderLibrary();

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onDocPointerDown = (e) => this._handleDocPointerDown(e);
    this._onResize = () => {
      if (!this.active) return;
      this._positionTabIndicator();
      if (this.legendOpen) this._positionLegendPopover();
    };
    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('pointerdown', this._onDocPointerDown, true);
    window.addEventListener('resize', this._onResize);
    this._loadPromise = this._loadProgress();
  }

  // ------------------------------------------------------------------ shell
  _renderShell() {
    const tabs = LIBRARY_STAGES.map((stage) => `<button class="alg-tab" type="button" role="tab" data-stage-tab="${stage.key}" aria-selected="false" aria-controls="alg-cats" tabindex="-1">
        <span class="alg-tab-label">${escapeHtml(stage.label)}</span>
        <span class="alg-tab-count" data-tab-count="${stage.key}"></span>
      </button>`).join('');
    const legendRows = PLL_LEGEND_ROWS.map((row) => `
              <li class="pll-legend-row" data-legend-kind="${row.kind}">
                ${pllLegendSwatch(row.kind)}
                <div class="pll-legend-copy">
                  <div class="pll-legend-title"><strong>${escapeHtml(row.name)}</strong><span class="pll-legend-tag">${escapeHtml(row.tag)}</span></div>
                  <p class="pll-legend-desc">${escapeHtml(row.copy)}</p>
                </div>
              </li>`).join('');

    this.container.innerHTML = `
      <div class="alg-library" data-pane="library">
        <header class="alg-head">
          <div class="alg-head-copy">
            <div class="eyebrow">Speedsolving reference</div>
            <h2 class="alg-title">CFOP Algorithm Library</h2>
            <p class="alg-sub">F2L, OLL and PLL cases with speedsolving-first algorithms: fingertricks, difficulty, trade-offs and trigger recipes. Open a case to follow it in 3D — the cube starts from the inverse of the algorithm and solves as you play.</p>
          </div>
          <div class="alg-progress" aria-live="polite" tabindex="0" data-tooltip-placement="bottom" data-progress-box>
            <div class="alg-progress-top">
              <span class="alg-progress-dot" aria-hidden="true"></span>
              <span class="alg-progress-text" data-progress-text>Loading progress…</span>
            </div>
            <div class="alg-progress-track" aria-hidden="true"><span class="alg-progress-fill" data-progress-fill></span></div>
          </div>
        </header>

        <div class="alg-toolbar">
          <div class="alg-tabs" role="tablist" aria-label="CFOP stage">
            ${tabs}
            <span class="alg-tab-indicator" aria-hidden="true"></span>
          </div>
          <div class="alg-search">
            <svg class="alg-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15.6 15.6 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
            <label class="sr-only" for="alg-search-input">Search cases, numbers or algorithms</label>
            <input class="alg-search-input" id="alg-search-input" data-search type="search" placeholder="Search name, number or algorithm" autocomplete="off" spellcheck="false" />
            <button class="alg-search-clear" type="button" data-clear-search aria-label="Clear search" hidden>×</button>
          </div>
          <div class="alg-filters" role="group" aria-label="Filter cases">
            <button class="alg-filter-btn is-active" type="button" data-filter="all" aria-pressed="true">All</button>
            <button class="alg-filter-btn" type="button" data-filter="learned" aria-pressed="false">Learned</button>
            <button class="alg-filter-btn" type="button" data-filter="to-learn" aria-pressed="false">To learn</button>
          </div>
          <span class="alg-count" data-count></span>
        </div>

        <div class="f2l-context" data-f2l-context hidden>
          <span class="f2l-context-label">EO</span>
          <div class="f2l-modes" role="group" aria-label="Filter F2L by edge orientation" data-f2l-eo-modes>
            <button class="alg-filter-btn f2l-mode-btn" type="button" data-f2l-eo="all" aria-pressed="true">All</button>
            <button class="alg-filter-btn f2l-mode-btn" type="button" data-f2l-eo="good" aria-pressed="false">Good EO</button>
            <button class="alg-filter-btn f2l-mode-btn" type="button" data-f2l-eo="bad" aria-pressed="false">Bad EO</button>
          </div>
          <span class="f2l-context-label f2l-context-gap">Layout</span>
          <div class="f2l-modes" role="group" aria-label="Group F2L cases" data-f2l-layout-modes>
            <button class="alg-filter-btn f2l-mode-btn" type="button" data-f2l-layout="stage" aria-pressed="true">By stage</button>
            <button class="alg-filter-btn f2l-mode-btn" type="button" data-f2l-layout="mirror" aria-pressed="false">Mirror pairs</button>
          </div>
        </div>

        <div class="pll-context" data-pll-context hidden>
          <span class="pll-context-label">Diagram</span>
          <div class="pll-modes" role="group" aria-label="PLL diagram style" data-pll-modes hidden>
            <button class="alg-filter-btn pll-mode-btn" type="button" data-pll-mode="blocks" aria-pressed="false">Blocks</button>
            <button class="alg-filter-btn pll-mode-btn" type="button" data-pll-mode="both" aria-pressed="false">Both</button>
            <button class="alg-filter-btn pll-mode-btn" type="button" data-pll-mode="arrows" aria-pressed="false">Arrows</button>
          </div>
          <div class="pll-legend" data-pll-legend hidden>
            <button class="pll-legend-btn" type="button" data-pll-legend-btn aria-label="PLL symbol legend" aria-haspopup="dialog" aria-expanded="false" aria-controls="pll-legend-pop">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.75" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9.55 9.5a2.5 2.5 0 1 1 3.93 2.05c-.73.5-1.48 1.03-1.48 2.15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="16.55" r="1.05" fill="currentColor"/></svg>
            </button>
            <div class="pll-legend-pop" id="pll-legend-pop" data-pll-legend-pop role="dialog" aria-label="PLL symbol legend" hidden>
              <div class="pll-legend-head">
                <strong>PLL symbol legend</strong>
                <span>What the dashed lines, outlines and arrows in each case icon mean.</span>
              </div>
              <ul class="pll-legend-list">${legendRows}
              </ul>
              <p class="pll-legend-foot">Front (<code>F</code>) is always at the bottom, matching the 3D preview. Outer strips show side sticker colors.</p>
            </div>
          </div>
        </div>

        <div class="alg-cats" id="alg-cats" data-groups></div>
        <div class="alg-empty" data-empty hidden>
          <strong>No cases match.</strong>
          <span data-empty-detail>Try a different search or filter.</span>
          <div><button class="btn btn-sm btn-ghost" type="button" data-reset-filters>Show all cases</button></div>
        </div>

        <footer class="alg-credit">Case numbering and reference usage: <a href="https://reco.nz/" target="_blank" rel="noopener">reco.nz</a> · <a href="https://cubology.app/3x3/cfop/f2l/" target="_blank" rel="noopener">Cubology</a>. Algorithm picks, fingertricks and notes curated for two-handed speedsolving.</footer>
      </div>
      <div class="alg-follow-host" data-pane="follow" hidden></div>`;

    const q = (sel) => this.container.querySelector(sel);
    this.libEl = q('[data-pane="library"]');
    this.followHost = q('[data-pane="follow"]');
    this.tabsEl = q('.alg-tabs');
    this.tabButtons = [...this.container.querySelectorAll('[data-stage-tab]')];
    this.tabIndicator = q('.alg-tab-indicator');
    this.tabCounts = Object.fromEntries(this.tabButtons.map((btn) => [btn.dataset.stageTab, q(`[data-tab-count="${btn.dataset.stageTab}"]`)]));
    this.searchInput = q('[data-search]');
    this.clearSearchBtn = q('[data-clear-search]');
    this.filterButtons = [...this.container.querySelectorAll('[data-filter]')];
    this.f2lContextEl = q('[data-f2l-context]');
    this.f2lEOButtons = [...this.container.querySelectorAll('[data-f2l-eo]')];
    this.f2lLayoutButtons = [...this.container.querySelectorAll('[data-f2l-layout]')];
    this.pllContextEl = q('[data-pll-context]');
    this.pllModesEl = q('[data-pll-modes]');
    this.pllModeButtons = this.pllModesEl ? [...this.pllModesEl.querySelectorAll('[data-pll-mode]')] : [];
    this.pllLegendEl = q('[data-pll-legend]');
    this.pllLegendBtn = q('[data-pll-legend-btn]');
    this.pllLegendPop = q('[data-pll-legend-pop]');
    this.countEl = q('[data-count]');
    this.groupsEl = q('[data-groups]');
    this.emptyEl = q('[data-empty]');
    this.emptyDetailEl = q('[data-empty-detail]');
    this.progressEl = q('.alg-progress');
    this.progressText = q('[data-progress-text]');
    this.progressFill = q('[data-progress-fill]');
    this.resetFiltersBtn = q('[data-reset-filters]');
  }

  _bind() {
    this.tabsEl.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-stage-tab]');
      if (!tab) return;
      this.setStage(tab.dataset.stageTab);
      blurOnPointer(e, tab);
    });

    this.searchInput.addEventListener('input', (e) => {
      this._queueSearchRender(Boolean(e.isComposing));
    });
    this.searchInput.addEventListener('compositionstart', () => {
      this._composing = true;
      this._cancelSearchRender();
    });
    this.searchInput.addEventListener('compositionend', () => {
      this._composing = false;
      this._queueSearchRender();
    });
    this.clearSearchBtn.addEventListener('click', (e) => {
      this._setQuery('');
      this.searchInput.focus({ preventScroll: true });
      blurOnPointer(e, this.clearSearchBtn);
    });

    for (const btn of this.filterButtons) {
      btn.addEventListener('click', (e) => {
        const filter = btn.dataset.filter;
        if (!filter || filter === this.filter) return;
        this.filter = filter;
        this._renderGroups();
        this._syncToolbar();
        blurOnPointer(e, btn);
      });
    }

    this.f2lContextEl?.addEventListener('click', (e) => {
      const eoBtn = e.target.closest('[data-f2l-eo]');
      if (eoBtn) {
        this._setF2lEO(eoBtn.dataset.f2lEo);
        blurOnPointer(e, eoBtn);
        return;
      }
      const layoutBtn = e.target.closest('[data-f2l-layout]');
      if (layoutBtn) {
        this._setF2lLayout(layoutBtn.dataset.f2lLayout);
        blurOnPointer(e, layoutBtn);
      }
    });

    this.pllModesEl?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pll-mode]');
      if (!btn) return;
      this._setPllMode(btn.dataset.pllMode);
      blurOnPointer(e, btn);
    });

    this.pllLegendBtn?.addEventListener('click', (e) => {
      this._toggleLegend();
      blurOnPointer(e, this.pllLegendBtn);
    });

    this.resetFiltersBtn.addEventListener('click', (e) => {
      this.filter = 'all';
      this.f2lEO = 'all';
      this.f2lLayout = 'stage';
      this._setQuery('');
      blurOnPointer(e, this.resetFiltersBtn);
    });

    this.groupsEl.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-group-toggle]');
      if (toggle) {
        const section = toggle.closest('.alg-cat');
        if (!section) return;
        this.hoverPreview?.hideNow();
        const key = section.dataset.groupKey || '';
        const forced = Boolean(normalizeQuery(this.query)) || this.filter !== 'all'
          || (this.stage === 'f2l' && (this.f2lEO !== 'all' || this.f2lLayout === 'mirror'));
        if (!forced) {
          const collapsed = !section.classList.contains('is-collapsed');
          section.classList.toggle('is-collapsed', collapsed);
          toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
          const body = section.querySelector('.alg-cat-body');
          if (body) body.hidden = collapsed;
          if (collapsed) this.collapsed.add(key);
          else this.collapsed.delete(key);
        }
        blurOnPointer(e, toggle);
        return;
      }
      const card = e.target.closest('.case-card');
      if (card) {
        const stage = card.dataset.stage || this.stage;
        const id = card.dataset.caseId;
        this.hoverPreview?.hideNow();
        blurOnPointer(e, card);
        if (id) this.openCase(stage, id);
      }
    });
  }

  // --------------------------------------------------------------- progress
  _applyLearned(progress, stage, id, learned) {
    if (!LIBRARY_STAGE_BY_KEY[stage]) return;
    const set = new Set(progress.learned[stage] || []);
    if (learned) set.add(id);
    else set.delete(id);
    progress.learned[stage] = [...set];
  }

  _applyCustom(progress, key, moves) {
    if (!key || !moves) return;
    const list = (progress.customAlgs[key] || []).slice();
    if (!list.includes(moves) && list.length < MAX_CUSTOM_ALGS) list.push(moves);
    if (list.length) progress.customAlgs[key] = list;
  }

  async _loadProgress() {
    let loaded = emptyLibraryProgress();
    try {
      loaded = sanitizeLibraryProgress(await loadLibraryProgress());
    } catch (err) {
      console.warn('Could not load library progress:', err);
    }
    if (this.destroyed) return;
    // A click can land before the stored progress read resolves (for example
    // on a slow disk). Replay those edits on top of the stored file instead of
    // letting the late read erase them.
    const pending = this._pendingOps;
    this._pendingOps = [];
    for (const op of pending) {
      if (op.kind === 'learned') this._applyLearned(loaded, op.stage, op.id, op.learned);
      else if (op.kind === 'custom') this._applyCustom(loaded, op.key, op.moves);
    }
    this.progress = loaded;
    this.loaded = true;
    this._refreshProgress();
    if (!this.follow) this._renderGroups();
    this._notifyLearnedChange(null);
  }

  _notifyLearnedChange(stage) {
    if (!this.onLearnedChange) return;
    try {
      this.onLearnedChange(stage, stage ? this.getLearned(stage) : null);
    } catch (err) {
      console.warn('Learned-change handler failed:', err);
    }
  }

  _persist() {
    this._saveChain = this._saveChain
      .then(() => this._loadPromise)
      .then(() => {
        if (this.destroyed) return false;
        return saveLibraryProgress(sanitizeLibraryProgress(this.progress));
      })
      .catch((err) => {
        console.warn('Could not save library progress:', err);
        return false;
      });
  }

  /** Wait for the initial read and every queued save (used before quitting for an update). */
  async flush() {
    await this._loadPromise;
    await this._saveChain;
    return true;
  }

  _isLearned(stage, id) {
    return (this.progress.learned[stage] || []).includes(id);
  }

  /** Copy of the learned case IDs for one stage (used by the Trainer). */
  getLearned(stage) {
    const list = this.progress && this.progress.learned ? this.progress.learned[stage] : null;
    return Array.isArray(list) ? list.slice() : [];
  }

  _hoverPreviewEnabled() {
    return Boolean(this.preferences.libraryPreview.enabled);
  }

  _hoverPreviewForCurrentStage() {
    return (this.stage === 'oll' || this.stage === 'pll') && this._hoverPreviewEnabled();
  }

  _libraryPalette() {
    const palette = this.customization && this.customization.cube ? this.customization.cube.palette : null;
    return libraryPaletteFrom(palette || undefined);
  }

  _paletteSignature() {
    const palette = this._libraryPalette();
    return ['U', 'D', 'F', 'B', 'L', 'R'].map((face) => String(palette[face] || '').toUpperCase()).join(',');
  }

  _setF2lEO(value) {
    if (!['all', 'good', 'bad'].includes(value) || value === this.f2lEO) return;
    this.f2lEO = value;
    this._renderGroups();
    this._syncToolbar();
  }

  _setF2lLayout(value) {
    if (!['stage', 'mirror'].includes(value) || value === this.f2lLayout) return;
    this.f2lLayout = value;
    this._renderGroups();
    this._syncToolbar();
  }

  _setPllMode(mode) {
    if (!PLL_ICON_MODES.includes(mode) || mode === this.preferences.pllIconMode) return;
    const next = sanitizePreferences({ ...this.preferences, pllIconMode: mode });
    this.preferences = next;
    this._syncToolbar();
    if (!this.follow) this._renderGroups();
    this.onPreferencesChange?.(next);
  }

  /** Apply new app preferences (preview on/off, motion, reduced motion, PLL mode). */
  setPreferences(preferences) {
    const next = sanitizePreferences(preferences);
    if (JSON.stringify(next) === JSON.stringify(this.preferences)) return;
    this.preferences = next;
    this.hoverPreview?.setPreferences(next);
    this.follow?.setPreferences?.(next);
    this._syncToolbar();
    if (!this.follow) this._renderGroups();
  }

  /** Apply live cube/theme customization to the library previews and follow-along. */
  setAppearance(customization, accentColor = null) {
    this.customization = customization;
    if (accentColor) this.accentColor = accentColor;
    this.hoverPreview?.setAppearance?.(this.customization, this.accentColor);
    this.follow?.setAppearance?.(this.customization, this.accentColor);
    const key = this._paletteSignature();
    if (key !== this._pllPaletteKey) {
      this._pllPaletteKey = key;
      if (!this.follow) this._renderGroups();
    }
  }

  _customAlgs(stage, id) {
    return (this.progress.customAlgs[`${stage}:${id}`] || []).slice();
  }

  setLearned(stage, id, learned) {
    if (!LIBRARY_STAGE_BY_KEY[stage]) return;
    const next = Boolean(learned);
    if (this._isLearned(stage, id) === next) return;
    this._applyLearned(this.progress, stage, id, next);
    if (!this.loaded) this._pendingOps.push({ kind: 'learned', stage, id, learned: next });
    this._persist();
    this._refreshProgress();
    if (!this.follow) this._renderGroups();
    this._notifyLearnedChange(stage);
  }

  addCustomAlg(stage, id, raw) {
    const stageData = LIBRARY_STAGE_BY_KEY[stage];
    const item = stageData && stageData.cases.find((c) => c.id === id);
    if (!item) return { ok: false, error: 'Case not found.' };
    const text = String(raw ?? '').trim();
    if (!text) return { ok: false, error: "Type an algorithm first, e.g. R U R' U'." };
    if (text.length > MAX_ALG_CHARS) return { ok: false, error: `That algorithm is too long (${MAX_ALG_CHARS} characters max).` };
    let moves;
    try {
      moves = parseAlg(text);
    } catch (err) {
      return { ok: false, error: "Could not read that algorithm. Use moves like R, U', F2, r, M or x." };
    }
    if (!moves.length) return { ok: false, error: 'Type at least one move.' };
    const canonical = moves.join(' ');
    let info;
    try {
      info = buildAlgorithmStates(moves);
    } catch (err) {
      return { ok: false, error: 'Could not apply that algorithm to the cube.' };
    }
    // A line whose whole-cube rotations / slice turns do not return the centers
    // home would start the follow-along from a rotated frame, so reject it.
    if (!centersReturnHome(moves) || !info.solved) {
      return { ok: false, error: 'That algorithm does not end on a solved cube (net rotation left over). Add the cancelling rotation or remove it.' };
    }
    const key = `${stage}:${id}`;
    const customs = (this.progress.customAlgs[key] || []).slice();
    const baseMoves = (item.algs || []).map((a) => {
      try { return parseAlg(a.moves).join(' '); } catch (err) { return String(a.moves || '').trim(); }
    });
    if (baseMoves.includes(canonical)) {
      return { ok: true, moves: canonical, duplicate: true, index: baseMoves.indexOf(canonical) };
    }
    const existing = customs.indexOf(canonical);
    if (existing >= 0) {
      return { ok: true, moves: canonical, duplicate: true, index: baseMoves.length + existing };
    }
    if (customs.length >= MAX_CUSTOM_ALGS) {
      return { ok: false, error: `You can save up to ${MAX_CUSTOM_ALGS} custom algorithms per case.` };
    }
    customs.push(canonical);
    this.progress.customAlgs[key] = customs;
    if (!this.loaded) this._pendingOps.push({ kind: 'custom', key, moves: canonical });
    this._persist();
    return { ok: true, moves: canonical, index: (item.algs || []).length + customs.length - 1 };
  }

  // --------------------------------------------------------------- rendering
  _refreshProgress() {
    let learnedTotal = 0;
    const breakdown = [];
    for (const stage of LIBRARY_STAGES) {
      const total = stage.cases.length;
      const learned = Math.min(total, (this.progress.learned[stage.key] || []).length);
      learnedTotal += learned;
      breakdown.push(`${stage.label} ${learned}/${total}`);
      const el = this.tabCounts[stage.key];
      if (el) el.textContent = `${learned}/${total}`;
    }
    const summary = `${learnedTotal} of ${LIBRARY_TOTAL_CASES} cases learned`;
    const tip = this.loaded ? `${summary}: ${breakdown.join(' · ')}` : 'Loading progress…';
    if (this.progressText) {
      this.progressText.textContent = this.loaded ? summary : 'Loading progress…';
    }
    if (this.progressFill) {
      const pct = LIBRARY_TOTAL_CASES ? (learnedTotal / LIBRARY_TOTAL_CASES) * 100 : 0;
      this.progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    }
    if (this.progressEl) {
      this.progressEl.classList.toggle('has-learned', learnedTotal > 0);
      this.progressEl.dataset.tooltip = tip;
      this.progressEl.setAttribute('title', tip);
      this.progressEl.setAttribute('aria-label', tip);
    }
  }

  _syncTabs() {
    for (const btn of this.tabButtons) {
      const active = btn.dataset.stageTab === this.stage;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    }
  }

  _syncToolbar() {
    if (this.clearSearchBtn) this.clearSearchBtn.hidden = !this.searchInput.value;
    for (const btn of this.filterButtons) {
      const active = btn.dataset.filter === this.filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const onF2l = this.stage === 'f2l';
    if (this.f2lContextEl) this.f2lContextEl.hidden = !onF2l;
    for (const btn of this.f2lEOButtons) {
      const active = btn.dataset.f2lEo === this.f2lEO;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const btn of this.f2lLayoutButtons) {
      const active = btn.dataset.f2lLayout === this.f2lLayout;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const onPll = this.stage === 'pll';
    if (this.pllContextEl) this.pllContextEl.hidden = !onPll;
    if (this.pllModesEl) {
      this.pllModesEl.hidden = !onPll;
      const mode = this.preferences.pllIconMode;
      for (const btn of this.pllModeButtons) {
        const active = btn.dataset.pllMode === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }
    if (this.pllLegendEl) {
      this.pllLegendEl.hidden = !onPll;
      if (!onPll && this.legendOpen) this._toggleLegend(false);
    }
  }

  _toggleLegend(force) {
    const next = force === undefined ? !this.legendOpen : Boolean(force);
    const open = next && this.stage === 'pll' && Boolean(this.pllLegendPop);
    this.legendOpen = open;
    if (this.pllLegendPop) this.pllLegendPop.hidden = !open;
    if (this.pllLegendBtn) {
      this.pllLegendBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      this.pllLegendBtn.classList.toggle('is-active', open);
    }
    if (open) {
      this.hoverPreview?.hideNow();
      this._positionLegendPopover();
    }
  }

  _closeLegend() {
    if (this.legendOpen) this._toggleLegend(false);
  }

  _handleDocPointerDown(e) {
    if (this.destroyed || !this.legendOpen) return;
    const wrap = this.pllLegendEl;
    if (wrap && e.target instanceof Node && wrap.contains(e.target)) return;
    this._toggleLegend(false);
  }

  _positionLegendPopover() {
    const pop = this.pllLegendPop;
    if (!pop || pop.hidden) return;
    pop.style.right = '0px';
    const margin = 12;
    const viewport = document.documentElement.clientWidth || window.innerWidth;
    const rect = pop.getBoundingClientRect();
    if (rect.left < margin) pop.style.right = `${rect.left - margin}px`;
    else if (rect.right > viewport - margin) pop.style.right = `${rect.right - (viewport - margin)}px`;
  }

  _cancelSearchRender() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = 0;
    }
  }

  _queueSearchRender(composing = false) {
    this.query = this.searchInput.value;
    this._syncToolbar();
    this._cancelSearchRender();
    if (this.destroyed || this._composing || composing) return;
    if (normalizeQuery(this.query) === this._renderedQueryKey) return;
    this._searchTimer = setTimeout(() => {
      this._searchTimer = 0;
      if (this.destroyed || this._composing) return;
      if (normalizeQuery(this.query) === this._renderedQueryKey) return;
      this._renderGroups();
      this._syncToolbar();
    }, SEARCH_DEBOUNCE_MS);
  }

  _setQuery(value) {
    this.searchInput.value = value;
    this.query = value;
    this._cancelSearchRender();
    this._renderGroups();
    this._syncToolbar();
  }

  _renderLibrary() {
    if (!this.libEl) return;
    this._syncTabs();
    this._syncToolbar();
    this._refreshProgress();
    this._renderGroups();
    if (this.active) this._positionTabIndicator();
  }

  _positionTabIndicator() {
    if (!this.tabIndicator || !this.tabsEl || this.libEl.hidden) return;
    const activeTab = this.tabButtons.find((btn) => btn.classList.contains('is-active'));
    if (!activeTab || !this.tabsEl.offsetWidth) return;
    const hostRect = this.tabsEl.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    if (!tabRect.width) return;
    const left = tabRect.left - hostRect.left - this.tabsEl.clientLeft + this.tabsEl.scrollLeft;
    const width = tabRect.width;
    this.tabIndicator.style.width = `${width}px`;
    this.tabIndicator.style.transform = `translate3d(${left}px, 0, 0)`;
  }

  _renderGroups() {
    if (!this.groupsEl) return;
    this._cancelSearchRender();
    this.hoverPreview?.hideNow();
    const stageData = LIBRARY_STAGE_BY_KEY[this.stage];
    if (!stageData) return;
    const learnedSet = new Set(this.progress.learned[this.stage] || []);
    const query = normalizeQuery(this.query);
    this._renderedQueryKey = query;
    const isF2l = this.stage === 'f2l';
    const eoFilter = isF2l ? this.f2lEO : 'all';
    const mirrorLayout = isF2l && this.f2lLayout === 'mirror';
    const filtering = this.filter !== 'all' || eoFilter !== 'all';
    const forceOpen = Boolean(query) || filtering || mirrorLayout;
    const pllOpts = this.stage === 'pll'
      ? { pllMode: this.preferences.pllIconMode, palette: this._libraryPalette() }
      : {};
    let visible = 0;
    const parts = [];
    const matches = (c) => {
      const learned = learnedSet.has(c.id);
      if (this.filter === 'learned' && !learned) return false;
      if (this.filter === 'to-learn' && learned) return false;
      if (eoFilter !== 'all' && c.eo !== eoFilter) return false;
      if (!query) return true;
      return caseMatchesQuery(c, query, this._customAlgs(this.stage, c.id));
    };
    const cardsFor = (cases) => cases.map((c) => CaseCard(this.stage, c, {
      learned: learnedSet.has(c.id),
      customAlgs: this._customAlgs(this.stage, c.id),
      hoverPreview: this._hoverPreviewForCurrentStage(),
      ...pllOpts,
    })).join('');
    const sectionHtml = ({ key, label, cue, allCount, learnedCount, countLabel, gridHtml, gridClass = 'alg-grid' }) => {
      const collapsed = !forceOpen && this.collapsed.has(key);
      const complete = allCount > 0 && learnedCount === allCount;
      return `<section class="alg-cat${collapsed ? ' is-collapsed' : ''}" data-group-key="${escapeHtml(key)}">
        <button class="alg-cat-toggle" type="button" data-group-toggle="${escapeHtml(key)}" aria-expanded="${collapsed ? 'false' : 'true'}">
          ${CHEVRON}
          <span class="alg-cat-name">${escapeHtml(label)}</span>
          <span class="alg-cat-count">${escapeHtml(String(countLabel))}</span>
          <span class="alg-cat-learned${complete ? ' is-complete' : ''}">${complete ? '<span class="alg-cat-check" aria-hidden="true">✓</span>' : ''}${learnedCount} / ${allCount} learned</span>
        </button>
        <div class="alg-cat-body"${collapsed ? ' hidden' : ''}>
          <p class="alg-cat-cue">${escapeHtml(cue || '')}</p>
          <div class="${escapeHtml(gridClass)}">${gridHtml}</div>
        </div>
      </section>`;
    };

    if (mirrorLayout) {
      const byId = new Map(stageData.cases.map((c) => [c.id, c]));
      const seen = new Set();
      const pairs = [];
      for (const c of stageData.cases) {
        if (seen.has(c.id)) continue;
        const mirrorId = c.mirrorOf;
        if (!mirrorId || mirrorId === c.id) {
          seen.add(c.id);
          continue;
        }
        const mate = byId.get(mirrorId);
        if (!mate) {
          seen.add(c.id);
          continue;
        }
        seen.add(c.id);
        seen.add(mate.id);
        pairs.push([c, mate]);
      }
      const symmetric = stageData.cases.filter((c) => c.mirrorOf === c.id);
      const pairAll = pairs.flat();
      const pairCards = [];
      let visiblePairs = 0;
      for (const pair of pairs) {
        const matched = pair.filter(matches);
        if (!matched.length) continue;
        visible += matched.length;
        visiblePairs += 1;
        pairCards.push(`<div class="f2l-mirror-pair" data-mirror-pair="${escapeHtml(pair.map((c) => c.id).join('|'))}">${cardsFor(matched)}</div>`);
      }
      if (pairCards.length) {
        const pairLearned = pairAll.filter((c) => learnedSet.has(c.id)).length;
        parts.push(sectionHtml({
          key: `${this.stage}:Mirror pairs`,
          label: 'Mirror pairs',
          cue: 'Each case sits beside its FR-diagonal mirror. Open a case to jump to its twin from the detail view.',
          allCount: pairAll.length,
          learnedCount: pairLearned,
          countLabel: visiblePairs === pairs.length ? `${pairs.length} pairs` : `${visiblePairs} / ${pairs.length} pairs`,
          gridHtml: pairCards.join(''),
          gridClass: 'f2l-mirror-grid',
        }));
      }
      const selfMatched = symmetric.filter(matches);
      if (selfMatched.length) {
        visible += selfMatched.length;
        const selfLearned = symmetric.filter((c) => learnedSet.has(c.id)).length;
        parts.push(sectionHtml({
          key: `${this.stage}:Self-symmetric`,
          label: 'Self-symmetric',
          cue: 'These three cases mirror onto themselves.',
          allCount: symmetric.length,
          learnedCount: selfLearned,
          countLabel: selfMatched.length === symmetric.length ? String(symmetric.length) : `${selfMatched.length} / ${symmetric.length}`,
          gridHtml: cardsFor(selfMatched),
        }));
      }
    } else {
      for (const group of stageData.groups) {
        const allCases = stageData.cases.filter((c) => c.group === group.label);
        const cases = allCases.filter(matches);
        if (!cases.length) continue;
        visible += cases.length;
        const key = `${this.stage}:${group.label}`;
        const learnedCount = allCases.filter((c) => learnedSet.has(c.id)).length;
        const countLabel = cases.length === allCases.length ? String(allCases.length) : `${cases.length} / ${allCases.length}`;
        parts.push(sectionHtml({
          key,
          label: group.label,
          cue: group.cue,
          allCount: allCases.length,
          learnedCount,
          countLabel,
          gridHtml: cardsFor(cases),
        }));
      }
    }

    this.groupsEl.innerHTML = parts.join('');
    const totalCases = stageData.cases.length;
    if (this.countEl) {
      this.countEl.textContent = visible === totalCases ? `${totalCases} cases` : `${visible} of ${totalCases} cases`;
    }
    const empty = visible === 0;
    this.emptyEl.hidden = !empty;
    this.groupsEl.hidden = empty;
    if (empty) {
      let detail = 'Try a different search or filter.';
      if (query) {
        const where = this.filter === 'learned' ? ' among learned cases' : this.filter === 'to-learn' ? ' among cases to learn' : '';
        detail = `No ${stageData.label} cases match “${this.query.trim()}”${where}.`;
      } else if (this.filter === 'learned') {
        detail = `No ${stageData.label} cases are marked as learned yet.`;
      } else if (this.filter === 'to-learn') {
        detail = `Every ${stageData.label} case is already marked as learned.`;
      } else if (isF2l && eoFilter !== 'all') {
        detail = `No F2L cases match the ${eoFilter === 'good' ? 'Good' : 'Bad'} EO filter.`;
      }
      this.emptyDetailEl.textContent = detail;
    }
  }

  setStage(stage) {
    if (!LIBRARY_STAGE_BY_KEY[stage] || stage === this.stage) return;
    this._closeLegend();
    this.hoverPreview?.hideNow();
    this.stage = stage;
    this._syncTabs();
    this._syncToolbar();
    this._renderGroups();
    if (this.groupsEl) {
      this.groupsEl.classList.remove('is-stage-enter');
      void this.groupsEl.offsetWidth;
      this.groupsEl.classList.add('is-stage-enter');
    }
    requestAnimationFrame(() => this._positionTabIndicator());
  }

  // --------------------------------------------------------------- follow-along
  openCase(stage, id) {
    const stageData = LIBRARY_STAGE_BY_KEY[stage];
    const item = stageData && stageData.cases.find((c) => c.id === id);
    if (!item || this.follow) return;
    this._closeLegend();
    this.hoverPreview?.hideNow();
    this.tooltips?.hideNow?.();
    this._savedScroll = this.container.scrollTop || 0;
    this._mountFollow(stage, stageData, item, id);
  }

  _mountFollow(stage, stageData, item, id) {
    this._openedCase = { stage, id };
    this.libEl.hidden = true;
    this.followHost.hidden = false;
    this.container.scrollTop = 0;
    this.follow = new FollowAlongView(this.followHost, {
      stage,
      stageLabel: stageData.label,
      item,
      caseKey: `${stage}:${id}`,
      tooltips: this.tooltips,
      preferences: this.preferences,
      customization: this.customization,
      accentColor: this.accentColor,
      onBack: () => this.closeFollow(),
      onOpenCase: (targetStage, targetId) => this._switchFollowCase(targetStage, targetId),
      isLearned: () => this._isLearned(stage, id),
      setLearned: (learned) => this.setLearned(stage, id, learned),
      getCustomAlgs: () => this._customAlgs(stage, id),
      addCustomAlg: (raw) => this.addCustomAlg(stage, id, raw),
      onOrbit: () => this.tooltips?.hideNow?.(),
      isHighlighted: () => this.getHighlight(),
      setHighlighted: (on) => this.setHighlight(on),
    });
  }

  // Mirror-jump inside FollowAlongView: replace the detail in place while
  // keeping the library scroll position saved for the eventual Back click.
  _switchFollowCase(stage, id) {
    const stageData = LIBRARY_STAGE_BY_KEY[stage];
    const item = stageData && stageData.cases.find((c) => c.id === id);
    if (!item || !this.follow) return;
    const prev = this.follow;
    this.follow = null;
    if (prev) {
      try { prev.destroy(); } catch (err) { console.warn('Could not switch follow-along cleanly:', err); }
    }
    this.followHost.innerHTML = '';
    this.tooltips?.hideNow?.();
    this._mountFollow(stage, stageData, item, id);
  }

  closeFollow() {
    if (!this.follow) return;
    this._destroyFollow(true);
  }

  _destroyFollow(restore) {
    const follow = this.follow;
    const opened = this._openedCase;
    this.follow = null;
    if (follow) {
      try { follow.destroy(); } catch (err) { console.warn('Could not close follow-along cleanly:', err); }
    }
    this.followHost.innerHTML = '';
    this.followHost.hidden = true;
    this.libEl.hidden = false;
    this.tooltips?.hideNow?.();
    this._renderLibrary();
    if (this.active && restore) {
      this.container.scrollTop = this._savedScroll;
      // Focus right away (the restored library is already in the DOM) and
      // again on the next frame so a deferred focus-fixup from removing the
      // follow view cannot leave focus on <body>.
      const focusOpened = () => {
        if (!opened) return;
        const cards = [...this.libEl.querySelectorAll('.case-card')];
        const target = cards.find((el) => (el.dataset.stage || this.stage) === opened.stage && el.dataset.caseId === opened.id);
        if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
      };
      focusOpened();
      requestAnimationFrame(() => {
        if (!this.active || this.follow) return;
        this._positionTabIndicator();
        focusOpened();
      });
    }
  }

  // ------------------------------------------------------------------ keyboard
  _onKeyUp = (e) => {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'algorithms') return;
    if (this.follow) this.follow.handleKeyUp(e);
  };

  _handleKeyDown(e) {
    if (this.destroyed || !this.active) return;
    if (document.body.dataset.view !== 'algorithms') return;
    if (e.key === 'Escape' && this.legendOpen) {
      e.preventDefault();
      const restoreFocus = Boolean(this.pllLegendEl?.contains(document.activeElement));
      this._toggleLegend(false);
      if (restoreFocus) this.pllLegendBtn?.focus({ preventScroll: true });
      return;
    }
    if (this.follow) {
      this.follow.handleKeyDown(e);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tab = e.target && e.target.closest ? e.target.closest('[data-stage-tab]') : null;
    if (tab && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const idx = STAGE_ORDER.indexOf(this.stage);
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const next = STAGE_ORDER[(idx + dir + STAGE_ORDER.length) % STAGE_ORDER.length];
      this.setStage(next);
      const nextBtn = this.tabButtons.find((b) => b.dataset.stageTab === next);
      nextBtn?.focus({ preventScroll: true });
    }
  }

  // ------------------------------------------------------------------ lifecycle
  show() {
    if (this.destroyed) return;
    this.active = true;
    this.container.hidden = false;
    if (!this.follow) this._renderLibrary();
    requestAnimationFrame(() => {
      if (this.active) this._positionTabIndicator();
    });
  }

  hide() {
    if (this.destroyed) return;
    this.active = false;
    this._closeLegend();
    this.hoverPreview?.hideNow();
    if (this.follow) this._destroyFollow(false);
    this.tooltips?.hideNow?.();
    this.container.hidden = true;
  }

  destroy() {
    if (this.destroyed) return;
    this._cancelSearchRender();
    this._closeLegend();
    this.destroyed = true;
    this.hoverPreview?.destroy();
    this.hoverPreview = null;
    if (this.follow) {
      try { this.follow.destroy(); } catch (err) { /* ignore */ }
      this.follow = null;
    }
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('pointerdown', this._onDocPointerDown, true);
    window.removeEventListener('resize', this._onResize);
    this.container.innerHTML = '';
  }
}
