// Case library: maps a solver stage to the OLL / PLL / F2L reference data in
// src/algs/data.js and renders the "case + algorithms" modal.
import { OLL_CASES, PLL_CASES, F2L_SIGNATURES, ALG_ATTRIBUTION } from '../algs/data.js';
import { ollNickname } from '../features/algorithms/ollNicknames.js';
import { parseAlg } from '../cube/engine.js';
import { esc } from './format.js';
import { displayMoveList } from './display.js';

function tryParse(moves) {
  try {
    return Array.isArray(moves) ? moves.slice() : parseAlg(moves);
  } catch {
    return null;
  }
}

// Rotation-insensitive algorithm key (so "x R2 ... x'" and "x R2 ..." match).
function algKey(moves) {
  const arr = tryParse(moves);
  if (!arr) return String(moves || '');
  return arr.filter((m) => !/^[xyz]/.test(m)).join(' ');
}

function algsEqual(a, b) {
  return algKey(a) === algKey(b);
}

function friendlyOllName(stage, id) {
  let name = String(stage.caseName || '').trim();
  if (!name || name === id) return '';
  if (name.startsWith(id)) {
    name = name.slice(id.length).trim();
    if (name.startsWith('(') || name.startsWith('—') || name.startsWith('-')) {
      name = name.slice(1).trim();
      if (name.endsWith(')')) name = name.slice(0, -1).trim();
    }
  }
  if (!name || name === id || name === 'orientation case') return '';
  return name;
}

function pllDescription(stage, id) {
  const prefix = `${id} perm: `;
  const name = String(stage.caseName || '').trim();
  return name.startsWith(prefix) ? name.slice(prefix.length) : '';
}

/** Reference entry for a stage, or null when it is an intuitive / 2-look pseudo case. */
export function libraryLookup(stage) {
  if (!stage) return null;
  const id = String(stage.caseId || '');
  if (stage.type === 'oll') {
    const m = /^OLL (\d+)$/.exec(id);
    if (m) {
      const entry = OLL_CASES.find((c) => c.id === id);
      if (entry) return { kind: 'oll', id, num: Number(m[1]), entry, nickname: ollNickname(m[1]) || friendlyOllName(stage, id) };
    }
    return null;
  }
  if (stage.type === 'pll') {
    const entry = PLL_CASES.find((c) => c.id === id);
    if (entry) return { kind: 'pll', id, entry };
    return null;
  }
  if (stage.type === 'f2l') {
    const m = /^F2L (\d+)$/.exec(id);
    if (m) {
      const entry = F2L_SIGNATURES.find((c) => c.id === Number(m[1]));
      if (entry) return { kind: 'f2l', id, entry };
    }
    return null;
  }
  return null;
}

/** Label + optional library entry for the case chip in the stage card. */
export function caseDisplay(stage) {
  if (!stage || stage.type === 'cross') return null;
  const info = libraryLookup(stage);
  const id = String(stage.caseId || '');
  if (stage.type === 'f2l') {
    if (info) return { text: `${info.entry.name} · ${info.entry.group}`, info };
    const name = stage.caseName && stage.caseName !== 'F2L –' ? stage.caseName : '';
    return { text: name ? `Intuitive route · ${name}` : 'Intuitive route', info: null };
  }
  if (stage.type === 'oll') {
    if (info) return { text: info.nickname ? `${info.id} / ${info.nickname}` : info.id, info };
    if (id === 'EOLL') return { text: '2-look OLL step · edge orientation', info: null };
    return { text: id ? `${id}${stage.caseName && stage.caseName !== id ? ` · ${stage.caseName}` : ''}` : stage.label, info: null };
  }
  if (stage.type === 'pll') {
    if (info) {
      const desc = pllDescription(stage, info.id);
      return { text: `PLL ${info.id}${desc ? ` · ${desc}` : ''}`, info, desc };
    }
    return { text: stage.label || stage.caseName || 'PLL', info: null, desc: '' };
  }
  return null;
}

function algRow(alg, { used = false, parseFail = 'algorithm' } = {}) {
  const parsed = tryParse(alg.moves);
  const count = parsed ? parsed.length : '?';
  const weight = Number.isFinite(Number(alg.weight)) ? `usage weight ${Number(alg.weight)} · ` : '';
  return `<li class="alg-item${used ? ' is-used' : ''}">
    <div class="alg-line">
      <code class="alg-code">${esc(alg.moves ?? '')}</code>
      ${used ? '<span class="used-tag">used in this solve</span>' : ''}
    </div>
    <div class="alg-meta">${esc(weight)}${esc(String(count))} moves</div>
  </li>`;
}

/**
 * Build the inside HTML of the case modal for a stage. Returns '' when the
 * stage has no library entry.
 */
