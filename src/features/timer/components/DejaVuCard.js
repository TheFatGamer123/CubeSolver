// Post-solve "Déjà vu" card: compares the solve just recorded with the first
// recorded attempt at the same old scramble. Owned by TimerView; the modal
// backdrop blocks timing shortcuts until dismissed.
import {
  formatDejaVuAttempt, formatDejaVuFirstDate, formatDejaVuHeadline, formatDejaVuPercent,
} from '../dejaVu.js';
import { escapeHtml, blurOnPointer, prefersReducedMotion } from '../util.js';

const COPY_FEEDBACK_MS = 1400;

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
    this._copyTimer = 0;
    this._copySeq = 0;
    this._previousFocus = null;
    this._inerted = [];
    this._onDocKeyDown = (e) => this._handleDocumentKeyDown(e);
    document.addEventListener('keydown', this._onDocKeyDown, true);

    this.host.addEventListener('click', (e) => {
      if (!this.isOpen) return;
      const copy = e.target.closest('[data-dejavu-copy]');
      if (copy) {
        blurOnPointer(e, copy);
        this._copyScramble();
        return;
      }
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
  }

  _handleDocumentKeyDown(e) {
    if (!this.isOpen || e.isComposing) return;
    const key = typeof e.key === 'string' ? e.key : '';
    if (key === 'Tab') {
      this._trapFocus(e);
      return;
    }
    const dismiss = key === 'Escape' || key === 'Esc' || e.code === 'Escape'
      || key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter'
      || key === ' ' || key === 'Spacebar' || e.code === 'Space';
    if (!dismiss) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    this.onClose();
  }

  _trapFocus(e) {
    if (!this.isOpen) return;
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
  }

  open(comparison, options = {}) {
    if (!comparison) return;
    const alreadyOpen = this.isOpen;
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    clearTimeout(this._copyTimer);
    this._copyTimer = 0;
    this._copySeq++;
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
    const currentAttempt = formatDejaVuAttempt(current, this.decimals);
    const firstAttempt = formatDejaVuAttempt(first, this.decimals);
    const headline = formatDejaVuHeadline(comparison, this.decimals);
    const outcome = comparison.outcome || 'unrated';
    const tone = outcome === 'faster' ? 'is-good'
      : outcome === 'slower' ? 'is-bad'
        : outcome === 'same' ? 'is-neutral' : 'is-unrated';
    const percent = formatDejaVuPercent(comparison.currentMs, comparison.firstMs);
    const currentMeta = `Just now${percent ? ` · ${percent}` : ''}`;
    const penaltyTag = (attempt) => (attempt.plus2
      ? ' · <span class="timer-dejavu-penalty" data-dejavu-penalty>(+2)</span>'
      : '');
    const currentMetaHtml = `${escapeHtml(currentMeta)}${penaltyTag(currentAttempt)}`;
    const firstMetaHtml = `${escapeHtml(formatDejaVuFirstDate(first?.timestamp))}${penaltyTag(firstAttempt)}`;
    const scramble = comparison.scramble || '';
    const viewButton = this.canViewOriginal
      ? '<button class="btn btn-ghost btn-sm" data-dejavu-view-original type="button">View first attempt</button>'
      : '';
    this.host.innerHTML = `<div class="timer-modal-backdrop timer-dejavu-backdrop${opening}" data-dejavu-backdrop>
      <div class="timer-modal-card timer-dejavu-card ${tone}${opening}" data-dejavu-card data-outcome="${escapeHtml(outcome)}" role="dialog" aria-modal="true" aria-labelledby="timer-dejavu-headline" aria-describedby="timer-dejavu-sub" tabindex="-1">
        <button class="timer-modal-close" data-dejavu-close type="button" aria-label="Close Déjà vu card">×</button>
        <div class="timer-dejavu-eyebrow">Déjà vu</div>
        <div class="timer-dejavu-headline ${tone}" id="timer-dejavu-headline" data-dejavu-outcome>${escapeHtml(headline)}</div>
        <div class="timer-dejavu-sub" id="timer-dejavu-sub">Matched against your first solve on this scramble.</div>
        <div class="timer-dejavu-compare">
          <div class="timer-dejavu-cell is-current">
            <span class="timer-dejavu-cell-label">This attempt</span>
            <span class="timer-dejavu-time${currentAttempt.dnf ? ' is-dnf' : ''}" data-dejavu-current data-penalty="${currentAttempt.penalty}">${escapeHtml(currentAttempt.text)}</span>
            <span class="timer-dejavu-meta timer-dejavu-current-meta" data-dejavu-current-sub>${currentMetaHtml}</span>
          </div>
          <span class="timer-dejavu-vs" aria-hidden="true">vs</span>
          <div class="timer-dejavu-cell">
            <span class="timer-dejavu-cell-label">First attempt</span>
            <span class="timer-dejavu-time${firstAttempt.dnf ? ' is-dnf' : ''}" data-dejavu-first data-penalty="${firstAttempt.penalty}">${escapeHtml(firstAttempt.text)}</span>
            <span class="timer-dejavu-meta timer-dejavu-date" data-dejavu-first-sub>${firstMetaHtml}</span>
          </div>
        </div>
        <div class="timer-dejavu-scramble-head">
          <div class="timer-dejavu-scramble-label">Scramble</div>
          <button class="timer-dejavu-copy" data-dejavu-copy data-dejavu-copy-button type="button" title="Copy scramble">
            <span class="timer-dejavu-copy-icons" aria-hidden="true">
              <svg class="timer-dejavu-copy-icon ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>
              <svg class="timer-dejavu-copy-icon ic-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
            </span>
            <span class="timer-dejavu-copy-words" aria-hidden="true">
              <span class="timer-dejavu-copy-word is-copy">Copy</span>
              <span class="timer-dejavu-copy-word is-copied">Copied</span>
              <span class="timer-dejavu-copy-word is-failed">Copy failed</span>
            </span>
            <span class="sr-only" data-dejavu-copy-label aria-live="polite">Copy</span>
          </button>
        </div>
        <div class="timer-dejavu-scramble" data-dejavu-scramble data-dejavu-copy role="button" tabindex="0" aria-label="Copy scramble: ${escapeHtml(scramble)}" title="Click to copy scramble">${escapeHtml(scramble)}</div>
        <div class="timer-dejavu-actions">
          ${viewButton}
          <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" data-dejavu-close type="button">Continue</button>
        </div>
      </div>
    </div>`;
  }

  async _copyScramble() {
    const comparison = this.comparison;
    const text = String(comparison?.scramble || '').trim();
    if (!text) return;
    const seq = ++this._copySeq;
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
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      ta.remove();
      if (active && active.isConnected && this.host.contains(active)) {
        try { active.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }
    if (!this.isOpen || this._copySeq !== seq || this.comparison !== comparison) return;
    this._flashCopyFeedback(copied ? 'Copied' : 'Copy failed', copied);
  }

  _flashCopyFeedback(label, copied) {
    const button = this.host.querySelector('[data-dejavu-copy-button]');
    const box = this.host.querySelector('[data-dejavu-scramble]');
    const labelEl = this.host.querySelector('[data-dejavu-copy-label]');
    if (labelEl) labelEl.textContent = label;
    button?.classList.toggle('is-copied', copied);
    button?.classList.toggle('is-copy-failed', !copied);
    box?.classList.toggle('is-copied', copied);
    box?.classList.toggle('is-copy-failed', !copied);
    clearTimeout(this._copyTimer);
    this._copyTimer = setTimeout(() => {
      this._copyTimer = 0;
      if (!this.isOpen) return;
      if (labelEl && labelEl.isConnected) labelEl.textContent = 'Copy';
      button?.classList.remove('is-copied', 'is-copy-failed');
      box?.classList.remove('is-copied', 'is-copy-failed');
    }, COPY_FEEDBACK_MS);
  }

  close(immediate = false) {
    if (!this.isOpen && !this.host.firstElementChild) return;
    const wasOpen = this.isOpen;
    this.isOpen = false;
    this.comparison = null;
    this.canViewOriginal = false;
    clearTimeout(this._copyTimer);
    this._copyTimer = 0;
    this._copySeq++;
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
    }, 130);
  }

  destroy() {
    document.removeEventListener('keydown', this._onDocKeyDown, true);
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    clearTimeout(this._copyTimer);
    this._copyTimer = 0;
    this._copySeq++;
    this._restoreBackgroundInert();
    this._previousFocus = null;
    this.isOpen = false;
    this.comparison = null;
    this.canViewOriginal = false;
    this.host.innerHTML = '';
  }
}
