// Cost-aware searches: cross, F2L pair, and last layer (OLL/PLL, 1-look & 2-look).

use std::collections::{HashMap, HashSet};

use crate::config::SolveConfig;
use crate::cost::Ctx;
use crate::cube::{display_move, format_alg, Cube, Tracked};
use crate::moves_gen::MOVES_GEN;
use crate::tables::{
    corner_sig, cross_index, edge_sig, oll_pattern, pair_index, pll_sig, OllEntry, PllEntry, Tables,
    IDENTITY_SIG,
};

pub const ST_CROSS: u8 = 0;
pub const ST_PAIR: u8 = 1;
pub const ST_OLL: u8 = 2;
pub const ST_PLL: u8 = 3;
pub const ST_OLL_EDGE: u8 = 4;
pub const ST_OLL_CORNER: u8 = 5;
pub const ST_PLL_CORNER: u8 = 6;
pub const ST_PLL_EDGE: u8 = 7;

#[inline]
fn opposite_face(a: u8, b: u8) -> bool {
    matches!((a, b), (0, 1) | (1, 0) | (2, 3) | (3, 2) | (4, 5) | (5, 4))
}

// ===========================================================================
// Cross search
// ===========================================================================
#[derive(Clone, Debug)]
pub struct CrossSolution {
    pub moves: Vec<usize>,
    pub cost: f64,
}

struct CrossSearch<'a> {
    pdb: &'a [u8],
    cfg: &'a SolveConfig,
    layer: usize,
    moves_sorted: &'a [usize],
    found: Vec<CrossSolution>,
    seen: HashSet<Vec<usize>>,
    best: f64,
    nodes: u64,
    deadline: f64,
    stopped: bool,
    min_step: f64,
    limit: usize,
}

const MAX_CROSS_NODES: u64 = 4_000_000;

impl<'a> CrossSearch<'a> {
    #[inline]
    fn threshold(&self) -> f64 {
        if self.best.is_finite() {
            self.best * 1.08 + 0.20
        } else {
            f64::INFINITY
        }
    }

    fn dfs(
        &mut self,
        g: usize,
        pos: [u8; 4],
        ori: [u8; 4],
        ctx: Ctx,
        cost: f64,
        prev_base: i16,
        path: &mut Vec<usize>,
    ) {
        if self.stopped {
            return;
        }
        self.nodes += 1;
        if (self.nodes & 1023) == 0 {
            if crate::time_now() > self.deadline || self.nodes > MAX_CROSS_NODES {
                self.stopped = true;
                return;
            }
        }
        let idx = cross_index_4(&pos, &ori);
        let h = self.pdb[idx] as usize;
        if h == 255 {
            return;
        }
        if g + h > self.limit {
            return;
        }
        if cost + h as f64 * self.min_step >= self.threshold() - 1e-9 {
            return;
        }
        if h == 0 {
            if !path.is_empty() {
                let key = path.clone();
                if !self.seen.contains(&key) {
                    if cost < self.best {
                        self.best = cost;
                    }
                    if self.found.len() < 500 {
                        self.found.push(CrossSolution { moves: key.clone(), cost });
                    }
                    self.seen.insert(key);
                }
            }
            return;
        }
        if g >= self.limit {
            return;
        }
        for &mvidx in self.moves_sorted {
            let md = &MOVES_GEN[mvidx];
            let base = md.base;
            if prev_base >= 0 {
                if base == prev_base as u8 {
                    continue;
                }
                if base < 6
                    && prev_base < 6
                    && opposite_face(prev_base as u8, base)
                    && base < prev_base as u8
                {
                    continue;
                }
            }
            let mut npos = pos;
            let mut nori = ori;
            let mut changed = false;
            for k in 0..4 {
                let p = pos[k] as usize;
                let d = md.ep_dest[p] as usize;
                npos[k] = d as u8;
                nori[k] = ori[k] ^ md.eo_add[d];
                if npos[k] != pos[k] || nori[k] != ori[k] {
                    changed = true;
                }
            }
            if !changed {
                continue;
            }
            let (info, nctx) = self.cfg.cost.step_layer(self.layer, &ctx, mvidx);
            path.push(mvidx);
            self.dfs(g + 1, npos, nori, nctx, cost + info.delta(), base as i16, path);
            path.pop();
            if self.stopped {
                return;
            }
        }
    }
}

#[inline]
fn cross_index_4(pos: &[u8; 4], ori: &[u8; 4]) -> usize {
    let mut t = 0usize;
    for k in 0..4 {
        t = t * 12 + pos[k] as usize;
    }
    let mut o = 0usize;
    for k in 0..4 {
        o |= ((ori[k] & 1) as usize) << k;
    }
    (t << 4) | o
}

