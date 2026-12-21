#!/usr/bin/env python3
"""
Store one morning check-in in public/data/wind-down.json.

Payload (the repository_dispatch client_payload, sent by the Worker's /checkin):
  {"night": "2027-01-03", "screens": true, "journal": false}

wind-down.json:
  {"days": {"2027-01-03": {"screens": true, "journal": false}}}

`night` is the evening the answers are about. Answering again for the same
night replaces the earlier answers; a missing (null) answer leaves the stored
one alone. {"night": ..., "action": "delete"} clears that night.

Usage (the deploy workflow runs this):
  python3 scripts/ingest_checkin.py payload.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "wind-down.json"


def main() -> int:
    p = json.loads(Path(sys.argv[1]).read_text())
    night = str(p.get("night", ""))
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", night):
        print(f"bad night: {night!r}")
        return 1
    data = json.loads(OUT.read_text()) if OUT.exists() else {"days": {}}
    if p.get("action") == "delete":
        data["days"].pop(night, None)
        OUT.write_text(json.dumps(data, indent=1) + "\n")
        print(f"wind-down {night} delete: cleared")
        return 0
    entry = dict(data["days"].get(night, {}))
    for key in ("screens", "journal"):
        if isinstance(p.get(key), bool):
            entry[key] = p[key]
    if data["days"].get(night) == entry:
        print(f"wind-down {night}: no change")
        return 0
    data["days"][night] = entry
    data["days"] = dict(sorted(data["days"].items()))
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print(f"wind-down {night} set: screens {entry.get('screens')}, journal {entry.get('journal')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
