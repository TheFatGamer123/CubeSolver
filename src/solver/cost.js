// Execution-cost model.
//
// The goal is not "fewest moves". It is "easiest to execute quickly":
// comfortable fingers, few grip changes, no awkward B/F chains.
// Costs are in move-equivalents; estimated seconds = total / TPS.

const BASE = {
  U: 1.00, D: 1.00, R: 1.00, L: 1.00,
  F: 1.65, B: 2.10,
  u: 1.50, d: 1.50, r: 1.50, l: 1.50,
  f: 2.10, b: 2.55,
  M: 2.15, E: 2.00, S: 2.30,
  x: 1.80, y: 1.40, z: 1.80,
};

const DOUBLE_MULT = {
  U: 1.25, D: 1.25, R: 1.45, L: 1.45,
  F: 1.30, B: 1.30,
  u: 1.15, d: 1.15, r: 1.15, l: 1.15,
  f: 1.15, b: 1.15,
  M: 1.00, E: 1.05, S: 1.10,
  x: 1.20, y: 1.25, z: 1.20,
};

// 0 = neutral / U-D, 1 = right hand, 2 = left hand, 3 = front, 4 = back
const GROUP = {
  U: 0, D: 0, u: 0, d: 0, E: 0,
  R: 1, r: 1, M: 1,
  L: 2, l: 2,
  F: 3, f: 3, S: 3,
  B: 4, b: 4,
  x: 0, y: 0, z: 0,
};

const TRANSITION = [
  [0.00, 0.05, 0.05, 0.05, 0.10],
  [0.05, 0.00, 0.35, 0.15, 0.55],
  [0.05, 0.35, 0.00, 0.25, 0.35],
  [0.05, 0.15, 0.25, 0.00, 0.50],
  [0.10, 0.55, 0.35, 0.50, 0.00],
];

export function moveBase(name) {
  const letter = name[0];
  const double = name.includes('2');
  const base = BASE[letter] ?? 1.5;
  return double ? base * (DOUBLE_MULT[letter] ?? 1.2) : base;
}

export function moveGroup(name) {
  return GROUP[name[0]] ?? 0;
}

/** Extra cost for going from `prev` to `next`. */
export function transitionCost(prev, next) {
  if (!prev) return 0;
  const g1 = moveGroup(prev), g2 = moveGroup(next);
  let c = TRANSITION[g1][g2];
  // B after a non-neutral move is a real grip problem.
  if ((next[0] === 'B' || next[0] === 'b') && g1 !== 0) c += 0.15;
  // A long run of non-neutral moves gets progressively harder.
  return c;
}

/**
 * Score a sequence of moves.
 * Returns total cost plus a human-readable breakdown used by the UI.
 */
export function scoreMoves(moves, opts = {}) {
  let base = 0, transitions = 0, regrips = 0, awkward = 0;
  const events = [];
  let prev = null;
  let neutralRun = 0;
  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i];
    const b = moveBase(mv);
    const t = transitionCost(prev, mv);
    base += b;
    transitions += t;
    const g = moveGroup(mv);
    if (g !== 0) neutralRun++; else neutralRun = 0;
    let extra = 0;
    if (neutralRun >= 4) extra += 0.08;
    if (g === 4 && i > 0 && moveGroup(prev) !== 0) awkward++;
    if (['f', 'b', 'S', 'M'].includes(mv[0])) awkward++;
    if (t >= 0.3) regrips++;
    transitions += extra;
    if (b >= 1.6 || t >= 0.3 || extra) {
      events.push({
        index: i,
        move: mv,
        base: b,
        transition: t + extra,
        reason: t >= 0.3 ? 'grip change' : b >= 1.6 ? 'awkward turn' : 'flow',
      });
    }
    prev = mv;
  }
  const total = base + transitions;
  return {
    moves: moves.length,
    base,
    transitions,
    total,
    regrips,
    awkward,
    events,
    tps6: total / 6,
  };
}

/** Merge consecutive turns of the same layer, e.g. R R' -> nothing. */
export function simplifyMoves(moves) {
  const out = [];
  for (const mv of moves) {
    const base = mv[0];
    const prev = out.length ? out[out.length - 1] : null;
    if (prev && prev[0] === base) {
      const amount = (moveAmount(prev) + moveAmount(mv)) % 4;
      out.pop();
      if (amount === 1) out.push(base);
      else if (amount === 2) out.push(base + '2');
      else if (amount === 3) out.push(base + "'");
      continue;
    }
    out.push(mv);
  }
  return out;
}

function moveAmount(mv) {
  if (mv.includes('2')) return 2;
  if (mv.includes("'")) return 3;
  return 1;
}

export function formatCost(n) {
  return (Math.round(n * 10) / 10).toFixed(1);
}
