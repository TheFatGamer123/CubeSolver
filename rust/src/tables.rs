// Precomputed tables: cross/pair pattern databases, OLL/PLL algorithm lookup
// tables for both last-layer frames, and 2-look tables.

use std::collections::HashMap;

use crate::algs_gen::{F2L_GEN, OLL_GEN, PLL_GEN};
use crate::cube::{
    conj_seq_z2, format_alg, invert_alg, mv, parse_alg, Cube,
};
use crate::moves_gen::{MOVES_GEN, N_MOVES};

pub const CROSS_PDB_SIZE: usize = 331_776;
pub const PAIR_STATES: usize = 576;
pub const IDENTITY_SIG: u8 = 0xE4; // permutation [0,1,2,3] packed 2 bits each

#[inline]
pub fn cross_index(epos: &[u8; 8], eori: &[u8; 8]) -> usize {
    let p = &epos[0..4];
    let mut t = 0usize;
    for k in 0..4 {
        t = t * 12 + p[k] as usize;
    }
    let mut o = 0usize;
    for k in 0..4 {
        o |= ((eori[k] & 1) as usize) << k;
    }
    (t << 4) | o
}

#[inline]
pub fn pair_index(c: u8, co: u8, e: u8, eo: u8) -> usize {
    ((((c as usize) * 3 + co as usize) * 12 + e as usize) * 2) + (eo as usize)
}

/// Orientation pattern of the last layer: 4 corner orientations (base 3) then
/// 4 edge orientations (base 2). 0..1295.
#[inline]
pub fn oll_pattern(c: &Cube, base: usize) -> u16 {
    let mut key = 0u16;
    for i in 0..4 {
        key = key * 3 + c.co[base + i] as u16;
    }
    for i in 0..4 {
        key = key * 2 + (c.eo[base + i] & 1) as u16;
    }
    key
}

/// Normalized corner permutation of the LL (2 bits per position, 0..3).
#[inline]
pub fn corner_sig(c: &Cube, base: usize) -> u8 {
    let mut s = 0u8;
    for i in 0..4 {
        let v = c.cp[base + i].wrapping_sub(base as u8) & 3;
        s |= v << (2 * i);
    }
    s
}

/// Normalized edge permutation of the LL (2 bits per position, 0..3).
#[inline]
pub fn edge_sig(c: &Cube, base: usize) -> u8 {
    let mut s = 0u8;
    for i in 0..4 {
        let v = c.ep[base + i].wrapping_sub(base as u8) & 3;
        s |= v << (2 * i);
    }
    s
}

#[inline]
pub fn pll_sig(c: &Cube, base: usize) -> u16 {
    (corner_sig(c, base) as u16) | ((edge_sig(c, base) as u16) << 8)
}

#[derive(Clone)]
pub struct OllEntry {
    pub case_num: u8,
    pub moves: Vec<usize>,
    pub weight: u32,
}

#[derive(Clone)]
pub struct PllEntry {
    pub case_id: &'static str,
    pub moves: Vec<usize>,
    pub weight: u32,
}

#[derive(Clone)]
pub struct EoSeq {
    pub moves: Vec<usize>,
    pub label: &'static str,
}

#[derive(Clone)]
pub struct F2lInfo {
    pub id: u8,
    pub name: &'static str,
    pub group: &'static str,
}