export function renderCaseModal(stage, crossColor = null) {
  const info = libraryLookup(stage);
  if (!info) return '';
  const rawUsed = Array.isArray(stage.moves) ? stage.moves : tryParse(stage.moves) || [];
  const used = displayMoveList(rawUsed, crossColor);
  const usedText = used.join(' ') || '—';
  const usedKey = algKey(used);
  const rec = ALG_ATTRIBUTION.recoNz;
  const cub = ALG_ATTRIBUTION.cubology;
  const usedBox = (label, extraNote = '') => `<div class="used-alg">
      <div class="used-head"><b>${esc(label)}</b><span>${used.length} moves</span></div>
      <code>${esc(usedText)}</code>
      ${extraNote ? `<p class="alt-note">${esc(extraNote)}</p>` : ''}
    </div>`;

  if (info.kind === 'f2l') {
    const f = info.entry;
    const ref = f.example || f.exampleNorm || '';
    const refLen = (tryParse(ref) || []).length;
    return `<div class="modal-card">
      <button class="modal-close" type="button" data-close-modal aria-label="Close">×</button>
      <div class="eyebrow">F2L case · ${esc(f.group)}</div>
      <h2 class="modal-title">F2L ${esc(String(f.id))} — ${esc(f.group)}</h2>
      <p class="modal-sub">One corner + edge pair, solved into its slot while the cross and finished pairs stay intact.</p>
      ${usedBox('Line used in this solve')}
      <p class="modal-lead">F2L pairs are solved by tracking the corner and the edge, not by recalling one fixed algorithm. The planner searches piece-moving routes directly, so your line is built for this exact position and for what it leaves the next pair — it can differ from the textbook trigger below.</p>
      <div class="modal-section-title">Reference algorithm · Cubology</div>
      <ul class="alg-list">
        <li class="alg-item">
          <div class="alg-line"><code class="alg-code">${esc(ref)}</code></div>
          <div class="alg-meta">${esc(String(refLen))} moves · reference line for F2L ${esc(String(f.id))} (${esc(f.group)})</div>
        </li>
      </ul>
      <div class="modal-foot">F2L case numbering and groups from <a href="${esc(cub.url)}" target="_blank" rel="noopener">Cubology</a> (data used under its attribution terms).</div>
    </div>`;
  }

  const isOll = info.kind === 'oll';
  const title = isOll
    ? (info.nickname ? `OLL ${info.num} — ${info.nickname}` : `OLL ${info.num}`)
    : (stage.label ? `${stage.label}${stage.caseName && stage.caseName !== stage.label ? ` — ${stage.caseName}` : ''}` : `PLL ${info.id}`);
  const kicker = isOll ? 'OLL case' : 'PLL case';
  const sub = isOll
    ? 'Last-layer orientation: make every last-layer sticker face up. Stored algorithms are ordered by top-solver usage weight.'
    : 'Last-layer permutation: move every last-layer piece home without twisting it. Stored algorithms are ordered by top-solver usage weight.';
  const sorted = (info.entry.algs || []).slice().sort((a, b) => (Number(b.weight) || 0) - (Number(a.weight) || 0));
  let usedInList = false;
  const rows = sorted.map((a) => {
    const match = algsEqual(a.moves, usedKey);
    if (match) usedInList = true;
    return algRow(a, { used: match });
  }).join('');
  const variantNote = usedInList
    ? ''
    : 'This line is a variant of the stored algorithms (for example an AUF-rotated or rotation-normalized version).';

  return `<div class="modal-card">
    <button class="modal-close" type="button" data-close-modal aria-label="Close">×</button>
    <div class="eyebrow">${esc(kicker)} · Case ${esc(info.id)}</div>
    <h2 class="modal-title">${esc(title)}</h2>
    <p class="modal-sub">${esc(sub)}</p>
    ${usedBox('Algorithm used in this solve', variantNote)}
    <div class="modal-section-title">Stored algorithms · ${sorted.length} line${sorted.length === 1 ? '' : 's'}</div>
    <ul class="alg-list">${rows}</ul>
    <div class="modal-foot">Algorithm usage weights come from reconstructed top-solver solves on <a href="${esc(rec.url)}" target="_blank" rel="noopener">${esc(rec.name)}</a>; case numbering from <a href="${esc(cub.url)}" target="_blank" rel="noopener">${esc(cub.name)}</a>${isOll ? ' and OLL nicknames from <a href="https://www.speedsolving.com/wiki/index.php/OLL" target="_blank" rel="noopener">Speedsolving Wiki</a>' : ''}. Multiple lines are kept so the planner can trade off recognition, grip and execution cost.</div>
  </div>`;
}
