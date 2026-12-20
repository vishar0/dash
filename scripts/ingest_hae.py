#!/usr/bin/env python3
"""
Merge daily totals sent by Health Auto Export (via the Cloudflare Worker)
into public/data/*.json. Each day's total overwrites what was stored, so
re-sending the same days is harmless.

Payload (the repository_dispatch client_payload):
  {"metrics": [{"name": "mindful_minutes", "units": "min",
                "data": [{"date": "2027-01-03 00:00:00 -0500", "qty": 32.5}, ...]}]}

Usage (the deploy workflow runs this):
  python3 scripts/ingest_hae.py payload.json
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "public" / "data"

# Health Auto Export metric name -> dashboard data file
METRICS = {
    "mindful_minutes": "meditation.json",
}

TO_MINUTES = {"min": 1, "s": 1 / 60, "sec": 1 / 60, "hr": 60, "h": 60}


def main() -> int:
    payload = json.loads(Path(sys.argv[1]).read_text())
    for metric in payload.get("metrics", []):
        file = METRICS.get(metric.get("name"))
        if not file:
            continue
        scale = TO_MINUTES.get(metric.get("units", "min"), 1)
        path = DATA_DIR / file
        dataset = json.loads(path.read_text()) if path.exists() else {}
        was_sample = dataset.get("isSample", True)
        old = {} if was_sample else dataset.get("days", {})
        days = dict(old)
        for point in metric.get("data", []):
            day = str(point["date"])[:10]  # dates arrive in the phone's local time
            days[day] = round(float(point.get("qty", 0)) * scale, 1)
        if days == old and not was_sample:
            print(f"{metric['name']}: no change")
            continue
        dataset = {
            "isSample": False,
            "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "units": "min",
            "days": dict(sorted(days.items())),
        }
        path.write_text(json.dumps(dataset, indent=1) + "\n", encoding="utf-8")
        print(f"{metric['name']}: {len(metric.get('data', []))} days received -> {file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
