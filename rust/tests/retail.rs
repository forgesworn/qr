use forgesworn_qr::retail::{decode, Format};

const EAN13: &str = "10101100010011011011001100110010100111001100101010100111010000101110010111001011100101100110101";
const EAN8: &str = "1010001011011000100100110001101010101110010111001011100101101100101";
const UPC_A: &str = "10100011010011001001001101111010100011011000101010111001011100101110010111001010011101001000101";
const UPC_E: &str = "101011001100100110100001010001101100010111001010101";
const UPC_E_SYSTEM_1: &str = "101001100100110110100001010001101100010111001010101";

fn image(modules: &str) -> (Vec<u8>, usize, usize, usize) {
    let width = (modules.len() + 20) * 3;
    let height = 60;
    let stride = width + 14;
    let mut image = vec![236; (height - 1) * stride + width];
    for y in 8..height - 8 {
        for (index, module) in modules.bytes().enumerate() {
            if module == b'1' {
                let left = y * stride + (index + 10) * 3;
                image[left..left + 3].fill(23);
            }
        }
    }
    (image, width, height, stride)
}

#[test]
fn reads_each_format_and_preserves_the_catalogue_key() {
    for (modules, format, digits, gtin) in [
        (EAN13, Format::Ean13, "9521101530001", b"09521101530001"),
        (EAN8, Format::Ean8, "95200002", b"00000095200002"),
        (UPC_A, Format::UpcA, "012345000058", b"00012345000058"),
        (UPC_E, Format::UpcE, "01234558", b"00012345000058"),
        (UPC_E_SYSTEM_1, Format::UpcE, "11234555", b"00112345000055"),
    ] {
        let (pixels, width, height, stride) = image(modules);
        let result = decode(&pixels, width, height, stride).expect(digits);
        assert_eq!(result.format, format);
        assert_eq!(result.digits(), digits);
        assert_eq!(&result.gtin14(), gtin);
    }
}

#[test]
fn reads_a_rotated_symbol_in_reverse() {
    let (pixels, width, height, stride) = image(EAN13);
    let mut rotated = vec![0; width * height];
    for y in 0..height {
        for x in 0..width {
            rotated[(width - 1 - x) * height + y] = pixels[y * stride + x];
        }
    }
    assert_eq!(
        decode(&rotated, height, width, height).unwrap().digits(),
        "9521101530001"
    );
}

#[test]
fn rejects_a_bad_checksum_and_truncated_geometry() {
    let bad = format!("{}1000010101", &EAN8[..EAN8.len() - 10]);
    let (pixels, width, height, stride) = image(&bad);
    assert!(decode(&pixels, width, height, stride).is_none());

    let (pixels, width, height, stride) = image(EAN8);
    assert!(decode(&pixels[..pixels.len() - 1], width, height, stride).is_none());
    assert!(decode(&pixels, width, height, usize::MAX).is_none());
}

fn tilted(modules: &str, degrees: f64, pitch: f64, phase: f64) -> Vec<u8> {
    let (s, c) = degrees.to_radians().sin_cos();
    let mut pixels = vec![228; 640 * 480];
    for y in 0..480 {
        for x in 0..640 {
            let (u, v) = (x as f64 - 320.0, y as f64 - 240.0);
            let t = (u * c - v * s) / pitch + modules.len() as f64 / 2.0 + phase;
            if (u * s + v * c).abs() < 60.0
                && t >= 0.0
                && modules.as_bytes().get(t as usize) == Some(&b'1')
            {
                pixels[y * 640 + x] = 37;
            }
        }
    }
    pixels
}

#[test]
fn reads_long_symbols_on_both_diagonals() {
    for degrees in [-50, -45, -40, 40, 45, 50] {
        for (bars, digits) in [(EAN13, "9521101530001"), (UPC_A, "012345000058")] {
            let frame = tilted(bars, degrees as f64, 3.3, 0.33);
            assert_eq!(
                decode(&frame, 640, 480, 640).as_ref().map(|r| r.digits()),
                Some(digits),
                "{degrees}"
            );
        }
    }
}

#[test]
fn scanner_follows_new_products_and_rejects_a_single_line() {
    use forgesworn_qr::retail::Scanner;
    let mut scanner = Scanner::default();
    let (mut first, w, h, s) = image(EAN13);
    let (second, _, _, _) = image(UPC_A);
    assert_eq!(scanner.decode(&first, w, h, s), decode(&first, w, h, s));
    let tight = second
        .chunks(s)
        .flat_map(|row| row[..w].iter().copied())
        .collect::<Vec<_>>();
    assert_eq!(
        scanner.decode(&tight, w, h, w).unwrap().digits(),
        "012345000058"
    );
    for row in 0..h {
        if row != (h - 1) / 2 {
            first[row * s..row * s + w].fill(236);
        }
    }
    assert!(scanner.decode(&first, w, h, s).is_none());
    assert!(scanner.decode(&first, w, h, s).is_none());
    assert_eq!(
        scanner.decode(&second, w, h, s).unwrap().digits(),
        "012345000058"
    );
    assert!(scanner.decode(&second[..w], w, h, s).is_none());
    let diagonal = tilted(EAN13, 45.0, 3.3, 0.);
    for _ in 0..2 {
        assert_eq!(
            scanner.decode(&diagonal, 640, 480, 640).unwrap().digits(),
            "9521101530001"
        );
    }
    let moved = tilted(UPC_A, 0., 3.0, 0.);
    assert_eq!(
        scanner.decode(&moved, 640, 480, 640).unwrap().digits(),
        "012345000058"
    );
    scanner.reset();
    assert!(scanner
        .decode(&vec![220; 640 * 480], 640, 480, 640)
        .is_none());
}

#[test]
fn cannot_confirm_one_row_by_changing_thresholds() {
    let (mut pixels, w, h, s) = image(EAN13);
    // Keep a single row from the wider scan.
    for y in 0..h {
        if y != 22 {
            pixels[y * s..y * s + w].fill(236);
        }
    }
    assert!(decode(&pixels, w, h, s).is_none());
    let mut padded = vec![0; h * s];
    for row in padded.chunks_exact_mut(s) {
        row[..w].fill(231);
    }
    assert!(decode(&padded, w, h, s).is_none());
}

#[test]
#[ignore = "angle sweep for release builds"]
fn reads_five_formats_at_every_five_degrees() {
    for degrees in (-90..=90).step_by(5) {
        for (bars, digits) in [
            (EAN13, "9521101530001"),
            (EAN8, "95200002"),
            (UPC_A, "012345000058"),
            (UPC_E, "01234558"),
            (UPC_E_SYSTEM_1, "11234555"),
        ] {
            for pitch in [3.0, 3.3] {
                for phase in [-0.33, 0., 0.33] {
                    let frame = tilted(bars, degrees as f64, pitch, phase);
                    assert_eq!(
                        decode(&frame, 640, 480, 640).as_ref().map(|r| r.digits()),
                        Some(digits),
                        "{degrees} degrees, pitch {pitch}, phase {phase}"
                    );
                }
            }
        }
    }
}
