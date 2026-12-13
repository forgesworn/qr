//! Decode GS1 EAN/UPC from strided greyscale camera frames.

const LEFT: [[usize; 4]; 10] = [
    [3, 2, 1, 1],
    [2, 2, 2, 1],
    [2, 1, 2, 2],
    [1, 4, 1, 1],
    [1, 1, 3, 2],
    [1, 2, 3, 1],
    [1, 1, 1, 4],
    [1, 3, 1, 2],
    [1, 2, 1, 3],
    [3, 1, 1, 2],
];
const EAN13_PARITY: [u8; 10] = [0, 11, 13, 14, 19, 25, 28, 21, 22, 26];
const UPCE_PARITY: [u8; 10] = [56, 52, 50, 49, 44, 38, 35, 42, 41, 37];

/// The narrow-bar symbology that encoded the reading.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    Ean13,
    Ean8,
    UpcA,
    UpcE,
}

/// The displayed digits and their symbology.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reading {
    ascii: [u8; 13],
    len: u8,
    /// A zero-leading EAN-13 symbol is represented as UPC-A.
    pub format: Format,
}

impl Reading {
    /// The displayed digits, including the check digit and any leading zeros.
    pub fn digits(&self) -> &str {
        std::str::from_utf8(&self.ascii[..usize::from(self.len)]).expect("ASCII digits")
    }

    /// Writes a zero-padded GTIN for catalogue lookup, expanding UPC-E first.
    pub fn gtin14(&self) -> [u8; 14] {
        let mut key = [b'0'; 14];
        if self.format == Format::UpcE {
            let expanded =
                expand_upce(&self.ascii[..8].try_into().expect("UPC-E has eight digits"));
            key[2..].copy_from_slice(&expanded);
        } else {
            let start = 14 - usize::from(self.len);
            key[start..].copy_from_slice(self.digits().as_bytes());
        }
        key
    }
}

const fn packed(pattern: [usize; 4]) -> usize {
    ((pattern[0] - 1) << 6) | ((pattern[1] - 1) << 4) | ((pattern[2] - 1) << 2) | (pattern[3] - 1)
}

const fn digit_patterns() -> [u8; 256] {
    let mut table = [u8::MAX; 256];
    let mut digit = 0;
    while digit < LEFT.len() {
        let [a, b, c, d] = LEFT[digit];
        table[packed([a, b, c, d])] = digit as u8;
        table[packed([d, c, b, a])] = digit as u8 + 10;
        digit += 1;
    }
    table
}
const DIGIT_PATTERNS: [u8; 256] = digit_patterns();

fn digit(runs: &[usize], allow_reversed: bool) -> Option<u8> {
    let total: usize = runs.iter().sum();
    let mut units = [0; 4];
    let mut error = 0;
    for (entry, width) in units.iter_mut().zip(runs) {
        let observed = width * 7;
        let rounded = (observed + total / 2) / total;
        if !(1..=4).contains(&rounded) {
            return closest_digit(runs, total, allow_reversed);
        }
        error += observed.abs_diff(rounded * total);
        *entry = rounded;
    }
    let value = DIGIT_PATTERNS[packed(units)];
    if error <= total && value < if allow_reversed { 20 } else { 10 } {
        return Some(value);
    }
    closest_digit(runs, total, allow_reversed)
}

fn closest_digit(runs: &[usize], total: usize, allow_reversed: bool) -> Option<u8> {
    let expected = [runs[0] * 7, runs[1] * 7, runs[2] * 7, runs[3] * 7];
    let mut best = total * 2;
    let mut digit = None;
    for value in 0..if allow_reversed { 20 } else { 10 } {
        let [a, b, c, d] = LEFT[value % 10];
        let pattern = if value < 10 {
            [a, b, c, d]
        } else {
            [d, c, b, a]
        };
        let differences = std::array::from_fn::<_, 4, _>(|index| {
            expected[index].abs_diff(pattern[index] * total)
        });
        let error = differences.iter().sum();
        if error < best && differences.iter().all(|&width| width * 5 <= total * 4) {
            best = error;
            digit = Some(value as u8);
        } else if error == best {
            digit = None;
        }
    }
    digit
}

