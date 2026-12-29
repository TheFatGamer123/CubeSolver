// Session statistics table (Now / Best for Single, mo3, ao5, ao12, ao50,
// ao100 and Mean) plus the standalone solve-trend sparkline card that sits
// under Recent solves in the Timer's right column.
import {
  computeStats, formatMetric, formatSolveResult, solveEffectiveMs, trendSeries,
} from '../timerEngine.js';

// Casing follows WCA notation: Single and Mean are full words, while mo3 /
// aoN stay lowercase as standard cubing abbreviations. Each label carries a
// plain-language title so the mixed casing never reads as an inconsistency.
const ROWS = [
  { key: 'single', label: 'Single', tip: 'Single solve — the fastest individual solve in this session' },
  { key: 'mo3', label: 'mo3', tip: 'Mean of 3 — average of the last 3 solves (can include +2 or DNF)' },
  { key: 'ao5', label: 'ao5', tip: 'Average of 5 — trimmed mean of the last 5 solves (drops the best and worst)' },
  { key: 'ao12', label: 'ao12', tip: 'Average of 12 — trimmed mean of the last 12 solves' },
  { key: 'ao50', label: 'ao50', tip: 'Average of 50 — trimmed mean of the last 50 solves' },
  { key: 'ao100', label: 'ao100', tip: 'Average of 100 — trimmed mean of the last 100 solves' },
  { key: 'mean', label: 'Mean', tip: 'Mean — average of every solve in this session' },
];

const CHART_W = 300;
const CHART_H = 56;
const CHART_PAD_X = 8;
const CHART_PAD_Y = 7;

const escapeAttr = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

/**
 * Pure chart builder for the session trend strip. Returns the heading text,
 * meta summary, aria label and SVG (or empty-state) markup for a trend series.
 */
