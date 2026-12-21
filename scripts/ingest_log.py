#!/usr/bin/env python3
"""Store one manual log entry (reading, measurements, training) from /log.

Payload (the repository_dispatch client_payload, event type "log"):

  {"kind": "reading", "book": {"title": ..., "author": ..., "read": "2027-01-12",
     "pages": 552, "words": 270000, "words_exact": false, "url": "https://...",
     "rating": 4}}                      # rating optional

  {"kind": "body", "entry": {"date": "2027-01-10", "waist_cm": 84.0}}
  {"kind": "blood", "entry": {"date": "2027-03-28", "fasting": true,
     "results": [{"panel": "Lipids", "name": "LDL", "value": 128,
                  "unit": "mg/dL", "lo": 75, "hi": 170}]}}
  {"kind": "training", "entry": {"date": "2026-12-21", "type": "Mobility",
     "kind": "mobility", "min": 20, "start": "07:30"}}  # start optional
     For sessions Apple Health never sees (no Watch, app without Health
     sync). Stored with "source": "manual" so a later Health sync, which
     replaces a day's workouts whole, preserves it (see ingest_hae.py).
     An identical re-send is a no-op.

Allowlist-only: unknown fields are dropped, never stored. A blood payload
containing an infection-screen or urinalysis result is rejected whole
(CLAUDE.md: those never publish, in any form), so a mistake upstream
fails loudly instead of publishing. Same-date / same-title entries are
replaced, not duplicated, so re-sending is idempotent.

Usage (the deploy workflow runs this):
  python3 scripts/ingest_log.py payload.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")

FORBIDDEN = re.compile(
    r"\b(hiv|hepatitis|hbsag|anti-hcv|syphilis|rpr|vdrl|chlamydia|gonorrhea|"
    r"gonorrhoea|urinalysis|urine)\b",
    re.I,
)

BOOK_FIELDS = ("title", "author", "read", "pages", "words", "words_exact", "url", "rating")
BODY_FIELDS = (
    "date", "waist_cm", "weight_kg", "body_fat_pct", "lean_kg", "fat_kg",
    "visceral_fat_g",
)
RESULT_FIELDS = ("panel", "name", "value", "unit", "lo", "hi")
WORKOUT_KINDS = ("strength", "cardio", "mobility", "other")
TIME = re.compile(r"\d{2}:\d{2}")


def fail(msg: str) -> int:
    print(f"ingest_log: {msg}")
    return 1


def load(name: str, default):
    path = DATA / name
    return json.loads(path.read_text()) if path.exists() else default


def save(name: str, data) -> None:
    (DATA / name).write_text(json.dumps(data, indent=1) + "\n")


def log_reading(book) -> int:
    if not isinstance(book, dict):
        return fail("reading: book must be an object")
    entry = {k: book[k] for k in BOOK_FIELDS if k in book}
    if not entry.get("title") or not entry.get("author"):
        return fail("reading: title and author required")
    if not DATE.fullmatch(str(entry.get("read", ""))):
        return fail("reading: read must be YYYY-MM-DD")
    if "rating" in entry and entry["rating"] not in (1, 2, 3, 4, 5):
        return fail("reading: rating must be 1-5")

    data = load("reading.json", {"books": []})
    books = [b for b in data.get("books", []) if b.get("title") != entry["title"]]
    books.append(entry)
    books.sort(key=lambda b: b.get("read", ""), reverse=True)  # newest first
    if books == data.get("books"):
        print(f"reading: {entry['title']}: no change")
        return 0
    data["books"] = books
    save("reading.json", data)
    print(f"reading: {entry['title']} ({entry['read']})")
    return 0


def log_body(entry_in) -> int:
    if not isinstance(entry_in, dict):
        return fail("body: entry must be an object")
    entry = {k: entry_in[k] for k in BODY_FIELDS if k in entry_in}
    if not DATE.fullmatch(str(entry.get("date", ""))):
        return fail("body: date must be YYYY-MM-DD")
    if len(entry) < 2:
        return fail("body: no measurement fields")

    data = load("measurements.json", {"blood": [], "body": []})
    body = [e for e in data.get("body", []) if e.get("date") != entry["date"]]
    # Merge with any same-date entry so waist and weight logged separately coexist.
    for old in data.get("body", []):
        if old.get("date") == entry["date"]:
            entry = {**{k: old[k] for k in BODY_FIELDS if k in old}, **entry}
    body.append(entry)
    body.sort(key=lambda e: e["date"])
    if body == data.get("body"):
        print(f"body: {entry['date']}: no change")
        return 0
    data["body"] = body
    save("measurements.json", data)
    print(f"body: {entry}")
    return 0


def log_blood(entry_in) -> int:
    if not isinstance(entry_in, dict):
        return fail("blood: entry must be an object")
    if not DATE.fullmatch(str(entry_in.get("date", ""))):
        return fail("blood: date must be YYYY-MM-DD")
    results = entry_in.get("results")
    if not isinstance(results, list) or not results:
        return fail("blood: results required")

    clean = []
    for r in results:
        if not isinstance(r, dict) or not r.get("name") or not r.get("panel"):
            return fail("blood: each result needs panel and name")
        if FORBIDDEN.search(f"{r['panel']} {r['name']}"):
            return fail(f"blood: refusing to publish {r['panel']}/{r['name']} (CLAUDE.md)")
        clean.append({k: r[k] for k in RESULT_FIELDS if k in r})

    entry = {"date": entry_in["date"], "results": clean}
    if isinstance(entry_in.get("fasting"), bool):
        entry["fasting"] = entry_in["fasting"]

    data = load("measurements.json", {"blood": [], "body": []})
    blood = [e for e in data.get("blood", []) if e.get("date") != entry["date"]]
    blood.append(entry)
    blood.sort(key=lambda e: e["date"])
    if blood == data.get("blood"):
        print(f"blood: {entry['date']}: no change")
        return 0
    data["blood"] = blood
    save("measurements.json", data)
    print(f"blood: {entry['date']}: {len(clean)} results")
    return 0


def log_training(entry_in) -> int:
    if not isinstance(entry_in, dict):
        return fail("training: entry must be an object")
    if not DATE.fullmatch(str(entry_in.get("date", ""))):
        return fail("training: date must be YYYY-MM-DD")
    if not isinstance(entry_in.get("type"), str) or not entry_in["type"].strip():
        return fail("training: type required")
    if entry_in.get("kind") not in WORKOUT_KINDS:
        return fail(f"training: kind must be one of {', '.join(WORKOUT_KINDS)}")
    mins = entry_in.get("min")
    if not isinstance(mins, (int, float)) or isinstance(mins, bool) or mins <= 0:
        return fail("training: min must be a positive number")
    if "start" in entry_in and not TIME.fullmatch(str(entry_in["start"])):
        return fail("training: start must be HH:MM")

    workout = {"type": entry_in["type"], "kind": entry_in["kind"],
               "min": round(mins) if float(mins).is_integer() else mins}
    if "start" in entry_in:
        workout["start"] = entry_in["start"]
    workout["source"] = "manual"

    data = load("training.json", {"days": {}})
    days = data.get("days", {})
    day = days.get(entry_in["date"], [])
    if workout in day:
        print(f"training: {entry_in['date']} {workout['type']}: no change")
        return 0
    days[entry_in["date"]] = day + [workout]
    data["days"] = dict(sorted(days.items()))
    save("training.json", data)
    print(f"training: {entry_in['date']} {workout}")
    return 0


def main() -> int:
    p = json.loads(Path(sys.argv[1]).read_text())
    kind = p.get("kind")
    if kind == "reading":
        return log_reading(p.get("book"))
    if kind == "body":
        return log_body(p.get("entry"))
    if kind == "blood":
        return log_blood(p.get("entry"))
    if kind == "training":
        return log_training(p.get("entry"))
    return fail(f"unknown kind: {kind!r}")


if __name__ == "__main__":
    raise SystemExit(main())
