// Beam-search orchestration across cross -> 4 F2L pairs -> OLL -> PLL,
// plus plan explanations, alternatives, facelet states, and JSON I/O.

use std::collections::HashSet;

use crate::config::{CrossMode, SolveConfig};
use crate::cost::{Ctx, ScoreSummary, StepInfo};
use crate::cube::{
    corner_piece_name, corner_pos_name, display_move, edge_piece_name, edge_pos_name, format_alg,
    mv, parse_alg, Cube, Tracked,
};
use crate::json::{arr, num, obj, parse as parse_json, s, serialize, Json};
use crate::moves_gen::MOVES_GEN;
use crate::search::{
    f2l_recog, pll_display_name, solve_cross, solve_ll, solve_pair, AltInfo, LlPlan, PairCacheKey,
    ST_CROSS, ST_OLL, ST_OLL_CORNER, ST_OLL_EDGE, ST_PAIR, ST_PLL, ST_PLL_CORNER, ST_PLL_EDGE,
};
use crate::tables::{
    corner_sig, cross_index, edge_sig, pair_index, pll_sig, OllEntry, PllEntry, Tables, IDENTITY_SIG,
};

pub const SLOT_NAMES: [&str; 4] = ["FR", "FL", "BL", "BR"];

#[derive(Clone, Debug)]
struct StageDraft {
    kind: u8,
    label: String,
    case_id: String,
    case_name: String,
    group: String,
    slot: i32,
    recog_raw: f64,
    note: String,
    alternatives: Vec<AltInfo>,
}

#[derive(Clone)]
struct BeamEntry {
    cube: Cube,
    mask: u8,
    history: Vec<(usize, u8)>,
    drafts: Vec<StageDraft>,
    ctx: Ctx,
    cost: f64,
    exec_sec: f64,
    recog_sec: f64,
    estimated_sec: f64,
}

struct Breakdown {
    stage_costs: Vec<f64>,
    stage_exec: Vec<f64>,
    stage_recog_eff: Vec<f64>,
    stage_regrips: Vec<u32>,
    stage_awkward: Vec<u32>,
    total_cost: f64,
    exec_sec: f64,
    recog_sec: f64,
}

fn compute_breakdown(layer: usize, history: &[(usize, u8)], drafts: &[StageDraft], cfg: &SolveConfig) -> Breakdown {
    let n = drafts.len();
    let mut stage_costs = vec![0.0f64; n];
    let mut stage_regrips = vec![0u32; n];
    let mut stage_awkward = vec![0u32; n];
    let mut ctx = Ctx::none();
    for &(mv_idx, st) in history {
        let (info, nctx) = cfg.cost.step_layer(layer, &ctx, mv_idx);
        ctx = nctx;
        let si = st as usize;
        if si < n {
            stage_costs[si] += info.delta();
            if info.regrip {
                stage_regrips[si] += 1;
            }
            if info.awkward {
                stage_awkward[si] += 1;
            }
        }
    }
    let tps = cfg.tps.max(0.1);
    let stage_exec: Vec<f64> = stage_costs.iter().map(|c| c / tps).collect();
    let mut stage_recog_eff = vec![0.0f64; n];
    let mut recog_sec = 0.0;
    for i in 0..n {
        if drafts[i].kind == ST_CROSS || drafts[i].recog_raw <= 0.0 {
            continue;
        }
        let prev_exec = if i > 0 { stage_exec[i - 1] } else { 0.0 };
        let eff = cfg.effective_recog(drafts[i].recog_raw, prev_exec);
        stage_recog_eff[i] = eff;
        recog_sec += eff;
    }
    let total_cost: f64 = stage_costs.iter().sum();
    let exec_sec: f64 = stage_exec.iter().sum();
    Breakdown {
        stage_costs,
        stage_exec,
        stage_recog_eff,
        stage_regrips,
        stage_awkward,
        total_cost,
        exec_sec,
        recog_sec,
    }
}

/// Append a stage's moves to the flattened history. Adjacent turns of the same
/// layer merge (e.g. cross ends R and pair starts R' -> both disappear); the
/// merged move belongs to the later stage. Net cube effect is unchanged.
fn append_history(history: &[(usize, u8)], new_moves: &[usize], stage_idx: u8) -> Vec<(usize, u8)> {
    let mut h = history.to_vec();
    for &m in new_moves {
        if let Some(&(last, _)) = h.last() {
            if let Some(res) = crate::cube::combine_moves(last, m) {
                h.pop();
                if let Some(merged) = res {
                    h.push((merged, stage_idx));
                }
                continue;
            }
        }
        h.push((m, stage_idx));
    }
    h
}

fn ctx_after(layer: usize, history: &[(usize, u8)], cfg: &SolveConfig) -> Ctx {
    let mut ctx = Ctx::none();
    for &(m, _) in history {
        ctx = cfg.cost.step_layer(layer, &ctx, m).1;
    }
    ctx
}

fn make_beam_entry(
    initial: &Cube,
    layer: usize,
    history: Vec<(usize, u8)>,
    drafts: Vec<StageDraft>,
    mask: u8,
    cfg: &SolveConfig,
) -> BeamEntry {
    let mut cube = *initial;
    for &(m, _) in &history {
        cube.apply_move(m);
    }
    let bd = compute_breakdown(layer, &history, &drafts, cfg);
    let ctx = ctx_after(layer, &history, cfg);
    BeamEntry {
        cube,
        mask,
        history,
        drafts,
        ctx,
        cost: bd.total_cost,
        exec_sec: bd.exec_sec,
        recog_sec: bd.recog_sec,
        estimated_sec: bd.exec_sec + bd.recog_sec,
    }
}

// ===========================================================================
// F2L case canonicalization
// ===========================================================================
fn canonical_f2l_sig(cube: &Cube, layer: usize, slot: usize) -> (usize, usize, usize, usize) {
    let t = Tracked::from_cube(cube, layer);
    let mut cpos = t.cpos[slot] as usize;
    let cori = t.cori[slot] as usize;
    let mut epos = t.epos[4 + slot] as usize;
    let eori = t.eori[4 + slot] as usize;
    // Re-orient the cube (a proper whole-cube rotation) so the target slot
    // lands on the canonical FR slot of a D layer (corner piece 4, edge 8):
    //   yellow layer (D): y^k with 4+slot+k ≡ 4  (mod 4)
    //   white layer (U):  x2 moves the U-layer slot to the D layer, then y^k.
    // Orientations are invariant under whole-cube rotations.
    let xm = &MOVES_GEN[mv("x")];
    let ym = &MOVES_GEN[mv("y")];
    let mut yk = if layer == 0 {
        cpos = xm.cp_dest[xm.cp_dest[cpos] as usize] as usize;
        epos = xm.ep_dest[xm.ep_dest[epos] as usize] as usize;
        (1 + 4 - (slot & 3)) & 3
    } else {
        (4 - (slot & 3)) & 3
    };
    while yk > 0 {
        cpos = ym.cp_dest[cpos] as usize;
        epos = ym.ep_dest[epos] as usize;
        yk -= 1;
    }
    (cpos, cori, epos, eori)
}

