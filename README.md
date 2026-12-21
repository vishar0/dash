# dash

My 2027 wellbeing goals, one card each: meditation, wind-down, sleep, nutrition, training, reading, writing, bloodwork.

Live at [vishar0.github.io/dash](https://vishar0.github.io/dash).

## How data gets here

- **Apple Health** (meditation, nutrition, sleep, workouts): the Health Auto Export iPhone app posts to a Cloudflare Worker (`worker/`), which triggers the deploy workflow to update `public/data/` and redeploy.
- **Morning check-in** (wind-down): an iPhone Shortcut posts two Yes/No answers to the same Worker.
- **Books and bloodwork**: logged by messaging a Claude Code session on this repo, following `CLAUDE.md`.
- **Writing**: read from the blog's feed in the browser.

## Layout

- `public/index.html`: the whole page, plain HTML and JS.
- `public/data/`: one JSON file per card.
- `scripts/`: ingest scripts run by the workflow.
- `worker/`: the Cloudflare Worker.

Preview locally: `cd public && python3 -m http.server`.
