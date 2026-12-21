// Cubie-level cube engine for the Rust solver core.
// Faces (spatial / color indices): 0=U(white) 1=R(red) 2=F(green) 3=D(yellow) 4=L(orange) 5=B(blue).
// Generated move tables in moves_gen.rs mirror src/cube/engine.js exactly.

use crate::moves_gen::{
    MoveGen, CONJ_Z2, CORNER_FACELETS, CORNER_FACES, EDGE_FACELETS, EDGE_FACES, MOVES_GEN, N_MOVES,
};

pub const FACE_NAMES: [&str; 6] = ["U", "R", "F", "D", "L", "B"];
pub const COLOR_NAMES: [&str; 6] = ["white", "red", "green", "yellow", "orange", "blue"];

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct Cube {
    pub cp: [u8; 8],
    pub co: [u8; 8],
    pub ep: [u8; 12],
    pub eo: [u8; 12],
    /// centers[face] = original color-face of the center cap currently at spatial face `face`.
    pub centers: [u8; 6],
}

impl Cube {
    pub fn solved() -> Cube {
        Cube {
            cp: [0, 1, 2, 3, 4, 5, 6, 7],
            co: [0; 8],
            ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
            eo: [0; 12],
            centers: [0, 1, 2, 3, 4, 5],
        }
    }

    #[inline]
    pub fn apply_move(&mut self, idx: usize) {
        let m = &MOVES_GEN[idx];
        let cp = self.cp;
        let co = self.co;
        let ep = self.ep;
        let eo = self.eo;
        let centers = self.centers;
        for i in 0..8 {
            let s = m.cp_src[i] as usize;
            self.cp[i] = cp[s];
            self.co[i] = (co[s] + m.co_add[i]) % 3;
        }
        for i in 0..12 {
            let s = m.ep_src[i] as usize;
            self.ep[i] = ep[s];
            self.eo[i] = eo[s] ^ m.eo_add[i];
        }
        for k in 0..6 {
            let dst = m.center_dest[k] as usize;
            self.centers[dst] = centers[k];
        }
    }

    pub fn apply_seq(&mut self, seq: &[usize]) {
        for &m in seq {
            self.apply_move(m);
        }
    }

    pub fn moved(&self, seq: &[usize]) -> Cube {
        let mut c = *self;
        c.apply_seq(seq);
        c
    }

    /// Strict solved state: every cubie home with orientation 0 (centers ignored).
    pub fn is_home_solved(&self) -> bool {
        for i in 0..8 {
            if self.cp[i] != i as u8 || self.co[i] != 0 {
                return false;
            }
        }
        for i in 0..12 {
            if self.ep[i] != i as u8 || self.eo[i] != 0 {
                return false;
            }
        }
        true
    }

    /// Returns 54 color letters (index into FACE_NAMES) in net order: U,R,F,D,L,B x 9.
    pub fn to_facelets(&self) -> [u8; 54] {
        let mut f = [0u8; 54];
        for face in 0..6 {
            f[face * 9 + 4] = self.centers[face];
        }
        for p in 0..8 {
            let q = self.cp[p] as usize;
            let o = self.co[p] as usize;
            for i in 0..3 {
                f[CORNER_FACELETS[p][i] as usize] = CORNER_FACES[q][(i + 3 - o) % 3];
            }
        }
        for p in 0..12 {
            let q = self.ep[p] as usize;
            let o = self.eo[p] as usize;
            f[EDGE_FACELETS[p][0] as usize] = EDGE_FACES[q][o];
            f[EDGE_FACELETS[p][1] as usize] = EDGE_FACES[q][1 - o];
        }
        f
    }

    pub fn facelets_string(&self) -> String {
        let f = self.to_facelets();
        let mut s = String::with_capacity(54);
        for &c in f.iter() {
            s.push(FACE_NAMES[c as usize].chars().next().unwrap());
        }
        s
    }

    /// True if every face shows a single colour (a physically solved cube, possibly
    /// rotated in the hand so centers are not home).
    pub fn uniform_faces(&self) -> bool {
        let f = self.to_facelets();
        for face in 0..6 {
            let base = face * 9;
            for i in 1..9 {
                if f[base + i] != f[base] {
                    return false;
                }
            }
        }
        true
    }

    pub fn piece_at_edge(&self, piece: u8) -> (u8, u8) {
        for p in 0..12 {
            if self.ep[p] == piece {
                return (p as u8, self.eo[p]);
            }
        }
        (255, 255)
    }

    pub fn piece_at_corner(&self, piece: u8) -> (u8, u8) {
        for p in 0..8 {
            if self.cp[p] == piece {
                return (p as u8, self.co[p]);
            }
        }
        (255, 255)
    }
}