fn guard(runs: &[usize], unit3: usize) -> bool {
    runs.iter()
        .all(|width| width * 6 >= unit3 && width * 6 <= unit3 * 3)
}

fn matches_checksum(ascii: &[u8]) -> bool {
    let sum: u16 = ascii
        .iter()
        .rev()
        .enumerate()
        .map(|(offset, char)| {
            let value = u16::from(char - b'0');
            if offset % 2 == 0 {
                value
            } else {
                value * 3
            }
        })
        .sum();
    sum % 10 == 0
}

fn expand_upce(ascii: &[u8; 8]) -> [u8; 12] {
    let [system, a, b, c, d, e, f, check] = *ascii;
    match f {
        b'0'..=b'2' => [system, a, b, f, b'0', b'0', b'0', b'0', c, d, e, check],
        b'3' => [system, a, b, c, b'0', b'0', b'0', b'0', b'0', d, e, check],
        b'4' => [system, a, b, c, d, b'0', b'0', b'0', b'0', b'0', e, check],
        _ => [system, a, b, c, d, e, b'0', b'0', b'0', b'0', f, check],
    }
}

fn standard(runs: &[usize], half: usize, unit3: usize) -> Option<Reading> {
    let centre = 3 + half * 4;
    if !guard(&runs[centre..centre + 5], unit3) || !guard(&runs[runs.len() - 3..], unit3) {
        return None;
    }
    let mut ascii = [b'0'; 13];
    let mut parity = 0;
    for (index, group) in runs[3..centre].chunks_exact(4).enumerate() {
        let value = digit(group, half == 6)?;
        ascii[1 + index] += value % 10;
        parity = (parity << 1) | u8::from(value >= 10);
    }
    for (index, group) in runs[centre + 5..runs.len() - 3].chunks_exact(4).enumerate() {
        ascii[1 + half + index] += digit(group, false)?;
    }
    let (start, len, format) = if half == 4 {
        (1, 8, Format::Ean8)
    } else {
        let leading = EAN13_PARITY.iter().position(|&pattern| pattern == parity)?;
        ascii[0] += leading as u8;
        if leading == 0 {
            (1, 12, Format::UpcA)
        } else {
            (0, 13, Format::Ean13)
        }
    };
    if !matches_checksum(&ascii[start..start + len]) {
        return None;
    }
    ascii.copy_within(start..start + len, 0);
    Some(Reading {
        ascii,
        len: len as u8,
        format,
    })
}

fn upce(runs: &[usize], unit3: usize) -> Option<Reading> {
    if !guard(&runs[27..], unit3) {
        return None;
    }
    let mut ascii = [b'0'; 13];
    let mut parity = 0;
    for (index, group) in runs[3..27].chunks_exact(4).enumerate() {
        let value = digit(group, true)?;
        ascii[index + 1] += value % 10;
        parity = (parity << 1) | u8::from(value >= 10);
    }
    // US and Canadian UPC-E systems 0 and 1 use complementary parity.
    if parity.count_ones() != 3 {
        return None;
    }
    let (system, pattern) = if UPCE_PARITY.contains(&parity) {
        (0, parity)
    } else {
        (1, parity ^ 63)
    };
    let check = UPCE_PARITY.iter().position(|&entry| entry == pattern)?;
    ascii[0] += system;
    ascii[7] += check as u8;
    let digits = ascii[..8].try_into().ok()?;
    matches_checksum(&expand_upce(&digits)).then_some(Reading {
        ascii,
        len: 8,
        format: Format::UpcE,
    })
}