/// Find near-optimal cross solutions (cost-aware IDA* with exact cross PDB,
/// depth allowance cross_extra_depth). Returns (solutions, optimal depth).
pub fn solve_cross(
    cube: &Cube,
    layer: usize,
    cfg: &SolveConfig,
    tables: &Tables,
    deadline_ms: f64,
) -> (Vec<CrossSolution>, usize) {
    let tracked = Tracked::from_cube(cube, layer);
    let pdb = &tables.cross_pdb[layer];
    let start_idx = cross_index(&tracked.epos, &tracked.eori);
    let h0 = pdb[start_idx] as usize;
    if h0 == 255 {
        return (Vec::new(), 255);
    }
    if h0 == 0 {
        return (vec![CrossSolution { moves: Vec::new(), cost: 0.0 }], 0);
    }
    let mut moves_sorted = tables.face_moves.clone();
    moves_sorted.sort_by(|&a, &b| {
        cfg.cost
            .move_base(display_move(layer, a))
            .partial_cmp(&cfg.cost.move_base(display_move(layer, b)))
            .unwrap()
            .then(a.cmp(&b))
    });
    let max_depth = (h0 + cfg.cross_extra_depth).min(12);
    let mut s = CrossSearch {
        pdb,
        cfg,
        layer,
        moves_sorted: &moves_sorted,
        found: Vec::new(),
        seen: HashSet::new(),
        best: f64::INFINITY,
        nodes: 0,
        deadline: deadline_ms,
        stopped: false,
        min_step: cfg.cost.min_step_cost(),
        limit: h0,
    };
    let mut path = Vec::with_capacity(12);
    for limit in h0..=max_depth {
        if s.best.is_finite() && (limit as f64) * s.min_step >= s.threshold() - 1e-9 {
            break;
        }
        s.limit = limit;
        s.dfs(0, [tracked.epos[0], tracked.epos[1], tracked.epos[2], tracked.epos[3]],
              [tracked.eori[0], tracked.eori[1], tracked.eori[2], tracked.eori[3]],
              Ctx::none(), 0.0, -1, &mut path);
        if s.stopped {
            break;
        }
    }
    let mut sols = s.found;
    sols.sort_by(|a, b| {
        a.cost
            .partial_cmp(&b.cost)
            .unwrap()
            .then(a.moves.len().cmp(&b.moves.len()))
    });
    sols.truncate(40);
    (sols, h0)
}

// ===========================================================================
// F2L pair search
// ===========================================================================
#[derive(Clone, Debug)]
pub struct PairSolution {
    pub moves: Vec<usize>,
    pub cost: f64,
}

struct PairSearch<'a> {
    cfg: &'a SolveConfig,
    layer: usize,
    moves_sorted: &'a [usize],
    all_moves: bool,
    active: [usize; 5],
    n_active: usize,
    pdb_cross: &'a [u8],
    pdb_pair: Vec<&'a [u8]>,
    found: Vec<PairSolution>,
    seen: HashSet<Vec<usize>>,
    best: f64,
    nodes: u64,
    deadline: f64,
    stopped: bool,
    min_step: f64,
    limit: usize,
}

const MAX_PAIR_NODES: u64 = 3_000_000;

impl<'a> PairSearch<'a> {
    #[inline]
    fn heuristic(&self, t: &Tracked) -> usize {
        let mut h = self.pdb_cross[cross_index(&t.epos, &t.eori)] as usize;
        if h == 255 {
            return 255;
        }
        for a in 0..self.n_active {
            let j = self.active[a];
            let v = self.pdb_pair[a][pair_index(t.cpos[j], t.cori[j], t.epos[4 + j], t.eori[4 + j])]
                as usize;
            if v == 255 {
                return 255;
            }
            if v > h {
                h = v;
            }
        }
        h
    }

    #[inline]
    fn threshold(&self) -> f64 {
        if self.best.is_finite() {
            self.best + 0.85 + 0.04 * self.best
        } else {
            f64::INFINITY
        }
    }

    fn dfs(&mut self, g: usize, t: &Tracked, ctx: Ctx, cost: f64, prev_base: i16, path: &mut Vec<usize>) {
        if self.stopped {
            return;
        }
        self.nodes += 1;
        if (self.nodes & 1023) == 0 {
            if crate::time_now() > self.deadline || self.nodes > MAX_PAIR_NODES {
                self.stopped = true;
                return;
            }
        }
        let h = self.heuristic(t);
        if h == 255 {
            return;
        }
        if g + h > self.limit {
            return;
        }
        if cost + h as f64 * self.min_step >= self.threshold() - 1e-9 {
            return;
        }
        if h == 0 {
            if !path.is_empty() {
                let key = path.clone();
                if !self.seen.contains(&key) {
                    if cost < self.best {
                        self.best = cost;
                    }
                    if self.found.len() < 400 {
                        self.found.push(PairSolution { moves: key.clone(), cost });
                    }
                    self.seen.insert(key);
                }
            }
            return;
        }
        if g >= self.limit {
            return;
        }
        for &mvidx in self.moves_sorted {
            let md = &MOVES_GEN[mvidx];
            let base = md.base;
            if prev_base >= 0 {
                if base == prev_base as u8 {
                    continue;
                }
                if self.all_moves
                    && base < 6
                    && prev_base < 6
                    && opposite_face(prev_base as u8, base)
                    && base < prev_base as u8
                {
                    continue;
                }
            }
            let mut nt = *t;
            nt.apply_move(mvidx);
            if nt == *t {
                continue;
            }
            let (info, nctx) = self.cfg.cost.step_layer(self.layer, &ctx, mvidx);
            path.push(mvidx);
            self.dfs(g + 1, &nt, nctx, cost + info.delta(), base as i16, path);
            path.pop();
            if self.stopped {
                return;
            }
        }
    }
}

