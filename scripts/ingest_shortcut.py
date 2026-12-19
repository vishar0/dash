#!/usr/bin/env python3
"""
Merge mindful sessions sent by the iOS Shortcut into public/data/meditation.json.

The Shortcut sends a GitHub repository_dispatch whose client_payload looks like:
  {"sessions": [{"start": "2026-12-19T07:15:00-05:00",
                 "end":   "2026-12-19T07:45:00-05:00",
                 "source": "Waking Up"}, ...]}

Usage (the deploy workflow runs this):
  python3 scripts/ingest_shortcut.py payload.json
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from import_apple_health import deduplicate_sessions, format_sessions  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "public" / "data" / "meditation.json"


def parse_iso(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError(f"timestamp has no timezone: {raw}")
    return dt


def to_record(start: str, end: str, source: str) -> dict | None:
    start_dt, end_dt = parse_iso(start), parse_iso(end)
    minutes = (end_dt - start_dt).total_seconds() / 60.0
    if not 0.5 <= minutes <= 240:
        return None
    return {
        "start_dt": start_dt,
        "end_dt": end_dt,
        "durationMinutes": round(minutes, 1),
        "sourceName": source or "Apple Health",
    }


def main() -> int:
    payload = json.loads(Path(sys.argv[1]).read_text())
    incoming = payload.get("sessions") or []

    dataset = json.loads(DATA.read_text()) if DATA.exists() else {}
    existing = [] if dataset.get("isSample", True) else dataset.get("sessions", [])

    records = [to_record(s["startTime"], s["endTime"], s.get("sourceName", "")) for s in existing]
    records += [to_record(s["start"], s["end"], s.get("source", "")) for s in incoming]
    records = [r for r in records if r]

    sessions = format_sessions(deduplicate_sessions(records), since=None)
    dataset.update(
        version=1,
        source="apple-health",
        isSample=False,
        updatedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        dailyFloorMinutes=dataset.get("dailyFloorMinutes", 30),
        sessions=sessions,
    )
    DATA.write_text(json.dumps(dataset, indent=2) + "\n", encoding="utf-8")
    print(f"received {len(incoming)}, stored {len(sessions)} sessions")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
