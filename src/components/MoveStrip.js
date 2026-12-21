// Horizontal, trigger-grouped move strip used by the algorithm follow-along.
// Each move token is clickable; the active token is the move just completed,
// matching the playback counter, and is underlined in mint.

const TRIGGERS = [
  // Longer named sequences first so greedy matching keeps them together.
  ['R', 'U', "R'", 'U', "R", 'U2', "R'"],
  ['R', 'U2', "R'", "U'", 'R', "U'", "R'"],
  ["R'", "U'", 'R', "U'", "R'", 'U2', 'R'],
  ["R'", 'U2', 'R', 'U', "R'", "U'", 'R'],
  ['R', 'U', "R'", "U'", 'R', 'U', "R'", "U'"],
  ['R', 'U', "R'", "U'"],
  ['R', "U'", "R'", 'U'],
  ["R'", "U'", 'R', 'U'],
  ["R'", 'U', 'R', "U'"],
  ['R', 'U', "R'", 'U'],
  ['R', "U'", "R'", "U'"],
  ["R'", "U'", 'R', "U'"],
  ["R'", 'U', 'R', 'U'],
  ['R', 'U', "R'"],
  ['R', "U'", "R'"],
  ['R', 'U2', "R'"],
  ["R'", "U'", 'R'],
  ["R'", 'U', 'R'],
  ["R'", 'U2', 'R'],
  ['U', 'R', "U'", "R'"],
  ["U'", 'R', 'U', "R'"],
  ['U', 'R', 'U', "R'"],
  ["U'", 'R', "U'", "R'"],
  ['F', "R'", "F'", 'R'],
  ["F'", "R'", 'F', 'R'],
  ["R'", 'F', 'R', "F'"],
  ["R'", "F'", 'R', 'F'],
  ['R', 'U2', "R'", "U'"],
  ["R'", 'U2', 'R', 'U'],
  ['F', 'U', "F'"],
  ["F'", "U'", 'F'],
  ["F'", 'U', 'F'],
  ['F', "U'", "F'"],
  ['r', 'U', "r'"],
  ["r'", "U'", 'r'],
  ['r', "U'", "r'"],
  ["r'", 'U', 'r'],
  ['r', 'U2', "r'"],
  ["r'", 'U2', 'r'],
].map((seq) => seq.join(' '));

const MAX_TRIGGER_LEN = Math.max(...TRIGGERS.map((t) => t.split(' ').length));

function matchTriggerAt(moves, index) {
  for (let len = Math.min(MAX_TRIGGER_LEN, moves.length - index); len >= 2; len--) {
    const candidate = moves.slice(index, index + len).join(' ');
    if (TRIGGERS.includes(candidate)) return len;
  }
  return 0;
}

/** Split a move list into trigger chunks (fallback singles are chunked in threes). */
export function groupMovesByTrigger(moves) {
  const list = Array.isArray(moves) ? moves : [];
  const groups = [];
  let fallback = [];
  const flushFallback = () => {
    for (let i = 0; i < fallback.length; i += 3) {
      groups.push(fallback.slice(i, i + 3));
    }
    fallback = [];
  };
  let i = 0;
  while (i < list.length) {
    const len = matchTriggerAt(list, i);
    if (len > 0) {
      flushFallback();
      groups.push(list.slice(i, i + len).map((move, k) => ({ move, index: i + k })));
      i += len;
    } else {
      fallback.push({ move: list[i], index: i });
      i++;
      if (fallback.length === 3) flushFallback();
    }
  }
  flushFallback();
  return groups;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class MoveStrip {
  constructor(container, options = {}) {
    this.container = container;
    this.onSeek = typeof options.onSeek === 'function' ? options.onSeek : null;
    this.moves = [];
    this.active = -1;
    this.done = 0;
    this.playing = false;
    this.container.classList.add('alg-move-strip');
    this.container.setAttribute('role', 'group');
    this.container.setAttribute('aria-label', 'Algorithm moves, grouped by trigger');
    this._onClick = (e) => {
      const btn = e.target.closest('[data-move-index]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      const index = Number(btn.dataset.moveIndex);
      if (Number.isFinite(index)) this.onSeek?.(index);
      if (e.detail > 0) btn.blur();
    };
    this.container.addEventListener('click', this._onClick);
  }

  setMoves(moves) {
    this.moves = Array.isArray(moves) ? moves.slice() : [];
    this.active = -1;
    this.done = 0;
    const groups = groupMovesByTrigger(this.moves);
    const html = groups.map((group) => {
      const tokens = group.map(({ move, index }) => {
        const tip = `Jump to after move ${index + 1} · ${move}`;
        return `<button class="alg-move-token" type="button" data-move-index="${index}" data-tooltip="${escapeHtml(tip)}" data-tooltip-placement="top" aria-label="Jump to after move ${index + 1}: ${escapeHtml(move)}">${escapeHtml(move)}</button>`;
      }).join('');
      return `<span class="alg-move-group">${tokens}</span>`;
    }).join('');
    this.container.innerHTML = `<div class="alg-move-track">${html || '<span class="alg-move-empty">No moves</span>'}</div>`;
  }

  update({ active = -1, done = 0, playing = false } = {}) {
    this.active = active;
    this.done = done;
    this.playing = Boolean(playing);
    let activeEl = null;
    for (const token of this.container.querySelectorAll('.alg-move-token')) {
      const index = Number(token.dataset.moveIndex);
      const isActive = index === active;
      token.classList.toggle('is-active', isActive);
      token.classList.toggle('is-done', index < done && !isActive);
      token.classList.toggle('is-playing', isActive && this.playing);
      if (isActive) {
        token.setAttribute('aria-current', 'step');
        activeEl = token;
      } else {
        token.removeAttribute('aria-current');
      }
    }
    if (activeEl) this._scrollTo(activeEl);
  }

  _scrollTo(token) {
    const strip = this.container;
    const tokenRect = token.getBoundingClientRect();
    const stripRect = strip.getBoundingClientRect();
    if (!stripRect.width || !tokenRect.width) return;
    const target = strip.scrollLeft + (tokenRect.left - stripRect.left)
      - (strip.clientWidth - tokenRect.width) / 2;
    const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const left = Math.min(max, Math.max(0, target));
    if (Math.abs(strip.scrollLeft - left) < 2) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }

  destroy() {
    this.container.removeEventListener('click', this._onClick);
    this.container.innerHTML = '';
  }
}