pub struct Tables {
    pub cross_pdb: [Vec<u8>; 2],
    pub pair_slot: [[Vec<Vec<u8>>; 4]; 2],
    pub pair_all: [Vec<Vec<u8>>; 2],
    pub slot_movesets: [[Vec<usize>; 4]; 2],
    /// Free-face + all four side faces (never touches the cross face).
    pub free_movesets: [Vec<usize>; 2],
    pub face_moves: Vec<usize>,
    pub oll_entries: [Vec<OllEntry>; 2],
    pub oll_index: [Vec<Vec<u32>>; 2],
    pub eo_table: [Vec<Vec<EoSeq>>; 2],
    pub pll_entries: [Vec<PllEntry>; 2],
    pub pll_index: [HashMap<u16, Vec<u32>>; 2],
    pub cpll_index: [HashMap<u8, Vec<Vec<usize>>>; 2],
    pub epll_index: [HashMap<u8, Vec<Vec<usize>>>; 2],
    pub f2l_info: HashMap<u16, F2lInfo>,
    /// face-move indices [amount 1,2,3] for base ids 0..6 (U,D,R,L,F,B)
    pub face_turns: [[usize; 3]; 6],
    pub auf: [[usize; 4]; 2], // [layer][k] move index of the frame AUF for k quarter turns (k=1..3)
}

/// F2L layer for a slot: layer 0 = white layer (U spatial face), layer 1 = yellow layer (D).
pub const SLOT_SIDE_BASES: [[usize; 2]; 4] = [[2, 4], [3, 4], [3, 5], [2, 5]]; // FR: R,F  FL: L,F  BL: L,B  BR: R,B

impl Tables {
    pub fn ll_base(layer: usize) -> usize {
        if layer == 0 {
            4
        } else {
            0
        }
    }

    /// True if the first two layers for `layer` are fully solved: cross edges,
    /// layer corners, and the four middle edges.
    pub fn f2l_intact(c: &Cube, layer: usize) -> bool {
        let base = (layer * 4) as u8;
        for k in 0..4 {
            if c.ep[base as usize + k] != base + k as u8 || c.eo[base as usize + k] != 0 {
                return false;
            }
            if c.cp[base as usize + k] != base + k as u8 || c.co[base as usize + k] != 0 {
                return false;
            }
        }
        for k in 0..4 {
            if c.ep[8 + k] != (8 + k) as u8 || c.eo[8 + k] != 0 {
                return false;
            }
        }
        true
    }

    pub fn ll_pieces_in_place(c: &Cube, layer: usize) -> bool {
        let base = Self::ll_base(layer) as u8;
        for k in 0..4 {
            let p = base as usize + k;
            if c.cp[p] < base || c.cp[p] >= base + 4 {
                return false;
            }
            if c.ep[p] < base || c.ep[p] >= base + 4 {
                return false;
            }
        }
        true
    }

    pub fn ll_oriented(c: &Cube, layer: usize) -> bool {
        let base = Self::ll_base(layer);
        if !Self::ll_pieces_in_place(c, layer) {
            return false;
        }
        for k in 0..4 {
            if c.co[base + k] != 0 || c.eo[base + k] != 0 {
                return false;
            }
        }
        true
    }

