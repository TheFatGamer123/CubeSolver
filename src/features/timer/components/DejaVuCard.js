// Post-solve "Déjà vu" card: compares the solve just recorded with the first
// recorded attempt at the same old scramble. Owned by TimerView; the modal
// backdrop blocks timing shortcuts until dismissed.
import { formatSolveResult } from '../timerEngine.js';
import { formatDejaVuHeadline } from '../dejaVu.js';
import { escapeHtml, formatTimestamp, blurOnPointer, prefersReducedMotion } from '../util.js';

export class DejaVuCard {
  constructor(host, handlers = {}) {
    this.host = host;
    this.onViewOriginal = handlers.onViewOriginal || (() => {});
    this.onClose = handlers.onClose || (() => this.close());
    this.isOpen = false;
    this.comparison = null;
    this.decimals = 2;
    this.canViewOriginal = false;
    this._closeTimer = 0;
    this._previousFocus = null;
    this._inerted = [];

    this.host.addEventListener('click', (e) => {
      if (!this.isOpen) return;
      const view = e.target.closest('[data-dejavu-view-original]');
      if (view) {
        if (view.disabled || !this.canViewOriginal) return;
        blurOnPointer(e, view);
        this.onViewOriginal(String(this.comparison?.firstAttempt?.id || ''));
        return;
      }
      const closeBtn = e.target.closest('[data-dejavu-close]');
      if (closeBtn) {
        blurOnPointer(e, closeBtn);
        this.onClose();
        return;
      }
      const backdrop = this.host.querySelector('.timer-modal-backdrop');
      if (backdrop && e.target === backdrop) this.onClose();
    });

    this.host.addEventListener('keydown', (e) => {
      if (!this.isOpen || e.key !== 'Tab') return;
      const card = this.host.querySelector('[data-dejavu-card]');
      if (!card) return;
      const focusable = Array.from(card.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) {
        e.preventDefault();
        card.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !card.contains(active)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !card.contains(active)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    });
  }

  open(comparison, options = {}) {
    if (!comparison) return;
    const alreadyOpen = this.isOpen;
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    if (!alreadyOpen) {
      this._previousFocus = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
      this._makeBackgroundInert();
    }
    this.comparison = comparison;
    this.decimals = options.decimals === 3 ? 3 : 2;
    this.canViewOriginal = options.canViewOriginal === true;
    this.isOpen = true;
    this._render({ entering: !prefersReducedMotion() });
    const card = this.host.querySelector('.timer-dejavu-card');
    if (card && typeof card.focus === 'function') card.focus({ preventScroll: true });
  }

  _makeBackgroundInert() {
    this._restoreBackgroundInert();
    const host = this.host;
    const skipTags = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT']);
    for (const el of Array.from(document.body.children)) {
      if (el === host || el.contains(host) || host.contains(el)) continue;
      if (skipTags.has(el.tagName)) continue;
      this._inerted.push({ el, wasInert: Boolean(el.inert) });
      try { el.inert = true; } catch { /* older engines ignore inert */ }
    }
  }

  _restoreBackgroundInert() {
    for (const { el, wasInert } of this._inerted) {
      try { el.inert = wasInert; } catch { /* ignore */ }
    }
    this._inerted = [];
  }

  _restoreFocus() {
    const prev = this._previousFocus;
    this._previousFocus = null;
    if (!prev || !prev.isConnected || typeof prev.focus !== 'function') return;
    try { prev.focus({ preventScroll: true }); } catch { /* ignore */ }
  }

  _render({ entering = false } = {}) {
    const comparison = this.comparison;
    if (!comparison) {
      this.host.innerHTML = '';
      return;
    }
    const opening = entering ? ' is-opening' : '';
    const current = comparison.currentSolve;
    const first = comparison.firstAttempt;
    const currentText = formatSolveResult(current, this.decimals);
    const firstText = formatSolveResult(first, this.decimals);
    const headline = formatDejaVuHeadline(comparison, this.decimals);
    const tone = comparison.outcome === 'faster'
      ? 'good'
      : comparison.outcome === 'slower' ? 'bad' : 'neutral';
    const firstDate = formatTimestamp(first?.timestamp);
    const scramble = comparison.scramble || '';
    const viewButton = this.canViewOriginal
      ? '<button class="btn btn-ghost btn-sm" data-dejavu-view-original type="button">View first attempt</button>'
      : '';
    this.host.innerHTML = `<div class="timer-modal-backdrop${opening}" data-dejavu-backdrop>
      <div class="timer-modal-card timer-dejavu-card${opening}" data-dejavu-card role="dialog" aria-modal="true" aria-labelledby="timer-dejavu-headline" tabindex="-1">
        <button class="timer-modal-close" data-dejavu-close type="button" aria-label="Close Déjà vu card">×</button>
        <div class="timer-dejavu-eyebrow">Déjà vu</div>
        <div class="timer-dejavu-headline is-${tone}" id="timer-dejavu-headline" data-dejavu-outcome>${escapeHtml(headline)}</div>
        <div class="timer-dejavu-sub">You've solved this scramble before. This is how this attempt compares with your first.</div>
        <div class="timer-dejavu-compare">
          <div class="timer-dejavu-cell is-current">
            <span class="timer-dejavu-cell-label">This attempt</span>
            <span class="timer-dejavu-time${currentText === 'DNF' ? ' is-dnf' : ''}" data-dejavu-current>${escapeHtml(currentText)}</span>
          </div>
          <span class="timer-dejavu-vs" aria-hidden="true">vs</span>
          <div class="timer-dejavu-cell">
            <span class="timer-dejavu-cell-label">First attempt</span>
            <span class="timer-dejavu-time${firstText === 'DNF' ? ' is-dnf' : ''}" data-dejavu-first>${escapeHtml(firstText)}</span>
            <span class="timer-dejavu-date">${escapeHtml(firstDate)}</span>
          </div>
        </div>
        <div class="timer-dejavu-scramble-label">Scramble</div>
        <div class="timer-dejavu-scramble" data-dejavu-scramble>${escapeHtml(scramble)}</div>
        <div class="timer-dejavu-actions">
          ${viewButton}
          <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" data-dejavu-close type="button">Continue</button>
        </div>
      </div>
    </div>`;
  }

  close(immediate = false) {
    if (!this.isOpen && !this.host.firstElementChild) return;
    const wasOpen = this.isOpen;
    this.isOpen = false;
    this.comparison = null;
    this.canViewOriginal = false;
    if (wasOpen) {
      this._restoreBackgroundInert();
      this._restoreFocus();
    }
    const backdrop = this.host.querySelector('.timer-modal-backdrop');
    const card = this.host.querySelector('.timer-modal-card');
    if (immediate || !backdrop || !card || prefersReducedMotion()) {
      clearTimeout(this._closeTimer);
      this._closeTimer = 0;
      this.host.innerHTML = '';
      return;
    }
    if (backdrop.classList.contains('is-closing')) return;
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    backdrop.classList.remove('is-opening');
    card.classList.remove('is-opening');
    backdrop.classList.add('is-closing');
    card.classList.add('is-closing');
    this._closeTimer = setTimeout(() => {
      this._closeTimer = 0;
      if (this.isOpen) return;
      this.host.innerHTML = '';
    }, 140);
  }

  destroy() {
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    this._restoreBackgroundInert();
    this._previousFocus = null;
    this.isOpen = false;
    this.comparison = null;
    this.canViewOriginal = false;
    this.host.innerHTML = '';
  }
}