export function buildTrendChart(series, decimals = 2) {
  const points = Array.isArray(series?.points) ? series.points : [];
  const mode = series?.mode === 'average' ? 'average' : series?.mode === 'single' ? 'single' : 'none';
  if (!points.length || mode === 'none') {
    return { title: '', meta: '', ariaLabel: '', html: '', empty: true };
  }
  const valid = [];
  const dnf = [];
  points.forEach((point, i) => {
    if (typeof point.value === 'number' && Number.isFinite(point.value)) valid.push({ i, value: point.value });
    else if (point.value === 'DNF') dnf.push({ i });
  });
  const values = valid.map((p) => p.value);
  const best = values.length ? Math.min(...values) : null;
  const latest = values.length ? values[values.length - 1] : null;
  const title = mode === 'average' ? 'ao5 trend' : 'Solve trend';
  const meta = mode === 'average'
    ? `${points.length} ao5${points.length === 1 ? '' : 's'}${best !== null ? ` · best ${formatMetric(best, decimals)}` : ''}`
    : `${points.length} solve${points.length === 1 ? '' : 's'}${best !== null ? ` · best ${formatMetric(best, decimals)}` : ''} · ao5 at 5`;
  if (!valid.length) {
    const ariaLabel = `${title}: ${points.length} DNF result${points.length === 1 ? '' : 's'}`;
    return {
      title,
      meta,
      ariaLabel,
      html: '<div class="timer-trend-empty">No valid results in this window yet.</div>',
      empty: false,
    };
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerW = CHART_W - CHART_PAD_X * 2;
  const innerH = CHART_H - CHART_PAD_Y * 2;
  const xFor = (i) => (points.length <= 1 ? CHART_W / 2 : CHART_PAD_X + (i / (points.length - 1)) * innerW);
  const yFor = (value) => (
    span <= 1e-9
      ? CHART_PAD_Y + innerH / 2
      : CHART_PAD_Y + (1 - (value - min) / span) * innerH
  );

  // Break the line into runs so DNF windows leave a visible gap (plus an x).
  const runs = [];
  let run = [];
  points.forEach((point, i) => {
    if (typeof point.value === 'number' && Number.isFinite(point.value)) {
      run.push({ i, value: point.value });
    } else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);

  const linePaths = runs.map((items) => items
    .map((p, j) => `${j ? 'L' : 'M'}${xFor(p.i).toFixed(2)} ${yFor(p.value).toFixed(2)}`)
    .join(' '));
  const areaPaths = runs.filter((items) => items.length > 1).map((items) => {
    const firstX = xFor(items[0].i).toFixed(2);
    const lastX = xFor(items[items.length - 1].i).toFixed(2);
    const body = items.map((p) => `L${xFor(p.i).toFixed(2)} ${yFor(p.value).toFixed(2)}`).join(' ');
    const base = (CHART_H - CHART_PAD_Y).toFixed(2);
    return `M${firstX} ${base} ${body} L${lastX} ${base} Z`;
  });
  const dnfMarks = dnf.map((p) => {
    const x = xFor(p.i).toFixed(2);
    const y = (CHART_H - CHART_PAD_Y - 1).toFixed(2);
    return `<path class="timer-trend-dnf" d="M-2.4 -2.4L2.4 2.4M2.4 -2.4L-2.4 2.4" transform="translate(${x} ${y})" vector-effect="non-scaling-stroke" />`;
  }).join('');
  const lastValid = valid[valid.length - 1];
  const ariaLabel = `${title}: ${points.length} result${points.length === 1 ? '' : 's'}, latest ${formatMetric(latest, decimals)}, best ${formatMetric(best, decimals)}`;
  const html = `<svg class="timer-trend-svg" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none" role="img" aria-label="${escapeAttr(ariaLabel)}">
    <line class="timer-trend-grid" x1="${CHART_PAD_X}" y1="${CHART_PAD_Y}" x2="${CHART_W - CHART_PAD_X}" y2="${CHART_PAD_Y}" vector-effect="non-scaling-stroke" />
    <line class="timer-trend-grid" x1="${CHART_PAD_X}" y1="${CHART_H - CHART_PAD_Y}" x2="${CHART_W - CHART_PAD_X}" y2="${CHART_H - CHART_PAD_Y}" vector-effect="non-scaling-stroke" />
    ${areaPaths.length ? `<path class="timer-trend-area" d="${areaPaths.join(' ')}" />` : ''}
    ${linePaths.length ? `<path class="timer-trend-line" d="${linePaths.join(' ')}" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />` : ''}
    ${dnfMarks}
    <circle class="timer-trend-dot" cx="${xFor(lastValid.i).toFixed(2)}" cy="${yFor(lastValid.value).toFixed(2)}" r="2.6" vector-effect="non-scaling-stroke" />
  </svg>`;
  return { title, meta, ariaLabel, html, empty: false };
}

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
        ${ROWS.map((row) => `<span class="timer-stats-label" title="${escapeAttr(row.tip)}">${row.label}</span>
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

/**
 * Framed trend card that mirrors Session stats / Recent solves. It lives in
 * its own column slot under Recent solves and hides itself until the session
 * has at least one solve; under five solves it previews the single-solve
 * trend, then switches to the rolling ao5 line.
 */
export class TrendPanel {
  constructor(container) {
    this.container = container;
    this.container.innerHTML = `<section class="timer-trend-card" aria-label="Solve trend" hidden>
      <div class="timer-trend-head">
        <span class="timer-trend-title" data-trend-title></span>
        <span class="timer-trend-meta" data-trend-meta></span>
      </div>
      <div class="timer-trend-plot" data-trend-plot></div>
    </section>`;
    this.cardEl = this.container.querySelector('.timer-trend-card');
    this.titleEl = this.container.querySelector('[data-trend-title]');
    this.metaEl = this.container.querySelector('[data-trend-meta]');
    this.plotEl = this.container.querySelector('[data-trend-plot]');
  }

  update(solves, decimals = 2) {
    const list = Array.isArray(solves) ? solves : [];
    const chart = buildTrendChart(trendSeries(list, 5, 30), decimals);
    if (chart.empty) {
      this.cardEl.hidden = true;
      this.titleEl.textContent = '';
      this.metaEl.textContent = '';
      this.plotEl.innerHTML = '';
      return;
    }
    this.cardEl.hidden = false;
    this.titleEl.textContent = chart.title;
    this.metaEl.textContent = chart.meta;
    this.plotEl.innerHTML = chart.html;
  }
}
