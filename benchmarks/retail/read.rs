#[path = "../../rust/src/retail.rs"]
mod retail;

use std::{env, fs, hint::black_box, path::PathBuf, time::Instant};

fn main() {
    let root = PathBuf::from(env::args().nth(1).expect("frame directory"));
    let inputs = fs::read_to_string(root.join("frames.tsv")).expect("frame manifest");
    let mut frames = Vec::new();
    for line in inputs.lines() {
        let fields: Vec<_> = line.split('\t').collect();
        let width: usize = fields[2].parse().expect("width");
        let height: usize = fields[3].parse().expect("height");
        let pixels = fs::read(root.join(format!("{}.gray", fields[0]))).expect("frame pixels");
        assert_eq!(width * height, pixels.len());
        frames.push((fields[0], width, height, pixels));
    }
    for _ in 0..4 {
        for (_, width, height, pixels) in &frames {
            black_box(retail::decode(black_box(pixels), *width, *height, *width));
        }
    }
    for (name, width, height, pixels) in frames {
        let mut runtimes = [0; 31];
        let mut last = None;
        for elapsed in &mut runtimes {
            let start = Instant::now();
            last = black_box(retail::decode(black_box(&pixels), width, height, width));
            *elapsed = start.elapsed().as_nanos();
        }
        runtimes.sort_unstable();
        let result =
            last.map(|reading| String::from_utf8(reading.gtin14().to_vec()).expect("ASCII"));
        println!(
            "{name}\t{}\t{:.3}",
            result.as_deref().unwrap_or("-"),
            runtimes[15] as f64 / 1000.0
        );
    }
}