fn f2l_case_info(cube: &Cube, layer: usize, slot: usize, tables: &Tables) -> (String, String, String, String) {
    let (cpos, cori, epos, eori) = canonical_f2l_sig(cube, layer, slot);
    let sig_desc = format!("corner pos {}, ori {}; edge pos {}, ori {}", cpos, cori, epos, eori);
    if let Some(info) = tables.lookup_f2l(cpos, cori, epos, eori) {
        (format!("F2L {}", info.id), info.group.to_string(), info.group.to_string(), sig_desc)
    } else {
        // States outside the 41-case table (one piece sits in another slot).
        let t = Tracked::from_cube(cube, layer);
        let home_c = layer * 4 + slot;
        let home_e = 8 + slot;
        let c_in = t.cpos[slot] as usize == home_c;
        let e_in = t.epos[4 + slot] as usize == home_e;
        let desc = if c_in {
            "Corner in slot, edge trapped elsewhere"
        } else if e_in {
            "Edge in slot, corner trapped elsewhere"
        } else if (t.cpos[slot] as usize) >= 4 || (t.epos[4 + slot] as usize) >= 8 {
            "Piece trapped in another slot"
        } else {
            "Non-standard state"
        };
        (
            "F2L –".to_string(),
            desc.to_string(),
            "Intuitive extraction".to_string(),
            sig_desc,
        )
    }
}

// ===========================================================================
// Per-layer beam search
// ===========================================================================
struct CrossOptionInfo {
    moves: Vec<usize>,
    cost: f64,
}

struct LayerOutcome {
    plans: Vec<FullPlan>,
    cross_options: Vec<CrossOptionInfo>,
    debug: String,
}

fn solve_layer(
    initial: &Cube,
    layer: usize,
    cfg: &SolveConfig,
    tables: &Tables,
    deadline_ms: f64,
) -> LayerOutcome {
    let color = if layer == 0 { "white" } else { "yellow" };
    let t_layer = crate::time_now();
    let cross_dl = (t_layer + cfg.cross_time_ms).min(deadline_ms);
    let (cross_sols, _h0) = solve_cross(initial, layer, cfg, tables, cross_dl);
    let dbg_cross_ms = crate::time_now() - t_layer;
    let mut dbg_pair_ms = 0.0f64;
    let mut dbg_pair_calls = 0u32;
    let mut dbg_pair_fallback = 0u32;
    let cross_options: Vec<CrossOptionInfo> = cross_sols
        .iter()
        .take(10)
        .map(|c| CrossOptionInfo { moves: c.moves.clone(), cost: c.cost })
        .collect();
    if cross_sols.is_empty() {
        return LayerOutcome { plans: Vec::new(), cross_options, debug: "no cross".into() };
    }

    let mut beam: Vec<BeamEntry> = Vec::new();
    // Slots already solved after applying the scramble count as solved.
    for cs in cross_sols.iter().take(cfg.cross_candidates.max(1)) {
        let history = append_history(&[], &cs.moves, 0);
        let draft = StageDraft {
            kind: ST_CROSS,
            label: format!("Cross ({})", color),
            case_id: "Cross".into(),
            case_name: format!("{} cross", color),
            group: "Cross".into(),
            slot: -1,
            recog_raw: 0.0,
            note: format!("Planned during inspection: {} cross in {} moves.", color, cs.moves.len()),
            alternatives: Vec::new(),
        };
        let entry = make_beam_entry(initial, layer, history, vec![draft], 0, cfg);
        let mask = Tracked::from_cube(&entry.cube, layer).solved_mask(layer);
        beam.push(BeamEntry { mask, ..entry });
    }
    beam.sort_by(|a, b| a.estimated_sec.partial_cmp(&b.estimated_sec).unwrap());
    beam.truncate(cfg.beam_width.max(1));

    let mut pair_cache: crate::search::PairCache = crate::search::PairCache::new();
    let width = cfg.beam_width.max(1);

    for depth in 0..4usize {
        if depth > 0 && crate::time_now() > deadline_ms + 250.0 {
            break;
        }
        let mut candidates: Vec<(f64, BeamEntry)> = Vec::new();
        for entry in &beam {
            if entry.mask == 0b1111 {
                // Already complete: keep it in the running (it must not be
                // dropped just because it has nothing left to expand).
                candidates.push((entry.estimated_sec, entry.clone()));
                continue;
            }
            let tracked = Tracked::from_cube(&entry.cube, layer);
            for slot in 0..4usize {
                if entry.mask & (1 << slot) != 0 {
                    continue;
                }
                let key = PairCacheKey {
                    tracked,
                    layer: layer as u8,
                    slot: slot as u8,
                    mask: entry.mask,
                    all_moves: false,
                };
                let sols = if let Some(v) = pair_cache.get(&key) {
                    v.clone()
                } else {
                    let now = crate::time_now();
                    let dl = (now + cfg.pair_time_ms).min(deadline_ms).max(now + 4.0);
                    let mut v = solve_pair(&entry.cube, layer, slot, entry.mask, false, cfg, tables, dl);
                    dbg_pair_calls += 1;
                    dbg_pair_ms += crate::time_now() - now;
                    if v.is_empty() {
                        let key2 = PairCacheKey { all_moves: true, ..key.clone() };
                        if let Some(v2) = pair_cache.get(&key2) {
                            v = v2.clone();
                        } else {
                            let now2 = crate::time_now();
                            let dl2 = (now2 + cfg.pair_time_ms * 4.0).min(deadline_ms).max(now2 + 12.0);
                            let v2 = solve_pair(&entry.cube, layer, slot, entry.mask, true, cfg, tables, dl2);
                            dbg_pair_fallback += 1;
                            dbg_pair_ms += crate::time_now() - now2;
                            pair_cache.insert(key2, v2.clone());
                            v = v2;
                        }
                    }
                    pair_cache.insert(key, v.clone());
                    v
                };
                if sols.is_empty() {
                    continue;
                }
                let (case_id, case_group, _group2, _sigdesc) = f2l_case_info(&entry.cube, layer, slot, tables);
                let raw = f2l_recog(&entry.cube, layer, slot, cfg);
                let pair_num = depth + 1;
                let label = if case_id == "F2L –" {
                    format!("Pair {} · intuitive", pair_num)
                } else {
                    format!("Pair {} · {}", pair_num, case_id)
                };
                let cname = format!(
                    "{} + {}",
                    corner_piece_name(layer * 4 + slot),
                    edge_piece_name(8 + slot)
                );
                for sol in sols.iter().take(cfg.pair_candidates.max(1)) {
                    if sol.moves.is_empty() {
                        continue;
                    }
                    let stage_idx = entry.drafts.len() as u8;
                    let mut alts: Vec<AltInfo> = Vec::new();
                    for other in &sols {
                        if other.moves != sol.moves && !other.moves.is_empty() && alts.len() < 4 {
                            alts.push(AltInfo {
                                label: format!("Other way for {}", label),
                                moves: format_alg(&other.moves),
                                move_count: other.moves.len(),
                                cost: other.cost,
                                note: "Measured from the start of this pair while keeping the cross and solved pairs intact.".into(),
                            });
                        }
                    }
                    let draft = StageDraft {
                        kind: ST_PAIR,
                        label: label.clone(),
                        case_id: case_id.clone(),
                        case_name: case_group.clone(),
                        group: case_group.clone(),
                        slot: slot as i32,
                        recog_raw: raw,
                        note: format!("Pair pieces: {}.", cname),
                        alternatives: alts,
                    };
                    let mut new_drafts = entry.drafts.clone();
                    new_drafts.push(draft);
                    let new_hist = append_history(&entry.history, &sol.moves, stage_idx);
                    let mut new_entry = make_beam_entry(initial, layer, new_hist, new_drafts, 0, cfg);
                    // Include any slot that became solved as a side effect.
                    new_entry.mask = Tracked::from_cube(&new_entry.cube, layer).solved_mask(layer)
                        | (1 << slot);
                    candidates.push((new_entry.estimated_sec, new_entry));
                }
            }
        }
        if candidates.is_empty() {
            break;
        }
        candidates.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
        let mut seen: HashSet<(Cube, u8, u8)> = HashSet::new();
        let mut next_beam: Vec<BeamEntry> = Vec::new();
        for (_, e) in candidates {
            let last_group = e
                .history
                .last()
                .map(|&(m, _)| cfg.cost.group[MOVES_GEN[display_move(layer, m)].base as usize])
                .unwrap_or(255);
            let key = (e.cube, e.mask, last_group);
            if seen.contains(&key) {
                continue;
            }
            seen.insert(key);
            next_beam.push(e);
            if next_beam.len() >= width {
                break;
            }
        }
        if next_beam.is_empty() {
            break;
        }
        beam = next_beam;
    }

    // Finalize: evaluate last layer for every complete F2L beam state.
    let mut plans: Vec<FullPlan> = Vec::new();
    let mut dbg_ll = 0usize;
    let mut dbg_rej = 0usize;
    let mut dbg_masks = String::new();
    for entry in &beam {
        dbg_masks.push_str(&format!("{:04b}/{} ", entry.mask, entry.drafts.len()));
        if entry.mask != 0b1111 {
            continue;
        }
        let (ll_plans, ll_dbg) = solve_ll(&entry.cube, layer, &entry.ctx, cfg, tables);
        if dbg_ll == 0 { dbg_masks.push_str(&format!(" {{{}}}", ll_dbg)); }
        dbg_ll += ll_plans.len();
        for ll in ll_plans {
            if let Some(fp) = build_full_plan(initial, layer, entry, &ll, cfg, tables) {
                plans.push(fp);
            } else {
                dbg_rej += 1;
            }
        }
    }
    let debug = format!("cross={} beam=[{}] ll={} rejected={} | t: cross {:.0}ms pair {:.0}ms ({} calls, {} fb) total {:.0}ms", cross_sols.len(), dbg_masks, dbg_ll, dbg_rej, dbg_cross_ms, dbg_pair_ms, dbg_pair_calls, dbg_pair_fallback, crate::time_now() - t_layer);
    plans.sort_by(|a, b| {
        a.estimated_sec
            .partial_cmp(&b.estimated_sec)
            .unwrap()
            .then(a.move_cost.partial_cmp(&b.move_cost).unwrap())
    });
    let mut uniq: Vec<FullPlan> = Vec::new();
    for p in plans {
        if !uniq.iter().any(|u| u.moves == p.moves) {
            uniq.push(p);
        }
    }
    uniq.truncate(8);
    LayerOutcome { plans: uniq, cross_options, debug }
}

