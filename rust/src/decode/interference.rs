use super::Plane;

/// Look for broadband interference. A single structured block, or even one
/// small finder anywhere in the picture, keeps the ordinary search.
pub(super) fn interference(image: &Plane) -> bool {
    let (data, width, height) = (&image.data, image.width, image.height);
    if width < 128 || height < 128 {
        return false;
    }
    const HI: u64 = 0x8080808080808080;
    let across = (width - 1).div_ceil(8);
    let mut tiles = vec![0; 3 * across];
    for (by, y) in (1..height).step_by(8).enumerate() {
        let mut recent = [0; 3];
        for (bx, x) in (1..width).step_by(8).enumerate() {
            let start = y.min(height - 8) * width + x.min(width - 8);
            let word = |i| u64::from_le_bytes(data[i..i + 8].try_into().unwrap());
            let mut changes = 0;
            let mut bins = [0u64; 4];
            let mut prev = word(start - width);
            for r in 0..8 {
                let i = start + r * width;
                let a = word(i);
                let b = a << 1;
                bins[0] |= !(a | b);
                bins[1] |= !a & b;
                bins[2] |= a & !b;
                bins[3] |= a & b;
                changes += ((a ^ word(i - 1)) & HI).count_ones();
                changes += ((a ^ prev) & HI).count_ones();
                prev = a;
            }
            if bins.iter().any(|v| v & HI == 0) {
                return false;
            }
            tiles[(by % 3) * across + bx] = changes;
            recent[bx % 3] = tiles[bx] + tiles[across + bx] + tiles[2 * across + bx];
            if by >= 2 && bx >= 2 && !(490..=662).contains(&recent.iter().sum::<u32>()) {
                return false;
            }
        }
    }
    // At a pixel per module a finder may have just as much variation as
    // interference. Check both polarities and allow a stretched centre.
    let mut weak = Vec::<(usize, usize)>::new();
    for y in 0..=height - 7 {
        for x in 0..=width - 7 {
            let start = y * width + x;
            let row = |r: usize| {
                let i = start + r * width;
                u64::from_le_bytes(data[i..i + 8].try_into().unwrap())
            };
            // The 7- and 8-pixel patterns share 28 pixels. Pack their
            // mismatches into separate bits of each byte before counting.
            let diff = (!row(0) & 0x80808080808080)
                | (((row(1) ^ 0x80) & 0x808080808080) >> 1)
                | (((row(2) ^ 0x8080800080) & 0x8080808080) >> 2)
                | (((row(3) ^ 0x8080800080) & 0x8080808080) >> 3)
                | (((row(4) ^ 0x8080800080) & 0x8080808080) >> 4);
            let errors = diff.count_ones();
            if (7..=21).contains(&errors) {
                continue;
            }
            let errors7 = tiny_finder::<7>(image, start, y, errors > 14);
            let errors8 = if x + 8 <= width {
                tiny_finder::<8>(image, start, y, errors > 14)
            } else {
                u32::MAX
            };
            // A single close match or two weaker matches protect a frame.
            let errors = errors7.min(errors8);
            if errors == 0 {
                return false;
            }
            if errors <= 7 {
                // Even the largest symbol at eight pixels per finder spans
                // about 203 pixels. Bound storage in heavily patterned scenes.
                if weak.len() == 16
                    || weak
                        .iter()
                        .any(|&(u, v)| x.abs_diff(u) <= 204 && y - v <= 204)
                {
                    return false;
                }
                weak.push((x, y));
            }
        }
    }
    true
}

#[inline(never)]
fn tiny_finder<const W: usize>(image: &Plane, start: usize, y: usize, inverted: bool) -> u32 {
    let (data, width, height) = (&image.data, image.width, image.height);
    let mask = 0x8080808080808080u64 >> ((8 - W) * 8);
    let ring = 0x80 | (0x80 << ((W - 1) * 8));
    let centre = mask ^ (0x8000 | (0x80 << ((W - 2) * 8)));
    let row = |r: usize| {
        let i = start + r * width;
        let value = if i + 8 <= data.len() {
            u64::from_le_bytes(data[i..i + 8].try_into().unwrap())
        } else {
            u64::from_le_bytes(data[i - 1..i + 7].try_into().unwrap()) >> 8
        };
        (if inverted { !value } else { value }) & mask
    };
    let top = (row(0) ^ mask).count_ones()
        + (row(1) ^ ring).count_ones()
        + (row(2) ^ centre).count_ones()
        + (row(3) ^ centre).count_ones()
        + (row(4) ^ centre).count_ones();
    if top > 7 {
        return u32::MAX;
    }
    let bottom = |r| (row(r) ^ ring).count_ones() + (row(r + 1) ^ mask).count_ones();
    // Zero marks a strong match at any size. For weaker matches allow
    // two extra mismatches for each extra row or column.
    let score = |errors: u32, extra: u32| {
        if errors <= 5 {
            0
        } else {
            errors - extra
        }
    };
    let extra = if W == 7 { 0 } else { 2 };
    let mut best = score(top + bottom(5), extra);
    if y + 8 <= height {
        best = best.min(score(
            top + (row(5) ^ centre).count_ones() + bottom(6),
            extra + 2,
        ));
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_a_finder_even_on_the_last_pixel_in_either_polarity() {
        let (width, height) = (197, 181);
        let mut state = 873u32;
        let data = (0..width * height)
            .map(|_| {
                state = state.wrapping_mul(1664525).wrapping_add(1013904223);
                (state >> 24) as u8
            })
            .collect();
        let noise = crate::binarise::Image {
            width,
            height,
            data,
        };
        assert!(interference(&noise.plane()));
        for w in 7usize..=8 {
            for h in 7usize..=8 {
                for inverted in [true, false] {
                    let mut picture = noise.clone();
                    for y in 0..h {
                        for x in 0..w {
                            let distance = x.min(w - x - 1).min(y.min(h - y - 1));
                            let p = (height - h + y) * width + width - w + x;
                            picture.data[p] = (picture.data[p] & 127)
                                | (u8::from((distance == 1) ^ inverted) << 7);
                        }
                    }
                    assert!(!interference(&picture.plane()));
                }
            }
        }
    }
}
