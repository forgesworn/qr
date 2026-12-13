//! Pixel operations for src/video.ts. Built separately from the full Rust
//! decoder. The caller owns the entire workspace, including temporary rows.
#![no_std]
#![cfg(target_arch = "wasm32")]

use core::ptr::{read_unaligned as read, write_unaligned as write};

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

// The output is one quarter the size of the input. From row two
// onwards even the previous RGBA row is still intact for comparison.
unsafe fn luminance(p: *mut u8, w: usize, h: usize) {
    for y in 0..h {
        let mut i = y * w;
        let end = i + w;
        if y >= 2 {
            let a = p.add(i * 4);
            let b = p.add((i - w) * 4);
            if equal(a, b, w * 4, 0) {
                core::ptr::copy_nonoverlapping(p.add(i - w), p.add(i), w);
                continue;
            }
        }
        // Opaque pairs need no alpha blending. Each 32-bit lane holds
        // at most 255 * 256, so the colour sums cannot carry across.
        // At the first translucent pair finish this row one pixel at a time.
        while i + 2 <= end {
            let v = read(p.add(i * 4).cast::<u64>());
            let alpha = 0xff00_0000_ff00_0000u64;
            if v & alpha != alpha {
                break;
            }
            let bits = 0x0000_00ff_0000_00ffu64;
            let grey = (v & bits) * 77 + ((v >> 8) & bits) * 150 + ((v >> 16) & bits) * 29;
            *p.add(i) = (grey >> 8) as u8;
            *p.add(i + 1) = (grey >> 40) as u8;
            i += 2;
        }
        while i < end {
            let v = read(p.cast::<u32>().add(i));
            let grey = ((v & 255) * 77 + ((v >> 8) & 255) * 150 + ((v >> 16) & 255) * 29) >> 8;
            let a = v >> 24;
            *p.add(i) = if a == 255 {
                grey as u8
            } else {
                ((grey * a + 255 * (255 - a)) / 255) as u8
            };
            i += 1;
        }
    }
}

// Sample an odd stride and choose the split with maximum between-class
// variance. Use a single level only when there is a gap between the classes.
// The odd stride limits aliasing with common power-of-two row lengths.
unsafe fn contrast(p: *const u8, w: usize, h: usize) -> Option<(f64, bool, i32)> {
    let n = w * h;
    let mut hist = [0; 256];
    let mut samples = 0;
    let mut sum = 0;
    let mut changes = 0;
    let mut i = 0;
    while i < n {
        let v = *p.add(i) as usize;
        if i != 0 && ((*p.add(i - 1) as usize) ^ v) & 128 != 0 {
            changes += 1;
        }
        hist[v] += 1;
        sum += v;
        samples += 1;
        i += (n / 6144) | 1;
    }
    let mut max = 0.;
    let mut cutoff = 0.;
    let mut radius = 0.;
    let mut result = 0;
    let (mut num, mut mass) = (0, 0);
    for (i, &k) in hist.iter().enumerate() {
        if k == 0 {
            continue;
        }
        num += k;
        mass += i * k;
        if num == samples {
            break;
        }
        let lo = mass as f64 / num as f64;
        let hi = (sum - mass) as f64 / (samples - num) as f64;
        let diff = hi - lo;
        let v = diff * diff * (num * (samples - num)) as f64;
        if v > max {
            max = v;
            cutoff = (hi + lo) * 0.5;
            radius = diff * 0.2;
            result = (num * 2 > samples) as i32
        }
    }
    if max == 0. {
        // Check every pixel. A constant sample can miss a small symbol.
        if equal(p, p.add(1), n - 1, 0) {
            return None;
        }
        // Extremely long, narrow frames have no local thresholds.
        if w < 40 || h < 40 {
            cutoff = 127.5;
        }
    }
    let mut gap = 0;
    for (i, k) in hist.iter().enumerate() {
        if (i as f64 - cutoff).abs() < radius {
            gap += k
        }
    }
    let global = max != 0. && (gap as f64) < 0.06 * samples as f64;
    // Highly variable frames can contain a small symbol. Keep a frame
    // with locally structured patches or even one tiny finder ring.
    if changes * 8 > samples * 3 && gap * 10 > samples && h >= 128 && w >= 128 {
        if static_only(p, w, h) {
            return None;
        }
        result |= 4;
    }
    Some((cutoff, global, result))
}