fn select_diverse(mut found: Vec<PairSolution>, max_n: usize) -> Vec<PairSolution> {
    found.sort_by(|a, b| {
        a.cost
            .partial_cmp(&b.cost)
            .unwrap()
            .then(a.moves.len().cmp(&b.moves.len()))
    });
    let mut out: Vec<PairSolution> = Vec::new();
    let mut sigs: Vec<(usize, usize)> = Vec::new();
    for s in found.iter() {
        if out.len() >= max_n {
            break;
        }
        if s.moves.is_empty() {
            continue;
        }
        let sig = (s.moves[0], *s.moves.last().unwrap());
        if !sigs.contains(&sig) {
            sigs.push(sig);
            out.push(s.clone());
        }
    }
    if out.len() < max_n {
        for s in found {
            if out.len() >= max_n {
                break;
            }
            if !out.iter().any(|o| o.moves == s.moves) {
                out.push(s);
            }
        }
    }
    out
}

/// Solve one F2L slot while keeping the cross and all solved slots intact.
/// `all_moves=false` uses the slot's 9-move set (U + two side faces);
/// `all_moves=true` uses all 18 face moves (needed to extract trapped pieces).
pub fn solve_pair(
    cube: &Cube,
    layer: usize,
    slot: usize,
    solved_mask: u8,
    all_moves: bool,
    cfg: &SolveConfig,
    tables: &Tables,
    deadline_ms: f64,
) -> Vec<PairSolution> {
    let tracked = Tracked::from_cube(cube, layer);
    if tracked.slot_solved(layer, slot) {
        return vec![PairSolution { moves: Vec::new(), cost: 0.0 }];
    }
    let mut active = [0usize; 5];
    let mut n_active = 0usize;
    active[n_active] = slot;
    n_active += 1;
    for j in 0..4 {
        if j != slot && (solved_mask & (1 << j)) != 0 {
            active[n_active] = j;
            n_active += 1;
        }
    }
    let mut move_set: Vec<usize> = if all_moves {
        tables.free_movesets[layer].clone()
    } else {
        tables.slot_movesets[layer][slot].clone()
    };
    move_set.sort_by(|&a, &b| {
        cfg.cost
            .move_base(display_move(layer, a))
            .partial_cmp(&cfg.cost.move_base(display_move(layer, b)))
            .unwrap()
            .then(a.cmp(&b))
    });
    let mut pdb_pair: Vec<&[u8]> = Vec::with_capacity(n_active);
    for a in 0..n_active {
        let j = active[a];
        if all_moves {
            pdb_pair.push(&tables.pair_all[layer][j]);
        } else {
            pdb_pair.push(&tables.pair_slot[layer][slot][j]);
        }
    }
    let mut s = PairSearch {
        cfg,
        layer,
        moves_sorted: &move_set,
        all_moves,
        active,
        n_active,
        pdb_cross: &tables.cross_pdb[layer],
        pdb_pair,
        found: Vec::new(),
        seen: HashSet::new(),
        best: f64::INFINITY,
        nodes: 0,
        deadline: deadline_ms,
        stopped: false,
        min_step: cfg.cost.min_step_cost(),
        limit: 0,
    };
    let h0 = s.heuristic(&tracked);
    if h0 == 0 || h0 == 255 {
        return Vec::new();
    }
    // Maps that keep the cross and solved pairs intact may need a few moves
    // more than the relaxed pattern databases suggest. For the relaxed
    // (trapped-piece) move set we only need a working solution, so keep the
    // allowance small; the slot move set explores two extra levels.
    let extra = if all_moves {
        cfg.pair_extra_depth.min(2)
    } else {
        cfg.pair_extra_depth.min(3)
    };
    let max_depth = (h0 + extra).min(16);
    let mut path = Vec::with_capacity(16);
    let mut first_found: Option<usize> = None;
    // After the first depth with solutions, one more level is searched so a
    // longer-but-cheaper continuation can still win; deeper levels rarely
    // pay for themselves.
    let after_first = if all_moves { 0 } else { 1 };
    for limit in h0..=max_depth {
        if let Some(l) = first_found {
            if limit > l + after_first {
                break;
            }
        }
        if s.best.is_finite() && (limit as f64) * s.min_step >= s.threshold() - 1e-9 {
            break;
        }
        s.limit = limit;
        let before = s.found.len();
        s.dfs(0, &tracked, Ctx::none(), 0.0, -1, &mut path);
        if s.found.len() > before && first_found.is_none() {
            first_found = Some(limit);
        }
        if s.stopped {
            break;
        }
    }
    let max_n = cfg.pair_candidates.max(1);
    select_diverse(s.found, max_n)
}

// ===========================================================================
// Last layer: OLL / PLL (1-look and 2-look)
// ===========================================================================
#[derive(Clone, Debug)]
pub struct AltInfo {
    pub label: String,
    pub moves: String,
    pub move_count: usize,
    pub cost: f64,
    pub note: String,
}

