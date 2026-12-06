"""Prepare benchmark frames from the attributed, checksum-pinned pack photos."""

from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from urllib.request import Request, urlopen

from PIL import Image, ImageOps


def main():
    manifest = Path(__file__).with_name("pack-sources.jsonl")
    destination = Path(sys.argv[1])
    destination.mkdir(parents=True, exist_ok=True)
    rows = []
    for source in map(json.loads, manifest.read_text().splitlines()):
        name = source["frame"]
        request = Request(source["url"], headers={"User-Agent": "ForgeSworn-Retail-Benchmark/1.0"})
        with urlopen(request, timeout=30) as response:
            photo = response.read()
        if sha256(photo).hexdigest() != source["photo_sha256"]:
            raise ValueError(f"Source photo has changed for {name}")
        with Image.open(BytesIO(photo)) as image:
            frame = ImageOps.exif_transpose(image).convert("L")
            frame.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        pixels = frame.tobytes()
        if sha256(pixels).hexdigest() != source["frame_sha256"]:
            raise ValueError(f"Frame conversion differs for {name}. Check the Pillow version.")
        (destination / (name + ".gray")).write_bytes(pixels)
        rows.append(f'{name}\t{source["gtin14"]}\t{frame.width}\t{frame.height}')
    (destination / "frames.tsv").write_text("\n".join(rows) + "\n")


if __name__ == "__main__":
    main()
