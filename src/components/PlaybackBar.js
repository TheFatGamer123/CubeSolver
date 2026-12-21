// Reusable playback transport for algorithm/stage walkthroughs.
// Play/Pause, jump to start, step back, step forward, jump to end, loop and
// speed controls. Purely a view: every interaction is reported through the
// callbacks so the owning view stays in charge of the cube state.
import { clamp } from '../features/algorithms/util.js';

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  start: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2.2v14H6zM19 5v14l-9.5-7z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5v14L7 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l8 7-8 7z"/></svg>',
  end: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.8 5H18v14h-2.2zM5 5v14l9.5-7z"/></svg>',
  loop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 2.5 20.5 6 17 9.5M3.5 11V9a3 3 0 0 1 3-3h14M7 21.5 3.5 18 7 14.5M20.5 13v2a3 3 0 0 1-3 3h-14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const DEFAULT_SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

function speedLabel(v) {
  return `${Number.isInteger(v) ? v : String(v)}×`;
}

export class PlaybackBar {
  constructor(container, options = {}) {
    this.container = container;
    this.onTogglePlay = options.onTogglePlay || (() => {});
    this.onStepBack = options.onStepBack || (() => {});
    this.onStepForward = options.onStepForward || (() => {});
    this.onJumpStart = options.onJumpStart || (() => {});
    this.onJumpEnd = options.onJumpEnd || (() => {});
    this.onLoopToggle = options.onLoopToggle || (() => {});
    this.onSpeedChange = options.onSpeedChange || (() => {});
    this.speeds = (options.speeds || DEFAULT_SPEEDS).slice();
    this.state = {
      playing: false,
      index: 0,
      total: 0,
      loop: false,
      speed: Number(options.speed) || 1,
      nextMove: null,
    };
    if (!this.speeds.includes(this.state.speed)) this.speeds.push(this.state.speed);
    this.speeds.sort((a, b) => a - b);

    this.container.classList.add('playback-bar');
    this._render();
    this._onClick = (e) => this._handleClick(e);
    this._onChange = (e) => {
      if (!e.target || e.target.dataset.pbSpeed === undefined) return;
      const speed = Number(e.target.value);
      if (!Number.isFinite(speed) || speed <= 0) return;
      this.state.speed = speed;
      this.onSpeedChange(speed);
    };
    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('change', this._onChange);
    this.update({});
  }

  _render() {
    const speedOptions = this.speeds
      .map((s) => `<option value="${s}"${s === this.state.speed ? ' selected' : ''}>${speedLabel(s)}</option>`)
      .join('');
    this.container.innerHTML = `
      <div class="playback-buttons">
        <button class="t-btn t-play" data-pb="play" type="button" data-tooltip="Play / Pause" data-tooltip-key="Space" aria-label="Play" aria-keyshortcuts="Space">${ICONS.play}</button>
        <button class="t-btn" data-pb="start" type="button" data-tooltip="Jump to start" aria-label="Jump to start">${ICONS.start}</button>
        <button class="t-btn" data-pb="prev" type="button" data-tooltip="Step back" data-tooltip-key="←" aria-label="Step back" aria-keyshortcuts="ArrowLeft">${ICONS.prev}</button>
        <button class="t-btn" data-pb="next" type="button" data-tooltip="Step forward" data-tooltip-key="→" aria-label="Step forward" aria-keyshortcuts="ArrowRight">${ICONS.next}</button>
        <button class="t-btn" data-pb="end" type="button" data-tooltip="Jump to end" aria-label="Jump to end">${ICONS.end}</button>
      </div>
      <span class="playback-status" aria-live="polite">
        <span class="playback-counter" data-pb-counter>Move 0 / 0</span>
        <span class="playback-next" data-pb-next></span>
      </span>
      <span class="playback-spacer"></span>
      <button class="playback-loop" data-pb="loop" type="button" data-tooltip="Loop playback" data-tooltip-placement="top" aria-label="Loop playback" aria-pressed="false">${ICONS.loop}</button>
      <label class="playback-speed-label">
        <span class="sr-only">Playback speed</span>
        <select class="speed-select" data-pb-speed data-tooltip="Playback speed" data-tooltip-placement="top" aria-label="Playback speed">${speedOptions}</select>
      </label>
    `;
    const q = (sel) => this.container.querySelector(sel);
    this.playBtn = q('[data-pb="play"]');
    this.startBtn = q('[data-pb="start"]');
    this.prevBtn = q('[data-pb="prev"]');
    this.nextBtn = q('[data-pb="next"]');
    this.endBtn = q('[data-pb="end"]');
    this.loopBtn = q('[data-pb="loop"]');
    this.speedSelect = q('[data-pb-speed]');
    this.counter = q('[data-pb-counter]');
    this.nextEl = q('[data-pb-next]');
  }

  _handleClick(e) {
    const btn = e.target.closest('[data-pb]');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    const action = btn.dataset.pb;
    if (e.detail > 0) btn.blur();
    switch (action) {
      case 'play': this.onTogglePlay(); break;
      case 'start': this.onJumpStart(); break;
      case 'prev': this.onStepBack(); break;
      case 'next': this.onStepForward(); break;
      case 'end': this.onJumpEnd(); break;
      case 'loop': this.onLoopToggle(); break;
      default: break;
    }
  }

  update(next = {}) {
    Object.assign(this.state, next);
    const { playing, index, total, loop, speed, nextMove } = this.state;
    const safeTotal = Math.max(0, Number(total) || 0);
    const safeIndex = clamp(Number(index) || 0, 0, safeTotal);
    if (this.playBtn) {
      this.playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
      this.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      this.playBtn.setAttribute('data-tooltip', playing ? 'Pause' : 'Play');
      this.playBtn.disabled = safeTotal === 0;
    }
    if (this.startBtn) this.startBtn.disabled = safeIndex <= 0;
    // Manual stepping is an infinite cycle: ←/→ wrap at the ends even when
    // Loop is off, so the step buttons stay live whenever there are moves.
    if (this.prevBtn) this.prevBtn.disabled = safeTotal === 0;
    if (this.nextBtn) this.nextBtn.disabled = safeTotal === 0;
    if (this.endBtn) this.endBtn.disabled = safeIndex >= safeTotal;
    if (this.counter) this.counter.textContent = `Move ${safeIndex} / ${safeTotal}`;
    if (this.nextEl) {
      const solved = safeTotal > 0 && safeIndex >= safeTotal;
      const nextLabel = solved ? 'Solved' : (safeTotal > 0 && nextMove ? `Next: ${nextMove}` : '');
      this.nextEl.textContent = nextLabel;
      this.nextEl.classList.toggle('is-solved', solved);
    }
    if (this.loopBtn) {
      this.loopBtn.setAttribute('aria-pressed', loop ? 'true' : 'false');
      this.loopBtn.classList.toggle('is-on', Boolean(loop));
    }
    if (this.speedSelect && this.speedSelect.value !== String(speed)) {
      this.speedSelect.value = String(speed);
    }
  }

  destroy() {
    this.container.removeEventListener('click', this._onClick);
    this.container.removeEventListener('change', this._onChange);
    this.container.innerHTML = '';
    this.container.classList.remove('playback-bar');
  }
}