unsafe fn static_only(p: *const u8, w: usize, h: usize) -> bool {
    // Compare high bits with left and upper neighbours in overlapping
    // 16 by 16 windows. Random noise averages 256 changes out of 512.
    const HIGH: u64 = 0x8080808080808080;
    let word = |i: usize| read(p.add(i).cast::<u64>());
    for y in (1..h).step_by(8) {
        for x in (1..w).step_by(8) {
            let top = y.min(h - 16) * w + x.min(w - 16);
            let mut count = 0;
            for r in 0..16 {
                for dx in [0, 8] {
                    let i = top + r * w + dx;
                    let v = word(i);
                    count += ((v ^ word(i - w)) & HIGH).count_ones()
                        + ((v ^ word(i - 1)) & HIGH).count_ones();
                }
            }
            if !(196..=316).contains(&count) {
                return false;
            }
        }
    }
    // One-pixel modules have nearly as many transitions as static.
    // Pack a seven-by-seven finder into the high bits of seven bytes,
    // transposing the rows into bit positions. Check both polarities.
    for y in 0..=h - 7 {
        for x in 0..=w - 7 {
            let i = y * w + x;
            let row = |r: usize| word(i + r * w) & HIGH;
            // Back the last load up one byte so it fits even at the bottom right.
            let last = word(i + 6 * w - 1) >> 8;
            let patch = row(0)
                | (row(1) >> 1)
                | (row(2) >> 2)
                | (row(3) >> 3)
                | (row(4) >> 4)
                | (row(5) >> 5)
                | ((last & HIGH) >> 6);
            let errors = ((patch ^ 0xfe_82_ba_ba_ba_82_fe) & 0xfe_fe_fe_fe_fe_fe_fe).count_ones();
            if errors <= 5 || errors >= 44 {
                return false;
            }
        }
    }
    true
}