    pub fn new() -> Tables {
        // Face-turn move indices per base (U=0,D=1,R=2,L=3,F=4,B=5).
        let mut face_turns = [[0usize; 3]; 6];
        for m in 0..18 {
            let md = &MOVES_GEN[m];
            face_turns[md.base as usize][(md.amount - 1) as usize] = m;
        }
        let face_moves: Vec<usize> = (0..18).collect();
        // AUF choices per layer: layer 0 = white layer solved, LL on D -> D turns;
        // layer 1 = yellow layer solved, LL on U -> U turns.
        let mut auf = [[0usize; 4]; 2];
        for layer in 0..2 {
            let face_base = if layer == 0 { 1 } else { 0 }; // D or U base id
            auf[layer][1] = face_turns[face_base][0];
            auf[layer][2] = face_turns[face_base][1];
            auf[layer][3] = face_turns[face_base][2];
        }

        // Slot move sets. The cross of the chosen layer stays untouched, so F2L
        // uses the face opposite the cross (D when white is on U, U when yellow
        // is on D) plus the two side faces touching the slot.
        let mut slot_movesets: [[Vec<usize>; 4]; 2] = Default::default();
        for layer in 0..2 {
            let free_base = if layer == 0 { 1 } else { 0 }; // D for white, U for yellow
            for slot in 0..4 {
                let mut set = Vec::with_capacity(9);
                for &base in &[free_base, SLOT_SIDE_BASES[slot][0], SLOT_SIDE_BASES[slot][1]] {
                    for a in 0..3 {
                        set.push(face_turns[base][a]);
                    }
                }
                slot_movesets[layer][slot] = set;
            }
        }

        // Relaxed move set for trapped F2L pieces: the cross face stays
        // untouched, all four side faces plus the free face are allowed.
        let mut free_movesets: [Vec<usize>; 2] = Default::default();
        for layer in 0..2 {
            let free_base = if layer == 0 { 1 } else { 0 };
            let mut set = Vec::with_capacity(15);
            for &base in &[free_base, 2, 3, 4, 5] {
                for a in 0..3 {
                    set.push(face_turns[base][a]);
                }
            }
            free_movesets[layer] = set;
        }

        // Cross PDBs.
        let cross_pdb = [
            build_cross_pdb([0, 1, 2, 3], &face_moves),
            build_cross_pdb([4, 5, 6, 7], &face_moves),
        ];

        // Pair PDBs for every (layer, move-set slot, pair slot), plus the
        // relaxed free-face move set used to extract trapped pieces.
        let mut pair_slot: [[Vec<Vec<u8>>; 4]; 2] = Default::default();
        let mut pair_all: [Vec<Vec<u8>>; 2] = Default::default();
        for layer in 0..2 {
            for ms in 0..4 {
                pair_slot[layer][ms] = Vec::with_capacity(4);
                for pair in 0..4 {
                    pair_slot[layer][ms].push(build_pair_pdb(
                        (layer * 4 + pair) as u8,
                        (8 + pair) as u8,
                        &slot_movesets[layer][ms],
                    ));
                }
            }
            pair_all[layer] = Vec::with_capacity(4);
            for pair in 0..4 {
                pair_all[layer].push(build_pair_pdb(
                    (layer * 4 + pair) as u8,
                    (8 + pair) as u8,
                    &free_movesets[layer],
                ));
            }
        }

        // ---- OLL tables ----
        let mut oll_entries: [Vec<OllEntry>; 2] = Default::default();
        let mut oll_index: [Vec<Vec<u32>>; 2] = [vec![Vec::new(); 1296], vec![Vec::new(); 1296]];
        for g in OLL_GEN {
            let base_moves = parse_alg(g.moves).expect("bad OLL alg in generated data");
            for layer in 0..2 {
                // layer 1: LL on U (standard alg); layer 0: LL on D (z2 conjugate).
                let moves = if layer == 1 { base_moves.clone() } else { conj_seq_z2(&base_moves) };
                let before = Cube::solved().moved(&invert_alg(&moves));
                let base = Self::ll_base(layer);
                let pat = oll_pattern(&before, base) as usize;
                let idx = oll_entries[layer].len() as u32;
                oll_entries[layer].push(OllEntry { case_num: g.case_num, moves, weight: g.weight });
                oll_index[layer][pat].push(idx);
            }
        }

        // ---- 2-look OLL: edge orientation trigger table ----
        let mut eo_table: [Vec<Vec<EoSeq>>; 2] = Default::default();
        for layer in 0..2 {
            let mut table: Vec<Vec<EoSeq>> = vec![Vec::new(); 16];
            // Build base trigger move sequences for the U-frame, then conjugate for D.
            let trig_moves: Vec<(&'static str, Vec<usize>)> = vec![
                ("F R U R' U' F'", parse_alg("F R U R' U' F'").unwrap()),
                ("f R U R' U' f'", parse_alg("f R U R' U' f'").unwrap()),
            ];
            let trigs: Vec<(&'static str, Vec<usize>)> = trig_moves
                .iter()
                .map(|(l, m)| (*l, if layer == 1 { m.clone() } else { conj_seq_z2(m) }))
                .collect();
            let ll_base = Self::ll_base(layer);
            let mut seen: Vec<Vec<usize>> = Vec::new();
            for a in 0..4usize {
                for t1 in 0..trigs.len() {
                    let one: Vec<usize> = {
                        let mut v = Vec::new();
                        if a > 0 {
                            v.push(auf[layer][a]);
                        }
                        v.extend_from_slice(&trigs[t1].1);
                        v
                    };
                    register_eo(layer, &one, &mut table, &mut seen);
                    for b in 0..4usize {
                        for t2 in 0..trigs.len() {
                            let seq: Vec<usize> = {
                                let mut v = Vec::new();
                                if a > 0 {
                                    v.push(auf[layer][a]);
                                }
                                v.extend_from_slice(&trigs[t1].1);
                                if b > 0 {
                                    v.push(auf[layer][b]);
                                }
                                v.extend_from_slice(&trigs[t2].1);
                                v
                            };
                            register_eo(layer, &seq, &mut table, &mut seen);
                        }
                    }
                }
            }
            let _ = ll_base;
            eo_table[layer] = table;
        }

        // ---- PLL tables ----
        let mut pll_entries: [Vec<PllEntry>; 2] = Default::default();
        let mut pll_index: [HashMap<u16, Vec<u32>>; 2] = [HashMap::new(), HashMap::new()];
        for g in PLL_GEN {
            let full = parse_alg(g.moves).expect("bad PLL alg in generated data");
            let cut = full.len().saturating_sub(g.free_tail as usize);
            let real_u = &full[..cut];
            for layer in 0..2 {
                let full_l = if layer == 1 { full.clone() } else { conj_seq_z2(&full) };
                let real_l = if layer == 1 { real_u.to_vec() } else { conj_seq_z2(real_u) };
                let before = Cube::solved().moved(&invert_alg(&full_l));
                let base = Self::ll_base(layer);
                if !Self::f2l_intact(&before, layer) || !Self::ll_oriented(&before, layer) {
                    continue;
                }
                let sig = pll_sig(&before, base);
                if sig == ((IDENTITY_SIG as u16) | ((IDENTITY_SIG as u16) << 8)) {
                    continue; // already solved
                }
                let idx = pll_entries[layer].len() as u32;
                pll_entries[layer].push(PllEntry { case_id: g.case, moves: real_l, weight: g.weight });
                pll_index[layer].entry(sig).or_default().push(idx);
            }
        }

        // ---- 2-look PLL: corner-only / edge-only core tables ----
        let mut cpll_index: [HashMap<u8, Vec<Vec<usize>>>; 2] = [HashMap::new(), HashMap::new()];
        let mut epll_index: [HashMap<u8, Vec<Vec<usize>>>; 2] = [HashMap::new(), HashMap::new()];
        {
            let is_u = |m: usize| MOVES_GEN[m].kind == 0 && MOVES_GEN[m].base == 0;
            let mut corner_cores_u: Vec<Vec<usize>> = Vec::new();
            let mut edge_cores_u: Vec<Vec<usize>> = Vec::new();
            let mut seen_c: Vec<String> = Vec::new();
            let mut seen_e: Vec<String> = Vec::new();
            for g in PLL_GEN {
                let full = parse_alg(g.moves).unwrap();
                let cut = full.len().saturating_sub(g.free_tail as usize);
                let mut real = full[..cut].to_vec();
                let mut lo = 0usize;
                while lo < real.len() && is_u(real[lo]) {
                    lo += 1;
                }
                let mut hi = real.len();
                while hi > lo && is_u(real[hi - 1]) {
                    hi -= 1;
                }
                let core: Vec<usize> = real[lo..hi].to_vec();
                if core.is_empty() {
                    continue;
                }
                let eff = Cube::solved().moved(&core);
                // Must keep F2L intact and leave LL oriented with pieces in LL.
                let mut ok = true;
                for p in 4..8 {
                    if eff.cp[p] != p as u8 || eff.co[p] != 0 {
                        ok = false;
                    }
                }
                for p in 4..12 {
                    if eff.ep[p] != p as u8 || eff.eo[p] != 0 {
                        ok = false;
                    }
                }
                for p in 0..4 {
                    if eff.co[p] != 0 || eff.eo[p] != 0 || eff.cp[p] >= 4 || eff.ep[p] >= 4 {
                        ok = false;
                    }
                }
                if !ok {
                    continue;
                }
                let ep_id = (0..4).all(|i| eff.ep[i] == i as u8);
                let cp_id = (0..4).all(|i| eff.cp[i] == i as u8);
                let key = format_alg(&core);
                if ep_id && !cp_id && !seen_c.contains(&key) {
                    seen_c.push(key);
                    corner_cores_u.push(core);
                } else if cp_id && !ep_id && !seen_e.contains(&key) {
                    seen_e.push(key);
                    edge_cores_u.push(core);
                }
            }
            for layer in 0..2 {
                let base = Self::ll_base(layer);
                let to_layer = |c: &Vec<usize>| if layer == 1 { c.clone() } else { conj_seq_z2(c) };
                for a in 0..4usize {
                    for b in 0..4usize {
                        for core_u in &corner_cores_u {
                            let core = to_layer(core_u);
                            let mut seq = Vec::new();
                            if a > 0 {
                                seq.push(auf[layer][a]);
                            }
                            seq.extend_from_slice(&core);
                            if b > 0 {
                                seq.push(auf[layer][b]);
                            }
                            let before = Cube::solved().moved(&invert_alg(&seq));
                            if !Self::f2l_intact(&before, layer) || !Self::ll_oriented(&before, layer) {
                                continue;
                            }
                            let key = corner_sig(&before, base);
                            if key == IDENTITY_SIG {
                                continue;
                            }
                            let list = cpll_index[layer].entry(key).or_default();
                            if !list.contains(&seq) {
                                list.push(seq);
                            }
                        }
                        for core_u in &edge_cores_u {
                            let core = to_layer(core_u);
                            let mut seq = Vec::new();
                            if a > 0 {
                                seq.push(auf[layer][a]);
                            }
                            seq.extend_from_slice(&core);
                            if b > 0 {
                                seq.push(auf[layer][b]);
                            }
                            let before = Cube::solved().moved(&invert_alg(&seq));
                            if !Self::f2l_intact(&before, layer) || !Self::ll_oriented(&before, layer) {
                                continue;
                            }
                            let key = edge_sig(&before, base);
                            if key == IDENTITY_SIG {
                                continue;
                            }
                            let list = epll_index[layer].entry(key).or_default();
                            if !list.contains(&seq) {
                                list.push(seq);
                            }
                        }
                    }
                }
            }
        }

        // ---- F2L case names ----
        // Keys are packed (cpos, cori, epos, eori) of the pair in the canonical
        // FR frame. The 41 signature states cover only one AUF alignment each,
        // so add every U-turn variant of each case (rotating the U-layer piece
        // positions); canonical keys always take priority.
        let mut f2l_info: HashMap<u16, F2lInfo> = HashMap::new();
        let pack = |cpos: usize, cori: usize, epos: usize, eori: usize| -> u16 {
            (cpos as u16 & 7) | ((cori as u16 & 3) << 3) | ((epos as u16 & 15) << 5) | ((eori as u16 & 1) << 9)
        };
        let u_gen = &MOVES_GEN[mv("U")];
        let mut entries: Vec<(u16, F2lInfo)> = Vec::new();
        for g in F2L_GEN {
            let parts: Vec<u16> = g.sig.split(',').map(|s| s.trim().parse::<u16>().unwrap()).collect();
            entries.push((pack(parts[0] as usize, parts[1] as usize, parts[2] as usize, parts[3] as usize), F2lInfo { id: g.id, name: g.name, group: g.group }));
        }
        for (key, info) in &entries {
            f2l_info.insert(*key, info.clone());
        }
        for (key, info) in &entries {
            let cori = ((key >> 3) & 3) as usize;
            let eori = ((key >> 9) & 1) as usize;
            let mut cp = (key & 7) as usize;
            let mut ep = ((key >> 5) & 15) as usize;
            for _ in 0..4 {
                f2l_info.entry(pack(cp, cori, ep, eori)).or_insert_with(|| info.clone());
                // AUF moves only U-layer corners/edges (positions 0..3 and 0..3).
                cp = u_gen.cp_dest[cp] as usize;
                ep = if ep < 4 { u_gen.ep_dest[ep] as usize } else { ep };
            }
        }

        Tables {
            cross_pdb,
            pair_slot,
            pair_all,
            slot_movesets,
            free_movesets,
            face_moves,
            oll_entries,
            oll_index,
            eo_table,
            pll_entries,
            pll_index,
            cpll_index,
            epll_index,
            f2l_info,
            face_turns,
            auf,
        }
    }

    pub fn lookup_f2l(&self, c_pos: usize, c_ori: usize, e_pos: usize, e_ori: usize) -> Option<&F2lInfo> {
        let key = (c_pos as u16 & 7) | ((c_ori as u16 & 3) << 3) | ((e_pos as u16 & 15) << 5) | ((e_ori as u16 & 1) << 9);
        self.f2l_info.get(&key)
    }

    /// OLL case number, if the whole OLL table (all cases) has an entry for this pattern.
    pub fn oll_canonical(&self, layer: usize, pat: usize) -> Option<u8> {
        self.oll_index[layer][pat]
            .iter()
            .map(|&i| self.oll_entries[layer][i as usize].case_num)
            .min()
    }
}

fn register_eo(layer: usize, seq: &[usize], table: &mut Vec<Vec<EoSeq>>, seen: &mut Vec<Vec<usize>>) {
    if seq.is_empty() || seen.iter().any(|s| s == seq) {
        return;
    }
    let before = Cube::solved().moved(&invert_alg(seq));
    if !Tables::f2l_intact(&before, layer) {
        return;
    }
    let base = Tables::ll_base(layer);
    // Check that seq really orients the LL edges.
    let after = before.moved(seq);
    for i in 0..4 {
        if after.eo[base + i] != 0 {
            return;
        }
    }
    let mut key = 0usize;
    for i in 0..4 {
        if before.eo[base + i] != 0 {
            key |= 1 << i;
        }
    }
    if key == 0 {
        return; // already oriented: skip handled separately
    }
    seen.push(seq.to_vec());
    table[key].push(EoSeq { moves: seq.to_vec(), label: "2-look edge orientation" });
}

fn move_corner(c: usize, co: usize, m: usize) -> (usize, usize) {
    let md = &MOVES_GEN[m];
    let nc = md.cp_dest[c] as usize;
    let nco = (co + md.co_add[nc] as usize) % 3;
    (nc, nco)
}

fn move_edge(e: usize, eo: usize, m: usize) -> (usize, usize) {
    let md = &MOVES_GEN[m];
    let ne = md.ep_dest[e] as usize;
    let neo = eo ^ (md.eo_add[ne] as usize & 1);
    (ne, neo)
}

fn build_pair_pdb(c_goal: u8, e_goal: u8, move_set: &[usize]) -> Vec<u8> {
    let mut dist = vec![255u8; PAIR_STATES];
    let start = pair_index(c_goal, 0, e_goal, 0);
    dist[start] = 0;
    let mut q: Vec<u16> = Vec::with_capacity(PAIR_STATES);
    q.push(start as u16);
    let mut head = 0usize;
    while head < q.len() {
        let idx = q[head] as usize;
        head += 1;
        let d = dist[idx];
        if d >= 254 {
            continue;
        }
        let eo = (idx & 1) as usize;
        let t = idx >> 1;
        let e = t % 12;
        let t = t / 12;
        let co = t % 3;
        let c = t / 3;
        for &m in move_set {
            let (nc, nco) = move_corner(c, co, m);
            let (ne, neo) = move_edge(e, eo, m);
            let nidx = pair_index(nc as u8, nco as u8, ne as u8, neo as u8);
            if dist[nidx] == 255 {
                dist[nidx] = d + 1;
                q.push(nidx as u16);
            }
        }
    }
    dist
}

fn build_cross_pdb(goal: [u8; 4], face_moves: &[usize]) -> Vec<u8> {
    let mut dist = vec![255u8; CROSS_PDB_SIZE];
    let mut start = 0usize;
    for k in 0..4 {
        start = start * 12 + goal[k] as usize;
    }
    start <<= 4;
    dist[start] = 0;
    let mut q: Vec<u32> = Vec::with_capacity(200_000);
    q.push(start as u32);
    let mut head = 0usize;
    let mut dest = [[0u8; 12]; 18];
    let mut eo_add = [[0u8; 12]; 18];
    for (mi, &m) in face_moves.iter().enumerate() {
        dest[mi] = MOVES_GEN[m].ep_dest;
        eo_add[mi] = MOVES_GEN[m].eo_add;
        // only first 18 face moves are used
    }
    let nm = face_moves.len();
    let _ = N_MOVES;
    while head < q.len() {
        let idx = q[head] as usize;
        head += 1;
        let d = dist[idx];
        if d >= 254 {
            continue;
        }
        let o = idx & 15;
        let mut t = idx >> 4;
        let p3 = (t % 12) as usize;
        t /= 12;
        let p2 = (t % 12) as usize;
        t /= 12;
        let p1 = (t % 12) as usize;
        let p0 = (t / 12) as usize;
        let eo_arr = [((o) & 1) as u8, ((o >> 1) & 1) as u8, ((o >> 2) & 1) as u8, ((o >> 3) & 1) as u8];
        let ps = [p0, p1, p2, p3];
        let nd = d + 1;
        for mi in 0..nm {
            let dm = &dest[mi];
            let em = &eo_add[mi];
            let q0 = dm[p0] as usize;
            let q1 = dm[p1] as usize;
            let q2 = dm[p2] as usize;
            let q3 = dm[p3] as usize;
            let no = (eo_arr[0] ^ em[q0])
                | ((eo_arr[1] ^ em[q1]) << 1)
                | ((eo_arr[2] ^ em[q2]) << 2)
                | ((eo_arr[3] ^ em[q3]) << 3);
            let nidx = (((q0 * 12 + q1) * 12 + q2) * 12 + q3) << 4 | (no as usize);
            if dist[nidx] == 255 {
                dist[nidx] = nd;
                q.push(nidx as u32);
            }
        }
        let _ = ps;
    }
    dist
}

/// Re-export for callers that only need move count constants.
pub fn _touch(_: &MoveGenAlias) {}
pub type MoveGenAlias = crate::moves_gen::MoveGen;

// ---------------------------------------------------------------------------
// Lazily-built global tables (the wasm module is single-threaded; one build per
// module instance, reused for every solve request).
// ---------------------------------------------------------------------------
use std::cell::RefCell;

thread_local! {
    static TABLES: RefCell<Option<Tables>> = const { RefCell::new(None) };
}

pub fn with_tables<R>(f: impl FnOnce(&Tables) -> R) -> R {
    TABLES.with(|cell| {
        let mut slot = cell.borrow_mut();
        if slot.is_none() {
            *slot = Some(Tables::new());
        }
        f(slot.as_ref().unwrap())
    })
}
