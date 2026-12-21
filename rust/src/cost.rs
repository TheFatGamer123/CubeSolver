// Estimated human execution cost model.
//
// Cost is in "move-equivalents"; estimated execution seconds = total / TPS.
// The model is not a move-count metric: it charges awkward turns (F/B, wide,
// slice, rotations) more than comfortable triggers, prices hand/grip switches
// between move groups via a transition matrix, penalises long runs of
// same-hand turns, and gives small discounts to common fingertrick flows
// (R U R', R U R' U' etc.). All weights are configurable.

use crate::cube::display_move;
use crate::moves_gen::MOVES_GEN;

// Base ids (see moves_gen.rs): 0 U,1 D,2 R,3 L,4 F,5 B,6 u,7 d,8 r,9 l,10 f,11 b,12 M,13 E,14 S,15 x,16 y,17 z
pub const NB: usize = 18;

#[derive(Clone, Debug)]
pub struct CostConfig {
    pub base: [f64; NB],
    pub double_mult: [f64; NB],
    pub group: [u8; NB],
    pub transition: [[f64; 5]; 5],
    pub back_after_non_neutral: f64,
    pub long_run_extra: f64,
    pub long_run_threshold: u32,
    pub trigger_bonus: f64,
    pub sexy_bonus: f64,
    pub regrip_transition: f64,
}

