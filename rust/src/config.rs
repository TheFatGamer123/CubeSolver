// Solver configuration and defaults.

use crate::cost::CostConfig;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum CrossMode {
    Auto,
    White,
    Yellow,
}

#[derive(Clone, Debug)]
pub struct RecogConfig {
    pub enabled: bool,
    /// Multiplier on raw recognition seconds (0 disables recognition time, 1 = default human model).
    pub scale: f64,
    /// How much of a stage's recognition can be hidden behind the previous
    /// stage's execution via lookahead (0..1).
    pub lookahead_overlap: f64,
    pub f2l_base: f64,
    pub oll_base: f64,
    pub pll_base: f64,
    pub two_look_step: f64,
    pub auf_penalty: f64,
    pub hidden_penalty: f64,
    pub unfamiliar_penalty: f64,
    pub skip_base: f64,
}

impl Default for RecogConfig {
    fn default() -> Self {
        RecogConfig {
            enabled: true,
            scale: 1.0,
            lookahead_overlap: 0.5,
            f2l_base: 0.14,
            oll_base: 0.32,
            pll_base: 0.42,
            two_look_step: 0.16,
            auf_penalty: 0.07,
            hidden_penalty: 0.10,
            unfamiliar_penalty: 0.06,
            skip_base: 0.05,
        }
    }
}

#[derive(Clone, Debug)]
pub struct SolveConfig {
    pub tps: f64,
    pub cross_mode: CrossMode,
    pub compute_all_cross: bool,
    pub beam_width: usize,
    pub cross_candidates: usize,
    pub pair_candidates: usize,
    pub cross_extra_depth: usize,
    pub pair_extra_depth: usize,
    pub two_look_oll: bool,
    pub two_look_pll: bool,
    /// Total budget in milliseconds for the search (both layers when auto).
    pub time_limit_ms: f64,
    pub cross_time_ms: f64,
    pub pair_time_ms: f64,
    pub cost: CostConfig,
    pub recog: RecogConfig,
}

impl Default for SolveConfig {
    fn default() -> Self {
        SolveConfig {
            tps: 6.0,
            cross_mode: CrossMode::Auto,
            compute_all_cross: true,
            beam_width: 10,
            cross_candidates: 10,
            pair_candidates: 3,
            cross_extra_depth: 2,
            pair_extra_depth: 5,
            two_look_oll: false,
            two_look_pll: false,
            time_limit_ms: 4000.0,
            cross_time_ms: 350.0,
            pair_time_ms: 50.0,
            cost: CostConfig::default(),
            recog: RecogConfig::default(),
        }
    }
}

impl SolveConfig {
    /// Effective recognition seconds for a stage's raw recognition, given how
    /// much execution time the previous stage gives for lookahead.
    pub fn effective_recog(&self, raw: f64, prev_exec_sec: f64) -> f64 {
        if !self.recog.enabled || raw <= 0.0 {
            return 0.0;
        }
        let r = raw * self.recog.scale.max(0.0);
        let hidden = if r > 1e-9 {
            self.recog.lookahead_overlap.clamp(0.0, 1.0) * (prev_exec_sec / r).min(1.0)
        } else {
            0.0
        };
        (r * (1.0 - hidden)).max(0.0)
    }
}
