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
  sleep.json       {"days": {"2027-01-03": {"start": "2027-01-03T23:40", "end": "2027-01-04T07:05",
                                            "asleep": 412, "awake": [["2027-01-04T02:10", "2027-01-04T02:25"]]}}}
                   keyed by the evening the night began; asleep in minutes; awake stretches
                   only when Health Auto Export sends one record per sleep stage
  training.json    {"days": {"2027-01-03": [{"type": "Indoor Cycling", "kind": "cardio", "min": 45, "start": "07:10"}]}}
                   one list of workouts per day; kind is strength, cardio, mobility or other.
                   Entries with "source": "manual" (logged by text via ingest_log.py,
                   for sessions Apple Health never saw) are preserved when a sync
                   replaces a day's Health workouts.

Usage (the deploy workflow runs this):
  python3 scripts/ingest_hae.py payload.json
"""

from __future__ import annotations

import copy
import json
import sys
from datetime import datetime, timedelta, timezone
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
    "sleep.json": {"asleep": "min"},
    "training.json": {"min": "min"},
}

# ---- workouts ---------------------------------------------------------------
# Watch / Health workout names -> what the training card counts them as.
KINDS = {
    "strength": ["strength", "core training", "gymnastics", "cross training", "calisthenics"],
    "cardio": ["cycling", "running", "run", "rowing", "elliptical", "high intensity interval", "hiit",
               "stair", "swimming", "jump rope", "kickboxing", "boxing", "cardio", "hiking", "skiing"],
    "mobility": ["flexibility", "yoga", "cooldown", "mobility", "stretch", "pilates"],
}


def workout_kind(name: str) -> str:
    n = name.lower()
    for kind, words in KINDS.items():
        if any(w in n for w in words):
            return kind
    return "other"


def training_days(workouts: list[dict]) -> dict[str, list]:
    """Workouts grouped by the day they started. When two workouts of the same kind
    overlap (say a Peloton ride logged by both Peloton and the Watch), keep the longer."""
    found = []
    for w in workouts:
        start = local(w["start"])
        end = local(w["end"]) if w.get("end") else None
        mins = (end - start).total_seconds() / 60 if end else float(w.get("duration") or 0) / 60
        if mins < 1:
            continue
        found.append({"type": w["name"], "kind": workout_kind(w["name"]), "min": round(mins),
                      "_start": start, "_end": end or start + timedelta(minutes=mins)})
    found.sort(key=lambda x: -x["min"])
    kept: list[dict] = []
    for w in found:
        overlaps = any(k["kind"] == w["kind"] and min(k["_end"], w["_end"]) - max(k["_start"], w["_start"])
                       > (w["_end"] - w["_start"]) / 2 for k in kept)
        if not overlaps:
            kept.append(w)
    days: dict[str, list] = {}
    for w in sorted(kept, key=lambda x: x["_start"]):
        day = w["_start"].date().isoformat()
        days.setdefault(day, []).append({"type": w["type"], "kind": w["kind"], "min": w["min"],
                                         "start": w["_start"].strftime("%H:%M")})
    return days


# ---- sleep ------------------------------------------------------------------
ASLEEP = {"asleep", "core", "deep", "rem", "asleepunspecified", "asleepcore", "asleepdeep", "asleeprem"}


def local(ts: str) -> datetime:
    """'2027-01-03 23:40:12 -0500' -> naive local time (the phone's clock)."""
    return datetime.strptime(ts.strip(), "%Y-%m-%d %H:%M:%S %z").replace(tzinfo=None)


def night_of(start: datetime) -> str:
    """The evening a night began: falling asleep at 00:30 belongs to the day before."""
    return (start - timedelta(hours=12)).date().isoformat()


def fmt(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M")


def sleep_nights(metric: dict) -> dict[str, dict]:
    """One entry per night from either shape Health Auto Export sends."""
    data = metric.get("data", [])
    # Prefer the Watch when the phone also logged sleep for the same nights.
    if any("watch" in str(d.get("source", "")).lower() for d in data):
        data = [d for d in data if "watch" in str(d.get("source", "")).lower() or not d.get("source")]
    nights: dict[str, dict] = {}
    staged = [d for d in data if d.get("startDate") and d.get("value")]
    if staged:
        # One record per stage: asleep stretches and awake stretches.
        by_night: dict[str, list] = {}
        for d in staged:
            a, b = local(d["startDate"]), local(d["endDate"])
            by_night.setdefault(night_of(a), []).append((a, b, str(d["value"]).replace(" ", "").lower()))
        for night, recs in by_night.items():
            asleep = [(a, b) for a, b, v in recs if v in ASLEEP]
            if not asleep:
                continue
            start, end = min(a for a, _ in asleep), max(b for _, b in asleep)
            awake = sorted((a, b) for a, b, v in recs if v == "awake" and a >= start and b <= end)
            mins = (end - start).total_seconds() / 60 - sum((b - a).total_seconds() / 60 for a, b in awake)
            nights[night] = {"start": fmt(start), "end": fmt(end), "asleep": round(mins),
                             "awake": [[fmt(a), fmt(b)] for a, b in awake]}
        return nights
    # One record per night (Summarize Data on): no times for the awake stretches.
    hours = SCALE.get(metric.get("units", "hr"), 60)
    for d in data:
        if not d.get("sleepStart") or not d.get("sleepEnd"):
            continue
        start, end = local(d["sleepStart"]), local(d["sleepEnd"])
        total = d.get("totalSleep") or d.get("asleep") or sum(float(d.get(k) or 0) for k in ("core", "deep", "rem"))
        mins = float(total) * hours if total else (end - start).total_seconds() / 60 - float(d.get("awake") or 0) * hours
        nights[night_of(start)] = {"start": fmt(start), "end": fmt(end), "asleep": round(mins), "awake": []}
    return nights


def main() -> int:
    payload = json.loads(Path(sys.argv[1]).read_text())
    files: dict[str, dict] = {}  # file -> {"old": days, "new": days}

    if payload.get("workouts"):
        path = DATA_DIR / "training.json"
        old = json.loads(path.read_text()).get("days", {}) if path.exists() else {}
        new = copy.deepcopy(old)
        # Each sync sends every workout of the days it covers, so a day's Health
        # workouts are replaced whole — but manual entries (source: "manual",
        # from ingest_log.py) are not in Health, so keep them.
        got = training_days(payload["workouts"])
        for day, workouts in got.items():
            manual = [w for w in old.get(day, []) if w.get("source") == "manual"]
            new[day] = workouts + [w for w in manual if w not in workouts]
        files["training.json"] = {"old": old, "new": new}
        print(f"workouts: {len(payload['workouts'])} received -> {sum(map(len, got.values()))} kept on {len(got)} days")

    for metric in payload.get("metrics", []):
        if metric.get("name") == "sleep_analysis":
            if "sleep.json" not in files:
                path = DATA_DIR / "sleep.json"
                old = json.loads(path.read_text()).get("days", {}) if path.exists() else {}
                files["sleep.json"] = {"old": old, "new": copy.deepcopy(old)}
            got = sleep_nights(metric)
            files["sleep.json"]["new"].update(got)
            print(f"sleep_analysis: {len(metric.get('data', []))} records -> {len(got)} nights -> sleep.json")
            continue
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
