// Validation helpers: verify a returned plan solves the cube and is internally consistent.
import { Cube, parseAlg, MOVES_BY_NAME } from '../src/cube/engine.js';

// All 24 rotated-solved cube states (BFS under whole-cube rotations x, y, z).
const ROT_STATES = [];
{
  const seen = new Set();
  const queue = [new Cube()];
  while (queue.length && ROT_STATES.length < 24) {
    const c = queue.shift();
    const key = [...c.cp, ...c.co, ...c.ep, ...c.eo].join('');
    if (seen.has(key)) continue;
    seen.add(key);
    ROT_STATES.push(c);
    for (const m of ['x', 'y', 'z']) queue.push(c.clone().applyMove(m));
  }
}
if (ROT_STATES.length !== 24) throw new Error('expected 24 rotation states, got ' + ROT_STATES.length);

export function isRotatedSolved(cube) {
  return ROT_STATES.some((r) => cube.equals(r));
}

export function validatePlan(scramble, plan, tabName = 'plan') {
  const errors = [];
  if (!plan) return [`${tabName}: missing plan`];
  // Moves valid names
  for (const m of plan.moves) if (!MOVES_BY_NAME.has(m)) errors.push(`${tabName}: unknown move '${m}'`);
  // Stages concatenation = moves, moveStart/moveCount coherent
  let idx = 0;
  for (let s = 0; s < plan.stages.length; s++) {
    const st = plan.stages[s];
    if (st.index !== s) errors.push(`${tabName}: stage ${s} index ${st.index}`);
    if (st.moveStart !== idx) errors.push(`${tabName}: stage ${s} moveStart ${st.moveStart} != ${idx}`);
    if (st.moveCount !== st.moves.length) errors.push(`${tabName}: stage ${s} moveCount ${st.moveCount} != moves.len ${st.moves.length}`);
    if (st.moves.length !== plan.moveCountOfStage?.[s]) { /* optional */ }
    for (let k = 0; k < st.moves.length; k++) {
      if (plan.moves[idx + k] !== st.moves[k]) errors.push(`${tabName}: stage ${s} move ${k} mismatch (${st.moves[k]} vs ${plan.moves[idx + k]})`);
    }
    idx += st.moves.length;
  }
  if (idx !== plan.moves.length) errors.push(`${tabName}: stages cover ${idx} moves but plan has ${plan.moves.length}`);
  if (plan.moveCount !== plan.moves.length) errors.push(`${tabName}: moveCount ${plan.moveCount} != ${plan.moves.length}`);
  // Apply scramble then solve moves using JS engine (independent of wasm).
  const start = new Cube().applyAlg(parseAlg(scramble));
  const c = start.clone();
  for (const m of plan.moves) c.applyMove(m);
  if (!isRotatedSolved(c)) errors.push(`${tabName}: final cubie state is not solved (even rotated)`);
  // States: length = moves+1, last state uniform faces, all facelets (including centers) match JS cube.
  if (plan.states.length !== plan.moves.length + 1) errors.push(`${tabName}: states len ${plan.states.length} != moves+1`);
  else {
    const cc = start.clone();
    let stageMismatch = 0;
    for (let i = 0; i <= plan.moves.length; i++) {
      const stt = plan.states[i];
      const jsF = cc.toFacelets();
      for (let k = 0; k < 54; k++) {
        if (stt.facelets[k] !== jsF[k]) { stageMismatch++; }
      }
      if (i < plan.moves.length) cc.applyMove(plan.moves[i]);
      if (i === 0 && stt.move !== null) errors.push(`${tabName}: state 0 move should be null`);
    }
    if (stageMismatch) errors.push(`${tabName}: ${stageMismatch} facelet mismatches vs JS engine`);
    const last = plan.states[plan.moves.length].facelets;
    for (let f = 0; f < 6; f++) {
      const base = f * 9;
      for (let k = 1; k < 9; k++) if (last[base + k] !== last[base]) { errors.push(`${tabName}: final facelet ${f} not uniform`); f = 6; break; }
    }
    // stage index on each state should match the stage of the move just applied
    const stageOfMove = [];
    plan.stages.forEach((st) => { for (let k = 0; k < st.moves.length; k++) stageOfMove.push(st.index); });
    for (let i = 1; i < plan.states.length; i++) {
      if (plan.states[i].stage !== stageOfMove[i - 1]) errors.push(`${tabName}: state ${i} stage ${plan.states[i].stage} != ${stageOfMove[i - 1]}`);
      if (plan.states[i].move !== plan.moves[i - 1]) errors.push(`${tabName}: state ${i} move ${plan.states[i].move} != ${plan.moves[i - 1]}`);
    }
  }
  return errors;
}

export function validateResponse(scramble, json) {
  const errors = [];
  if (!json.ok) { errors.push('ok=false: ' + json.error); return errors; }
  if (json.best) errors.push(...validatePlan(scramble, json.best, 'best'));
  json.plans.forEach((p, i) => errors.push(...validatePlan(scramble, p, `plans[${i}]`)));
  for (const k of ['auto', 'white', 'yellow']) {
    if (json.crossTabs && json.crossTabs[k]) errors.push(...validatePlan(scramble, json.crossTabs[k], `tab.${k}`));
  }
  // Each tab's first plan should equal best of that layer.
  if (json.crossTabs && json.crossTabs.auto && json.best && json.crossTabs.auto.estimatedSec > json.best.estimatedSec + 1e-9) {
    errors.push(`tab.auto estimate ${json.crossTabs.auto.estimatedSec} > best ${json.best.estimatedSec}`);
  }
  // layer cross colors
  for (const k of ['auto', 'white', 'yellow']) {
    const p = json.crossTabs && json.crossTabs[k];
    if (!p) continue;
    if (k !== 'auto' && p.crossColor !== k) errors.push(`tab.${k} has crossColor ${p.crossColor}`);
  }
  return errors;
}
