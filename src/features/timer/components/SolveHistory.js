// "Recent solves" strip (the newest 6, newest first) and the All solves link.
import { formatSolveResult } from '../timerEngine.js';
import { escapeHtml, blurOnPointer } from '../util.js';

const STRIP_SIZE = 6;

export class SolveHistory {
  constructor(container, handlers = {}) {
    this.container = container;
    this.onSelectSolve = handlers.onSelectSolve || (() => {});
    this.onAllSolves = handlers.onAllSolves || (() => {});
    this.container.innerHTML = `<section class="timer-history" aria-label="Recent solves">
      <div class="timer-history-head">
        <span class="timer-history-title" title="Last 6 solves, newest first">Recent solves</span>
        <button class="timer-all-link" data-all-solves type="button" data-tooltip="Open the full solve history">All solves</button>
      </div>
      <div class="timer-history-strip" data-history-strip></div>
    </section>`;
    this.stripEl = this.container.querySelector('[data-history-strip]');
    this.allLink = this.container.querySelector('[data-all-solves]');
    this.container.addEventListener('click', (e) => {
      const all = e.target.closest('[data-all-solves]');
      if (all) {
        blurOnPointer(e, all);
        this.onAllSolves();
        return;
      }
      const tile = e.target.closest('[data-solve-id]');
      if (!tile) return;
      blurOnPointer(e, tile);
      this.onSelectSolve(tile.dataset.solveId);
    });
  }

  update(solves, decimals = 2) {
    const list = Array.isArray(solves) ? solves : [];
    const total = list.length;
    const latestId = total ? list[total - 1].id : '';
    const recent = list.slice(-STRIP_SIZE).reverse();
    if (this.allLink) {
      this.allLink.disabled = total === 0;
      this.allLink.setAttribute('aria-disabled', total === 0 ? 'true' : 'false');
    }
    if (!recent.length) {
      this.stripEl.innerHTML = '<div class="timer-history-empty">No solves yet. Finish a solve or add one manually.</div>';
      return;
    }
    this.stripEl.innerHTML = recent.map((solve, i) => {
      const number = total - i;
      const result = formatSolveResult(solve, decimals);
      const classes = ['timer-solve-tile'];
      if (solve.penalty === 'DNF') classes.push('is-dnf');
      if (solve.penalty === '+2') classes.push('is-plus2');
      const isLatest = solve.id === latestId;
      if (isLatest) classes.push('is-latest');
      const note = solve.comment ? '<span class="timer-solve-note-dot" aria-label="Has a note"></span>' : '';
      const tip = isLatest
        ? `Solve #${number} · newest · target of the top +2 / DNF / Delete buttons · click for details`
        : `Solve #${number} · click for details`;
      return `<button class="${classes.join(' ')}" data-solve-id="${escapeHtml(solve.id)}" type="button" title="${tip}"${isLatest ? ' aria-current="true"' : ''}>
        <span class="timer-solve-result">${escapeHtml(result)}</span>
        <span class="timer-solve-meta"><span>#${number}</span>${note}</span>
      </button>`;
    }).join('');
  }

  destroy() {
    this.container.innerHTML = '';
  }
}
