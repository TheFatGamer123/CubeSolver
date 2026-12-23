// Plain-text formatters for the Solver summary card's copy buttons.
//
// Pure string helpers (no DOM, no clipboard): every move, slot and note is run
// through the same display helpers as the UI, so a white-cross plan copied to
// the clipboard matches the notation shown on screen.
import { displayAlgText, displaySlot, displayText } from './display.js';
import { fmtNum, fmtSec } from './format.js';

const collapse = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const isSkipStage = (stage) => Boolean(stage)
  && ((Number(stage.moveCount) || 0) === 0
    || /skip/i.test(stage.label || '')
    || stage.caseId === 'Skip');

function stageMoveList(stage) {
  return Array.isArray(stage?.moves)
    ? stage.moves.filter((m) => typeof m === 'string' && m.trim())
    : [];
}

function planMoveList(plan) {
  if (Array.isArray(plan?.moves) && plan.moves.length) {
    return plan.moves.filter((m) => typeof m === 'string' && m.trim());
  }
  if (!Array.isArray(plan?.stages)) return [];
  return plan.stages.flatMap(stageMoveList);
}

function planMoveCount(plan, moves) {
  const declared = Number(plan?.moveCount);
  if (Number.isFinite(declared) && declared >= 0) return declared;
  return moves.length;
}

function finiteNumber(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const num = Number(value);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function stageMeta(stage) {
  const moveCount = Number.isFinite(Number(stage?.moveCount))
    ? Number(stage.moveCount)
    : stageMoveList(stage).length;
  const parts = [`${moveCount} move${moveCount === 1 ? '' : 's'}`];
  if (!isSkipStage(stage)) {
    const exec = finiteNumber(stage?.execSec);
    const recog = finiteNumber(stage?.recognitionSec);
    if (exec !== null && exec > 0) parts.push(`exec ${fmtSec(exec)}`);
    if (recog !== null && recog > 0) parts.push(`recognition ${fmtSec(recog)}`);
  }
  return parts.join(' · ');
}

/**
 * Format a plan's full move sequence as displayed on screen (white-cross plans
 * are conjugated into the z2 display frame). Returns '' when there are no moves.
 */
export function formatSolutionMoves(plan) {
  if (!plan || typeof plan !== 'object') return '';
  const moves = planMoveList(plan);
  if (!moves.length) return '';
  return displayAlgText(moves, plan.crossColor);
}

const STAGE_TYPE_NAMES = Object.freeze({
  cross: 'Cross',
  f2l: 'F2L',
  oll: 'OLL',
  pll: 'PLL',
});

function stageFallbackTitle(type) {
  const key = String(type || '').trim().toLowerCase();
  if (STAGE_TYPE_NAMES[key]) return STAGE_TYPE_NAMES[key];
  return key ? `${key[0].toUpperCase()}${key.slice(1)}` : 'Step';
}

/** Readable heading for one stage, e.g. "Pair 1 · F2L 1 · FR slot". */
export function formatStageHeading(stage, crossColor = null) {
  if (!stage || typeof stage !== 'object') return '';
  const type = String(stage.type || '').trim().toLowerCase();
  const fallback = stageFallbackTitle(type);
  const heading = displayText(collapse(stage.label) || fallback, crossColor) || fallback;
  if (type === 'f2l' && stage.slot) {
    const slot = displaySlot(stage.slot, crossColor);
    if (slot && !heading.includes(slot)) return `${heading} · ${slot} slot`;
  }
  return heading;
}

/**
 * Build a readable solve summary: optional scramble line, key timings, the full
 * displayed solution and a stage-by-stage breakdown with move counts, timing
 * and the plain-language explanation.
 */
export function formatSolutionSummary(plan, options = {}) {
  if (!plan || typeof plan !== 'object') return '';
  const crossColor = typeof plan.crossColor === 'string' && plan.crossColor ? plan.crossColor : 'white';
  const moves = planMoveList(plan);
  const movesText = formatSolutionMoves(plan);
  const stages = Array.isArray(plan.stages) ? plan.stages.filter(Boolean) : [];
  const lines = ['CubeSolver solve summary'];

  const scramble = collapse(options.scramble);
  if (scramble) lines.push(`Scramble: ${scramble}`);
  if (options.throwback) lines.push('Scramble type: Throwback scramble (face turns only)');
  lines.push(`Cross color: ${crossColor}`);

  const moveCount = planMoveCount(plan, moves);
  const timing = [`${moveCount} move${moveCount === 1 ? '' : 's'}`];
  const exec = finiteNumber(plan.execSec);
  const recog = finiteNumber(plan.recognitionSec);
  const estimated = finiteNumber(plan.estimatedSec);
  const tps = finiteNumber(plan.tps);
  if (exec !== null) timing.push(`execution ${fmtSec(exec)}`);
  if (recog !== null) timing.push(`recognition ${fmtSec(recog)}`);
  if (estimated !== null) timing.push(`estimated ${fmtSec(estimated)}`);
  if (tps !== null && tps > 0) timing.push(`${fmtNum(tps, 1)} TPS`);
  lines.push(timing.join(' · '));

  if (movesText) {
    lines.push('', 'Solution', movesText);
  }

  if (stages.length) {
    lines.push('', 'Stages');
    stages.forEach((stage, index) => {
      const heading = formatStageHeading(stage, crossColor);
      const meta = stageMeta(stage);
      lines.push(`${index + 1}. ${heading}${meta ? ` — ${meta}` : ''}`);
      const stageMoves = stageMoveList(stage);
      if (stageMoves.length) lines.push(`   ${displayAlgText(stageMoves, crossColor)}`);
      const summary = collapse(displayText(stage.summary, crossColor));
      if (summary) lines.push(`   ${summary}`);
    });
  }

  return lines.join('\n');
}