#[derive(Clone, Debug)]
pub struct LlStage {
    pub kind: u8,
    pub case_id: String,
    pub case_name: String,
    pub label: String,
    pub moves: Vec<usize>,
    pub recog_raw: f64,
    pub weight: u32,
    pub note: String,
    pub alternatives: Vec<AltInfo>,
}

#[derive(Clone, Debug)]
pub struct LlPlan {
    pub stages: Vec<LlStage>,
    pub moves: Vec<usize>,
    pub cost: f64,
    pub recog_raw: f64,
}

pub fn pll_display_name(case_id: &str) -> String {
    let desc = match case_id {
        "Aa" => "corner 3-cycle (headlights on the left)",
        "Ab" => "corner 3-cycle (headlights on the right)",
        "E" => "diagonal corner swap",
        "F" => "opposite corner swap + edge swap",
        "Ga" => "G perm",
        "Gb" => "G perm",
        "Gc" => "G perm",
        "Gd" => "G perm",
        "H" => "opposite edge swap",
        "Ja" => "adjacent corner swap + edge swap",
        "Jb" => "adjacent corner swap + edge swap",
        "Na" => "N perm",
        "Nb" => "N perm",
        "Ra" => "R perm",
        "Rb" => "R perm",
        "T" => "adjacent corner swap + opposite edge swap",
        "Ua" => "edge 3-cycle",
        "Ub" => "edge 3-cycle",
        "V" => "diagonal corner swap + edge swap",
        "Y" => "diagonal corner swap + edge swap",
        "Z" => "adjacent edge swap",
        _ => "last-layer permutation",
    };
    format!("{} perm: {}", case_id, desc)
}

pub fn oll_display_name(case_num: u8) -> String {
    let nick = match case_num {
        21 => "Double Sune (H)",
        22 => "Pi",
        23 => "Headlights",
        24 => "Chameleon",
        25 => "Bowtie",
        26 => "Anti-Sune",
        27 => "Sune",
        1 => "Runway",
        2 => "Zamboni",
        3 => "Anti-Nazi",
        4 => "Dot",
        20 => "Checkerboard",
        33 => "T shape",
        37 => "Fish",
        44 => "P shape",
        45 => "T shape",
        57 => "H shape",
        _ => "orientation case",
    };
    format!("OLL {} ({})", case_num, nick)
}

#[inline]
fn advance_ctx(ctx: &Ctx, layer: usize, moves: &[usize], cfg: &SolveConfig) -> Ctx {
    let mut c = *ctx;
    for &m in moves {
        c = cfg.cost.step_layer(layer, &c, m).1;
    }
    c
}

#[inline]
fn cost_from(ctx: &Ctx, layer: usize, moves: &[usize], cfg: &SolveConfig) -> f64 {
    let mut c = *ctx;
    let mut total = 0.0;
    for &m in moves {
        let (info, n) = cfg.cost.step_layer(layer, &c, m);
        total += info.delta();
        c = n;
    }
    total
}

fn auf_seq(tables: &Tables, layer: usize, k: usize) -> Vec<usize> {
    if k == 0 {
        Vec::new()
    } else {
        vec![tables.auf[layer][k]]
    }
}

fn with_auf(tables: &Tables, layer: usize, k: usize, alg: &[usize]) -> Vec<usize> {
    let mut v = auf_seq(tables, layer, k);
    v.extend_from_slice(alg);
    v
}

fn oll_recog(cube: &Cube, layer: usize, k: usize, weight: u32, raw_case_penalty: bool, cfg: &SolveConfig) -> f64 {
    let base = Tables::ll_base(layer);
    let mut raw = cfg.recog.oll_base;
    if raw_case_penalty {
        let mut mis = 0;
        for i in 0..4 {
            if cube.co[base + i] != 0 {
                mis += 1;
            }
            if cube.eo[base + i] != 0 {
                mis += 1;
            }
        }
        raw += 0.03 * mis as f64;
    }
    if k != 0 {
        raw += cfg.recog.auf_penalty;
    }
    raw += cfg.recog.unfamiliar_penalty * (1.0 - (weight as f64 / 50.0).min(1.0));
    raw
}

fn pll_recog(cube: &Cube, layer: usize, k: usize, weight: u32, cfg: &SolveConfig) -> f64 {
    let base = Tables::ll_base(layer);
    let mut raw = cfg.recog.pll_base;
    let mut mis = 0;
    for i in 0..4 {
        if cube.cp[base + i] != (base + i) as u8 {
            mis += 1;
        }
        if cube.ep[base + i] != (base + i) as u8 {
            mis += 1;
        }
    }
    raw += 0.02 * mis as f64;
    if k != 0 {
        raw += cfg.recog.auf_penalty;
    }
    raw += cfg.recog.unfamiliar_penalty * (1.0 - (weight as f64 / 40.0).min(1.0));
    raw
}

