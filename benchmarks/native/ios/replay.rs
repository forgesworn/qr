//! Offline device replay. The C handles below are private to the benchmark.
use current::decode::{decode, Inversion, Scanner};

const W: usize = 1280;
const H: usize = 720;

struct Frame {
    y: Vec<u8>,
    rgba: Vec<u8>,
    expected: Option<&'static str>,
}

fn frame(text: Option<&'static str>, left: usize, noise: bool) -> Frame {
    let mut y = vec![230u8; W * H];
    if let Some(text) = text {
        let qr = current::encode::encode(text, &Default::default()).unwrap();
        for j in 0..qr.size * 8 {
            for i in 0..qr.size * 8 {
                if qr.modules[j / 8 * qr.size + i / 8] != 0 {
                    y[(220 + j) * W + left + i] = 25;
                }
            }
        }
    } else if noise {
        let mut seed = 5u32;
        for pixel in &mut y {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            *pixel = (seed >> 24) as u8;
        }
    }
    let rgba = y.iter().flat_map(|&v| [v, v, v, 255]).collect();
    Frame {
        y,
        rgba,
        expected: text,
    }
}

pub struct Replay {
    frames: Vec<Frame>,
    scanner: Scanner,
}

#[no_mangle]
pub extern "C" fn qr_new() -> *mut Replay {
    Box::into_raw(Box::new(Replay {
        frames: vec![
            frame(Some("REPLAY-A"), 182, false),
            frame(Some("REPLAY-B"), 876, false),
            frame(None, 0, false),
            frame(None, 0, true),
        ],
        scanner: Scanner::default(),
    }))
}

// SAFETY: the driver owns this non-null handle on a single background thread
// from qr_new until exactly one call to qr_free, including all resets.
#[no_mangle]
pub unsafe extern "C" fn qr_step(handle: *mut Replay, mode: u32, index: u32) -> i32 {
    let state = unsafe { &mut *handle };
    let f = &state.frames[match index % 60 {
        0..=19 => 0,
        20..=39 => 1,
        40..=49 => 2,
        _ => 3,
    }];
    let (data, c) = if mode < 2 { (&f.rgba, 4) } else { (&f.y, 1) };
    let text = match mode {
        0 | 2 => {
            baseline::decode::decode(data, W, H, c, W, baseline::decode::Inversion::Both, None)
                .map(|r| r.payload.text)
        }
        1 | 3 => decode(data, W, H, c, W, Inversion::Both, None).map(|r| r.payload.text),
        4 => state
            .scanner
            .decode(data, W, H, c, W, Inversion::Both)
            .map(|r| r.payload.text),
        _ => return -1,
    };
    if text.as_deref() != f.expected {
        -1
    } else {
        i32::from(text.is_some())
    }
}

#[no_mangle]
pub unsafe extern "C" fn qr_free(handle: *mut Replay) {
    drop(unsafe { Box::from_raw(handle) });
}

#[test]
fn both_readers_match_the_whole_replay() {
    for mode in 0..5 {
        let handle = qr_new();
        let mut hits = 0;
        for i in 0..60 {
            let status = unsafe { qr_step(handle, mode, i) };
            assert!(status >= 0, "mode {mode} frame {i}");
            hits += status;
        }
        assert_eq!(hits, 40);
        unsafe { qr_free(handle) };
    }
}
