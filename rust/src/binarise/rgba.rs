//! Exact RGBA to luma, including alpha on white. The RGB sum is at most
//! 65,280. The blend numerator is at most 65,025. For this range division
//! by 255 is exactly (t + (t >> 8)) >> 8, with t = numerator + 1.

#[inline]
pub(super) fn row(input: &[u8], out: &mut [u8]) {
    assert_eq!(input.len() / 4, out.len());
    #[cfg(all(target_arch = "aarch64", target_feature = "neon"))]
    // SAFETY: this arm64 build requires NEON.
    let done = unsafe { neon(input, out) };
    #[cfg(target_arch = "x86_64")]
    let done = if std::is_x86_feature_detected!("avx2") {
        // SAFETY: the CPU supports AVX2 and each output byte has four input bytes.
        unsafe { avx2(input, out) }
    } else {
        0
    };
    #[cfg(not(any(
        all(target_arch = "aarch64", target_feature = "neon"),
        target_arch = "x86_64"
    )))]
    let done = 0;
    for (p, o) in input[done * 4..].chunks_exact(4).zip(&mut out[done..]) {
        let a = p[3] as u16;
        let grey = (p[0] as u16 * 77 + p[1] as u16 * 150 + p[2] as u16 * 29) >> 8;
        *o = ((grey * a + 255 * (255 - a)) / 255) as u8;
    }
}

#[cfg(all(target_arch = "aarch64", target_feature = "neon"))]
#[inline]
#[target_feature(enable = "neon")]
unsafe fn neon(input: &[u8], out: &mut [u8]) -> usize {
    use std::arch::aarch64::*;
    let grey = |r, g, b| {
        let rg = vmlal_u8(vmull_u8(r, vdup_n_u8(77)), g, vdup_n_u8(150));
        vshrn_n_u16::<8>(vmlal_u8(rg, b, vdup_n_u8(29)))
    };
    let blend = |y, a| {
        let n = vmlal_u8(vmull_u8(y, a), vmvn_u8(a), vdup_n_u8(255));
        let t = vaddq_u16(n, vdupq_n_u16(1));
        vshrn_n_u16::<8>(vsraq_n_u16::<8>(t, t))
    };
    for (src, dst) in input
        .as_chunks::<64>()
        .0
        .iter()
        .zip(out.as_chunks_mut::<16>().0)
    {
        // SAFETY: complete, disjoint arrays of 64 and 16 bytes. Neither
        // instruction requires alignment. Partial rows use the scalar tail.
        let uint8x16x4_t(r, g, b, a) = unsafe { vld4q_u8(src.as_ptr()) };
        let mut lo = grey(vget_low_u8(r), vget_low_u8(g), vget_low_u8(b));
        let mut hi = grey(vget_high_u8(r), vget_high_u8(g), vget_high_u8(b));
        if vminvq_u8(a) != 255 {
            lo = blend(lo, vget_low_u8(a));
            hi = blend(hi, vget_high_u8(a));
        }
        unsafe { vst1q_u8(dst.as_mut_ptr(), vcombine_u8(lo, hi)) };
    }
    out.len() / 16 * 16
}

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2")]
unsafe fn avx2(input: &[u8], out: &mut [u8]) -> usize {
    use std::arch::x86_64::*;
    let mask = _mm256_set1_epi32(255);
    for (src, dst) in input
        .as_chunks::<32>()
        .0
        .iter()
        .zip(out.as_chunks_mut::<8>().0)
    {
        // SAFETY: 32 bytes in, 8 bytes out. Both operations allow unaligned addresses.
        let rgba = unsafe { _mm256_loadu_si256(src.as_ptr().cast()) };
        // Each dword holds [R, G, B, A] in memory order. Sum R and B
        // with one multiply-add, then add the weighted green channel.
        let rb = _mm256_and_si256(rgba, _mm256_set1_epi32(0x00ff00ff));
        let g = _mm256_and_si256(_mm256_srli_epi32::<8>(rgba), mask);
        let a = _mm256_srli_epi32::<24>(rgba);
        let sum = _mm256_add_epi32(
            _mm256_madd_epi16(rb, _mm256_set1_epi32((29 << 16) | 77)),
            _mm256_mullo_epi16(g, _mm256_set1_epi32(150)),
        );
        let grey = _mm256_srli_epi32::<8>(sum);
        let t = _mm256_add_epi16(
            _mm256_set1_epi32(65026),
            _mm256_mullo_epi16(_mm256_sub_epi16(grey, mask), a),
        );
        let y = _mm256_srli_epi16::<8>(_mm256_add_epi16(t, _mm256_srli_epi16::<8>(t)));
        let words = _mm_packus_epi32(_mm256_castsi256_si128(y), _mm256_extracti128_si256::<1>(y));
        unsafe { _mm_storel_epi64(dst.as_mut_ptr().cast(), _mm_packus_epi16(words, words)) };
    }
    out.len() / 8 * 8
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(src: &[u8]) {
        let mut result = vec![99; src.len() / 4 + 2];
        let n = result.len();
        row(src, &mut result[1..n - 1]);
        assert_eq!((result[0], result[n - 1]), (99, 99));
        for (p, &actual) in src.chunks_exact(4).zip(&result[1..]) {
            let grey = (p[0] as u32 * 77 + p[1] as u32 * 150 + p[2] as u32 * 29) >> 8;
            let a = p[3] as u32;
            assert_eq!(actual as u32, (grey * a + 255 * (255 - a)) / 255, "{p:?}");
        }
    }

    #[test]
    fn every_grey_alpha_combination_and_unaligned_colour_tails() {
        let all: Vec<_> = (0..=255u8)
            .flat_map(|y| (0..=255u8).map(move |a| [y, y, y, a]))
            .flatten()
            .collect();
        check(&all);
        let mut seed = 8201u32;
        let mut data: Vec<_> = (0..4 * 273 + 1)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                (seed >> 24) as u8
            })
            .collect();
        for width in 0..=273 {
            check(&data[1..1 + 4 * width]);
        }
        for p in data[1..].chunks_exact_mut(4) {
            p[3] = 255;
        }
        check(&data[1..]);
    }
}