// ---------------------------------------------------------------------------
// Move lookup and notation parsing
// ---------------------------------------------------------------------------
pub fn move_by_name(name: &str) -> Option<usize> {
    MOVES_GEN.iter().position(|m| m.name == name)
}

/// Required move: panics only for programmer error at init.
pub fn mv(name: &str) -> usize {
    move_by_name(name).unwrap_or_else(|| panic!("unknown move {}", name))
}

pub fn invert_move(idx: usize) -> usize {
    let m = &MOVES_GEN[idx];
    for (j, cand) in MOVES_GEN.iter().enumerate() {
        if cand.base == m.base && cand.kind == m.kind && cand.amount == 4 - m.amount {
            return j;
        }
    }
    unreachable!()
}

pub fn invert_alg(seq: &[usize]) -> Vec<usize> {
    seq.iter().rev().map(|&m| invert_move(m)).collect()
}

pub fn conj_z2(idx: usize) -> usize {
    CONJ_Z2[idx] as usize
}

pub fn conj_seq_z2(seq: &[usize]) -> Vec<usize> {
    seq.iter().map(|&m| conj_z2(m)).collect()
}

/// Move as it appears in the standard speedcuber display frame for `layer`.
/// White-cross (layer 0) plans are stored z2-conjugated because the viewer
/// rolls the cube 180 degrees around the front-back axis; human cost is scored
/// on the displayed moves so the estimate describes what the cuber executes.
#[inline]
pub fn display_move(layer: usize, idx: usize) -> usize {
    if layer == 0 {
        conj_z2(idx)
    } else {
        idx
    }
}

pub fn display_seq(layer: usize, seq: &[usize]) -> Vec<usize> {
    if layer == 0 {
        conj_seq_z2(seq)
    } else {
        seq.to_vec()
    }
}

/// Suffix (1,2,3 amount) for a single turn; 0 means "no move".
pub fn move_amount(idx: usize) -> u8 {
    MOVES_GEN[idx].amount
}

/// Combine two adjacent turns of the same layer kind. Returns:
///   None              -> not mergeable (different layers / kinds)
///   Some(None)        -> they cancel
///   Some(Some(idx))   -> merged into idx
pub fn combine_moves(a: usize, b: usize) -> Option<Option<usize>> {
    let ma = &MOVES_GEN[a];
    let mb = &MOVES_GEN[b];
    if ma.base != mb.base || ma.kind != mb.kind {
        return None;
    }
    let amount = (ma.amount + mb.amount) % 4;
    if amount == 0 {
        return Some(None);
    }
    for (j, cand) in MOVES_GEN.iter().enumerate() {
        if cand.base == ma.base && cand.kind == ma.kind && cand.amount == amount {
            return Some(Some(j));
        }
    }
    unreachable!()
}

pub fn format_alg(seq: &[usize]) -> String {
    seq.iter()
        .map(|&m| MOVES_GEN[m].name)
        .collect::<Vec<_>>()
        .join(" ")
}

/// Parse standard/compact cube notation. Supports face turns, lowercase wide
/// turns, `Uw` style wide turns, slice moves M/E/S, rotations x/y/z, and
/// suffixes ' and 2 (also treats 2' as 2 and curly apostrophes).
pub fn parse_alg(src: &str) -> Result<Vec<usize>, String> {
    let bytes: Vec<char> = src.chars().collect();
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < bytes.len() {
        let ch = bytes[i];
        if ch.is_whitespace() || matches!(ch, ',' | '(' | ')' | '[' | ']') {
            i += 1;
            continue;
        }
        let mut letter = ch;
        let mut j = i + 1;
        let mut wide = false;
        if j < bytes.len() && bytes[j] == 'w' {
            wide = true;
            j += 1;
        }
        let mut suffix: &str = "";
        if j < bytes.len() && (bytes[j] == '\'' || bytes[j] == '\u{2019}' || bytes[j] == '\u{2032}') {
            suffix = "'";
            j += 1;
        } else if j < bytes.len() && bytes[j] == '2' {
            suffix = "2";
            j += 1;
            if j < bytes.len() && (bytes[j] == '\'' || bytes[j] == '\u{2019}' || bytes[j] == '\u{2032}') {
                j += 1; // 2' is just 2
            }
        }
        if wide {
            let lower = letter.to_ascii_lowercase();
            if !matches!(lower, 'u' | 'd' | 'l' | 'r' | 'f' | 'b') {
                return Err(format!("bad wide move near '{}'", src));
            }
            letter = lower;
        } else if !matches!(
            letter,
            'U' | 'D' | 'L' | 'R' | 'F' | 'B' | 'u' | 'd' | 'l' | 'r' | 'f' | 'b' | 'M' | 'E' | 'S' | 'x' | 'y' | 'z'
        ) {
            return Err(format!("unexpected character '{}' in algorithm", letter));
        }
        let name = format!("{}{}", letter, suffix);
        let idx = move_by_name(&name).ok_or_else(|| format!("unknown move '{}'", name))?;
        out.push(idx);
        i = j;
    }
    Ok(out)
}

