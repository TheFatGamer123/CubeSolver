// Borderless session statistics table: Now / Best for Single, ao5, ao12,
// ao50, ao100 and Mean, plus the current solve count.
import { computeStats, formatMetric, formatSolveResult, solveEffectiveMs } from '../timerEngine.js';

const ROWS = [
  { key: 'single', label: 'Single' },
  { key: 'ao5', label: 'ao5' },
  { key: 'ao12', label: 'ao12' },
  { key: 'ao50', label: 'ao50' },
  { key: 'ao100', label: 'ao100' },
  { key: 'mean', label: 'Mean' },
];

export class StatsPanel {
  constructor(container) {
    this.container = container;
    this.container.innerHTML = `<section class="timer-stats" aria-label="Session statistics">
      <div class="timer-stats-head">
        <span class="timer-stats-title">Session stats</span>
        <span class="timer-stats-count" data-stats-count>0 solves</span>
      </div>
      <div class="timer-stats-grid" role="group" aria-label="Now and best results">
        <span class="timer-stats-corner" aria-hidden="true"></span>
        <span class="timer-stats-colhead">Now</span>
        <span class="timer-stats-colhead">Best</span>
        ${ROWS.map((row) => `<span class="timer-stats-label">${row.label}</span>
          <span class="timer-stat-value" data-stat="${row.key}-now">—</span>
          <span class="timer-stat-value" data-stat="${row.key}-best">—</span>`).join('')}
      </div>
    </section>`;
    this.countEl = this.container.querySelector('[data-stats-count]');
    this.cells = new Map();
    for (const el of this.container.querySelectorAll('[data-stat]')) {
      this.cells.set(el.dataset.stat, el);
    }
  }

  update(solves, decimals = 2) {
    const list = Array.isArray(solves) ? solves : [];
    const stats = computeStats(list);
    this.countEl.textContent = `${stats.count} solve${stats.count === 1 ? '' : 's'}`;
    // Singles keep the WCA "+2" marker so stats match the clock and history.
    const newest = list.length ? list[list.length - 1] : null;
    let bestValid = null;
    for (const solve of list) {
      const value = solveEffectiveMs(solve);
      if (value === null) continue;
      if (!bestValid || value < solveEffectiveMs(bestValid)) bestValid = solve;
    }
    for (const row of ROWS) {
      const values = stats[row.key];
      const nowEl = this.cells.get(`${row.key}-now`);
      const bestEl = this.cells.get(`${row.key}-best`);
      if (nowEl) {
        let text = formatMetric(values.now, decimals);
        if (row.key === 'single') {
          text = newest ? formatSolveResult(newest, decimals) : '—';
        }
        nowEl.textContent = text;
        nowEl.classList.toggle('is-dnf', text === 'DNF');
        nowEl.classList.toggle('is-plus2', text.endsWith('+'));
        nowEl.classList.toggle('is-empty', text === '—');
        nowEl.title = row.key === 'mean' ? 'Mean of every solve in this session' : `Latest ${row.label} result`;
      }
      if (bestEl) {
        let text = formatMetric(values.best, decimals);
        if (row.key === 'single') {
          if (stats.count === 0) text = '—';
          else if (bestValid) text = formatSolveResult(bestValid, decimals);
          else text = 'DNF';
        }
        bestEl.textContent = text;
        bestEl.classList.toggle('is-dnf', text === 'DNF');
        bestEl.classList.toggle('is-plus2', text.endsWith('+'));
        bestEl.classList.toggle('is-empty', text === '—');
        bestEl.title = row.key === 'mean'
          ? 'Mean covers the whole session, so it has no rolling best'
          : `Best ${row.label} in this session`;
      }
    }
  }
}
