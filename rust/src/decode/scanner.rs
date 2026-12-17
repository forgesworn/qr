//! Bounded search scheduling for a live stream. No pixel sample ever
//! supplies evidence that a symbol is readable. Only this frame can do so.
use super::{prepare, search_plane, Inversion, Plane, Reading, Search};

const SIDE: usize = 16;
const SAMPLES: usize = SIDE * SIDE;
const INTERVAL: u8 = 8;

#[derive(Default, PartialEq)]
enum Recovery {
    #[default]
    Ready,
    Waiting,
    Following,
}

/// An independent, adaptive QR camera reader. Call once per fresh frame.
/// For a single picture use [super::decode] to get full recovery immediately.
#[derive(Default)]
pub struct Scanner {
    scratch: Vec<u8>,
    stream: Option<(usize, usize, Inversion)>,
    samples: [[u8; SIDE]; SIDE],
    misses: u8,
    full: bool,
    recovery: Recovery,
}

impl Scanner {
    /// Read a packed or padded Y plane (1 channel) or RGBA (4 channels).
    /// Stride is measured in pixels. The input is borrowed for this call only.
    /// Invalid frames clear the search history and return `None`.
    pub fn decode(
        &mut self,
        data: &[u8],
        width: usize,
        height: usize,
        channels: usize,
        row_stride: usize,
        inversion: Inversion,
    ) -> Option<Reading> {
        let Some(frame) = prepare(data, width, height, channels, row_stride, &mut self.scratch)
        else {
            self.reset();
            return None;
        };
        let stream = (width, height, inversion);
        let same = self.stream == Some(stream);
        let steady = sample(&frame, &mut self.samples) && same;
        if !same {
            self.misses = 0;
            self.recovery = Recovery::Ready;
        }
        // Run one search per frame. Try full on the first settled retry,
        // then space out expensive misses, even during continuous movement.
        self.full = self.misses >= INTERVAL - 1
            || steady
                && match self.recovery {
                    Recovery::Ready => self.misses > 0,
                    Recovery::Waiting => false,
                    Recovery::Following => true,
                };
        self.stream = Some(stream);
        let search = if self.full {
            Search::Full
        } else {
            Search::Fast
        };
        let result = search_plane(frame, inversion, None, search);
        if self.full || result.is_some() {
            self.misses = 0;
            self.recovery = match (self.full, result.is_some()) {
                (true, true) => Recovery::Following,
                (true, false) => Recovery::Waiting,
                _ => Recovery::Ready,
            };
        } else {
            self.misses += 1;
        }
        result
    }

    /// Whether the last valid call used full recovery. False after a reset.
    pub fn used_full_search(&self) -> bool {
        self.full
    }

    /// Forget previous frames and release conversion storage.
    pub fn reset(&mut self) {
        *self = Self::default();
    }
}

