#!/usr/bin/env python3
"""Apply one manual entry posted to the Worker's /log (repository_dispatch event "log").

/log is for frequent entries with no automatic path. Every payload has a kind and an action;
the Worker checks the same rules before dispatching, and this script checks them again.

  training   key: date + kind. A day can hold several sessions, so:
             add     {"kind": "training", "action": "add", "entry": {"date": "2026-12-21",
                      "type": "Mobility", "kind": "mobility", "min": 20, "start": "07:30"}}
                     appends a session (start optional). The default action.
             set     same entry: replaces that day's manual sessions of that kind with this one.
             delete  {"entry": {"date": ..., "kind": "mobility"}}: removes them.
             Stored with "source": "manual". Watch workouts are never touched here.

  reading    key: title.
             set     {"kind": "reading", "action": "set", "book": {"title": ..., "author": ...,
                      "read": "2027-01-12", "pages": 552, "words": 270000, "words_exact": false,
                      "url": ..., "rating": 4}}: adds the book or replaces the one with that title.
             delete  {"book": {"title": ...}}.

  body       key: date + measurement (weight_kg, waist_cm, body_fat_pct).
             set     {"kind": "body", "action": "set", "entry": {"date": "2027-01-10",
                      "weight_lb": 128.4}}: writes the given measurements, keeps the others.
                     weight_lb and waist_in are accepted and stored as weight_kg and waist_cm.
             delete  {"entry": {"date": ..., "fields": ["waist_cm"]}}: clears those measurements
                     (all three if "fields" is left out). DEXA entries are never touched here.

Bloodwork and DEXA scans are not taken here: a Claude Code session logs them (CLAUDE.md).
Unknown fields are dropped. The last line printed is a one-line summary that the deploy
workflow uses as the commit message.

Usage: python3 scripts/ingest_log.py payload.json
"""

from __future__ import annotations

import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
TIME = re.compile(r"\d{2}:\d{2}")
WORKOUT_KINDS = ("strength", "cardio", "mobility", "other")
BOOK_FIELDS = ("title", "author", "read", "pages", "words", "words_exact", "url", "rating")
BODY_FIELDS = ("weight_kg", "waist_cm", "body_fat_pct")
# Pounds and inches are accepted and stored metric.
IMPERIAL = {"weight_lb": ("weight_kg", 0.45359237, 2), "waist_in": ("waist_cm", 2.54, 1)}
ACTIONS = {"training": ("add", "set", "delete"), "reading": ("set", "delete"), "body": ("set", "delete")}
DEFAULT_ACTION = {"training": "add", "reading": "set", "body": "set"}


class Bad(Exception):
    pass


def load(name: str, default):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(name: str, data) -> None:
    (DATA / name).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def date_of(value) -> str:
    s = str(value or "")
    if not DATE.fullmatch(s):
        raise Bad("date must be YYYY-MM-DD")
    if not "2020-01-01" <= s <= str(date.today() + timedelta(days=1)):
        raise Bad(f"date {s} is out of range")
    return s