// ---------------------------------------------------------------------------
// Tracked F2L pieces (cross edges, layer corners, middle edges)
// ---------------------------------------------------------------------------
// For a chosen first layer (`layer` = 0 for white/U, 1 for yellow/D):
//   edges 0..4 : cross edge pieces layer*4 + k, goal pos layer*4 + k, ori 0
//   edges 4..8 : middle edge pieces 8 + k, goal pos 8 + k, ori 0 (k = slot)
//   corners k  : corner pieces layer*4 + k, goal pos layer*4 + k, ori 0
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct Tracked {
    pub epos: [u8; 8],
    pub eori: [u8; 8],
    pub cpos: [u8; 4],
    pub cori: [u8; 4],
}

impl Tracked {
    pub fn from_cube(c: &Cube, layer: usize) -> Tracked {
        let base = (layer * 4) as u8;
        let mut t = Tracked {
            epos: [255; 8],
            eori: [0; 8],
            cpos: [255; 4],
            cori: [0; 4],
        };
        for p in 0..12 {
            let piece = c.ep[p];
            if piece >= base && piece < base + 4 {
                let k = (piece - base) as usize;
                t.epos[k] = p as u8;
                t.eori[k] = c.eo[p];
            } else if piece >= 8 {
                let k = (piece - 8) as usize;
                t.epos[4 + k] = p as u8;
                t.eori[4 + k] = c.eo[p];
            }
        }
        for p in 0..8 {
            let piece = c.cp[p];
            if piece >= base && piece < base + 4 {
                let k = (piece - base) as usize;
                t.cpos[k] = p as u8;
                t.cori[k] = c.co[p];
            }
        }
        t
    }

    #[inline]
    pub fn apply_move(&mut self, idx: usize) {
        let m = &MOVES_GEN[idx];
        for k in 0..8 {
            let p = self.epos[k] as usize;
            let d = m.ep_dest[p] as usize;
            self.epos[k] = d as u8;
            self.eori[k] ^= m.eo_add[d];
        }
        for k in 0..4 {
            let p = self.cpos[k] as usize;
            let d = m.cp_dest[p] as usize;
            self.cpos[k] = d as u8;
            self.cori[k] = (self.cori[k] + m.co_add[d]) % 3;
        }
    }

    #[inline]
    pub fn apply_seq(&mut self, seq: &[usize]) {
        for &m in seq {
            self.apply_move(m);
        }
    }

    #[inline]
    pub fn cross_solved(&self, layer: usize) -> bool {
        let base = (layer * 4) as u8;
        for k in 0..4 {
            if self.epos[k] != base + k as u8 || self.eori[k] != 0 {
                return false;
            }
        }
        true
    }

    #[inline]
    pub fn slot_solved(&self, layer: usize, slot: usize) -> bool {
        let goal_c = (layer * 4 + slot) as u8;
        self.cpos[slot] == goal_c
            && self.cori[slot] == 0
            && self.epos[4 + slot] == 8 + slot as u8
            && self.eori[4 + slot] == 0
    }

    pub fn solved_mask(&self, layer: usize) -> u8 {
        let mut m = 0u8;
        for k in 0..4 {
            if self.slot_solved(layer, k) {
                m |= 1 << k;
            }
        }
        m
    }
}

// ---------------------------------------------------------------------------
// Piece display names (for human explanations)
// ---------------------------------------------------------------------------
pub fn edge_piece_name(piece: usize) -> String {
    format!(
        "{}-{}",
        COLOR_NAMES[EDGE_FACES[piece][0] as usize],
        COLOR_NAMES[EDGE_FACES[piece][1] as usize]
    )
}

pub fn corner_piece_name(piece: usize) -> String {
    format!(
        "{}-{}-{}",
        COLOR_NAMES[CORNER_FACES[piece][0] as usize],
        COLOR_NAMES[CORNER_FACES[piece][1] as usize],
        COLOR_NAMES[CORNER_FACES[piece][2] as usize]
    )
}

pub fn edge_pos_name(pos: usize) -> String {
    format!(
        "{}{}",
        FACE_NAMES[EDGE_FACES[pos][0] as usize], FACE_NAMES[EDGE_FACES[pos][1] as usize]
    )
}

pub fn corner_pos_name(pos: usize) -> String {
    format!(
        "{}{}{}",
        FACE_NAMES[CORNER_FACES[pos][0] as usize],
        FACE_NAMES[CORNER_FACES[pos][1] as usize],
        FACE_NAMES[CORNER_FACES[pos][2] as usize]
    )
}
