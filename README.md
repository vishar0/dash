# dash

My 2027 wellbeing goals, one card each: meditation, wind-down, sleep, nutrition, training, reading, writing, bloodwork.

Live at [vishar0.github.io/dash](https://vishar0.github.io/dash).

## How data gets here

- **Apple Health** (meditation, nutrition, sleep, workouts): the Health Auto Export iPhone app posts to a Cloudflare Worker (`worker/`), which triggers the deploy workflow to update `public/data/` and redeploy.
- **Morning check-in** (wind-down): two Yes/No answers posted to the same Worker — by an iPhone Shortcut, or by texting Muse, who posts them instead. The Shortcut is optional.
- **Books, bloodwork, body, manual workouts**: no automation, so I text Muse ("finished Sutton & Barto, 4 stars", a lab PDF, "20 min mobility"); Muse formats it per `CLAUDE.md` and posts to the Worker's `/log`, which triggers the workflow to update `public/data/` via `scripts/ingest_log.py`. Manual workouts are stored with `"source": "manual"` so Health syncs don't overwrite them. (A Claude Code session on this repo can still log directly, following `CLAUDE.md`.)
- **Writing**: read from the blog's feed in the browser.

## Layout

- `public/index.html`: the whole page, plain HTML and JS.
- `public/data/`: one JSON file per card.
- `scripts/`: ingest scripts run by the workflow.
- `worker/`: the Cloudflare Worker.

Preview locally: `cd public && python3 -m http.server`.
