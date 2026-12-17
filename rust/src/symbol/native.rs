//! Optional native text support. scripts/native-text.mjs derives little-endian
//! BMP entries from the shared character fixtures and Shift_JIS extension rows.
const SJIS: &[u8; 50 * 192 * 2] = include_bytes!("sjis.bin");
const HANZI: &[u8; 8192 * 2] = include_bytes!("hanzi.bin");
const SINGLE: &[u8; 17 * 128 * 2] = include_bytes!("single.bin");

fn lookup(table: &[u8], i: usize) -> char {
    let cp = u16::from_le_bytes([table[2 * i], table[2 * i + 1]]);
    char::from_u32(cp as u32).unwrap_or(char::REPLACEMENT_CHARACTER)
}

fn lead(b: u8) -> bool {
    matches!(b, 0x81..=0x9f | 0xe0..=0xfc)
}

fn trail(b: u8) -> bool {
    matches!(b, 0x40..=0x7e | 0x80..=0xfc)
}

fn pair(high: u8, low: u8) -> char {
    if !trail(low) {
        return char::REPLACEMENT_CHARACTER;
    }
    let row = match high {
        0x81..=0x9f => high - 0x81,
        0xe0..=0xef => high - 0xe0 + 31,
        0xf0..=0xf9 => {
            let offset = (high - 0xf0) as u32 * 188 + (low - 0x40) as u32 - u32::from(low > 0x7f);
            return char::from_u32(0xe000 + offset).unwrap();
        }
        0xfa..=0xfc => high - 0xfa + 47,
        _ => return char::REPLACEMENT_CHARACTER,
    };
    lookup(SJIS, row as usize * 192 + (low - 0x40) as usize)
}

/// With no ECI, require a strong run and reject any invalid or unmapped pair.
/// Explicit ECI 20 instead replaces each malformed sequence and keeps reading.
fn shift_jis(mut data: &[u8], explicit: bool) -> Option<String> {
    let mut out = String::new();
    let (mut kana, mut pairs, mut strong) = (0, 0, false);
    while let Some((&b, rest)) = data.split_first() {
        data = rest;
        let c = match b {
            0..=127 => {
                kana = 0;
                pairs = 0;
                b as char
            }
            0xa1..=0xdf => {
                pairs = 0;
                kana += 1;
                strong |= kana >= 3;
                char::from_u32(0xff61 + (b - 0xa1) as u32).unwrap()
            }
            _ if lead(b) && (explicit || b <= 0xef) && data.first().is_some_and(|&x| trail(x)) => {
                let c = pair(b, data[0]);
                data = &data[1..];
                kana = 0;
                pairs += 1;
                strong |= pairs >= 3 || b <= 0x9f;
                c
            }
            _ => char::REPLACEMENT_CHARACTER,
        };
        if !explicit && c == char::REPLACEMENT_CHARACTER {
            return None;
        }
        out.push(c);
    }
    (explicit || strong).then_some(out)
}

fn eci(number: u32, bytes: &[u8]) -> Option<String> {
    let row = match number {
        4..=13 => number - 4,
        15..=18 => number - 5,
        21 | 22 => number - 7,
        24 => 16,
        20 => return shift_jis(bytes, true),
        25 | 33 => {
            let (pairs, tail) = bytes.as_chunks::<2>();
            let units = pairs.iter().map(|&p| {
                if number == 25 {
                    u16::from_be_bytes(p)
                } else {
                    u16::from_le_bytes(p)
                }
            });
            let mut text: String = char::decode_utf16(units)
                .map(|c| c.unwrap_or(char::REPLACEMENT_CHARACTER))
                .collect();
            if !tail.is_empty() {
                text.push(char::REPLACEMENT_CHARACTER);
            }
            return Some(text);
        }
        _ => return None,
    };
    Some(
        bytes
            .iter()
            .map(|&b| {
                if b < 128 {
                    b as char
                } else {
                    lookup(SINGLE, row as usize * 128 + (b - 128) as usize)
                }
            })
            .collect(),
    )
}

pub(super) fn text(kind: u32, value: u32, bytes: &[u8]) -> Option<String> {
    let [.., high, low] = value.to_be_bytes();
    match kind {
        0 => eci(value, bytes),
        1 => Some(pair(high, low).to_string()),
        // The caller already validated the GB2312 lead, trail and edition.
        2 => {
            let row = high - if high < 0xb0 { 0xa1 } else { 0xa6 };
            let c = lookup(HANZI, row as usize * 96 + (low - 0xa1) as usize);
            (c != '\0').then(|| c.to_string())
        }
        3 => shift_jis(bytes, false),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strict_guess_and_explicit_sjis() {
        assert_eq!(shift_jis(b"\x82\xa0", false).as_deref(), Some("あ"));
        assert_eq!(shift_jis(b"\xa1\xa1\xa1", false).as_deref(), Some("｡｡｡"));
        assert_eq!(shift_jis(b"\xa1\xa1", false), None);
        assert_eq!(shift_jis(b"\x82\xa0\x81", false), None);
        assert_eq!(shift_jis(b"\xf0\x40", false), None);
        assert_eq!(eci(20, b"\xf0\x40\x81!\x82").unwrap(), "\u{e000}�!�");
        assert_eq!(eci(29, b"\xd6\xd0"), None);
        assert_eq!(eci(25, b"\xfe\xff\x00A\x00").unwrap(), "\u{feff}A�");
    }
}
