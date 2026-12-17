//! Paired decoder timings. Each row times one frame or one pass over all
//! photographs, with the complete return value consumed and dropped.
use current::decode::{decode, decode_fast, Inversion, Scanner};
use std::hint::black_box;
use std::time::Instant;

struct Frame {
    width: usize,
    height: usize,
    grey: Vec<u8>,
    rgba: Vec<u8>,
    text: Vec<u8>,
    payload: Vec<u8>,
}

fn frames(bytes: &[u8]) -> Vec<Frame> {
    let mut bytes = bytes;
    let mut frames = vec![];
    while !bytes.is_empty() {
        let mut take = |n| {
            let (v, rest) = bytes.split_at(n);
            bytes = rest;
            v
        };
        let [width, height, nt, np] =
            std::array::from_fn(|_| u32::from_le_bytes(take(4).try_into().unwrap()) as usize);
        let grey = take(width * height).to_vec();
        let rgba = grey.iter().flat_map(|&v| [v, v, v, 255]).collect();
        frames.push(Frame {
            width,
            height,
            grey,
            rgba,
            text: take(nt).to_vec(),
            payload: take(np).to_vec(),
        });
    }
    assert_eq!(frames.len(), 187);
    frames
}

fn qualify(photos: &[Frame]) {
    let mut scores = [[0; 2]; 5];
    for f in photos {
        let (w, h) = (f.width, f.height);
        macro_rules! check {
            ($index:expr, $result:expr) => {{
                let r = $result;
                if let Some(found) = &r {
                    assert!(found.payload.bytes == f.payload, "payload mismatch");
                    scores[$index][0] += 1;
                    if found.payload.text.as_bytes() == f.text {
                        scores[$index][1] += 1;
                    } else {
                        assert!($index < 2, "incorrect native text");
                    }
                }
                r
            }};
        }
        let both = baseline::decode::Inversion::Both;
        let original = check!(0, baseline::decode::decode(&f.rgba, w, h, 4, w, both, None));
        let quick = check!(
            1,
            baseline::decode::decode_fast(&f.rgba, w, h, 4, w, both, None)
        );
        let full = check!(2, decode(&f.grey, w, h, 1, w, Inversion::Both, None));
        let fast = check!(3, decode_fast(&f.grey, w, h, 1, w, Inversion::Both, None));
        assert!(full == decode(&f.rgba, w, h, 4, w, Inversion::Both, None));
        assert!(fast == decode_fast(&f.rgba, w, h, 4, w, Inversion::Both, None));
        assert!(original.is_none() || full.is_some());
        assert!(quick.is_none() || fast.is_some());
        let mut scanner = Scanner::default();
        let mut scan = || scanner.decode(&f.grey, w, h, 1, w, Inversion::Both);
        assert!(scan() == fast);
        let second = check!(4, scan());
        // A successful fast search continues using its own geometry.
        assert!(second == fast.or(full));
        assert!(scan() == second);
    }
    println!("Reads and exact texts, baseline full/fast, candidate full/fast, second adaptive frame: {scores:?}");
    assert!(scores[2][1] >= 181 && scores[3][1] >= 174 && scores[4][1] >= 181);
}

fn time(set: &[Frame], label: &str, fast: bool, rounds: usize) {
    let mut times = [vec![], vec![], vec![], vec![]];
    for i in 0..rounds + 5 {
        for j in 0..4 {
            let k = (i + if i % 8 < 4 { j } else { 3 - j }) % 4;
            let start = Instant::now();
            for f in set {
                let (data, channels) = if k < 2 { (&f.rgba, 4) } else { (&f.grey, 1) };
                if k % 2 == 0 {
                    let read = if fast {
                        baseline::decode::decode_fast
                    } else {
                        baseline::decode::decode
                    };
                    black_box(read(
                        black_box(data),
                        f.width,
                        f.height,
                        channels,
                        f.width,
                        baseline::decode::Inversion::Both,
                        None,
                    ));
                } else {
                    let read = if fast { decode_fast } else { decode };
                    black_box(read(
                        black_box(data),
                        f.width,
                        f.height,
                        channels,
                        f.width,
                        Inversion::Both,
                        None,
                    ));
                }
            }
            let ms = start.elapsed().as_secs_f64() * 1000.;
            if i >= 5 {
                times[k].push(ms);
            }
        }
    }
    print!("{label:8} {:4}", if fast { "fast" } else { "full" });
    for v in &mut times {
        v.sort_by(f64::total_cmp);
        print!(
            " {:8.3}/{:8.3}",
            v[rounds / 2],
            v[(rounds * 95).div_ceil(100) - 1]
        );
    }
    println!();
}

fn main() {
    let frames = frames(&std::fs::read(std::env::args().nth(1).unwrap()).unwrap());
    qualify(&frames[3..]);
    for (i, f) in frames[..3].iter().enumerate() {
        let mut reader = Scanner::default();
        for _ in 0..10 {
            let found = reader.decode(&f.grey, f.width, f.height, 1, f.width, Inversion::Both);
            assert_eq!(
                found.as_ref().map(|r| r.payload.text.as_bytes()),
                (i == 0).then_some(f.text.as_slice())
            );
        }
    }
    println!(
        "Milliseconds per pass, median/p95: baseline RGBA, candidate RGBA, baseline Y, candidate Y"
    );
    for fast in [false, true] {
        for (i, name) in ["clean", "blank", "noise"].iter().enumerate() {
            time(&frames[i..=i], name, fast, 31);
        }
        time(&frames[3..], "photos", fast, 25);
    }
}