fn row_reading(runs: &[usize], first_dark: bool) -> Option<Reading> {
    let first_bar = if first_dark { 2 } else { 1 };
    for start in (first_bar..runs.len().saturating_sub(33)).step_by(2) {
        let unit3 = runs[start..start + 3].iter().sum::<usize>();
        if runs[start - 1] * 3 < unit3 * 4 || !guard(&runs[start..start + 3], unit3) {
            continue;
        }
        for (length, modules) in [(59, 95), (43, 67), (33, 51)] {
            let end = start + length;
            if end >= runs.len() || runs[end] * 3 < unit3 * 4 {
                continue;
            }
            let symbol = &runs[start..end];
            let scale = unit3 * modules;
            let observed = symbol.iter().sum::<usize>() * 3;
            if observed * 4 < scale * 3 || observed * 3 > scale * 4 {
                continue;
            }
            let reading = match length {
                59 => standard(symbol, 6, unit3),
                43 => standard(symbol, 4, unit3),
                _ => upce(symbol, unit3),
            };
            if reading.is_some() {
                return reading;
            }
        }
    }
    None
}

fn scan(line: &[u8], runs: &mut Vec<usize>, pass: Pass) -> Option<Reading> {
    let mut low = line.iter().copied().min()?;
    let mut high = line.iter().copied().max()?;
    if high - low < 24 {
        return None;
    }
    if pass != Pass::Quick {
        let mut histogram = [0usize; 32];
        for &pixel in line.iter().step_by(2) {
            histogram[usize::from(pixel / 8)] += 1;
        }
        let minimum = line.len() / 32;
        let stable = |descending| {
            let mut cumulative = 0;
            (0..32)
                .map(|bin| if descending { 31 - bin } else { bin })
                .find(|&bin| {
                    cumulative += histogram[bin];
                    cumulative > minimum
                })
        };
        low = stable(false)? as u8 * 8 + 4;
        high = stable(true)? as u8 * 8 + 4;
    }
    let low = i16::from(low);
    let high = i16::from(high);
    let mid = (low + high) / 2;
    if pass != Pass::Adaptive {
        return at_threshold(line, runs, mid, pass == Pass::Sharp);
    }
    // Glare and uneven shade can shift either side of the midpoint.
    // Ask the unsharpened line too when dark bars spread into light gaps.
    let eighth = (high - low) / 8;
    at_threshold(line, runs, mid - eighth, true)
        .or_else(|| at_threshold(line, runs, mid + eighth, true))
        .or_else(|| at_threshold(line, runs, high - eighth, false))
}

fn at_threshold(
    line: &[u8],
    runs: &mut Vec<usize>,
    threshold: i16,
    sharpen: bool,
) -> Option<Reading> {
    let first_dark = i16::from(line[0]) <= threshold;
    let mut dark = first_dark;
    let mut start = 0;
    runs.clear();
    for (index, &pixel) in line.iter().enumerate().skip(1) {
        let mut value = i16::from(pixel);
        if sharpen && index + 1 < line.len() {
            value = 2 * value - (i16::from(line[index - 1]) + i16::from(line[index + 1])) / 2;
        }
        let next = value <= threshold;
        if next != dark {
            runs.push(index - start);
            start = index;
            dark = next;
        }
    }
    runs.push(line.len() - start);
    row_reading(runs, first_dark).or_else(|| {
        runs.reverse();
        row_reading(runs, dark)
    })
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Pass {
    Quick,
    Sharp,
    Adaptive,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Line {
    vertical: bool,
    slope: isize,
    position: usize,
}

#[derive(Clone, Copy)]
struct Scan {
    line: Line,
    pass: Pass,
}

struct Frame<'a> {
    pixels: &'a [u8],
    width: usize,
    height: usize,
    stride: usize,
}

impl Frame<'_> {
    fn dimensions(&self, vertical: bool) -> (usize, usize) {
        if vertical {
            (self.height, self.width)
        } else {
            (self.width, self.height)
        }
    }

    fn sample<'a>(&'a self, line: Line, buffer: &'a mut Vec<u8>) -> &'a [u8] {
        let Line {
            vertical,
            slope,
            position,
        } = line;
        let (length, cross) = self.dimensions(vertical);
        if slope == 0 && !vertical {
            let start = position * self.stride;
            return &self.pixels[start..start + length];
        }
        buffer.clear();
        if slope == 0 {
            buffer.extend(
                self.pixels[position..]
                    .iter()
                    .step_by(self.stride)
                    .take(length),
            );
        } else {
            let centre = (length / 2) as isize;
            for along in 0..length {
                let across = position as isize + slope * (along as isize - centre) / 3;
                if (0..cross as isize).contains(&across) {
                    let across = across as usize;
                    buffer.push(if vertical {
                        self.pixels[along * self.stride + across]
                    } else {
                        self.pixels[across * self.stride + along]
                    });
                }
            }
        }
        buffer
    }
}