/// Mean absolute change on a 16 by 16 grid. Select centres without
/// multiplying an untrusted dimension by the number of samples.
fn sample(frame: &Plane, previous: &mut [[u8; SIDE]; SIDE]) -> bool {
    fn centre(i: usize, length: usize) -> usize {
        let n = 2 * SIDE;
        let k = 2 * i + 1;
        length / n * k + (length % n * k) / n
    }
    let mut delta = 0;
    for (y, row) in previous.iter_mut().enumerate() {
        let start = centre(y, frame.height) * frame.width;
        for (x, last) in row.iter_mut().enumerate() {
            let v = frame.data[start + centre(x, frame.width)];
            delta += v.abs_diff(*last) as usize;
            *last = v;
        }
    }
    delta <= 8 * SAMPLES
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::encode::{encode, Options};

    fn code(text: &str, left: usize, stride: usize) -> Vec<u8> {
        let qr = encode(text, &Options::default()).unwrap();
        let mut frame = vec![255; stride * 159 + 320];
        for y in 0..qr.size * 4 {
            for x in 0..qr.size * 4 {
                if qr.modules[y / 4 * qr.size + x / 4] != 0 {
                    frame[(24 + y) * stride + left + x] = 0;
                }
            }
        }
        frame
    }

    #[test]
    fn packed_planes_are_borrowed_and_trailing_bytes_are_excluded() {
        let bytes = [1, 2, 3, 4, 80, 90];
        let mut scratch = vec![];
        let plane = prepare(&bytes, 2, 2, 1, 2, &mut scratch).unwrap();
        assert_eq!(plane.data.as_ptr(), bytes.as_ptr());
        assert_eq!(plane.data, &bytes[..4]);
        assert_eq!(scratch.capacity(), 0);
    }

    #[test]
    fn changes_motion_and_row_padding_never_replay_old_payloads() {
        let mut scanner = Scanner::default();
        let mut pixels = code("FIRST", 32, 320);
        let first = scanner
            .decode(&pixels, 320, 160, 1, 320, Inversion::Both)
            .unwrap();
        pixels.fill(255);
        assert!(scanner
            .decode(&pixels, 320, 160, 1, 320, Inversion::Both)
            .is_none());
        assert_eq!(scanner.scratch.capacity(), 0);
        let data = code("SECOND", 195, 331);
        let second = scanner
            .decode(&data, 320, 160, 1, 331, Inversion::Both)
            .unwrap();
        assert_eq!(second.payload.text, "SECOND");
        let before = scanner.scratch.as_ptr();
        let rgba: Vec<u8> = data.iter().flat_map(|&v| [v, v, v, 255]).collect();
        assert_eq!(
            scanner.decode(&rgba, 320, 160, 4, 331, Inversion::Both),
            Some(second)
        );
        assert_eq!(before, scanner.scratch.as_ptr());
        let inv: Vec<_> = data.iter().map(|v| 255 - v).collect();
        let result = scanner
            .decode(&inv, 320, 160, 1, 331, Inversion::Inverted)
            .unwrap();
        assert!(result.inverted);
        assert_eq!(result.payload.text, "SECOND");
        assert_eq!(first.payload.text, "FIRST");
        scanner.reset();
        scanner.reset();
        assert_eq!(scanner.scratch.capacity(), 0);
        assert!(scanner.stream.is_none());
    }

    #[test]
    fn steady_retry_cooldown_and_changes_of_stream() {
        let mut scanner = Scanner::default();
        let blank = [255; 64];
        for i in 1..=18 {
            assert!(scanner
                .decode(&blank, 8, 8, 1, 8, Inversion::Both)
                .is_none());
            assert_eq!(scanner.used_full_search(), matches!(i, 2 | 10 | 18));
        }
        for (w, inv) in [
            (4, Inversion::Both),
            (4, Inversion::Normal),
            (8, Inversion::Normal),
        ] {
            for full in [false, true] {
                assert!(scanner.decode(&blank, w, 8, 1, w, inv).is_none());
                assert_eq!(scanner.used_full_search(), full);
            }
        }
        for (w, h, c, s) in [
            (0, 8, 1, 8),
            (8, 0, 1, 8),
            (8, 8, 2, 8),
            (8, 8, 1, 7),
            (8, 8, 1, 9),
            (usize::MAX, 2, 1, usize::MAX),
            (usize::MAX, 1, 4, usize::MAX),
        ] {
            assert!(scanner
                .decode(&blank, w, h, c, s, Inversion::Both)
                .is_none());
            assert!(!scanner.used_full_search());
            assert!(scanner.stream.is_none());
        }
        for i in 1..=16 {
            assert!(scanner
                .decode(
                    &[if i % 2 == 0 { 0 } else { 255 }],
                    1,
                    1,
                    1,
                    1,
                    Inversion::Both
                )
                .is_none());
            assert_eq!(scanner.used_full_search(), i % 8 == 0);
        }
    }
}