def number(value, what: str, most: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value <= most:
        raise Bad(f"{what} must be a number above 0 and at most {most}")
    return int(value) if float(value).is_integer() else value


def total(sessions: list, kind: str) -> str:
    mins = [w["min"] for w in sessions if w.get("kind") == kind]
    return f"{sum(mins)} min" + (f" ({' + '.join(map(str, mins))})" if len(mins) > 1 else "")


def training(action: str, e: dict) -> str:
    day = date_of(e.get("date"))
    kind = e.get("kind")
    if kind not in WORKOUT_KINDS:
        raise Bad(f"kind must be one of {', '.join(WORKOUT_KINDS)}")
    data = load("training.json", {"days": {}})
    days = data.setdefault("days", {})
    sessions = days.get(day, [])
    mine = lambda w: w.get("source") == "manual" and w.get("kind") == kind

    if action == "delete":
        sessions = [w for w in sessions if not mine(w)]
    else:
        if not str(e.get("type") or "").strip():
            raise Bad("type required")
        w = {"type": e["type"].strip(), "kind": kind, "min": number(e.get("min"), "min", 600)}
        if "start" in e:
            if not TIME.fullmatch(str(e["start"])):
                raise Bad("start must be HH:MM")
            w["start"] = e["start"]
        w["source"] = "manual"
        sessions = ([x for x in sessions if not mine(x)] if action == "set" else sessions) + [w]

    if sessions:
        days[day] = sessions
    else:
        days.pop(day, None)
    data["days"] = dict(sorted(days.items()))
    save("training.json", data)
    return f"training {day} {action} {kind}: now {total(sessions, kind)}"


def reading(action: str, b: dict) -> str:
    title = str(b.get("title") or "").strip()
    if not title:
        raise Bad("title required")
    data = load("reading.json", {"books": []})
    books = [x for x in data.get("books", []) if x.get("title") != title]
    if action == "delete":
        if len(books) == len(data.get("books", [])):
            raise Bad(f"no book titled {title!r}")
    else:
        book = {k: b[k] for k in BOOK_FIELDS if k in b}
        book["title"] = title
        if not str(book.get("author") or "").strip():
            raise Bad("author required")
        date_of(book.get("read"))
        if "rating" in book and book["rating"] not in (1, 2, 3, 4, 5):
            raise Bad("rating must be 1 to 5")
        books.append(book)
    data["books"] = sorted(books, key=lambda x: x.get("read", ""), reverse=True)  # newest first
    save("reading.json", data)
    return f"reading {action}: {title}"


def body(action: str, e: dict) -> str:
    day = date_of(e.get("date"))
    e = dict(e)
    for k, (metric, factor, dp) in IMPERIAL.items():
        if k in e:
            e[metric] = round(number(e.pop(k), k, 700 if k == "weight_lb" else 80) * factor, dp)
    if isinstance(e.get("fields"), list):
        e["fields"] = [IMPERIAL[f][0] if f in IMPERIAL else f for f in e["fields"]]
    data = load("body-comp.json", {"body": []})
    entries = data.setdefault("body", [])
    # Manual measurements only; DEXA entries carry "source": "dexa" and are left alone.
    same = next((x for x in entries if x.get("date") == day and not set(x) - {"date", *BODY_FIELDS}), None)

    if action == "delete":
        fields = e.get("fields", list(BODY_FIELDS))
        if not isinstance(fields, list) or not set(fields) <= set(BODY_FIELDS):
            raise Bad(f"fields must be a list of {', '.join(BODY_FIELDS)}")
        for f in fields:
            (same or {}).pop(f, None)
        if same is not None and len(same) == 1:
            entries.remove(same)
    else:
        limits = {"weight_kg": 300, "waist_cm": 200, "body_fat_pct": 70}
        vals = {k: number(e[k], k, limits[k]) for k in BODY_FIELDS if k in e}
        if not vals:
            raise Bad(f"one of {', '.join(BODY_FIELDS)} required")
        if same:
            same.update(vals)
        else:
            entries.append({"date": day, **vals})
    entries.sort(key=lambda x: x["date"])
    save("body-comp.json", data)
    now = next((x for x in entries if x.get("date") == day and not set(x) - {"date", *BODY_FIELDS}), {})
    shown = ", ".join(f"{k} {now[k]}" for k in BODY_FIELDS if k in now) or "nothing"
    return f"body {day} {action}: now {shown}"


def main() -> int:
    p = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    kind = p.get("kind")
    try:
        if kind not in ACTIONS:
            raise Bad(f"kind must be one of {', '.join(ACTIONS)}")
        action = p.get("action") or DEFAULT_ACTION[kind]
        if action not in ACTIONS[kind]:
            raise Bad(f"action must be one of {', '.join(ACTIONS[kind])}")
        key = "book" if kind == "reading" else "entry"
        if not isinstance(p.get(key), dict):
            raise Bad(f"{key} must be an object")
        print({"training": training, "reading": reading, "body": body}[kind](action, p[key]))
        return 0
    except Bad as err:
        print(f"ingest_log: {kind}: {err}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