// ===========================================================================
// Final plan assembly + explanations
// ===========================================================================
#[derive(Clone, Debug)]
pub struct PlanStage {
    pub kind: u8,
    pub type_name: &'static str,
    pub label: String,
    pub group: String,
    pub case_id: String,
    pub case_name: String,
    pub slot_name: Option<String>,
    pub moves: Vec<usize>,
    pub move_start: usize,
    pub move_count: usize,
    pub move_cost: f64,
    pub exec_sec: f64,
    pub recog_raw: f64,
    pub recog_sec: f64,
    pub regrips: u32,
    pub awkward: u32,
    pub summary: String,
    pub notes: Vec<String>,
    pub alternatives: Vec<AltInfo>,
}

#[derive(Clone, Debug)]
pub struct PlanState {
    pub facelets: String,
    pub mv: Option<usize>,
    pub stage: i32,
}

#[derive(Clone, Debug)]
pub struct FullPlan {
    pub layer: u8,
    pub moves: Vec<usize>,
    pub move_count: usize,
    pub move_cost: f64,
    pub exec_sec: f64,
    pub score: ScoreSummary,
    pub recog_raw: f64,
    pub recog_sec: f64,
    pub estimated_sec: f64,
    pub tps: f64,
    pub stages: Vec<PlanStage>,
    pub states: Vec<PlanState>,
}

fn kind_type_name(kind: u8) -> &'static str {
    match kind {
        ST_CROSS => "cross",
        ST_PAIR => "f2l",
        ST_OLL => "oll",
        ST_PLL => "pll",
        ST_OLL_EDGE | ST_OLL_CORNER => "oll",
        ST_PLL_CORNER | ST_PLL_EDGE => "pll",
        _ => "other",
    }
}

fn kind_group(kind: u8) -> &'static str {
    match kind {
        ST_CROSS => "Cross",
        ST_PAIR => "F2L",
        ST_OLL | ST_OLL_EDGE | ST_OLL_CORNER => "Last layer orientation",
        ST_PLL | ST_PLL_CORNER | ST_PLL_EDGE => "Last layer permutation",
        _ => "",
    }
}

