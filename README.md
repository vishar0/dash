# dash

My 2027 wellbeing goals, one card each: meditation, wind-down, sleep, nutrition, training, reading, writing, bloodwork.

Live at [vishar0.github.io/dash](https://vishar0.github.io/dash).

## How data gets here

- **Apple Health** (meditation, nutrition, sleep, workouts): the Health Auto Export iPhone app posts to a Cloudflare Worker (`worker/`), which triggers the deploy workflow to update `public/data/` and redeploy.
- **Morning check-in** (wind-down): two Yes/No answers posted to the Worker's `/checkin`, by an iPhone Shortcut or by texting Muse.
- **Workouts without the Watch, books, weight, waist and body fat %**: text Muse, which posts them to the Worker's `/log`.
- **Bloodwork and DEXA scans**: logged in a Claude Code session on this repo, following `CLAUDE.md`. A privacy check blocks the deploy if infection screens or urine results ever land in the data.
- **Writing**: read from the blog's feed in the browser.

## Layout

- `public/index.html`: the whole page, plain HTML and JS.
- `public/data/`: one JSON file per card.
- `scripts/`: ingest scripts run by the workflow.
- `worker/`: the Cloudflare Worker.

Preview locally: `cd public && python3 -m http.server`.