/// Raw recognition estimate for starting an F2L pair from `cube`.
pub fn f2l_recog(cube: &Cube, layer: usize, slot: usize, cfg: &SolveConfig) -> f64 {
    if !cfg.recog.enabled {
        return 0.0;
    }
    let t = Tracked::from_cube(cube, layer);
    let mut raw = cfg.recog.f2l_base;
    let c_goal = (layer * 4 + slot) as u8;
    let e_goal = (8 + slot) as u8;
    if t.cpos[slot] == c_goal || t.epos[4 + slot] == e_goal {
        raw += cfg.recog.hidden_penalty;
    }
    if t.cpos[slot] == c_goal && t.epos[4 + slot] == e_goal {
        raw += cfg.recog.hidden_penalty;
    }
    // Pieces sitting in back slots are less visible.
    let cback = matches!(t.cpos[slot], 2 | 3 | 6 | 7) && t.cpos[slot] != c_goal;
    let eback = matches!(t.epos[4 + slot], 10 | 11) && t.epos[4 + slot] != e_goal;
    if cback || eback {
        raw += cfg.recog.hidden_penalty * 0.5;
    }
    raw
}

struct OllOpt {
    stages: Vec<LlStage>,
    moves: Vec<usize>,
    cube: Cube,
    cost: f64,
    recog_raw: f64,
}

struct PllOpt {
    stages: Vec<LlStage>,
    moves: Vec<usize>,
    cube: Cube,
    cost: f64,
    recog_raw: f64,
}

fn build_oll_options(
    cube: &Cube,
    layer: usize,
    prev_ctx: &Ctx,
    cfg: &SolveConfig,
    tables: &Tables,
) -> Vec<OllOpt> {
    let base = Tables::ll_base(layer);
    let mut out: Vec<OllOpt> = Vec::new();
    if Tables::ll_oriented(cube, layer) {
        out.push(OllOpt {
            stages: Vec::new(),
            moves: Vec::new(),
            cube: *cube,
            cost: 0.0,
            recog_raw: 0.02,
        });
        return out;
    }

    if !cfg.two_look_oll {
        for k in 0..4usize {
            let auf = auf_seq(tables, layer, k);
            let ck = cube.moved(&auf);
            let pat = oll_pattern(&ck, base) as usize;
            for &ei in &tables.oll_index[layer][pat] {
                let e: &OllEntry = &tables.oll_entries[layer][ei as usize];
                let moves = with_auf(tables, layer, k, &e.moves);
                let after = cube.moved(&moves);
                if !Tables::f2l_intact(&after, layer) || !Tables::ll_oriented(&after, layer) {
                    continue;
                }
                let cost = cost_from(prev_ctx, layer, &moves, cfg);
                let raw = oll_recog(cube, layer, k, e.weight, true, cfg);
                let case_id = format!("OLL {}", e.case_num);
                let stage = LlStage {
                    kind: ST_OLL,
                    case_id: case_id.clone(),
                    case_name: oll_display_name(e.case_num),
                    label: format!("OLL {}", e.case_num),
                    moves: moves.clone(),
                    recog_raw: raw,
                    weight: e.weight,
                    note: format!(
                        "Recognize {} ({}{} unoriented last-layer stickers{}), then execute the algorithm.",
                        oll_display_name(e.case_num),
                        {
                            let eu: u8 = (0..4).map(|i| (cube.eo[base + i] != 0) as u8).sum();
                            let cu: u8 = (0..4).map(|i| (cube.co[base + i] != 0) as u8).sum();
                            format!("{} edge, {} corner, ", eu, cu)
                        },
                        (0..4).map(|i| (cube.co[base + i] != 0) as u8 + (cube.eo[base + i] != 0) as u8).sum::<u8>(),
                        if k != 0 { ", after an AUF" } else { "" }
                    ),
                    alternatives: Vec::new(),
                };
                out.push(OllOpt {
                    stages: vec![stage],
                    moves,
                    cube: after,
                    cost,
                    recog_raw: raw,
                });
            }
        }
    } else {
        // ---- 2-look OLL: step 1 edge orientation, step 2 corner orientation ----
        struct EoOpt {
            moves: Vec<usize>,
            cube: Cube,
            cost: f64,
            recog_raw: f64,
            stages: Vec<LlStage>,
        }
        let mut eo_opts: Vec<EoOpt> = Vec::new();
        let mut edges_oriented = true;
        for i in 0..4 {
            if cube.eo[base + i] != 0 {
                edges_oriented = false;
            }
        }
        if edges_oriented {
            eo_opts.push(EoOpt {
                moves: Vec::new(),
                cube: *cube,
                cost: 0.0,
                recog_raw: 0.0,
                stages: Vec::new(),
            });
        } else {
            let mut key = 0usize;
            for i in 0..4 {
                if cube.eo[base + i] != 0 {
                    key |= 1 << i;
                }
            }
            for seq in &tables.eo_table[layer][key] {
                let after = cube.moved(&seq.moves);
                if !Tables::f2l_intact(&after, layer) {
                    continue;
                }
                let mut ok = true;
                for i in 0..4 {
                    if after.eo[base + i] != 0 {
                        ok = false;
                    }
                }
                if !ok {
                    continue;
                }
                let cost = cost_from(prev_ctx, layer, &seq.moves, cfg);
                let raw = cfg.recog.oll_base * 0.65 + cfg.recog.unfamiliar_penalty * 0.5;
                let stage = LlStage {
                    kind: ST_OLL_EDGE,
                    case_id: "EOLL".into(),
                    case_name: "Edge orientation (2-look OLL step 1)".into(),
                    label: "2-look OLL: orient edges".into(),
                    moves: seq.moves.clone(),
                    recog_raw: raw,
                    weight: 40,
                    note: "2-look OLL step 1: the edge-only trigger orients all last-layer edges; corners are handled next.".into(),
                    alternatives: Vec::new(),
                };
                eo_opts.push(EoOpt { moves: seq.moves.clone(), cube: after, cost, recog_raw: raw, stages: vec![stage] });
            }
        }
        eo_opts.sort_by(|a, b| a.cost.partial_cmp(&b.cost).unwrap());
        eo_opts.truncate(5);

        for eo in &eo_opts {
            let corners_oriented = (0..4).all(|i| eo.cube.co[base + i] == 0);
            if corners_oriented {
                out.push(OllOpt {
                    stages: eo.stages.clone(),
                    moves: eo.moves.clone(),
                    cube: eo.cube,
                    cost: eo.cost,
                    recog_raw: eo.recog_raw,
                });
                continue;
            }
            // Step 2: OCLL (OLL 21..27) with AUF.
            let mut corner_candidates: Vec<OllOpt> = Vec::new();
            for k in 0..4usize {
                let auf = auf_seq(tables, layer, k);
                let ck = eo.cube.moved(&auf);
                let pat = oll_pattern(&ck, base) as usize;
                for &ei in &tables.oll_index[layer][pat] {
                    let e: &OllEntry = &tables.oll_entries[layer][ei as usize];
                    if e.case_num < 21 || e.case_num > 27 {
                        continue;
                    }
                    let cmoves = with_auf(tables, layer, k, &e.moves);
                    let after = eo.cube.moved(&cmoves);
                    if !Tables::f2l_intact(&after, layer) || !Tables::ll_oriented(&after, layer) {
                        continue;
                    }
                    let mut all_moves = eo.moves.clone();
                    all_moves.extend_from_slice(&cmoves);
                    let cost = cost_from(prev_ctx, layer, &all_moves, cfg);
                    let craw = oll_recog(&eo.cube, layer, k, e.weight, false, cfg) + cfg.recog.two_look_step;
                    let mut stages = eo.stages.clone();
                    stages.push(LlStage {
                        kind: ST_OLL_CORNER,
                        case_id: format!("OLL {}", e.case_num),
                        case_name: oll_display_name(e.case_num),
                        label: format!("2-look OLL: corners ({})", oll_display_name(e.case_num)),
                        moves: cmoves,
                        recog_raw: craw,
                        weight: e.weight,
                        note: format!(
                            "2-look OLL step 2: orient the last-layer corners with {} (all edges are already oriented).",
                            oll_display_name(e.case_num)
                        ),
                        alternatives: Vec::new(),
                    });
                    corner_candidates.push(OllOpt {
                        stages,
                        moves: all_moves,
                        cube: after,
                        cost,
                        recog_raw: eo.recog_raw + craw,
                    });
                }
            }
            corner_candidates.sort_by(|a, b| a.cost.partial_cmp(&b.cost).unwrap());
            corner_candidates.truncate(3);
            out.extend(corner_candidates);
        }
    }

    out.sort_by(|a, b| a.cost.partial_cmp(&b.cost).unwrap());
    out.truncate(8);
    out
}