fn build_full_plan(
    initial: &Cube,
    layer: usize,
    entry: &BeamEntry,
    ll: &LlPlan,
    cfg: &SolveConfig,
    tables: &Tables,
) -> Option<FullPlan> {
    let mut history = entry.history.clone();
    let mut drafts = entry.drafts.clone();
    for st in &ll.stages {
        let stag = drafts.len() as u8;
        history = append_history(&history, &st.moves, stag);
        drafts.push(StageDraft {
            kind: st.kind,
            label: st.label.clone(),
            case_id: st.case_id.clone(),
            case_name: st.case_name.clone(),
            group: kind_group(st.kind).to_string(),
            slot: -1,
            recog_raw: st.recog_raw,
            note: st.note.clone(),
            alternatives: st.alternatives.clone(),
        });
    }
    let mut cube = *initial;
    let mut states: Vec<PlanState> = Vec::with_capacity(history.len() + 1);
    states.push(PlanState { facelets: cube.facelets_string(), mv: None, stage: -1 });
    for &(m, st) in &history {
        cube.apply_move(m);
        states.push(PlanState { facelets: cube.facelets_string(), mv: Some(m), stage: st as i32 });
    }
    if !cube.uniform_faces() {
        return None; // safety: every returned plan must physically solve the cube
    }
    let bd = compute_breakdown(layer, &history, &drafts, cfg);
    let moves: Vec<usize> = history.iter().map(|&(m, _)| m).collect();
    let score = cfg.cost.score_seq_layer(layer, &moves);
    let explains = explain_all(initial, layer, &history, &drafts, cfg, tables);

    let n = drafts.len();
    let mut stages: Vec<PlanStage> = Vec::with_capacity(n);
    for k in 0..n {
        let start = history.iter().filter(|&&(_, st)| (st as usize) < k).count();
        let end = history.iter().filter(|&&(_, st)| (st as usize) <= k).count();
        let stage_moves: Vec<usize> = history[start..end].iter().map(|&(m, _)| m).collect();
        let (summary, notes) = explains[k].clone();
        stages.push(PlanStage {
            kind: drafts[k].kind,
            type_name: kind_type_name(drafts[k].kind),
            label: drafts[k].label.clone(),
            group: drafts[k].group.clone(),
            case_id: drafts[k].case_id.clone(),
            case_name: drafts[k].case_name.clone(),
            slot_name: if drafts[k].slot >= 0 {
                Some(SLOT_NAMES[drafts[k].slot as usize].to_string())
            } else {
                None
            },
            moves: stage_moves,
            move_start: start,
            move_count: end - start,
            move_cost: bd.stage_costs[k],
            exec_sec: bd.stage_exec[k],
            recog_raw: drafts[k].recog_raw,
            recog_sec: bd.stage_recog_eff[k],
            regrips: bd.stage_regrips[k],
            awkward: bd.stage_awkward[k],
            summary,
            notes,
            alternatives: drafts[k].alternatives.clone(),
        });
    }

    let recog_raw: f64 = drafts.iter().map(|d| d.recog_raw).sum();
    let estimated_sec = bd.exec_sec + bd.recog_sec;
    Some(FullPlan {
        layer: layer as u8,
        moves,
        move_count: history.len(),
        move_cost: cfg.cost.score_seq_layer(layer, &history.iter().map(|&(m, _)| m).collect::<Vec<_>>()).total,
        exec_sec: bd.exec_sec,
        score,
        recog_raw,
        recog_sec: bd.recog_sec,
        estimated_sec,
        tps: cfg.tps,
        stages,
        states,
    })
}

fn step_comment(mv_idx: usize, info: &StepInfo, delta: f64) -> String {
    let m = &MOVES_GEN[mv_idx];
    let mut parts: Vec<String> = Vec::new();
    parts.push(format!("base {:.2}", info.base));
    if info.transition > 0.0 {
        parts.push(format!("grip transition +{:.2}", info.transition));
    }
    if info.extra > 0.0 {
        parts.push(format!("long one-hand run +{:.2}", info.extra));
    }
    if info.bonus > 0.0 {
        parts.push(format!("fingertrick flow -{:.2}", info.bonus));
    }
    let mut out = format!("{}: cost {:.2} ({})", m.name, delta, parts.join(", "));
    if info.regrip {
        out.push_str(" [grip change]");
    }
    if m.kind == 3 {
        out.push_str(" [whole-cube rotation / regrip]");
    } else if m.kind == 1 {
        out.push_str(" [wide turn: moves two layers]");
    } else if m.kind == 2 {
        out.push_str(" [slice turn]");
    } else if info.base >= 1.6 {
        out.push_str(" [awkward turn for the hand]");
    }
    if info.bonus > 0.0 {
        out.push_str(" [smooth trigger]");
    }
    out
}

fn ll_orientation_counts(c: &Cube, layer: usize) -> (usize, usize) {
    let base = Tables::ll_base(layer);
    let mut cu = 0;
    let mut eu = 0;
    for i in 0..4 {
        if c.co[base + i] != 0 {
            cu += 1;
        }
        if c.eo[base + i] != 0 {
            eu += 1;
        }
    }
    (cu, eu)
}

fn ll_perm_counts(c: &Cube, layer: usize) -> (usize, usize) {
    let base = Tables::ll_base(layer);
    let mut cm = 0;
    let mut em = 0;
    for i in 0..4 {
        if c.cp[base + i] != (base + i) as u8 {
            cm += 1;
        }
        if c.ep[base + i] != (base + i) as u8 {
            em += 1;
        }
    }
    (cm, em)
}

