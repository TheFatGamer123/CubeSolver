// Solve detail overlay: scramble, date, editable note, +2 / DNF / Delete and
// Open in Solver. Owned by TimerView; Timer keyboard shortcuts pause while open.
import { formatSolveResult, formatTime } from '../timerEngine.js';
import { escapeHtml, formatTimestamp, blurOnPointer, prefersReducedMotion } from '../util.js';

function penaltyNote(solve) {
  if (solve.penalty === 'DNF') return 'DNF penalty';
  if (solve.penalty === '+2') return '+2 penalty (2.00 s added)';
  return 'No penalty';
}

export class SolveDetailModal {
  constructor(host, handlers = {}) {
    this.host = host;
    this.onClose = handlers.onClose || (() => {});
    this.onPenalty = handlers.onPenalty || (() => {});
    this.onDelete = handlers.onDelete || (() => {});
    this.onComment = handlers.onComment || (() => {});
    this.onOpenInSolver = handlers.onOpenInSolver || (() => {});
    this.isOpen = false;
    this.solve = null;
    this.solveNumber = 0;
    this.throwback = false;
    this._closeTimer = 0;

    this.host.addEventListener('click', (e) => {
      if (!this.isOpen) return;
      if (e.target === this.host.firstElementChild || e.target.closest('[data-modal-close]')) {
        this.onClose();
        return;
      }
      const penaltyBtn = e.target.closest('[data-penalty]');
      if (penaltyBtn && this.solve) {
        blurOnPointer(e, penaltyBtn);
        const next = this.solve.penalty === penaltyBtn.dataset.penalty ? 'none' : penaltyBtn.dataset.penalty;
        this.onPenalty(this.solve.id, next);
        return;
      }
      const deleteBtn = e.target.closest('[data-delete]');
      if (deleteBtn && this.solve) {
        blurOnPointer(e, deleteBtn);
        this.onDelete(this.solve.id);
        return;
      }
      const openBtn = e.target.closest('[data-open-solver]');
      if (openBtn && this.solve) {
        blurOnPointer(e, openBtn);
        if (this.solve.scramble) this.onOpenInSolver(this.solve.scramble, this.throwback === true);
      }
    });

    this.host.addEventListener('input', (e) => {
      const note = e.target.closest('[data-note-input]');
      if (note && this.solve) this.onComment(this.solve.id, note.value);
    });
  }

  open(solve, solveNumber = 0, options = {}) {
    if (!solve) return;
    clearTimeout(this._closeTimer);
    this._closeTimer = 0;
    this.solve = solve;
    this.solveNumber = solveNumber;
    this.throwback = options.throwback === true;
    this.isOpen = true;
    this._render({ entering: !prefersReducedMotion() });
    const card = this.host.querySelector('.timer-solve-modal');
    if (card && typeof card.focus === 'function') card.focus({ preventScroll: true });
  }

  updateSolve(solve, solveNumber = this.solveNumber, decimals = 2, throwback = this.throwback) {
    if (!this.isOpen || !solve) return;
    this.solve = solve;
    this.solveNumber = solveNumber;
    this.decimals = decimals === 3 ? 3 : 2;
    this.throwback = throwback === true;
    const active = document.activeElement;
    // Re-rendering a penalty change should not steal focus from the note
    // field if the user was typing there; only refresh the penalty buttons and
    // the big result when needed.
    const note = this.host.querySelector('[data-note-input]');
    const noteHadFocus = active && note && active === note;
    const selectionStart = noteHadFocus ? note.selectionStart : null;
    const selectionEnd = noteHadFocus ? note.selectionEnd : null;
    this._render();
    if (noteHadFocus) {
      const nextNote = this.host.querySelector('[data-note-input]');
      if (nextNote) {
        nextNote.focus({ preventScroll: true });
        try { nextNote.setSelectionRange(selectionStart, selectionEnd); } catch { /* ignore */ }
      }
    }
  }

  _render({ entering = false } = {}) {
    const solve = this.solve;
    if (!solve) {
      this.host.innerHTML = '';
      return;
    }
    const result = formatSolveResult(solve, this.decimals);
    const raw = formatTime(solve.timeMs, this.decimals);
    const scramble = String(solve.scramble || '').trim();
    const date = formatTimestamp(solve.timestamp);
    const plusActive = solve.penalty === '+2';
    const dnfActive = solve.penalty === 'DNF';
    const opening = entering ? ' is-opening' : '';
    this.host.innerHTML = `<div class="timer-modal-backdrop${opening}" data-solve-backdrop>
      <div class="timer-modal-card timer-solve-modal${opening}" role="dialog" aria-modal="true" aria-label="Solve details" tabindex="-1">
        <button class="timer-modal-close" data-modal-close type="button" aria-label="Close solve details">×</button>
        <div class="timer-modal-eyebrow">Solve #${this.solveNumber}</div>
        <div class="timer-solve-big${solve.penalty === 'DNF' ? ' is-dnf' : ''}">${escapeHtml(result)}</div>
        <div class="timer-solve-sub">${escapeHtml(raw)} raw · ${escapeHtml(penaltyNote(solve))} · ${escapeHtml(date)}</div>
        <div class="timer-detail-label-row">
          <div class="timer-detail-label">Scramble</div>
          ${this.throwback === true ? '<span class="throwback-tag">Throwback scramble</span>' : ''}
        </div>
        <div class="timer-detail-scramble${scramble ? '' : ' is-empty'}">${escapeHtml(scramble || 'No scramble recorded for this solve.')}</div>
        <label class="timer-detail-label" for="timer-note-input">Note</label>
        <textarea id="timer-note-input" class="timer-note-input" data-note-input rows="3" maxlength="1000" placeholder="Add a note about this solve…">${escapeHtml(solve.comment || '')}</textarea>
        <div class="timer-detail-actions">
          <button class="timer-chip-btn${plusActive ? ' is-active' : ''}" data-penalty="+2" type="button" aria-pressed="${plusActive ? 'true' : 'false'}">+2</button>
          <button class="timer-chip-btn${dnfActive ? ' is-active' : ''}" data-penalty="DNF" type="button" aria-pressed="${dnfActive ? 'true' : 'false'}">DNF</button>
          <button class="timer-chip-btn timer-chip-danger" data-delete type="button">Delete</button>
          <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" data-open-solver type="button"${scramble ? '' : ' disabled'}>Open in Solver</button>
        </div>
      </div>
    </div>`;
  }

  close(immediate = false) {
    if (!this.isOpen && !this.solve && !this.host.firstElementChild) return;
    this.isOpen = false;
    this.solve = null;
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
}