/// A retail camera session. It reuses scan storage and checks the last two
/// successful lines against fresh pixels before falling back to the full search.
#[derive(Default)]
pub struct Scanner {
    buffer: Vec<u8>,
    runs: Vec<usize>,
    seen: Vec<(Reading, Scan)>,
    retries: Vec<Line>,
    tracked: Option<(usize, usize, [Scan; 2])>,
}

const OFFSETS: [usize; 11] = [25, 26, 24, 20, 30, 15, 35, 10, 40, 5, 45];

impl Scanner {
    /// Forget the previous lines and release all scratch storage.
    pub fn reset(&mut self) {
        *self = Self::default();
    }

    fn read(&mut self, frame: &Frame<'_>, plan: Scan) -> Option<Reading> {
        let row = frame.sample(plan.line, &mut self.buffer);
        self.runs.clear();
        let reading = scan(row, &mut self.runs, plan.pass);
        if plan.pass == Pass::Sharp
            && reading.is_none()
            && self.runs.len() >= 30
            && self.runs.len() <= row.len() / 4
        {
            self.retries.push(plan.line);
        }
        let reading = reading?;
        if let Some(&(_, previous)) = self.seen.iter().find(|(r, _)| *r == reading) {
            // Retrying a line at another threshold is never a second sighting.
            if previous.line != plan.line {
                self.tracked = Some((frame.width, frame.height, [previous, plan]));
                return Some(reading);
            }
        } else {
            self.seen.push((reading, plan));
        }
        None
    }

    /// Read a fresh strided greyscale frame. Only line positions and scan
    /// settings carry over. The stride can change between frames.
    pub fn decode(
        &mut self,
        pixels: &[u8],
        width: usize,
        height: usize,
        stride: usize,
    ) -> Option<Reading> {
        let tracked = self.tracked.take();
        self.seen.clear();
        self.retries.clear();
        if width < 2
            || height < 2
            || width.max(height) < 59
            || stride < width
            || stride.checked_mul(height - 1)?.checked_add(width)? > pixels.len()
        {
            return None;
        }
        let frame = Frame {
            pixels,
            width,
            height,
            stride,
        };
        if let Some((w, h, plans)) = tracked {
            if (w, h) == (width, height) {
                for plan in plans {
                    if let Some(result) = self.read(&frame, plan) {
                        self.seen.clear();
                        self.retries.clear();
                        return Some(result);
                    }
                }
                self.seen.clear();
                self.retries.clear();
            }
        }
        // An exact constant plane cannot contain bars. Test whole rows, never
        // padding. On a normal camera image the first few bytes usually differ.
        if pixels[0] == pixels[width - 1]
            && pixels[0] == pixels[width / 2]
            && (1..=7).all(|i| pixels[(height / 2) * stride + i * (width - 1) / 8] == pixels[0])
            && (1..=7).all(|i| pixels[(i * (height - 1) / 8) * stride + width / 2] == pixels[0])
        {
            let block = [pixels[0]; 32];
            let uniform = |row: &[u8]| {
                let mut blocks = row.chunks_exact(32);
                blocks.all(|chunk| chunk == block)
                    && blocks.remainder().iter().all(|&p| p == block[0])
            };
            if stride == width {
                if uniform(&pixels[..width * height]) {
                    return None;
                }
            } else if (0..height).all(|y| uniform(&pixels[y * stride..y * stride + width])) {
                return None;
            }
        }
        let result = self.search(&frame);
        self.seen.clear();
        self.retries.clear();
        result
    }