/// Convert the packed image to greyscale and binary. Returns -1 on an
/// early rejection, otherwise bit 0 means inverted first and bit 1 means
/// that the frame has two separated luminance classes. Bit 2 requests
/// every available scan line for possible symbols in interference.
///
/// # Safety
/// The caller supplies positive dimensions, 1 or 4 channels, and a region
/// at p containing w*h*c initialised bytes. After conversion the first
/// 2*w*h bytes hold the two planes. The aligned t starts after those planes
/// and has room for two f64 values per rounded-up 8 by 8 tile. The initial
/// RGBA tail can overlap t. All of this must fit below 2 GiB in linear memory.
#[no_mangle]
pub unsafe extern "C" fn plane(p: *mut u8, w: usize, h: usize, c: usize, t: *mut f64) -> i32 {
    let n = w * h;
    if c == 4 {
        luminance(p, w, h)
    }
    let Some((cutoff, global, mut result)) = contrast(p, w, h) else {
        return -1;
    };
    let nx = (w + 7) >> 3;
    let ny = (h + 7) >> 3;
    let s = t.add(nx * ny);
    let b = p.add(n);
    if global || w < 40 || h < 40 {
        if global {
            result |= 2
        }
        for j in 0..nx * ny {
            *t.add(j) = cutoff;
        }
        let limit = cutoff as u8;
        let mut i = 0;
        while i + 8 <= n {
            threshold8(p.add(i), b.add(i), limit);
            i += 8;
        }
        while i < n {
            *b.add(i) = (*p.add(i) <= limit) as u8;
            i += 1;
        }
    } else {
        // Local thresholds follow binarise.ts, including the overlapping
        // edge tiles and the weighted neighbours of a low-contrast block.
        for y in 0..ny {
            for x in 0..nx {
                let top = (y * 8).min(h - 8) * w + (x * 8).min(w - 8);
                let (mut min, mut max, mut sum) = (255, 0, 0);
                for row in 0..8 {
                    let r = p.add(top + row * w);
                    for k in 0..8 {
                        let v = *r.add(k) as i32;
                        min = min.min(v);
                        max = max.max(v);
                        sum += v;
                    }
                }
                let mut level = sum as f64 / 64.;
                let i = y * nx + x;
                if max - min <= 24 {
                    level = min as f64 / 2.;
                    if x > 0 && y > 0 {
                        let around =
                            (*s.add(i - nx) + 2. * *s.add(i - 1) + *s.add(i - nx - 1)) * 0.25;
                        if (min as f64) < around {
                            level = around;
                        }
                    }
                }
                *s.add(i) = level;
            }
        }
        for y in 0..ny {
            for x in 0..nx {
                let start = (y.min(ny - 3).max(2) - 2) * nx + x.min(nx - 3).max(2) - 2;
                let mut sum = 0.;
                for row in 0..5 {
                    for k in 0..5 {
                        sum += *s.add(start + row * nx + k)
                    }
                }
                *t.add(y * nx + x) = sum / 25.;
                let top = (y * 8).min(h - 8) * w + (x * 8).min(w - 8);
                let th = (sum / 25.) as u8;
                for row in 0..8 {
                    let i = top + row * w;
                    threshold8(p.add(i), b.add(i), th);
                }
            }
        }
    }
    // Identical edge positions on every line cannot form finder rings.
    for y in 1..h {
        let r = b.add(y * w);
        if !equal(b, r, w, *b ^ *r) {
            return result;
        }
    }
    -1
}

// Subtract alternating pixels in four 16-bit lanes. The high
// byte of each result is 1 exactly when the pixel is <= limit.
unsafe fn threshold8(p: *const u8, b: *mut u8, limit: u8) {
    let ones = 0x0001_0001_0001_0001u64;
    let th = (limit as u64 + 256) * ones;
    let pixels = read(p.cast::<u64>());
    let a = th - (pixels & (ones * 255));
    let v = th - ((pixels >> 8) & (ones * 255));
    write(b.cast::<u64>(), ((a >> 8) & ones) | (v & (ones << 8)));
}

unsafe fn equal(a: *const u8, b: *const u8, n: usize, flip: u8) -> bool {
    let mut x = 0;
    while x + 8 <= n {
        if read(a.add(x).cast::<u64>()) ^ read(b.add(x).cast::<u64>())
            != u64::from_le_bytes([flip; 8])
        {
            return false;
        }
        x += 8;
    }
    while x < n {
        if *a.add(x) ^ *b.add(x) != flip {
            return false;
        }
        x += 1;
    }
    true
}

/// Return the x coordinates where the binary row changes colour.
///
/// # Safety
/// start points to w bytes containing only zeros and ones. out is a
/// separate writable region for at least w i32 values. w fits in i32.
#[no_mangle]
pub unsafe extern "C" fn edges(start: *const u8, w: usize, out: *mut i32) -> usize {
    let mut k = 0;
    let mut x = 1;
    while x + 8 <= w {
        let mut z = read(start.add(x - 1).cast::<u64>()) ^ read(start.add(x).cast::<u64>());
        while z != 0 {
            // Each changed byte contributes precisely one set bit.
            write(out.add(k), (x + z.trailing_zeros() as usize / 8) as i32);
            k += 1;
            z &= z - 1;
        }
        x += 8;
    }
    while x < w {
        if *start.add(x) != *start.add(x - 1) {
            write(out.add(k), x as i32);
            k += 1;
        }
        x += 1;
    }
    k
}
