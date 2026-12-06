"""Report exact GTIN reads and paired image decode latency."""
from collections import defaultdict
import json
from pathlib import Path
from statistics import median, quantiles
import sys

root = Path(sys.argv[1])
expected = {
    fields[0]: fields[1] for line in (root / "frames.tsv").read_text().splitlines()
    if (fields := line.split("\t"))
}

def stats(times):
    return {"median_us": round(median(times), 3),
            "p95_us": round(quantiles(times, n=100, method="inclusive")[94], 3) if len(times) > 1 else times[0]}

reports = {}
for filename in sys.argv[2:]:
    results = {}
    for line in Path(filename).read_text().splitlines():
        frame, result, micros = line.split("\t")
        assert frame not in results
        results[frame] = (result, float(micros))
    assert results.keys() == expected.keys()
    reports[Path(filename).stem] = results

shared = {
    frame for frame, gtin in expected.items() if gtin != "-"
    and all(results[frame][0] == gtin for results in reports.values())
}
summary = {}
for reader, results in reports.items():
    profiles = defaultdict(lambda: {"exact": 0, "missed": 0, "wrong": 0, "rejected": 0})
    for frame, (result, micros) in results.items():
        gtin = expected[frame]
        outcome = "rejected" if gtin == "-" and result == "-" else "exact" if result == gtin else "missed" if result == "-" else "wrong"
        profiles[frame.split("-", 1)[1]][outcome] += 1
    summary[reader] = {
        "exact": sum(group["exact"] for group in profiles.values()),
        "missed": sum(group["missed"] for group in profiles.values()),
        "wrong": sum(group["wrong"] for group in profiles.values()),
        "by_profile": dict(profiles),
        "shared_exact": ({"frames": len(shared)} | stats([results[frame][1] for frame in shared])) if shared else {},
        "negative": stats(negatives) if (negatives := [
            time for frame, (_, time) in results.items() if expected[frame] == "-"
        ]) else {},
    }
print(json.dumps(summary, indent=2, sort_keys=True))
