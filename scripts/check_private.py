#!/usr/bin/env python3
"""Fail if public/data holds a lab result that must never be published.

CLAUDE.md keeps infection screens (HIV, hepatitis, STIs) and urinalysis off the site. This is the
backstop: the deploy workflow runs it before anything is committed or deployed, so a mistake in
any logging path stops the deploy instead of publishing.

Usage: python3 scripts/check_private.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"

# Lab names as reports actually print them ("Hep BsAg", "Hep C Ab", "HIV-1+2 Ab", "RPR", "Urine pH").
FORBIDDEN = re.compile(
    r"\b(hiv|hep\b|hepatitis|hbs\w*|hbc\w*|hbe\w*|hbv|hcv|hav|anti-?hcv|syphilis|rpr|vdrl|tpha|treponem\w*|"
    r"chlamydia|gonorr\w*|neisseria|herpes|hsv|hpv|trichomon\w*|mycoplasma|sti|std|"
    r"urine|urinalysis|urobilinogen|specific gravity)\b",
    re.I,
)


def main() -> int:
    path = DATA / "measurements.json"
    if not path.exists():
        return 0
    data = json.loads(path.read_text(encoding="utf-8"))
    bad = [
        f"{t.get('date')}: {r.get('panel')} / {r.get('name')}"
        for t in data.get("blood", [])
        for r in t.get("results", [])
        if FORBIDDEN.search(f"{r.get('panel', '')} {r.get('name', '')}")
    ]
    for line in bad:
        print(f"check_private: must not publish {line}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
