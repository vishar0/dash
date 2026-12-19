#!/usr/bin/env python3
"""
Parse Apple Health Mindful Minutes (HKCategoryTypeIdentifierMindfulSession)
from export.zip or export.xml into vish-dash's public/data/meditation.json.

Usage:
  python3 scripts/import_apple_health.py ~/Downloads/export.zip
  python3 scripts/import_apple_health.py ~/Downloads/apple_health_export/export.xml --since 2026-01-01
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import BinaryIO

MINDFUL_TYPE = "HKCategoryTypeIdentifierMindfulSession"


def parse_apple_health_dt(raw: str) -> datetime:
    # Example: "2026-12-19 07:15:00 +0530"
    return datetime.strptime(raw.strip(), "%Y-%m-%d %H:%M:%S %z")


def iter_mindful_records(stream: BinaryIO, min_minutes: float, max_minutes: float):
    """Stream-parse export.xml with minimal memory usage."""
    context = ET.iterparse(stream, events=("end",))
    for _, elem in context:
        if elem.tag == "Record" and elem.attrib.get("type") == MINDFUL_TYPE:
            start_raw = elem.attrib.get("startDate")
            end_raw = elem.attrib.get("endDate")
            source_name = elem.attrib.get("sourceName", "Apple Health")
            if start_raw and end_raw:
                try:
                    start_dt = parse_apple_health_dt(start_raw)
                    end_dt = parse_apple_health_dt(end_raw)
                    duration_min = (end_dt - start_dt).total_seconds() / 60.0
                    if min_minutes <= duration_min <= max_minutes:
                        yield {
                            "start_dt": start_dt,
                            "end_dt": end_dt,
                            "durationMinutes": round(duration_min, 1),
                            "sourceName": source_name,
                        }
                except ValueError:
                    pass
        # Always clear processed elements to keep RAM flat on multi-GB exports
        elem.clear()


def deduplicate_sessions(records: list[dict]) -> list[dict]:
    """
    Remove duplicate/overlapping intervals (e.g. when both an app like Waking Up
    and Apple Watch write the same mindful session). Keeps the longer/first entry.
    """
    if not records:
        return []

    records.sort(key=lambda r: (r["start_dt"], -r["durationMinutes"]))
    kept: list[dict] = []

    for rec in records:
        if kept:
            prev = kept[-1]
            # If current session overlaps >70% with previous session, skip duplicate
            overlap_start = max(prev["start_dt"], rec["start_dt"])
            overlap_end = min(prev["end_dt"], rec["end_dt"])
            overlap_sec = (overlap_end - overlap_start).total_seconds()
            rec_sec = (rec["end_dt"] - rec["start_dt"]).total_seconds()
            if overlap_sec > 0 and rec_sec > 0 and (overlap_sec / rec_sec) >= 0.7:
                continue
        kept.append(rec)

    return kept


def format_sessions(records: list[dict], since: str | None) -> list[dict]:
    sessions = []
    for rec in records:
        local_date = rec["start_dt"].strftime("%Y-%m-%d")
        if since and local_date < since:
            continue
        start_iso = rec["start_dt"].isoformat()
        end_iso = rec["end_dt"].isoformat()
        digest = hashlib.sha1(f"{start_iso}|{end_iso}|{rec['sourceName']}".encode()).hexdigest()[:10]
        sessions.append(
            {
                "id": f"ah-{local_date}-{digest}",
                "date": local_date,
                "startTime": start_iso,
                "endTime": end_iso,
                "durationMinutes": rec["durationMinutes"],
                "sourceName": rec["sourceName"],
            }
        )
    return sessions


def open_export_xml(input_path: Path):
    if input_path.suffix.lower() == ".zip":
        zf = zipfile.ZipFile(input_path, "r")
        xml_candidates = [
            name for name in zf.namelist()
            if name.endswith("export.xml") and not name.startswith("__MACOSX")
        ]
        if not xml_candidates:
            zf.close()
            raise FileNotFoundError(f"No export.xml found inside {input_path}")
        member = xml_candidates[0]
        return zf, zf.open(member, "r")
    return None, input_path.open("rb")


def main() -> int:
    parser = argparse.ArgumentParser(description="Import Apple Health Mindful Sessions into vish-dash.")
    parser.add_argument("input", type=Path, help="Path to Apple Health export.zip or export.xml")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "public" / "data" / "meditation.json",
        help="Output JSON path (default: public/data/meditation.json)",
    )
    parser.add_argument("--since", type=str, default=None, help="Only include sessions on/after YYYY-MM-DD")
    parser.add_argument("--floor", type=int, default=30, help="Daily floor goal in minutes (default: 30)")
    parser.add_argument("--min-minutes", type=float, default=0.5, help="Ignore sessions shorter than this (default: 0.5)")
    parser.add_argument("--max-minutes", type=float, default=240.0, help="Ignore sessions longer than this (default: 240)")
    args = parser.parse_args()

    if not args.input.exists():
        print(f"Error: file not found: {args.input}", file=sys.stderr)
        return 1

    print(f"Streaming Apple Health records from {args.input}...")
    zf, stream = open_export_xml(args.input)
    try:
        raw_records = list(iter_mindful_records(stream, args.min_minutes, args.max_minutes))
    finally:
        stream.close()
        if zf is not None:
            zf.close()

    deduped = deduplicate_sessions(raw_records)
    sessions = format_sessions(deduped, args.since)

    payload = {
        "version": 1,
        "source": "apple-health",
        "isSample": False,
        "updatedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "dailyFloorMinutes": args.floor,
        "sessions": sessions,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    total_mins = sum(s["durationMinutes"] for s in sessions)
    print(
        f"Wrote {len(sessions)} mindful sessions ({total_mins:.0f} min / {total_mins / 60:.1f} hrs) "
        f"to {args.output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
