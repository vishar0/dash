#!/usr/bin/env python3
"""Store one manual entry posted to the Worker's /log (repository_dispatch event "log").

/log is for frequent entries that have no automatic path:

  {"kind": "training", "entry": {"date": "2026-12-21", "type": "Mobility", "kind": "mobility",
                                 "min": 20, "start": "07:30"}}       # start optional
      A session Apple Health never saw (no Watch, an app without Health sync). Stored with
      "source": "manual" so a later Health sync, which replaces a day's Health workouts,
      keeps it. An identical re-send changes nothing.

  {"kind": "reading", "book": {"title": ..., "author": ..., "read": "2027-01-12", "pages": 552,
                               "words": 270000, "words_exact": false, "url": ..., "rating": 4}}
      A finished book (see CLAUDE.md). A book with the same title is replaced.

  {"kind": "body", "entry": {"date": "2027-01-10", "weight_kg": 58.1, "waist_cm": 84.0, "body_fat_pct": 21.5}}
      Any of weight, waist, body fat % (from a scale). Merged with a same-date entry of these.

Bloodwork and scans (DEXA) are not taken here: they are rare, and a Claude Code session on
the repo logs them following CLAUDE.md. Unknown fields are dropped, never stored.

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
TIME = re.compile(r"\d{2}:\d{2}")
WORKOUT_KINDS = ("strength", "cardio", "mobility", "other")
BOOK_FIELDS = ("title", "author", "read", "pages", "words", "words_exact", "url", "rating")
BODY_FIELDS = ("weight_kg", "waist_cm", "body_fat_pct")


class Bad(Exception):
    pass


def load(name: str, default):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(name: str, data) -> None:
    (DATA / name).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def date_of(value) -> str:
    if not DATE.fullmatch(str(value or "")):
        raise Bad("date must be YYYY-MM-DD")
    return value


def number(value, what: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        raise Bad(f"{what} must be a positive number")
    return int(value) if float(value).is_integer() else value


def log_training(e: dict) -> str:
    day = date_of(e.get("date"))
    if not str(e.get("type") or "").strip():
        raise Bad("type required")
    if e.get("kind") not in WORKOUT_KINDS:
        raise Bad(f"kind must be one of {', '.join(WORKOUT_KINDS)}")
    w = {"type": e["type"].strip(), "kind": e["kind"], "min": number(e.get("min"), "min")}
    if "start" in e:
        if not TIME.fullmatch(str(e["start"])):
            raise Bad("start must be HH:MM")
        w["start"] = e["start"]
    w["source"] = "manual"

    data = load("training.json", {"days": {}})
    days = data.setdefault("days", {})
    if w in days.get(day, []):
        return f"training {day}: already logged"
    days[day] = days.get(day, []) + [w]
    data["days"] = dict(sorted(days.items()))
    save("training.json", data)
    return f"training {day}: {w['min']} min {w['type']}"


def log_reading(b: dict) -> str:
    book = {k: b[k] for k in BOOK_FIELDS if k in b}
    if not book.get("title") or not book.get("author"):
        raise Bad("title and author required")
    date_of(book.get("read"))
    if "rating" in book and book["rating"] not in (1, 2, 3, 4, 5):
        raise Bad("rating must be 1 to 5")

    data = load("reading.json", {"books": []})
    books = [x for x in data.get("books", []) if x.get("title") != book["title"]] + [book]
    data["books"] = sorted(books, key=lambda x: x.get("read", ""), reverse=True)  # newest first
    save("reading.json", data)
    return f"reading: {book['title']} ({book['read']})"


def log_body(e: dict) -> str:
    day = date_of(e.get("date"))
    vals = {k: number(e[k], k) for k in BODY_FIELDS if k in e}
    if vals.get("body_fat_pct", 0) >= 70:
        raise Bad("body_fat_pct must be a percentage")
    if not vals:
        raise Bad(f"one of {', '.join(BODY_FIELDS)} required")

    data = load("measurements.json", {"blood": [], "body": []})
    body = data.setdefault("body", [])
    same = next((x for x in body if x.get("date") == day and not set(x) - {"date", *BODY_FIELDS}), None)
    if same:
        same.update(vals)
    else:
        body.append({"date": day, **vals})
    body.sort(key=lambda x: x["date"])
    save("measurements.json", data)
    return f"body {day}: {vals}"


def main() -> int:
    p = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    handlers = {"training": (log_training, "entry"), "reading": (log_reading, "book"), "body": (log_body, "entry")}
    try:
        if p.get("kind") not in handlers:
            raise Bad(f"kind must be one of {', '.join(handlers)}")
        fn, key = handlers[p["kind"]]
        if not isinstance(p.get(key), dict):
            raise Bad(f"{key} must be an object")
        print(fn(p[key]))
        return 0
    except Bad as err:
        print(f"ingest_log: {p.get('kind')}: {err}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