fn build_pll_options(
    cube: &Cube,
    layer: usize,
    prev_ctx: &Ctx,
    cfg: &SolveConfig,
    tables: &Tables,
) -> Vec<PllOpt> {
    let base = Tables::ll_base(layer);
    let mut out: Vec<PllOpt> = Vec::new();

    // Skip: last layer already solved (possibly after a U/D AUF).
    for k in 0..4usize {
        let auf = auf_seq(tables, layer, k);
        let ck = cube.moved(&auf);
        if ck.uniform_faces() {
            let cost = cost_from(prev_ctx, layer, &auf, cfg);
            let raw = if k == 0 { cfg.recog.skip_base * 0.4 } else { cfg.recog.skip_base + cfg.recog.auf_penalty * 0.5 };
            let stage = LlStage {
                kind: ST_PLL,
                case_id: "Skip".into(),
                case_name: "PLL skip".into(),
                label: "PLL skip".into(),
                moves: auf.clone(),
                recog_raw: raw,
                weight: 100,
                note: if k == 0 {
                    "Last layer permutation is already solved — nothing to do here.".into()
                } else {
                    "Last layer is solved after a single AUF; no PLL permutation needed.".into()
                },
                alternatives: Vec::new(),
            };
            out.push(PllOpt { stages: vec![stage], moves: auf, cube: ck, cost, recog_raw: raw });
        }
    }
    if !out.is_empty() {
        return out;
    }

    if !cfg.two_look_pll {
        for k in 0..4usize {
            let auf = auf_seq(tables, layer, k);
            let ck = cube.moved(&auf);
            let sig = pll_sig(&ck, base);
            if let Some(list) = tables.pll_index[layer].get(&sig) {
                for &ei in list {
                    let e: &PllEntry = &tables.pll_entries[layer][ei as usize];
                    let moves = with_auf(tables, layer, k, &e.moves);
                    let after = cube.moved(&moves);
                    if !after.uniform_faces() {
                        continue;
                    }
                    let cost = cost_from(prev_ctx, layer, &moves, cfg);
                    let raw = pll_recog(cube, layer, k, e.weight, cfg);
                    let stage = LlStage {
                        kind: ST_PLL,
                        case_id: e.case_id.to_string(),
                        case_name: pll_display_name(e.case_id),
                        label: format!("PLL {}", e.case_id),
                        moves: moves.clone(),
                        recog_raw: raw,
                        weight: e.weight,
                        note: format!(
                            "Recognize {} by the corner/edge cycles (and AUF), then execute the algorithm.",
                            pll_display_name(e.case_id)
                        ),
                        alternatives: Vec::new(),
                    };
                    out.push(PllOpt { stages: vec![stage], moves, cube: after, cost, recog_raw: raw });
                }
            }
        }
    } else {
        // ---- 2-look PLL: permute corners, then permute edges ----
        struct CpOpt {
            moves: Vec<usize>,
            cube: Cube,
            cost: f64,
            recog_raw: f64,
            stages: Vec<LlStage>,
        }
        let mut cp_opts: Vec<CpOpt> = Vec::new();
        let cs = corner_sig(cube, base);
        if cs == IDENTITY_SIG {
            cp_opts.push(CpOpt { moves: Vec::new(), cube: *cube, cost: 0.0, recog_raw: 0.0, stages: Vec::new() });
        } else if let Some(seqs) = tables.cpll_index[layer].get(&cs) {
            for seq in seqs {
                let c1 = cube.moved(seq);
                if !Tables::f2l_intact(&c1, layer) || corner_sig(&c1, base) != IDENTITY_SIG {
                    continue;
                }
                let cost = cost_from(prev_ctx, layer, seq, cfg);
                let raw = cfg.recog.pll_base * 0.7 + cfg.recog.two_look_step;
                let stage = LlStage {
                    kind: ST_PLL_CORNER,
                    case_id: "CPLL".into(),
                    case_name: "Corner permutation (2-look PLL step 1)".into(),
                    label: "2-look PLL: permute corners".into(),
                    moves: seq.clone(),
                    recog_raw: raw,
                    weight: 30,
                    note: "2-look PLL step 1: find the corner pattern (solved, 3-cycle, or diagonal swap) and fix all corners first.".into(),
                    alternatives: Vec::new(),
                };
                cp_opts.push(CpOpt { moves: seq.clone(), cube: c1, cost, recog_raw: raw, stages: vec![stage] });
            }
        }
        cp_opts.sort_by(|a, b| a.cost.partial_cmp(&b.cost).unwrap());
        cp_opts.truncate(5);

        for cp in &cp_opts {
            if cp.cube.uniform_faces() {
                out.push(PllOpt {
                    stages: cp.stages.clone(),
                    moves: cp.moves.clone(),
                    cube: cp.cube,
                    cost: cp.cost,
                    recog_raw: cp.recog_raw,
                });
                continue;
            }
            let es = edge_sig(&cp.cube, base);
            if let Some(seqs) = tables.epll_index[layer].get(&es) {
                let ctx_cp = advance_ctx(prev_ctx, layer, &cp.moves, cfg);
                for seq in seqs {
                    let c2 = cp.cube.moved(seq);
                    if !c2.uniform_faces() || !Tables::f2l_intact(&c2, layer) {
                        continue;
                    }
                    let ecost = cost_from(&ctx_cp, layer, seq, cfg);
                    let raw = cfg.recog.pll_base * 0.8 + cfg.recog.two_look_step;
                    let mut stages = cp.stages.clone();
                    stages.push(LlStage {
                        kind: ST_PLL_EDGE,
                        case_id: "EPLL".into(),
                        case_name: "Edge permutation (2-look PLL step 2)".into(),
                        label: "2-look PLL: permute edges".into(),
                        moves: seq.clone(),
                        recog_raw: raw,
                        weight: 30,
                        note: "2-look PLL step 2: with corners solved, identify the edge cycle (Ua/Ub/H/Z) and finish.".into(),
                        alternatives: Vec::new(),
                    });
                    let mut all = cp.moves.clone();
                    all.extend_from_slice(seq);
                    out.push(PllOpt {
                        stages,
                        moves: all,
                        cube: c2,
                        cost: cp.cost + ecost,
                        recog_raw: cp.recog_raw + raw,
                    });
                }
            }
        }
    }

    // Sort by cost and dedupe by move sequence.
    out.sort_by(|a, b| a.cost.partial_cmp(&b.cost).unwrap());
    let mut uniq: Vec<PllOpt> = Vec::new();
    for o in out {
        if !uniq.iter().any(|u| u.moves == o.moves) {
            uniq.push(o);
        }
    }
    uniq.truncate(6);
    uniq
}