impl Default for CostConfig {
    fn default() -> Self {
        CostConfig {
            base: [
                1.00, 1.00, 1.00, 1.00, 1.65, 2.10, // U D R L F B
                1.50, 1.50, 1.50, 1.50, 2.10, 2.55, // u d r l f b
                2.15, 2.00, 2.30, // M E S
                1.80, 1.40, 1.80, // x y z
            ],
            double_mult: [
                1.25, 1.25, 1.45, 1.45, 1.30, 1.30, // U D R L F B
                1.15, 1.15, 1.15, 1.15, 1.15, 1.15, // u d r l f b
                1.00, 1.05, 1.10, // M E S
                1.20, 1.25, 1.20, // x y z
            ],
            group: [
                0, 0, 1, 2, 3, 4, // U D R L F B
                0, 0, 1, 2, 3, 4, // u d r l f b
                1, 0, 3, // M E S
                0, 0, 0, // x y z
            ],
            transition: [
                [0.00, 0.05, 0.05, 0.05, 0.10],
                [0.05, 0.00, 0.35, 0.15, 0.55],
                [0.05, 0.35, 0.00, 0.25, 0.35],
                [0.05, 0.15, 0.25, 0.00, 0.50],
                [0.10, 0.55, 0.35, 0.50, 0.00],
            ],
            back_after_non_neutral: 0.15,
            long_run_extra: 0.08,
            long_run_threshold: 4,
            trigger_bonus: 0.12,
            sexy_bonus: 0.15,
            regrip_transition: 0.30,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Ctx {
    pub prev1: i16,
    pub prev2: i16,
    pub prev3: i16,
    pub run: u32,
}

impl Ctx {
    pub fn none() -> Ctx {
        Ctx { prev1: -1, prev2: -1, prev3: -1, run: 0 }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct StepInfo {
    pub base: f64,
    pub transition: f64,
    pub extra: f64,
    pub bonus: f64,
    pub regrip: bool,
    pub awkward: bool,
}

impl StepInfo {
    pub fn delta(&self) -> f64 {
        self.base + self.transition + self.extra - self.bonus
    }
}

#[derive(Clone, Debug)]
pub struct CostEvent {
    pub index: usize,
    pub move_name: &'static str,
    pub reason: &'static str,
    pub amount: f64,
}

#[derive(Clone, Debug, Default)]
pub struct ScoreSummary {
    pub moves: u32,
    pub base: f64,
    pub transitions: f64,
    pub extra: f64,
    pub bonuses: f64,
    pub total: f64,
    pub regrips: u32,
    pub awkward: u32,
    pub rotations: u32,
    pub wide_slice: u32,
    pub events: Vec<CostEvent>,
}

impl CostConfig {
    #[inline]
    pub fn move_base(&self, mv: usize) -> f64 {
        let m = &MOVES_GEN[mv];
        let b = self.base[m.base as usize];
        if m.amount == 2 {
            b * self.double_mult[m.base as usize]
        } else {
            b
        }
    }

    /// Admissible lower bound on the cost of any single move (used by IDA*).
    pub fn min_step_cost(&self) -> f64 {
        let mut mn = f64::INFINITY;
        for b in 0..NB {
            let single = self.base[b];
            let dbl = self.base[b] * self.double_mult[b];
            if single < mn {
                mn = single;
            }
            if dbl < mn {
                mn = dbl;
            }
        }
        let bonus = self.sexy_bonus.max(self.trigger_bonus);
        (mn - bonus - 0.01).max(0.05)
    }

    /// Price one move given the previous context. Also returns the new context.
    #[inline]
    pub fn step(&self, ctx: &Ctx, mv: usize) -> (StepInfo, Ctx) {
        let m = &MOVES_GEN[mv];
        let b_idx = m.base as usize;
        let g = self.group[b_idx];
        let mut info = StepInfo::default();
        info.base = self.move_base(mv);

        if ctx.prev1 >= 0 {
            let pm = &MOVES_GEN[ctx.prev1 as usize];
            let pg = self.group[pm.base as usize];
            let mut t = self.transition[pg as usize][g as usize];
            if (b_idx == 5 || b_idx == 11) && pg != 0 {
                // B / b after a non-neutral move: awkward hand position.
                t += self.back_after_non_neutral;
                info.awkward = true;
            }
            if t >= self.regrip_transition {
                info.regrip = true;
            }
            info.transition = t;
        }

        let new_run = if g != 0 { ctx.run + 1 } else { 0 };
        if new_run >= self.long_run_threshold {
            info.extra += self.long_run_extra;
        }

        if matches!(b_idx, 10 | 11 | 12 | 14) {
            // f, b, M, S are wide/slice turns: awkward for a human hand.
            info.awkward = true;
        }

        if m.kind == 0 {
            // Fingertrick flow bonuses on face-turn sequences.
            if ctx.prev2 >= 0 && ctx.prev1 >= 0 {
                let a = &MOVES_GEN[ctx.prev2 as usize];
                let mid = &MOVES_GEN[ctx.prev1 as usize];
                let side = a.base == 2 || a.base == 3;
                let opp = (a.amount == 1 && m.amount == 3) || (a.amount == 3 && m.amount == 1);
                if side
                    && a.kind == 0
                    && mid.kind == 0
                    && a.base == m.base
                    && (mid.base == 0 || mid.base == 1)
                    && opp
                {
                    info.bonus += self.trigger_bonus;
                }
            }
            if ctx.prev3 >= 0 && ctx.prev2 >= 0 && ctx.prev1 >= 0 {
                let a3 = &MOVES_GEN[ctx.prev3 as usize];
                let mid1 = &MOVES_GEN[ctx.prev2 as usize];
                let side2 = &MOVES_GEN[ctx.prev1 as usize];
                let side_ok = a3.kind == 0
                    && side2.kind == 0
                    && a3.base == side2.base
                    && (a3.base == 2 || a3.base == 3)
                    && ((a3.amount == 1 && side2.amount == 3) || (a3.amount == 3 && side2.amount == 1));
                let u_ok = mid1.kind == 0
                    && mid1.base == m.base
                    && (mid1.base == 0 || mid1.base == 1)
                    && ((mid1.amount == 1 && m.amount == 3)
                        || (mid1.amount == 3 && m.amount == 1)
                        || (mid1.amount == 2 && m.amount == 2));
                if side_ok && u_ok {
                    info.bonus += self.sexy_bonus;
                }
            }
        }

        let next = Ctx { prev1: mv as i16, prev2: ctx.prev1, prev3: ctx.prev2, run: new_run };
        (info, next)
    }

    /// Incremental cost delta for appending `mv` in context `ctx`.
    #[inline]
    pub fn step_delta(&self, ctx: &Ctx, mv: usize) -> f64 {
        self.step(ctx, mv).0.delta()
    }

    /// Price one move given the previous context, using the move as it appears
    /// in the display frame for `layer` (white-cross plans are stored z2-conjugated).
    #[inline]
    pub fn step_layer(&self, layer: usize, ctx: &Ctx, mv: usize) -> (StepInfo, Ctx) {
        self.step(ctx, display_move(layer, mv))
    }

    pub fn score_seq(&self, moves: &[usize]) -> ScoreSummary {
        self.score_seq_display(moves)
    }

    pub fn score_seq_layer(&self, layer: usize, moves: &[usize]) -> ScoreSummary {
        let mapped: Vec<usize> = moves.iter().map(|&m| display_move(layer, m)).collect();
        self.score_seq_display(&mapped)
    }

    fn score_seq_display(&self, moves: &[usize]) -> ScoreSummary {
        let mut s = ScoreSummary::default();
        s.moves = moves.len() as u32;
        let mut ctx = Ctx::none();
        for (i, &mv) in moves.iter().enumerate() {
            let (info, next) = self.step(&ctx, mv);
            s.base += info.base;
            s.transitions += info.transition;
            s.extra += info.extra;
            s.bonuses += info.bonus;
            if info.regrip {
                s.regrips += 1;
            }
            if info.awkward {
                s.awkward += 1;
            }
            let m = &MOVES_GEN[mv];
            if m.kind == 3 {
                s.rotations += 1;
            }
            if m.kind == 1 || m.kind == 2 {
                s.wide_slice += 1;
            }
            let mut reason: Option<&'static str> = None;
            let mut amount = 0.0;
            if info.transition + info.extra >= self.regrip_transition {
                reason = Some("grip change");
                amount = info.transition + info.extra;
            } else if info.base >= 1.6 {
                reason = Some(if m.kind == 3 { "cube rotation" } else { "awkward turn" });
                amount = info.base;
            } else if info.extra > 0.0 {
                reason = Some("long one-hand run");
                amount = info.extra;
            } else if info.bonus > 0.0 {
                reason = Some("smooth fingertrick flow");
                amount = -info.bonus;
            }
            if let Some(r) = reason {
                s.events.push(CostEvent { index: i, move_name: m.name, reason: r, amount });
            }
            ctx = next;
        }
        s.total = s.base + s.transitions + s.extra - s.bonuses;
        s
    }
}

/// Merge adjacent turns of the same layer. Returns new moves + for each new
/// move the list of original indices that were merged into it.
pub fn simplify_moves(moves: &[usize]) -> Vec<usize> {
    let mut out: Vec<usize> = Vec::with_capacity(moves.len());
    for &mv in moves {
        if let Some(&last) = out.last() {
            if let Some(res) = crate::cube::combine_moves(last, mv) {
                out.pop();
                if let Some(merged) = res {
                    out.push(merged);
                }
                continue;
            }
        }
        out.push(mv);
    }
    out
}
