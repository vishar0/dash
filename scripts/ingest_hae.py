#!/usr/bin/env python3
"""
Merge daily totals sent by Health Auto Export (via the Cloudflare Worker)
into public/data/*.json. Each day's value overwrites what was stored, so
re-sending the same days is harmless.

Payload (the repository_dispatch client_payload):
  {"metrics": [{"name": "mindful_minutes", "units": "min",
                "data": [{"date": "2027-01-03 00:00:00 -0500", "qty": 32.5}, ...]}]}

Data files:
  meditation.json  {"days": {"2027-01-03": 32.5}}   (minutes)
  nutrition.json   {"days": {"2027-01-03": {"kcal": 2100, "protein": 140, "carbs": 210, "fat": 70, "fiber": 30, "satfat": 18}}}

Usage (the deploy workflow runs this):
  python3 scripts/ingest_hae.py payload.json
"""

from __future__ import annotations

import copy
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "public" / "data"

# Health Auto Export metric name -> (data file, field within the day, or None for a plain number)
METRICS = {
    "mindful_minutes": ("meditation.json", None),
    "dietary_energy": ("nutrition.json", "kcal"),
    "protein": ("nutrition.json", "protein"),
    "carbohydrates": ("nutrition.json", "carbs"),
    "total_fat": ("nutrition.json", "fat"),
    "fiber": ("nutrition.json", "fiber"),
    "saturated_fat": ("nutrition.json", "satfat"),
}

# Convert incoming units to the stored ones: minutes, kcal, grams.
SCALE = {"s": 1 / 60, "sec": 1 / 60, "hr": 60, "h": 60, "kJ": 1 / 4.184, "mg": 1 / 1000}

UNITS = {
    "meditation.json": "min",
    "nutrition.json": {"kcal": "kcal", "protein": "g", "carbs": "g", "fat": "g", "fiber": "g", "satfat": "g"},
}


def main() -> int:
    payload = json.loads(Path(sys.argv[1]).read_text())
    files: dict[str, dict] = {}  # file -> {"old": days, "new": days}

    for metric in payload.get("metrics", []):
        target = METRICS.get(metric.get("name"))
        if not target:
            continue
        file, field = target
        if file not in files:
            path = DATA_DIR / file
            old = json.loads(path.read_text()).get("days", {}) if path.exists() else {}
            files[file] = {"old": old, "new": copy.deepcopy(old)}
        days = files[file]["new"]
        scale = SCALE.get(metric.get("units", ""), 1)
        for point in metric.get("data", []):
            day = str(point["date"])[:10]  # dates arrive in the phone's local time
            value = round(float(point.get("qty", 0)) * scale, 1)
            if field is None:
                days[day] = value
            else:
                days.setdefault(day, {})[field] = value
        print(f"{metric['name']}: {len(metric.get('data', []))} days received -> {file}")

    for file, d in files.items():
        if d["new"] == d["old"]:
            print(f"{file}: no change")
            continue
        dataset = {
            "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "units": UNITS[file],
            "days": dict(sorted(d["new"].items())),
        }
        (DATA_DIR / file).write_text(json.dumps(dataset, indent=1) + "\n", encoding="utf-8")
        print(f"{file}: updated")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
