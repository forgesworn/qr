//! Short search for a camera that will supply another frame shortly.

use super::{
    binarise, find_finders, finder_triples, invert, locate, place, read, thresholds, BitImage,
    Edges, Inversion, Plane, Reading, Thresholds, Work, TOLERANCES,
};
use crate::refine::second_look;

/// Otsu's split estimates the two colours. Only use their midpoint if
/// the histogram has a valley there. A sample can miss a small symbol,
/// so a constant sample still gets the ordinary local thresholds.
fn levels(image: &Plane) -> (Thresholds, bool, bool) {
    let mut histogram = [0u32; 256];
    let step = (image.data.len() / 6144) | 1;
    for &v in image.data.iter().step_by(step) {
        histogram[v as usize] += 1;
    }
    let total = histogram.iter().sum::<u32>() as f64;
    let sum = histogram
        .iter()
        .enumerate()
        .map(|(i, &n)| i as u32 * n)
        .sum::<u32>() as f64;
    let (mut count, mut mass) = (0.0, 0.0);
    let (mut best, mut midpoint, mut radius, mut inverted) = (0.0, 0.0, 0.0, false);
    for (i, &frequency) in histogram.iter().enumerate() {
        if frequency == 0 {
            continue;
        }
        count += frequency as f64;
        mass += frequency as f64 * i as f64;
        if count == total {
            break;
        }
        let low = mass / count;
        let high = (sum - mass) / (total - count);
        let spread = (high - low) * (high - low) * count * (total - count);
        if spread > best {
            best = spread;
            midpoint = (low + high) * 0.5;
            radius = (high - low) * 0.2;
            inverted = count > total * 0.5;
        }
    }
    let gap: u32 = histogram
        .iter()
        .enumerate()
        .filter(|(i, _)| (*i as f64 - midpoint).abs() < radius)
        .map(|(_, &n)| n)
        .sum();
    if best == 0.0 || gap as f64 >= total * 0.06 {
        return (thresholds(image), false, inverted);
    }
    let (across, down) = if image.width < 40 || image.height < 40 {
        (1, 1)
    } else {
        (image.width.div_ceil(8), image.height.div_ceil(8))
    };
    let grid = Thresholds {
        across,
        down,
        values: vec![midpoint; across * down],
        uniform: false,
        inverted_fallback: false,
    };
    (grid, true, inverted)
}

/// A finder has different horizontal edges on its outer and inner rows.
/// Stripes and regular grids can have thousands of transitions with
/// exactly the same positions on every row, even when colours swap.
fn same_edges(image: &BitImage) -> bool {
    let first = &image.data[..image.width];
    image.data.chunks_exact(image.width).skip(1).all(|row| {
        let flip = first[0] ^ row[0];
        let mut x = 0;
        while x + 8 <= row.len() {
            let a = u64::from_le_bytes(row[x..x + 8].try_into().unwrap());
            let b = u64::from_le_bytes(first[x..x + 8].try_into().unwrap());
            if a ^ b != u64::from_le_bytes([flip; 8]) {
                return false;
            }
            x += 8;
        }
        (x..row.len()).all(|i| first[i] ^ row[i] == flip)
    })
}

pub(super) fn search(
    image: &Plane,
    inversion: Inversion,
    mut work: Option<&mut Work>,
) -> Option<Reading> {
    let (levels, global, first_inverted) = levels(image);
    if levels.uniform {
        return None;
    }
    let bits = binarise(image, &levels);
    if same_edges(&bits) {
        return None;
    }
    let mut edges = Edges::new(&bits);
    let mut candidates = Vec::new();
    let mut modules = Vec::new();
    for inverted in [first_inverted, !first_inverted] {
        if (inverted && inversion == Inversion::Normal)
            || (!inverted && inversion == Inversion::Inverted)
        {
            continue;
        }
        let inverse;
        let binary = if inverted {
            inverse = invert(&bits);
            &inverse
        } else {
            &bits
        };
        for tolerance in TOLERANCES {
            let finders = find_finders(binary, tolerance, work.as_deref_mut(), &mut edges);
            let ranked = finder_triples(binary, &finders);
            let Some(ids) = ranked.first() else { continue };
            let triple = ids.map(|i| finders[i]);
            let first = locate(binary, &triple, None, work.as_deref_mut(), &mut edges);
            let Some(location) = first.first() else {
                continue;
            };
            // Small finders give coarser version estimates. In uneven light
            // even a larger finder may have a poorly defined outer edge.
            let retry = !global || triple.iter().any(|f| f.module_size <= 2.5);
            for delta in [0, -4, 4] {
                let other;
                let maps = if delta == 0 {
                    &first
                } else if retry {
                    other = locate(
                        binary,
                        &triple,
                        Some(location.size as i64 + delta),
                        work.as_deref_mut(),
                        &mut edges,
                    );
                    &other
                } else {
                    break;
                };
                for map in maps {
                    if let Some(w) = work.as_deref_mut() {
                        w.maps += 1;
                    }
                    if let Some(r) = read(
                        binary,
                        map,
                        inverted,
                        &mut candidates,
                        global,
                        1,
                        &mut modules,
                    ) {
                        return Some(r);
                    }
                }
            }
        }
    }
    for candidate in candidates.iter().take(2) {
        if let Some(w) = work.as_deref_mut() {
            w.second += 1;
        }
        if let Some(payload) = second_look(image, &levels, candidate, work.as_deref_mut(), global) {
            return Some(Reading {
                payload,
                mirrored: candidate.mirrored,
                inverted: candidate.inverted,
                location: place(&candidate.location, 1),
            });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn row_edges_include_the_tail_and_both_polarities() {
        for width in 1..=33 {
            let mut image = BitImage {
                width,
                height: 5,
                data: (0..width * 5)
                    .map(|i| ((i / width ^ (i % width) / 3) & 1) as u8)
                    .collect(),
            };
            assert!(same_edges(&image));
            for i in 0..image.data.len() {
                image.data[i] ^= 1;
                assert_eq!(same_edges(&image), width == 1);
                image.data[i] ^= 1;
            }
        }
    }

    #[test]
    fn a_flat_sample_does_not_rule_out_structure_between_samples() {
        let mut image = crate::binarise::Image {
            width: 192,
            height: 128,
            data: vec![255; 192 * 128],
        };
        let step = (image.data.len() / 6144) | 1;
        for i in 0..image.data.len() {
            if i % step != 0 && i % 16 < 8 {
                image.data[i] = 0;
            }
        }
        let (levels, global, _) = levels(&image.plane());
        assert!(!global && !levels.uniform);
    }

    #[test]
    fn noisy_frames_stay_within_the_video_search_allowance() {
        use crate::decode::decode_fast;
        let mut state = 0x781fa4abu32;
        let mut total = 0;
        for (width, height) in [(99, 108), (149, 113), (179, 161)] {
            for _ in 0..5 {
                let data: Vec<_> = (0..width * height)
                    .map(|i| {
                        state = state.wrapping_mul(1664525).wrapping_add(1013904223);
                        if i % width < 12 {
                            255
                        } else {
                            (state >> 24) as u8
                        }
                    })
                    .collect();
                let mut work = Work::default();
                assert!(decode_fast(
                    &data,
                    width,
                    height,
                    1,
                    width,
                    Inversion::Both,
                    Some(&mut work)
                )
                .is_none());
                assert!(work.maps <= 72 && work.second <= 2 && work.reduced == 0);
                total += work.maps;
            }
        }
        assert!(total > 0);
    }
}