fn explain_all(
    initial: &Cube,
    layer: usize,
    history: &[(usize, u8)],
    drafts: &[StageDraft],
    cfg: &SolveConfig,
    tables: &Tables,
) -> Vec<(String, Vec<String>)> {
    let n = history.len();
    let mut cubes: Vec<Cube> = Vec::with_capacity(n + 1);
    let mut infos: Vec<StepInfo> = Vec::with_capacity(n);
    let mut deltas: Vec<f64> = Vec::with_capacity(n);
    let mut c = *initial;
    cubes.push(c);
    let mut ctx = Ctx::none();
    for &(m, _) in history {
        let (info, nctx) = cfg.cost.step_layer(layer, &ctx, m);
        ctx = nctx;
        c.apply_move(m);
        cubes.push(c);
        infos.push(info);
        deltas.push(info.delta());
    }
    let mut out: Vec<(String, Vec<String>)> = Vec::with_capacity(drafts.len());
    let base = Tables::ll_base(layer);
    let color = if layer == 0 { "white" } else { "yellow" };
    let cross_face = if layer == 0 { "U (white centre)" } else { "D (yellow centre)" };

    for k in 0..drafts.len() {
        let start = history.iter().filter(|&&(_, st)| (st as usize) < k).count();
        let end = history.iter().filter(|&&(_, st)| (st as usize) <= k).count();
        let draft = &drafts[k];
        let mut notes: Vec<String> = Vec::with_capacity(end - start + 1);
        let summary: String;

        match draft.kind {
            ST_CROSS => {
                let n_moves = end - start;
                summary = format!(
                    "Build the {} cross on the {} face in {} moves (cost {:.1}). Planned during the 15-second inspection, so no recognition time is added. Ends with all four {} edges solved around the {} centre.",
                    color, cross_face, n_moves, cfg.cost.score_seq_layer(layer, &history[start..end].iter().map(|&(m, _)| m).collect::<Vec<_>>()).total, color, color
                );
                let pdb = &tables.cross_pdb[layer];
                for i in start..end {
                    let mv_idx = history[i].0;
                    let tb = Tracked::from_cube(&cubes[i], layer);
                    let ta = Tracked::from_cube(&cubes[i + 1], layer);
                    let d0 = pdb[cross_index(&tb.epos, &tb.eori)];
                    let d1 = pdb[cross_index(&ta.epos, &ta.eori)];
                    let mut moved: Vec<String> = Vec::new();
                    for e in 0..4 {
                        if tb.epos[e] != ta.epos[e] || tb.eori[e] != ta.eori[e] {
                            let piece = (layer * 4 + e) as u8;
                            let flip = if ta.eori[e] != tb.eori[e] { ", flipped" } else { "" };
                            moved.push(format!(
                                "{} edge {} -> {}{}",
                                edge_piece_name(piece as usize),
                                edge_pos_name(tb.epos[e] as usize),
                                edge_pos_name(ta.epos[e] as usize),
                                flip
                            ));
                        }
                    }
                    let progress = if d1 < d0 {
                        "closer to solved"
                    } else if d1 > d0 {
                        "temporarily further; sets up a better continuation"
                    } else {
                        "cross distance unchanged"
                    };
                    let detail = if moved.is_empty() {
                        "does not touch a cross edge".to_string()
                    } else {
                        moved.join("; ")
                    };
                    notes.push(format!(
                        "{} ({}) — cross distance {} -> {} ({}). {}",
                        MOVES_GEN[mv_idx].name,
                        step_comment(mv_idx, &infos[i], deltas[i]),
                        d0, d1, progress, detail
                    ));
                }
            }
            ST_PAIR => {
                let slot = draft.slot.max(0) as usize;
                let slot_base = (layer * 4) as u8;
                let corner_piece = (slot_base + slot as u8) as usize;
                let edge_piece = 8 + slot;
                let tb0 = Tracked::from_cube(&cubes[start], layer);
                let pdb_slot = &tables.pair_slot[layer][slot][slot];
                let d0 = pdb_slot[pair_index(tb0.cpos[slot], tb0.cori[slot], tb0.epos[4 + slot], tb0.eori[4 + slot])];
                let use_all_pdb = d0 == 255;
                let pdb_all = &tables.pair_all[layer][slot];
                let pdb_dist = |t: &Tracked| -> u8 {
                    if use_all_pdb {
                        pdb_all[pair_index(t.cpos[slot], t.cori[slot], t.epos[4 + slot], t.eori[4 + slot])]
                    } else {
                        pdb_slot[pair_index(t.cpos[slot], t.cori[slot], t.epos[4 + slot], t.eori[4 + slot])]
                    }
                };
                summary = format!(
                    "Solve the {} corner + {} edge pair into the {} ({}{}) slot. Case: {} — {}. Corner starts at {} (orientation {}), edge at {} (orientation {}).",
                    corner_piece_name(corner_piece),
                    edge_piece_name(edge_piece),
                    SLOT_NAMES[slot],
                    if slot == 0 || slot == 3 { "R" } else { "L" },
                    if slot < 2 { "F" } else { "B" },
                    draft.case_id,
                    draft.case_name,
                    corner_pos_name(tb0.cpos[slot] as usize),
                    tb0.cori[slot],
                    edge_pos_name(tb0.epos[4 + slot] as usize),
                    tb0.eori[4 + slot],
                );
                for i in start..end {
                    let mv_idx = history[i].0;
                    let tb = Tracked::from_cube(&cubes[i], layer);
                    let ta = Tracked::from_cube(&cubes[i + 1], layer);
                    let d_before = pdb_dist(&tb);
                    let d_after = pdb_dist(&ta);
                    let mut parts: Vec<String> = Vec::new();
                    if tb.cpos[slot] != ta.cpos[slot] || tb.cori[slot] != ta.cori[slot] {
                        parts.push(format!(
                            "corner {} {} -> {} (ori {})",
                            corner_piece_name(corner_piece),
                            corner_pos_name(tb.cpos[slot] as usize),
                            corner_pos_name(ta.cpos[slot] as usize),
                            ta.cori[slot]
                        ));
                    }
                    if tb.epos[4 + slot] != ta.epos[4 + slot] || tb.eori[4 + slot] != ta.eori[4 + slot] {
                        parts.push(format!(
                            "edge {} {} -> {} (ori {})",
                            edge_piece_name(edge_piece),
                            edge_pos_name(tb.epos[4 + slot] as usize),
                            edge_pos_name(ta.epos[4 + slot] as usize),
                            ta.eori[4 + slot]
                        ));
                    }
                    if parts.is_empty() {
                        parts.push("repositions the slot/other pieces while the pair waits (setup)".to_string());
                    }
                    // Temporarily displaced solved pieces.
                    let mask_before = tb.solved_mask(layer);
                    let mask_after = ta.solved_mask(layer);
                    for j in 0..4usize {
                        if j != slot && (mask_before & (1 << j)) != 0 && (mask_after & (1 << j)) == 0 {
                            parts.push(format!("temporarily displaces the solved {} pair; it is restored before this step ends", SLOT_NAMES[j]));
                        }
                    }
                    if tb.cross_solved(layer) && !ta.cross_solved(layer) {
                        parts.push("temporarily shifts a solved cross edge; it returns before this step ends".to_string());
                    }
                    let solved_now = ta.slot_solved(layer, slot);
                    if solved_now {
                        parts.push(format!("INSERTS the pair into the {} slot — pair solved", SLOT_NAMES[slot]));
                    } else if d_before != 255 && d_after != 255 {
                        if d_after < d_before {
                            parts.push(format!("pair distance {} -> {} (closer to solved)", d_before, d_after));
                        } else if d_after > d_before {
                            parts.push(format!("pair distance {} -> {} (temporarily further away)", d_before, d_after));
                        }
                    }
                    notes.push(format!(
                        "{} ({}) — {}.",
                        MOVES_GEN[mv_idx].name,
                        step_comment(mv_idx, &infos[i], deltas[i]),
                        parts.join("; ")
                    ));
                }
            }
            _ => {
                // Last layer stages: OLL / PLL (1-look and 2-look pieces).
                let c_before = &cubes[start];
                let c_after = &cubes[end];
                let is_orientation = matches!(draft.kind, ST_OLL | ST_OLL_EDGE | ST_OLL_CORNER);
                if is_orientation {
                    let (cu0, eu0) = ll_orientation_counts(c_before, layer);
                    let (cu1, eu1) = ll_orientation_counts(c_after, layer);
                    summary = format!(
                        "{} — {}. Before: {} corner(s) and {} edge(s) unoriented on the last layer; after: {} / {}. {}",
                        draft.label, draft.case_name, cu0, eu0, cu1, eu1, draft.note
                    );
                } else {
                    let (cm0, em0) = ll_perm_counts(c_before, layer);
                    let final_txt = if c_after.uniform_faces() {
                        "All six faces become uniform: the cube is solved (a net-rotation algorithm can leave it rotated in the hand)."
                    } else if draft.kind == ST_PLL_CORNER {
                        "All four last-layer corners are now in their final spots; the edges still need permuting."
                    } else if draft.kind == ST_PLL_EDGE {
                        "All four last-layer edges are now in their final spots."
                    } else {
                        "The next stage finishes the last layer."
                    };
                    let mut name_head = if draft.case_name.starts_with(draft.label.as_str()) {
                        draft.case_name.clone()
                    } else {
                        format!("{} — {}", draft.label, draft.case_name)
                    };
                    if !name_head.ends_with('.') {
                        name_head.push('.');
                    }
                    summary = format!(
                        "{} Before: {} corner(s) and {} edge(s) are not in their final home positions. {}",
                        name_head, cm0, em0, final_txt
                    );
                }
                // Which face is the AUF layer in this frame?
                let auf_face_base = if layer == 0 { 1u8 } else { 0u8 }; // D or U
                let total_moves = end - start;
                let mut leading_auf_done = false;
                for i in start..end {
                    let mv_idx = history[i].0;
                    let md = &MOVES_GEN[mv_idx];
                    if !leading_auf_done && md.kind == 0 && md.base == auf_face_base {
                        notes.push(format!(
                            "{} — AUF: turn the last layer so its pattern matches the stored algorithm. {}.",
                            md.name,
                            step_comment(mv_idx, &infos[i], deltas[i])
                        ));
                        continue;
                    }
                    leading_auf_done = true;
                    let mut note = format!(
                        "{} — {} algorithm, move {} of {}. {}.",
                        md.name,
                        draft.label,
                        i - start + 1,
                        total_moves,
                        step_comment(mv_idx, &infos[i], deltas[i])
                    );
                    if i == end - 1 {
                        note.push_str(&format!(" Finishes the {} algorithm.", draft.label));
                    }
                    notes.push(note);
                }
            }
        }
        if notes.is_empty() {
            notes.push(draft.note.clone());
        }
        out.push((summary, notes));
    }
    out
}