    fn search(&mut self, frame: &Frame<'_>) -> Option<Reading> {
        for (vertical, slope) in [
            (false, 0),
            (true, 0),
            (false, -1),
            (false, 1),
            (true, -1),
            (true, 1),
        ] {
            let (length, cross) = frame.dimensions(vertical);
            if length < 59 {
                continue;
            }
            let offsets = if slope == 0 {
                &OFFSETS[..]
            } else {
                &OFFSETS[..5]
            };
            for (index, offset) in offsets.iter().enumerate() {
                let position = offset * (cross - 1) / 50;
                if offsets[..index]
                    .iter()
                    .any(|entry| entry * (cross - 1) / 50 == position)
                {
                    continue;
                }
                let line = Line {
                    vertical,
                    slope,
                    position,
                };
                if let Some(reading) = self.read(
                    frame,
                    Scan {
                        line,
                        pass: Pass::Quick,
                    },
                ) {
                    return Some(reading);
                }
            }
        }
        for vertical in [false, true] {
            let (length, cross) = frame.dimensions(vertical);
            if length < 59 {
                continue;
            }
            let step = (cross / 80).max(1);
            for position in (step / 2..cross).step_by(step) {
                if OFFSETS
                    .iter()
                    .any(|offset| offset * (cross - 1) / 50 == position)
                {
                    continue;
                }
                let line = Line {
                    vertical,
                    slope: 0,
                    position,
                };
                if let Some(reading) = self.read(
                    frame,
                    Scan {
                        line,
                        pass: Pass::Sharp,
                    },
                ) {
                    return Some(reading);
                }
            }
        }
        // A long barcode near 45 degrees can extend past both shallow scans.
        if frame.width.min(frame.height) >= 59 {
            for slope in [-3, 3] {
                for offset in &OFFSETS[..5] {
                    let line = Line {
                        vertical: false,
                        slope,
                        position: offset * (frame.height - 1) / 50,
                    };
                    if let Some(reading) = self.read(
                        frame,
                        Scan {
                            line,
                            pass: Pass::Quick,
                        },
                    ) {
                        return Some(reading);
                    }
                }
            }
        }
        for i in 0..self.retries.len() {
            let line = self.retries[i];
            if let Some(reading) = self.read(
                frame,
                Scan {
                    line,
                    pass: Pass::Adaptive,
                },
            ) {
                return Some(reading);
            }
            // A narrow label may fall between widely spaced probes.
            if self.seen.iter().any(|(_, plan)| plan.line == line) {
                let (_, cross) = frame.dimensions(line.vertical);
                for position in [line.position.saturating_sub(2), line.position + 2] {
                    if position >= cross || position == line.position {
                        continue;
                    }
                    let nearby = Line { position, ..line };
                    if let Some(reading) = self.read(
                        frame,
                        Scan {
                            line: nearby,
                            pass: Pass::Adaptive,
                        },
                    ) {
                        return Some(reading);
                    }
                }
            }
        }
        None
    }
}

/// Read a GTIN from an 8-bit luminance frame with a byte stride. The image
/// can start at a crop within a larger buffer. Two distinct lines must agree.
/// For consecutive frames use [Scanner] to reuse storage.
pub fn decode(pixels: &[u8], width: usize, height: usize, stride: usize) -> Option<Reading> {
    Scanner::default().decode(pixels, width, height, stride)
}
