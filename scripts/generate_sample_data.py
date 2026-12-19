#!/usr/bin/env python3
"""Generate realistic sample Apple Health meditation data for vish-dash."""

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import random

random.seed(2027)

tz = timezone(timedelta(hours=5, minutes=30))
end_date = datetime(2026, 12, 19, tzinfo=tz)
num_days = 180

sessions = []
sources = ["Apple Watch", "Waking Up", "Apple Watch", "Insight Timer"]

for offset in range(num_days, -1, -1):
    day = end_date - timedelta(days=offset)
    progress = (num_days - offset) / num_days  # gradual consistency build-up
    date_str = day.strftime("%Y-%m-%d")

    # Realistic skip rate that improves over time (from ~45% early to ~12% recently)
    skip_prob = 0.45 - 0.33 * progress
    if random.random() < skip_prob:
        continue

    # Decide single vs split sessions (matches 2027Q1: "can be broken down however I want")
    split = random.random() < (0.35 + 0.25 * progress)

    if split:
        m1 = random.choice([10, 15, 15, 20, 20])
        m2 = random.choice([10, 10, 15, 15, 20])
        # Morning sit
        h1 = random.randint(6, 8)
        min1 = random.choice([0, 10, 15, 20, 30, 45])
        s1 = day.replace(hour=h1, minute=min1, second=0)
        e1 = s1 + timedelta(minutes=m1)
        sessions.append({
            "id": f"sample-{date_str}-1",
            "date": date_str,
            "startTime": s1.isoformat(),
            "endTime": e1.isoformat(),
            "durationMinutes": m1,
            "sourceName": random.choice(sources),
        })
        # Evening / night sit
        h2 = random.randint(18, 22)
        min2 = random.choice([0, 10, 15, 30, 45])
        s2 = day.replace(hour=h2, minute=min2, second=0)
        e2 = s2 + timedelta(minutes=m2)
        sessions.append({
            "id": f"sample-{date_str}-2",
            "date": date_str,
            "startTime": s2.isoformat(),
            "endTime": e2.isoformat(),
            "durationMinutes": m2,
            "sourceName": random.choice(sources),
        })
    else:
        # Single session: ramp from 10-20m early to 20-35m recently
        if progress < 0.4:
            dur = random.choice([10, 12, 15, 15, 20, 25])
        else:
            dur = random.choice([15, 20, 30, 30, 30, 35, 40])
        h = random.choice([6, 7, 7, 8, 13, 19, 21])
        mi = random.choice([0, 15, 20, 30, 45])
        s = day.replace(hour=h, minute=mi, second=0)
        e = s + timedelta(minutes=dur)
        sessions.append({
            "id": f"sample-{date_str}-1",
            "date": date_str,
            "startTime": s.isoformat(),
            "endTime": e.isoformat(),
            "durationMinutes": dur,
            "sourceName": random.choice(sources),
        })

payload = {
    "version": 1,
    "source": "apple-health",
    "isSample": True,
    "updatedAt": end_date.replace(hour=19, minute=0).isoformat(),
    "dailyFloorMinutes": 30,
    "sessions": sessions,
}

out = Path(__file__).resolve().parent.parent / "public" / "data" / "meditation.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
print(f"Generated {len(sessions)} sample sessions -> {out}")
