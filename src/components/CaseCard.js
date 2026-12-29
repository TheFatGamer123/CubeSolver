// Static tile used in the algorithm library grid.
// One lightweight inline SVG diagram per case, a short title and a mint dot
// once the case is marked as learned. Hovering shows the primary algorithm
// through the app's custom tooltip system.
import { CaseSvgIcon } from './CaseSvgIcon.js';
import { caseLabel, primaryAlgorithm } from '../features/algorithms/data/index.js';
import { pllCue } from '../features/algorithms/pllCues.js';
import { escapeHtml } from '../features/algorithms/util.js';

export function CaseCard(stage, item, options = {}) {
  const learned = Boolean(options.learned);
  const primary = primaryAlgorithm(item, options.customAlgs || []);
  const nickname = String(item.nickname || '').trim();
  const label = caseLabel(item);
  const meta = primary && primary.moveCount
    ? ` · ${primary.moveCount} moves · ${primary.custom ? 'Custom' : primary.difficultyLabel}`
    : '';
  const tip = primary && primary.moves ? `${label} — ${primary.moves}${meta}` : label;
  const icon = CaseSvgIcon(stage, item, {
    pllMode: options.pllMode,
    palette: options.palette,
  });
  const cue = stage === 'pll' ? pllCue(item.id) : '';
  // F2L cards reuse the library's existing recognition hint (the seven
  // verified pattern descriptions in data/f2l.js) so every card explains how
  // to spot the case without inventing new copy.
  const reco = stage === 'f2l' ? String(item.recognition || '').trim() : '';
  const aria = `${label}, ${item.group}${learned ? ', learned' : ''}`;
  // OLL/PLL cards with the 3D hover preview omit the text tooltip so the two
  // overlays never stack on the same hover.
  const tooltip = options.hoverPreview ? '' : ` data-tooltip="${escapeHtml(tip)}" data-tooltip-placement="top"`;
  return `<button class="case-card${learned ? ' is-learned' : ''}" type="button" data-stage="${escapeHtml(stage)}" data-case-id="${escapeHtml(item.id)}"${tooltip} aria-label="${escapeHtml(aria)}">
    <span class="case-card-icon case-card-icon-${escapeHtml(stage)}" aria-hidden="true">${icon}</span>
    <span class="case-card-title">${escapeHtml(item.name)}</span>
    ${cue ? `<span class="case-card-cue">${escapeHtml(cue)}</span>` : ''}
    ${reco ? `<span class="case-card-reco" title="${escapeHtml(reco)}">${escapeHtml(reco)}</span>` : ''}
    ${nickname ? `<span class="case-card-nick">${escapeHtml(nickname)}</span>` : ''}
    ${learned ? '<span class="case-card-dot" aria-hidden="true"></span>' : ''}
  </button>`;
}

export default CaseCard;
