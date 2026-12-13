//! Score all eight masks in packed rows and columns. Each word owns 48
//! consecutive starting positions. Four bits before and twelve after them
//! let a run or finder-like pattern span a word boundary without splitting it.
use super::{format_bits_of, placement, Ecc, Grid, FORMAT_COORDS};
use std::sync::OnceLock;

const STEP: usize = 48;

struct Masks {
    // The function patterns, version and masked zero data at level M.
    // No caller data enters the cache.
    words: [Vec<u64>; 8],
}

static MASKS: [OnceLock<Masks>; 41] = [const { OnceLock::new() }; 41];

fn put(words: &mut [u64], size: usize, x: usize, y: usize, bit: u64) {
    words[x / STEP * 2 * size + y] |= bit << (x % STEP);
    words[y / STEP * 2 * size + size + x] |= bit << (y % STEP);
}

impl Masks {
    fn new(version: usize) -> Self {
        let grid = Grid::new(version, &[]);
        let size = grid.size;
        let words = std::array::from_fn(|mask| {
            let mut bits = vec![0; 2 * size * size.div_ceil(STEP)];
            for (y, row) in grid
                .render(Ecc::M, mask as u8)
                .chunks_exact(size)
                .enumerate()
            {
                for (x, &b) in row.iter().enumerate() {
                    put(&mut bits, size, x, y, b as u64);
                }
            }
            bits
        });
        Self { words }
    }
}

fn low(n: usize) -> u64 {
    (1 << n.min(STEP)) - 1
}

// Penalty 1 counts each five-module window plus two for the start of
// its run. Penalty 3 counts the core once even with quiet runs on both sides.
#[inline(always)]
fn line(bits: u64, five: u64, first: u64, left: u64, right: u64) -> u32 {
    let same = !(bits ^ (bits >> 1));
    let pair = same & (same >> 1);
    let runs = pair & (pair >> 2) & five;
    let starts = runs & (first | !(same << 1));
    let core =
        bits & (bits >> 2) & (bits >> 3) & (bits >> 4) & (bits >> 6) & !((bits >> 1) | (bits >> 5));
    let adjacent = bits | (bits >> 1);
    let any = adjacent | (adjacent >> 2);
    let quiet = (left & !(any << 4)) | (right & !(any >> 7));
    runs.count_ones() + 2 * starts.count_ones() + 40 * (core & quiet).count_ones()
}

fn score(data: &[u64], mask: &[u64], size: usize, limit: u32) -> u32 {
    let stride = 2 * size;
    let mut penalty = 0;
    let mut dark = 0;
    for (chunk, start) in (0..size).step_by(STEP).enumerate() {
        let remaining = size - start;
        let first = if start == 0 { 1 << 4 } else { 0 };
        let two = low(remaining - 1) << 4;
        let five = low(remaining.saturating_sub(4)) << 4;
        let left = (low(remaining.saturating_sub(6)) & if start == 0 { !15 } else { !0 }) << 4;
        let right = low(remaining.saturating_sub(10)) << 4;
        let base = chunk * stride;
        let mut previous = 0;
        for i in 0..stride {
            let j = base + i;
            let current = data[j] ^ mask[j];
            let mut bits = current << 4;
            if start != 0 {
                bits |= (data[j - stride] ^ mask[j - stride]) >> (STEP - 4);
            }
            if remaining > STEP {
                bits |= (data[j + stride] ^ mask[j + stride]) << (STEP + 4);
            }
            penalty += line(bits, five, first, left, right);
            if i < size {
                dark += current.count_ones();
                if i > 0 {
                    let changed = previous ^ bits;
                    let square = !(changed | (changed >> 1) | (bits ^ (bits >> 1)));
                    penalty += 3 * (square & two).count_ones();
                }
                previous = bits;
            }
        }
        if penalty >= limit {
            return penalty;
        }
    }
    let total = (size * size) as u32;
    penalty + (dark * 2).abs_diff(total) * 10 / total * 10
}

fn pack(version: usize, ecc: Ecc, stream: &[u8]) -> Vec<u64> {
    let size = 17 + 4 * version;
    let mut words = vec![0; 2 * size * size.div_ceil(STEP)];
    for (k, &at) in placement(version).iter().take(stream.len() * 8).enumerate() {
        let b = (stream[k / 8] >> (7 - k % 8)) & 1;
        put(
            &mut words,
            size,
            (at & 255) as usize,
            (at >> 8) as usize,
            b as u64,
        );
    }
    // BCH is linear. The difference from level M is independent of the mask.
    if ecc != Ecc::M {
        let level = match ecc {
            Ecc::L => 1,
            Ecc::M => 0,
            Ecc::Q => 3,
            Ecc::H => 2,
        };
        let delta = format_bits_of(level, 0) ^ format_bits_of(0, 0);
        for (i, &(x, y)) in FORMAT_COORDS.iter().enumerate() {
            let bit = ((delta >> i) & 1) as u64;
            put(&mut words, size, x, y, bit);
            if i < 8 {
                put(&mut words, size, size - 1 - i, 8, bit);
            } else {
                put(&mut words, size, 8, size - 7 + (i - 8), bit);
            }
        }
    }
    words
}

pub(super) fn choose(version: usize, ecc: Ecc, stream: &[u8]) -> (u8, Vec<u8>) {
    let size = 17 + 4 * version;
    let masks = MASKS[version].get_or_init(|| Masks::new(version));
    let data = pack(version, ecc, stream);
    let mut best = u32::MAX;
    let mut chosen = 0;
    for (m, mask) in masks.words.iter().enumerate() {
        let penalty = score(&data, mask, size, best);
        if penalty < best {
            best = penalty;
            chosen = m;
        }
    }
    let mut modules = vec![0; size * size];
    for (y, row) in modules.chunks_exact_mut(size).enumerate() {
        for (i, chunk) in row.chunks_mut(STEP).enumerate() {
            let index = i * 2 * size + y;
            let bits = data[index] ^ masks.words[chosen][index];
            for (x, b) in chunk.iter_mut().enumerate() {
                *b = ((bits >> x) & 1) as u8;
            }
        }
    }
    (chosen as u8, modules)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_every_scalar_penalty() {
        let mut seed = 0x7621u32;
        for version in 1..=40 {
            let masks = Masks::new(version);
            let stream: Vec<_> = (0..placement(version).len() / 8)
                .map(|_| {
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    (seed >> 24) as u8
                })
                .collect();
            let grid = Grid::new(version, &stream);
            for ecc in [Ecc::L, Ecc::M, Ecc::Q, Ecc::H] {
                let data = pack(version, ecc, &stream);
                for (m, mask) in masks.words.iter().enumerate() {
                    let modules = grid.render(ecc, m as u8);
                    assert_eq!(
                        score(&data, mask, grid.size, u32::MAX),
                        super::super::penalty(&modules, grid.size, u32::MAX),
                        "version {version} {ecc:?} mask {m}"
                    );
                }
            }
        }
    }
}