// ===========================================================================
// JSON output
// ===========================================================================
fn alt_to_json(a: &AltInfo) -> Json {
    obj(vec![
        ("label", s(&a.label)),
        ("moves", s(&a.moves)),
        ("moveCount", num(a.move_count as f64)),
        ("cost", num(a.cost)),
        ("note", s(&a.note)),
    ])
}

pub fn plan_to_json(p: &FullPlan) -> Json {
    let cross_color = if p.layer == 0 { "white" } else { "yellow" };
    let first_face = if p.layer == 0 { "U" } else { "D" };
    let stages: Vec<Json> = p
        .stages
        .iter()
        .enumerate()
        .map(|(i, st)| {
            obj(vec![
                ("index", num(i as f64)),
                ("kind", num(st.kind as f64)),
                ("type", s(st.type_name)),
                ("label", s(&st.label)),
                ("group", s(&st.group)),
                ("caseId", s(&st.case_id)),
                ("caseName", s(&st.case_name)),
                (
                    "slot",
                    match &st.slot_name {
                        Some(n) => s(n),
                        None => Json::Null,
                    },
                ),
                ("moves", arr(st.moves.iter().map(|&m| s(MOVES_GEN[m].name)).collect())),
                ("moveStart", num(st.move_start as f64)),
                ("moveCount", num(st.move_count as f64)),
                ("moveCost", num(st.move_cost)),
                ("execSec", num(st.exec_sec)),
                ("recognitionRawSec", num(st.recog_raw)),
                ("recognitionSec", num(st.recog_sec)),
                ("regrips", num(st.regrips as f64)),
                ("awkward", num(st.awkward as f64)),
                ("summary", s(&st.summary)),
                ("notes", arr(st.notes.iter().map(|n| s(n)).collect())),
                ("alternatives", arr(st.alternatives.iter().map(alt_to_json).collect())),
            ])
        })
        .collect();
    let states: Vec<Json> = p
        .states
        .iter()
        .map(|st| {
            obj(vec![
                ("facelets", s(&st.facelets)),
                (
                    "move",
                    match st.mv {
                        Some(m) => s(MOVES_GEN[m].name),
                        None => Json::Null,
                    },
                ),
                ("stage", if st.stage < 0 { Json::Null } else { num(st.stage as f64) }),
            ])
        })
        .collect();
    let events: Vec<Json> = p
        .score
        .events
        .iter()
        .map(|e| {
            obj(vec![
                ("index", num(e.index as f64)),
                ("move", s(e.move_name)),
                ("reason", s(e.reason)),
                ("amount", num(e.amount)),
            ])
        })
        .collect();
    obj(vec![
        ("layer", s(if p.layer == 0 { "U" } else { "D" })),
        ("crossColor", s(cross_color)),
        ("firstFace", s(first_face)),
        ("moves", arr(p.moves.iter().map(|&m| s(MOVES_GEN[m].name)).collect())),
        ("moveCount", num(p.move_count as f64)),
        ("moveCost", num(p.move_cost)),
        ("execSec", num(p.exec_sec)),
        ("recognitionRawSec", num(p.recog_raw)),
        ("recognitionSec", num(p.recog_sec)),
        ("estimatedSec", num(p.estimated_sec)),
        ("tps", num(p.tps)),
        ("regrips", num(p.score.regrips as f64)),
        ("awkward", num(p.score.awkward as f64)),
        ("rotations", num(p.score.rotations as f64)),
        ("wideSlice", num(p.score.wide_slice as f64)),
        ("bonuses", num(p.score.bonuses)),
        ("transitions", num(p.score.transitions + p.score.extra)),
        ("stages", arr(stages)),
        ("states", arr(states)),
        ("events", arr(events)),
    ])
}

fn cross_option_to_json(c: &CrossOptionInfo) -> Json {
    obj(vec![
        ("moves", arr(c.moves.iter().map(|&m| s(MOVES_GEN[m].name)).collect())),
        ("moveCount", num(c.moves.len() as f64)),
        ("cost", num(c.cost)),
    ])
}