/// Solve the last layer from a state with F2L solved on `layer`.
/// Returns several candidate plans sorted by approximate total objective.
pub fn solve_ll(
    cube: &Cube,
    layer: usize,
    prev_ctx: &Ctx,
    cfg: &SolveConfig,
    tables: &Tables,
) -> (Vec<LlPlan>, String) {
    let oll_opts = build_oll_options(cube, layer, prev_ctx, cfg, tables);
    let dbg_base = Tables::ll_base(layer);
    let mut dbg = format!("oll_opts={} oriented={} f2l={} co={:?} eo={:?}", oll_opts.len(), Tables::ll_oriented(cube, layer), Tables::f2l_intact(cube, layer), &cube.co[dbg_base..dbg_base + 4], &cube.eo[dbg_base..dbg_base + 4]);
    for k in 0..4usize {
        let ck = cube.moved(&auf_seq(tables, layer, k));
        let pat = oll_pattern(&ck, dbg_base) as usize;
        dbg.push_str(&format!(" k{}:pat{}:n{}", k, pat, tables.oll_index[layer][pat].len()));
    }
    // Alternative summaries for display (dedupe by move string).
    let oll_alt_all: Vec<AltInfo> = oll_opts
        .iter()
        .map(|o| {
            let label = o
                .stages
                .last()
                .map(|s| s.label.clone())
                .unwrap_or_else(|| "OLL skip".into());
            let alg_moves: Vec<usize> = o.stages.iter().flat_map(|s| s.moves.iter().copied()).collect();
            AltInfo {
                label,
                moves: format_alg(&alg_moves),
                move_count: alg_moves.len(),
                cost: o.cost,
                note: if o.stages.is_empty() { "Last layer already oriented.".into() } else { "Other way to orient the last layer.".into() },
            }
        })
        .collect();

    let mut plans: Vec<LlPlan> = Vec::new();
    for oll in &oll_opts {
        let ctx_after_oll = advance_ctx(prev_ctx, layer, &oll.moves, cfg);
        let pll_opts = build_pll_options(&oll.cube, layer, &ctx_after_oll, cfg, tables);
        dbg.push_str(&format!(" [oll_moves={} pll_opts={}]", format_alg(&oll.moves), pll_opts.len()));
        let pll_alt_all: Vec<AltInfo> = pll_opts
            .iter()
            .map(|p| {
                let label = p
                    .stages
                    .last()
                    .map(|s| s.label.clone())
                    .unwrap_or_else(|| "PLL skip".into());
                let alg_moves: Vec<usize> = p.stages.iter().flat_map(|s| s.moves.iter().copied()).collect();
                AltInfo {
                    label,
                    moves: format_alg(&alg_moves),
                    move_count: alg_moves.len(),
                    cost: p.cost,
                    note: "Other way to finish the last layer.".into(),
                }
            })
            .collect();
        for pll in pll_opts {
            let mut stages = oll.stages.clone();
            stages.extend(pll.stages.clone());
            // attach alternatives
            if !oll_alt_all.is_empty() {
                for st in stages.iter_mut() {
                    if matches!(st.kind, ST_OLL | ST_OLL_CORNER) && st.alternatives.is_empty() {
                        let own = format_alg(&st.moves);
                        let mut alts: Vec<AltInfo> = oll_alt_all
                            .iter()
                            .filter(|a| a.moves != own && a.move_count > 0)
                            .cloned()
                            .collect();
                        alts.truncate(5);
                        st.alternatives = alts;
                        break;
                    }
                }
            }
            if !pll_alt_all.is_empty() {
                for st in stages.iter_mut().rev() {
                    if matches!(st.kind, ST_PLL | ST_PLL_EDGE) && st.alternatives.is_empty() {
                        let own_total = format_alg(&pll.moves);
                        let mut alts: Vec<AltInfo> = pll_alt_all
                            .iter()
                            .filter(|a| a.moves != own_total)
                            .cloned()
                            .collect();
                        alts.truncate(5);
                        st.alternatives = alts;
                        break;
                    }
                }
            }
            let mut moves = oll.moves.clone();
            moves.extend_from_slice(&pll.moves);
            plans.push(LlPlan {
                stages,
                moves,
                cost: oll.cost + pll.cost,
                recog_raw: oll.recog_raw + pll.recog_raw,
            });
        }
    }
    let rank = |p: &LlPlan| p.cost + cfg.tps * p.recog_raw * cfg.recog.scale.max(0.0) * 0.5;
    plans.sort_by(|a, b| rank(a).partial_cmp(&rank(b)).unwrap());
    let mut uniq: Vec<LlPlan> = Vec::new();
    for p in plans {
        if !uniq.iter().any(|u| u.moves == p.moves) {
            uniq.push(p);
        }
    }
    uniq.truncate(6);
    (uniq, dbg)
}

// ===========================================================================
// Pair cache key
// ===========================================================================
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct PairCacheKey {
    pub tracked: Tracked,
    pub layer: u8,
    pub slot: u8,
    pub mask: u8,
    pub all_moves: bool,
}

pub type PairCache = HashMap<PairCacheKey, Vec<PairSolution>>;
