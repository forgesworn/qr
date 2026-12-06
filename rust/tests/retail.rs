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