// ===========================================================================
// Options parsing
// ===========================================================================
fn apply_options(input: &Json, cfg: &mut SolveConfig) -> Result<(), String> {
    if let Some(v) = input.get_f64("tps") {
        if v > 0.1 {
            cfg.tps = v;
        }
    }
    if let Some(v) = input.get_str("cross") {
        cfg.cross_mode = match v.to_ascii_lowercase().as_str() {
            "auto" => CrossMode::Auto,
            "white" | "u" => CrossMode::White,
            "yellow" | "d" => CrossMode::Yellow,
            other => return Err(format!("unknown cross option '{}'", other)),
        };
    }
    if let Some(v) = input.get_f64("beamWidth") {
        cfg.beam_width = (v.round() as i64).clamp(1, 64) as usize;
    }
    if let Some(v) = input.get_f64("crossCandidates") {
        cfg.cross_candidates = (v.round() as i64).clamp(1, 40) as usize;
    }
    if let Some(v) = input.get_f64("pairCandidates") {
        cfg.pair_candidates = (v.round() as i64).clamp(1, 8) as usize;
    }
    if let Some(v) = input.get_f64("crossExtraDepth") {
        cfg.cross_extra_depth = (v.round() as i64).clamp(0, 5) as usize;
    }
    if let Some(v) = input.get_f64("pairExtraDepth") {
        cfg.pair_extra_depth = (v.round() as i64).clamp(0, 10) as usize;
    }
    if let Some(v) = input.get_bool("twoLookOll") {
        cfg.two_look_oll = v;
    }
    if let Some(v) = input.get_bool("twoLookPll") {
        cfg.two_look_pll = v;
    }
    if let Some(v) = input.get_f64("timeLimitMs") {
        cfg.time_limit_ms = v.clamp(50.0, 60000.0);
    }
    if let Some(v) = input.get_f64("crossTimeMs") {
        cfg.cross_time_ms = v.clamp(10.0, 5000.0);
    }
    if let Some(v) = input.get_f64("pairTimeMs") {
        cfg.pair_time_ms = v.clamp(5.0, 2000.0);
    }
    if let Some(v) = input.get_bool("computeAllCross") {
        cfg.compute_all_cross = v;
    }
    if let Some(rec) = input.get("recog") {
        if let Some(v) = rec.get_bool("enabled") {
            cfg.recog.enabled = v;
        }
        if let Some(v) = rec.get_f64("scale") {
            cfg.recog.scale = v.clamp(0.0, 5.0);
        }
        if let Some(v) = rec.get_f64("lookaheadOverlap") {
            cfg.recog.lookahead_overlap = v.clamp(0.0, 1.0);
        }
        if let Some(v) = rec.get_f64("f2lBase") {
            cfg.recog.f2l_base = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("ollBase") {
            cfg.recog.oll_base = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("pllBase") {
            cfg.recog.pll_base = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("twoLookStep") {
            cfg.recog.two_look_step = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("aufPenalty") {
            cfg.recog.auf_penalty = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("hiddenPenalty") {
            cfg.recog.hidden_penalty = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("unfamiliarPenalty") {
            cfg.recog.unfamiliar_penalty = v.max(0.0);
        }
        if let Some(v) = rec.get_f64("skipBase") {
            cfg.recog.skip_base = v.max(0.0);
        }
    }
    if let Some(cost) = input.get("cost") {
        const BASE_KEYS: [&str; 18] = [
            "U", "D", "R", "L", "F", "B", "u", "d", "r", "l", "f", "b", "M", "E", "S", "x", "y", "z",
        ];
        if let Some(map) = cost.get("base") {
            for (i, key) in BASE_KEYS.iter().enumerate() {
                if let Some(v) = map.get_f64(key) {
                    cfg.cost.base[i] = v.max(0.0);
                }
            }
        }
        if let Some(map) = cost.get("doubleMult") {
            for (i, key) in BASE_KEYS.iter().enumerate() {
                if let Some(v) = map.get_f64(key) {
                    cfg.cost.double_mult[i] = v.max(0.0);
                }
            }
        }
        if let Some(v) = cost.get_f64("triggerBonus") {
            cfg.cost.trigger_bonus = v.clamp(0.0, 1.0);
        }
        if let Some(v) = cost.get_f64("sexyBonus") {
            cfg.cost.sexy_bonus = v.clamp(0.0, 1.0);
        }
        if let Some(v) = cost.get_f64("backAfterNonNeutral") {
            cfg.cost.back_after_non_neutral = v.max(0.0);
        }
        if let Some(v) = cost.get_f64("longRunExtra") {
            cfg.cost.long_run_extra = v.max(0.0);
        }
        if let Some(v) = cost.get_f64("longRunThreshold") {
            cfg.cost.long_run_threshold = (v.round() as i64).clamp(1, 20) as u32;
        }
        if let Some(v) = cost.get_f64("regripTransition") {
            cfg.cost.regrip_transition = v.max(0.0);
        }
        if let Some(t) = cost.get("transition") {
            if let Some(rows) = t.as_arr() {
                for (i, row) in rows.iter().enumerate().take(5) {
                    if let Some(cols) = row.as_arr() {
                        for (j, val) in cols.iter().enumerate().take(5) {
                            if let Some(n) = val.as_f64() {
                                cfg.cost.transition[i][j] = n.max(0.0);
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

fn failure_json(msg: &str) -> String {
    serialize(&obj(vec![
        ("ok", Json::Bool(false)),
        ("error", s(msg)),
    ]))
}

/// Main entry: takes the request JSON, returns the response JSON.
pub fn run_solve(input: &str) -> String {
    let parsed = match parse_json(input) {
        Ok(v) => v,
        Err(e) => return failure_json(&format!("bad request JSON: {}", e)),
    };
    let scramble_str = parsed.get_str("scramble").unwrap_or("");
    let scramble_moves = match parse_alg(scramble_str) {
        Ok(m) => m,
        Err(e) => return failure_json(&format!("bad scramble: {}", e)),
    };
    let mut cfg = SolveConfig::default();
    if let Err(e) = apply_options(&parsed, &mut cfg) {
        return failure_json(&e);
    }
    crate::tables::with_tables(|tables| run_solve_with(scramble_moves, scramble_str, &parsed, &cfg, tables))
}

fn run_solve_with(
    scramble_moves: Vec<usize>,
    scramble_str: &str,
    _input: &Json,
    cfg: &SolveConfig,
    tables: &Tables,
) -> String {
    let start = crate::time_now();
    let mut initial = Cube::solved();
    initial.apply_seq(&scramble_moves);

    // Which layers to evaluate for the tabs.
    let mut layers_to_run: Vec<usize> = Vec::new();
    match cfg.cross_mode {
        CrossMode::White => layers_to_run.push(0),
        CrossMode::Yellow => layers_to_run.push(1),
        CrossMode::Auto => {
            layers_to_run.push(0);
            layers_to_run.push(1);
        }
    }
    if cfg.compute_all_cross {
        layers_to_run = vec![0, 1];
    }
    let n_layers = layers_to_run.len();
    let total = cfg.time_limit_ms;
    let mut white: Option<LayerOutcome> = None;
    let mut yellow: Option<LayerOutcome> = None;
    for (i, &layer) in layers_to_run.iter().enumerate() {
        let share_end = start + total * ((i + 1) as f64) / (n_layers as f64);
        let outcome = solve_layer(&initial, layer, cfg, tables, share_end);
        if layer == 0 {
            white = Some(outcome);
        } else {
            yellow = Some(outcome);
        }
    }
    let empty_outcome = || LayerOutcome { plans: Vec::new(), cross_options: Vec::new(), debug: "not run".into() };
    let white = white.unwrap_or_else(empty_outcome);
    let yellow = yellow.unwrap_or_else(empty_outcome);

    let white_best = white.plans.first().cloned();
    let yellow_best = yellow.plans.first().cloned();
    let auto_best = match (&white_best, &yellow_best) {
        (Some(a), Some(b)) => {
            if a.estimated_sec <= b.estimated_sec {
                Some(a.clone())
            } else {
                Some(b.clone())
            }
        }
        (Some(a), None) => Some(a.clone()),
        (None, Some(b)) => Some(b.clone()),
        _ => None,
    };

    // Plans for the requested mode.
    let mut selected_plans: Vec<FullPlan> = Vec::new();
    match cfg.cross_mode {
        CrossMode::White => selected_plans = white.plans.clone(),
        CrossMode::Yellow => selected_plans = yellow.plans.clone(),
        CrossMode::Auto => {
            // Merge both layers' plans, keeping layer diversity visible.
            let mut merged: Vec<FullPlan> = Vec::new();
            merged.extend(white.plans.iter().cloned());
            merged.extend(yellow.plans.iter().cloned());
            merged.sort_by(|a, b| a.estimated_sec.partial_cmp(&b.estimated_sec).unwrap());
            let mut uniq: Vec<FullPlan> = Vec::new();
            for p in merged {
                if !uniq.iter().any(|u| u.moves == p.moves && u.layer == p.layer) {
                    uniq.push(p);
                }
            }
            uniq.truncate(10);
            selected_plans = uniq;
        }
    }
    let best = selected_plans.first().cloned();

    let elapsed = crate::time_now() - start;

    let plans_json: Vec<Json> = selected_plans.iter().map(plan_to_json).collect();
    let layer_info = |o: &LayerOutcome| -> Json {
        obj(vec![
            (
                "crossOptions",
                arr(o.cross_options.iter().map(cross_option_to_json).collect()),
            ),
            ("planCount", num(o.plans.len() as f64)),
            ("debug", s(&o.debug)),
        ])
    };
    let options_json = obj(vec![
        ("tps", num(cfg.tps)),
        (
            "cross",
            s(match cfg.cross_mode {
                CrossMode::Auto => "auto",
                CrossMode::White => "white",
                CrossMode::Yellow => "yellow",
            }),
        ),
        ("beamWidth", num(cfg.beam_width as f64)),
        ("crossCandidates", num(cfg.cross_candidates as f64)),
        ("pairCandidates", num(cfg.pair_candidates as f64)),
        ("crossExtraDepth", num(cfg.cross_extra_depth as f64)),
        ("pairExtraDepth", num(cfg.pair_extra_depth as f64)),
        ("twoLookOll", Json::Bool(cfg.two_look_oll)),
        ("twoLookPll", Json::Bool(cfg.two_look_pll)),
        ("timeLimitMs", num(cfg.time_limit_ms)),
        ("computeAllCross", Json::Bool(cfg.compute_all_cross)),
        (
            "recog",
            obj(vec![
                ("enabled", Json::Bool(cfg.recog.enabled)),
                ("scale", num(cfg.recog.scale)),
                ("lookaheadOverlap", num(cfg.recog.lookahead_overlap)),
                ("f2lBase", num(cfg.recog.f2l_base)),
                ("ollBase", num(cfg.recog.oll_base)),
                ("pllBase", num(cfg.recog.pll_base)),
                ("twoLookStep", num(cfg.recog.two_look_step)),
                ("aufPenalty", num(cfg.recog.auf_penalty)),
                ("hiddenPenalty", num(cfg.recog.hidden_penalty)),
                ("unfamiliarPenalty", num(cfg.recog.unfamiliar_penalty)),
                ("skipBase", num(cfg.recog.skip_base)),
            ]),
        ),
        (
            "cost",
            obj(vec![
                ("triggerBonus", num(cfg.cost.trigger_bonus)),
                ("sexyBonus", num(cfg.cost.sexy_bonus)),
                ("backAfterNonNeutral", num(cfg.cost.back_after_non_neutral)),
                ("longRunExtra", num(cfg.cost.long_run_extra)),
                ("longRunThreshold", num(cfg.cost.long_run_threshold as f64)),
                ("regripTransition", num(cfg.cost.regrip_transition)),
            ]),
        ),
    ]);

    let attribution = obj(vec![
        (
            "recoNz",
            obj(vec![("name", s("reco.nz")), ("url", s("https://reco.nz/"))]),
        ),
        (
            "cubology",
            obj(vec![
                ("name", s("Cubology")),
                ("url", s("https://cubology.app/3x3/cfop/f2l/")),
            ]),
        ),
    ]);

    let result = obj(vec![
        ("ok", Json::Bool(true)),
        ("scramble", s(scramble_str)),
        ("scrambleFacelets", s(&initial.facelets_string())),
        ("elapsedMs", num(elapsed)),
        ("options", options_json),
        (
            "best",
            match &best {
                Some(p) => plan_to_json(p),
                None => Json::Null,
            },
        ),
        ("plans", arr(plans_json)),
        (
            "crossTabs",
            obj(vec![
                (
                    "auto",
                    match &auto_best {
                        Some(p) => plan_to_json(p),
                        None => Json::Null,
                    },
                ),
                (
                    "white",
                    match &white_best {
                        Some(p) => plan_to_json(p),
                        None => Json::Null,
                    },
                ),
                (
                    "yellow",
                    match &yellow_best {
                        Some(p) => plan_to_json(p),
                        None => Json::Null,
                    },
                ),
            ]),
        ),
        (
            "layerInfo",
            obj(vec![("white", layer_info(&white)), ("yellow", layer_info(&yellow))]),
        ),
        ("attribution", attribution),
    ]);
    // If nothing solved, surface a helpful error alongside the data.
    let mut result = result;
    if best.is_none() {
        if let Json::Obj(items) = &mut result {
            items.push(("error".into(), s("No complete solution found within the search limits. Try increasing the time limit or beam width.")));
        }
    }
    serialize(&result)
}

/// Exposed for the API: describe a scramble's state (used by tests).
#[allow(dead_code)]
pub fn scramble_facelets(scramble: &str) -> Option<String> {
    let moves = parse_alg(scramble).ok()?;
    let mut c = Cube::solved();
    c.apply_seq(&moves);
    Some(c.facelets_string())
}
